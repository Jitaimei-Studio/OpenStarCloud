# -*- coding: utf-8 -*-
"""osc-legacy 第一里程碑验收脚本。

用法 (在项目根目录):
    python tests\\accept.py                  # 自动从 config.json 读端口
    python tests\\accept.py --port 9179
    python tests\\accept.py --base http://127.0.0.1:9179

覆盖: settings / 登录 / me(游客+管理员) / fs.list / fs.get / 下载 / Range 206 /
416 / HEAD / 静态页(ES5 + ES3) / 路径穿越。全部通过时退出码 0。
"""

import json
import os
import re
import sys
import hashlib
import tempfile

try:
    import httplib
    from urllib import quote
except ImportError:  # py3
    import http.client as httplib
    from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

RESULTS = []


def to_text(value):
    """任意值 -> unicode, 避免 py2 里 str/unicode 相加时按 ascii 解码炸掉。"""
    if value is None:
        return u''
    if isinstance(value, unicode):
        return value
    try:
        return value.decode('utf-8')
    except Exception:
        return value.decode('utf-8', 'replace')


def say(text):
    """按控制台编码输出, 不因为中文崩掉 (py2 下 stdout 可能是 ascii)。"""
    text = to_text(text)
    enc = getattr(sys.stdout, 'encoding', None) or 'utf-8'
    try:
        data = text.encode(enc, 'replace')
    except Exception:
        data = text.encode('utf-8', 'replace')
    sys.stdout.write(data + '\n')
    sys.stdout.flush()


def record(name, ok, detail):
    RESULTS.append((name, ok, detail))
    line = to_text('[ OK ] ' if ok else '[FAIL] ') + to_text(name).ljust(34) + u' ' + to_text(detail)
    say(line)


def read_config_port():
    path = os.path.join(ROOT, 'config.json')
    try:
        f = open(path, 'rb')
        try:
            raw = f.read()
        finally:
            f.close()
        data = json.loads(raw.decode('utf-8-sig'))
        return int(data.get('port') or 9178)
    except Exception:
        return 9178


class FileFeeder(object):
    """按块喂给 socket, 客户端也不把整个文件读进内存。"""

    def __init__(self, path, start=0, length=None):
        self.f = open(path, 'rb')
        if start:
            self.f.seek(start)
        self.left = length
        self.chunk = 1024 * 1024

    def read(self, want):
        if self.left is not None and self.left <= 0:
            return ''
        size = self.chunk
        if self.left is not None and self.left < size:
            size = self.left
        data = self.f.read(size)
        if self.left is not None:
            self.left -= len(data)
        return data

    def close(self):
        try:
            self.f.close()
        except Exception:
            pass


def build_multipart_file(src_path, field=u'file', filename=u'upload.bin'):
    """把 multipart body 写到临时文件, 返回 (boundary, path)。"""
    boundary = '----oscAcceptBoundary7d91'
    handle, path = tempfile.mkstemp(prefix='oscaccept', suffix='.mp')
    out = os.fdopen(handle, 'wb')
    head = ('--%s\r\nContent-Disposition: form-data; name="%s"; filename="%s"\r\n'
            'Content-Type: application/octet-stream\r\n\r\n' % (boundary, field, filename))
    out.write(head)
    src = open(src_path, 'rb')
    try:
        while True:
            buf = src.read(256 * 1024)
            if not buf:
                break
            out.write(buf)
    finally:
        src.close()
    out.write('\r\n--%s--\r\n' % boundary)
    out.close()
    return boundary, path


def sha256_file(path):
    digest = hashlib.sha256()
    handle = open(path, 'rb')
    try:
        while True:
            buf = handle.read(256 * 1024)
            if not buf:
                break
            digest.update(buf)
    finally:
        handle.close()
    return digest.hexdigest()


def sha256_bytes(data):
    digest = hashlib.sha256()
    digest.update(data)
    return digest.hexdigest()


class Client(object):
    def __init__(self, host, port):
        self.host = host
        self.port = port

    def request(self, method, path, body=None, token=None, headers=None):
        conn = httplib.HTTPConnection(self.host, self.port, timeout=30)
        send_headers = {}
        if body is not None:
            if not isinstance(body, bytes):
                body = body.encode('utf-8')
            send_headers['Content-Type'] = 'application/json; charset=utf-8'
            send_headers['Content-Length'] = str(len(body))
        if token:
            send_headers['Authorization'] = token
        if headers:
            for key in headers:
                send_headers[key] = headers[key]
        try:
            conn.request(method, path, body=body, headers=send_headers)
            resp = conn.getresponse()
            data = resp.read()
            return resp, data
        finally:
            conn.close()

    def upload_stream(self, method, path, headers, length, feeder):
        """分块把 body 写进 socket, 客户端也不整体读文件。"""
        conn = httplib.HTTPConnection(self.host, self.port, timeout=300)
        try:
            send_headers = {}
            if headers:
                for key in headers:
                    send_headers[key] = headers[key]
            send_headers['Content-Length'] = str(length)
            conn.putrequest(method, path)
            for key in send_headers:
                conn.putheader(key, send_headers[key])
            conn.endheaders()
            remaining = length
            try:
                while remaining > 0:
                    buf = feeder.read(remaining)
                    if not buf:
                        raise IOError('upload payload ended early')
                    conn.send(buf)
                    remaining -= len(buf)
            finally:
                feeder.close()
            resp = conn.getresponse()
            data = resp.read()
            return resp, data
        finally:
            conn.close()

    def json_api(self, method, path, payload=None, token=None):
        body = None
        if payload is not None:
            body = json.dumps(payload, ensure_ascii=False)
        resp, data = self.request(method, path, body=body, token=token)
        try:
            obj = json.loads(data.decode('utf-8'))
        except Exception:
            obj = None
        return resp, obj, data


RFC3339 = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?([+-]\d{2}:\d{2}|Z)$')


def expect(cond, detail, ok_detail=''):
    return (bool(cond), detail if not cond else ok_detail)


def main(argv):
    host = '127.0.0.1'
    port = read_config_port()
    base_path = None
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == '--port' and i + 1 < len(argv):
            i += 1
            port = int(argv[i])
        elif arg == '--host' and i + 1 < len(argv):
            i += 1
            host = argv[i]
        elif arg == '--base' and i + 1 < len(argv):
            i += 1
            value = argv[i]
            if '://' in value:
                value = value.split('://', 1)[1]
            if '/' in value:
                value, base_path = value.split('/', 1)
                base_path = '/' + base_path
            if ':' in value:
                host, port_text = value.split(':', 1)
                port = int(port_text)
            else:
                host = value
        else:
            say('unknown argument: %s' % arg)
            return 2
        i += 1

    prefix = base_path or ''
    if prefix.endswith('/'):
        prefix = prefix[:-1]

    client = Client(host, port)
    sys.stdout.write('target: http://%s:%d%s\n' % (host, port, prefix))
    sys.stdout.write('python: %s\n' % sys.version.split()[0])
    sys.stdout.write('-' * 72 + '\n')

    def call(method, path, payload=None, token=None):
        return client.json_api(method, prefix + path, payload, token)

    # ---- 1. settings ------------------------------------------------------
    resp, obj, raw = call('GET', '/api/public/settings')
    data = (obj or {}).get('data') or {}
    ok = (resp.status == 200 and (obj or {}).get('code') == 200 and
          data.get('title') and 'announcement' in data and 'favicon' in data and
          data.get('version') and 'allow_indexed' in data and 'allow_mounted' in data)
    record('GET /api/public/settings', ok,
           'http=%d code=%s title=%r version=%r allow_indexed=%s allow_mounted=%s' % (
               resp.status, (obj or {}).get('code'), data.get('title'),
               data.get('version'), data.get('allow_indexed'), data.get('allow_mounted')))

    version_text = data.get('version') or u''
    ok = (version_text == u'v0.1.0-legacy' and u'4.2.10' not in version_text)
    record('settings.version = 自研后端版本号', ok, 'version=%r' % (version_text,))

    # ---- 2. 登录失败 -------------------------------------------------------
    resp, obj, raw = call('POST', '/api/auth/login',
                          {'username': 'admin', 'password': 'wrong-password'})
    ok = (resp.status == 200 and (obj or {}).get('code') == 401)
    record('POST /api/auth/login (错误密码)', ok,
           'http=%d code=%s message=%r' % (resp.status, (obj or {}).get('code'),
                                           (obj or {}).get('message')))

    # ---- 3. 登录成功 -------------------------------------------------------
    resp, obj, raw = call('POST', '/api/auth/login',
                          {'username': 'admin', 'password': 'admin'})
    token = ((obj or {}).get('data') or {}).get('token') or ''
    ok = (resp.status == 200 and (obj or {}).get('code') == 200 and token != '')
    record('POST /api/auth/login (正确密码)', ok,
           'http=%d code=%s token_len=%d' % (resp.status, (obj or {}).get('code'), len(token)))

    # ---- 4. me: 游客 -------------------------------------------------------
    resp, obj, raw = call('GET', '/api/me')
    guest = (obj or {}).get('data') or {}
    ok = (resp.status == 200 and (obj or {}).get('code') == 200 and
          int(guest.get('permission', -1)) == 5376 and int(guest.get('role', -1)) == 0)
    record('GET /api/me (游客)', ok,
           'http=%d code=%s permission=%s role=%s' % (
               resp.status, (obj or {}).get('code'), guest.get('permission'), guest.get('role')))

    # ---- 5. me: 管理员 -----------------------------------------------------
    resp, obj, raw = call('GET', '/api/me', token=token)
    admin = (obj or {}).get('data') or {}
    perm = int(admin.get('permission') or 0)
    ok = (resp.status == 200 and int(admin.get('role') or -1) == 2 and (perm & 8) == 8)
    record('GET /api/me (管理员)', ok,
           'http=%d role=%s permission=%s bit8=%s' % (
               resp.status, admin.get('role'), perm, bool(perm & 8)))

    # ---- 6. fs/list 根目录 -------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/list',
                          {'path': '/', 'password': '', 'page': 1,
                           'per_page': 0, 'refresh': False})
    root = (obj or {}).get('data') or {}
    items = root.get('content') or []
    names = [item.get('name') for item in items]
    fields_ok = True
    bad_field = ''
    for item in items:
        for key in ('name', 'size', 'is_dir', 'modified', 'type', 'sign'):
            if key not in item:
                fields_ok = False
                bad_field = '%s missing %s' % (item.get('name'), key)
                break
        if fields_ok and not RFC3339.match(item.get('modified') or ''):
            fields_ok = False
            bad_field = 'modified 不是 RFC3339: %r' % item.get('modified')
        if not fields_ok:
            break
    ok = (resp.status == 200 and (obj or {}).get('code') == 200 and
          isinstance(items, list) and len(items) > 0 and
          root.get('total') == len(items) and fields_ok)
    record('POST /api/fs/list (根目录)', ok,
           'http=%d code=%s total=%s items=%r %s' % (
               resp.status, (obj or {}).get('code'), root.get('total'),
               names, bad_field))

    # ---- 7. 中文子目录: 带/不带尾斜杠 --------------------------------------
    sub = None
    for item in items:
        if item.get('is_dir') and item.get('name') != u'..':
            sub = item.get('name')
            break
    ok_both = False
    detail = 'no subdir found'
    if sub:
        without = '/%s' % sub
        with_slash = '/%s/' % sub
        r1, o1, _ = call('POST', '/api/fs/list', {'path': without, 'page': 1, 'per_page': 0})
        r2, o2, _ = call('POST', '/api/fs/list', {'path': with_slash, 'page': 1, 'per_page': 0})
        c1 = (o1 or {}).get('code')
        c2 = (o2 or {}).get('code')
        n1 = len(((o1 or {}).get('data') or {}).get('content') or [])
        n2 = len(((o2 or {}).get('data') or {}).get('content') or [])
        ok_both = (c1 == 200 and c2 == 200 and n1 == n2 and n1 > 0)
        detail = 'path=%r code=%s n=%d | path=%r code=%s n=%d' % (without, c1, n1, with_slash, c2, n2)
    record('fs/list 中文子目录 (带/不带尾斜杠)', ok_both, detail)

    # ---- 8. 分页 -----------------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/list',
                          {'path': '/', 'page': 1, 'per_page': 2})
    data = (obj or {}).get('data') or {}
    ok = (len(data.get('content') or []) == 2 and data.get('total') == len(items))
    record('fs/list 分页 per_page=2', ok,
           'content=%d total=%s' % (len(data.get('content') or []), data.get('total')))

    # ---- 9. 不存在的路径 ---------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/list', {'path': '/no-such-dir-xyz'})
    ok = (resp.status == 200 and (obj or {}).get('code') == 404)
    record('fs/list 不存在路径', ok,
           'http=%d code=%s message=%r' % (resp.status, (obj or {}).get('code'),
                                           (obj or {}).get('message')))

    # ---- 10. fs/get --------------------------------------------------------
    target = None
    for item in items:
        if not item.get('is_dir'):
            target = item
            break
    raw_url = ''
    ok = False
    detail = 'no file found'
    if target:
        resp, obj, _ = call('POST', '/api/fs/get',
                            {'path': '/%s' % target.get('name'), 'password': ''})
        data = (obj or {}).get('data') or {}
        raw_url = data.get('raw_url') or ''
        ok = (resp.status == 200 and (obj or {}).get('code') == 200 and
              raw_url.startswith('/d/') and data.get('name') == target.get('name'))
        detail = 'http=%d code=%s name=%r raw_url=%r' % (
            resp.status, (obj or {}).get('code'), data.get('name'), raw_url)
    record('POST /api/fs/get', ok, detail)

    # ---- 11. 下载 (完整) ---------------------------------------------------
    body_bytes = b''
    ok = False
    detail = 'skipped'
    if raw_url:
        resp, body_bytes = client.request('GET', prefix + raw_url)
        disk = os.path.join(ROOT, 'testdata', target.get('name'))
        same = True
        if os.path.isfile(disk):
            f = open(disk, 'rb')
            try:
                same = (f.read() == body_bytes)
            finally:
                f.close()
        ok = (resp.status == 200 and len(body_bytes) == int(target.get('size') or 0) and
              resp.getheader('Content-Length') == str(len(body_bytes)) and same)
        detail = 'http=%d bytes=%d content-length=%s 与磁盘一致=%s disposition=%s' % (
            resp.status, len(body_bytes), resp.getheader('Content-Length'), same,
            resp.getheader('Content-Disposition'))
    record(u'GET /d/<文件名> 下载', ok, detail)

    # ---- 12. Range 206 -----------------------------------------------------
    ok_range = False
    detail = 'skipped'
    if raw_url:
        sentinel = 'Range0-9'
        resp, chunk = client.request('GET', prefix + raw_url,
                                     headers={'Range': 'bytes=0-9'})
        content_range = resp.getheader('Content-Range') or ''
        ok_range = (resp.status == 206 and len(chunk) == 10 and
                    content_range.startswith('bytes 0-9/'))
        detail = 'http=%d bytes=%d Content-Range=%r Accept-Ranges=%r head=%r' % (
            resp.status, len(chunk), content_range,
            resp.getheader('Accept-Ranges'), chunk[:10])
    record('GET /d/ Range bytes=0-9 -> 206', ok_range, detail)

    # ---- 13. 大文件 Range 偏移正确 ----------------------------------------
    big_name = None
    for item in items:
        if (not item.get('is_dir')) and int(item.get('size') or 0) > 1024 * 1024:
            big_name = item.get('name')
            break
    ok = False
    detail = 'no big file'
    if big_name:
        quoted = '/d/' + quote(big_name.encode('utf-8'), safe='')
        resp, chunk = client.request('GET', prefix + quoted,
                                     headers={'Range': 'bytes=100-199'})
        expected = bytes(bytearray([((100 + k) * 37 + 11) % 251 for k in range(100)]))
        ok = (resp.status == 206 and chunk == expected and
              (resp.getheader('Content-Range') or '').startswith('bytes 100-199/'))
        detail = 'http=%d bytes=%d bytes匹配测试数据=%s Content-Range=%r' % (
            resp.status, len(chunk), chunk == expected, resp.getheader('Content-Range'))
    record('大文件 Range 偏移校验', ok, detail)

    # ---- 14. 后缀 Range ----------------------------------------------------
    ok = False
    detail = 'skipped'
    if big_name:
        quoted = '/d/' + quote(big_name.encode('utf-8'), safe='')
        resp, chunk = client.request('GET', prefix + quoted, headers={'Range': 'bytes=-10'})
        ok = (resp.status == 206 and len(chunk) == 10 and
              (resp.getheader('Content-Range') or '').endswith('/8388608'))
        detail = 'http=%d bytes=%d Content-Range=%r' % (
            resp.status, len(chunk), resp.getheader('Content-Range'))
    record('GET /d/ Range bytes=-10 -> 206', ok, detail)

    # ---- 15. 越界 Range 416 ------------------------------------------------
    ok = False
    detail = 'skipped'
    if big_name:
        quoted = '/d/' + quote(big_name.encode('utf-8'), safe='')
        resp, chunk = client.request('GET', prefix + quoted,
                                     headers={'Range': 'bytes=99999999-'})
        ok = (resp.status == 416 and
              (resp.getheader('Content-Range') or '') == 'bytes */8388608')
        detail = 'http=%d Content-Range=%r' % (resp.status, resp.getheader('Content-Range'))
    record('GET /d/ 越界 Range -> 416', ok, detail)

    # ---- 16. HEAD ----------------------------------------------------------
    ok = False
    detail = 'skipped'
    if big_name:
        quoted = '/d/' + quote(big_name.encode('utf-8'), safe='')
        resp, chunk = client.request('HEAD', prefix + quoted)
        ok = (resp.status == 200 and len(chunk) == 0 and
              resp.getheader('Content-Length') == '8388608')
        detail = 'http=%d body=%d Content-Length=%s' % (
            resp.status, len(chunk), resp.getheader('Content-Length'))
    record('HEAD /d/ 大文件', ok, detail)

    # ---- 17. 特殊字符文件名 ------------------------------------------------
    special = None
    for item in items:
        name = item.get('name') or u''
        if not item.get('is_dir') and (u'%' in name or u'#' in name or u'+' in name):
            special = name
            break
    ok = False
    detail = 'no special-name file (可选)'
    if special:
        quoted = '/d/' + quote(special.encode('utf-8'), safe='')
        resp, body = client.request('GET', prefix + quoted)
        disk = os.path.join(ROOT, 'testdata', special)
        same = False
        if os.path.isfile(disk):
            f = open(disk, 'rb')
            try:
                same = (f.read() == body)
            finally:
                f.close()
        ok = (resp.status == 200 and same)
        detail = 'name=%r url=%r http=%d bytes=%d 内容一致=%s' % (
            special, quoted, resp.status, len(body), same)
    record('特殊字符名 (#, %, +)', ok, detail)

    # ---- 18. 路径穿越 ------------------------------------------------------
    blocked = True
    detail_list = []
    for probe in ('/d/..%2fconfig.json', '/d/%2e%2e%2fconfig.json',
                  '/d/..%2f..%2fconfig.json', '/d/..%5cconfig.json'):
        resp, body = client.request('GET', prefix + probe)
        code = resp.status
        detail_list.append('%s->%d' % (probe, code))
        if code == 200 and b'token_secret' in body:
            blocked = False
    record('路径穿越被拒绝', blocked and True, '; '.join(detail_list))

    # ---- 19. 静态: / 是 ES5 ------------------------------------------------
    resp, body = client.request('GET', prefix + '/')
    text = body.decode('utf-8', 'replace')
    ok = (resp.status == 200 and '<!DOCTYPE html>' in text and
          ('app.js' in text) and ('compat' in text))
    record('GET / -> ES5 标准版', ok,
           'http=%d bytes=%d content-type=%s 引用app.js=%s' % (
               resp.status, len(body), resp.getheader('Content-Type'),
               'app.js' in text))

    # ---- 20. 静态: /compat/index.html 是 ES3 --------------------------------
    resp, body = client.request('GET', prefix + '/compat/index.html')
    text = body.decode('utf-8', 'replace')
    ok = (resp.status == 200 and 'compat.js' in text and 'OSC_MODE' in text)
    record('GET /compat/index.html -> ES3', ok,
           'http=%d bytes=%d content-type=%s 引用compat.js=%s' % (
               resp.status, len(body), resp.getheader('Content-Type'),
               'compat.js' in text))

    # ---- 21. 静态资源 MIME -------------------------------------------------
    def media_type(value):
        return (value or '').split(';')[0].strip().lower()

    checks = [('/app.js', 'text/javascript'),
              ('/compat/compat.js', 'text/javascript'),
              ('/compat/driver-i18n.js', 'text/javascript'),
              ('/vendor/pdfjs/pdf.min.js', 'text/javascript'),
              ('/vendor/highlight/highlight.min.js', 'text/javascript'),
              ('/style.css', 'text/css'),
              ('/compat/compat.css', 'text/css'),
              ('/assets/icons/favicon.ico', 'image/x-icon'),
              ('/assets/icons/favicon-32.png', 'image/png'),
              ('/site-content.json', 'application/json')]
    bad = []
    for path, expect_type in checks:
        resp, body = client.request('GET', prefix + path)
        ctype = media_type(resp.getheader('Content-Type'))
        if resp.status != 200 or ctype != expect_type:
            bad.append('%s->%d %s' % (path, resp.status, ctype))
    record('静态资源 MIME (js/css/ico/png/json)', not bad,
           '; '.join(bad) if bad else '%d/%d ok' % (len(checks), len(checks)))

    # ---- 21b. .js 必须是 text/javascript (IE5 只认这个) --------------------
    js_urls = ['/app.js?v=1.1.34',
               '/compat/compat.js?v=1.1.34',
               '/compat/driver-i18n.js?v=1.1.34&x=1',
               '/app.js?_t=1234567890',
               '/vendor/highlight/highlight.min.js?v=1.1.34']
    bad = []
    for path in js_urls:
        resp, body = client.request('GET', prefix + path)
        ctype = media_type(resp.getheader('Content-Type'))
        if resp.status != 200 or ctype != 'text/javascript' or len(body) < 200:
            bad.append('%s->%d %s len=%d' % (path, resp.status, ctype, len(body)))
    record('.js + 查询串 = text/javascript', not bad,
           '; '.join(bad) if bad else '%d/%d ok (IE5 可执行)' % (len(js_urls), len(js_urls)))

    # ---- 22. 未登录写操作 --------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/mkdir', {'path': '/x'})
    ok = (resp.status == 200 and (obj or {}).get('code') == 401)
    record('未登录写操作 -> 401', ok,
           'http=%d code=%s message=%r' % (resp.status, (obj or {}).get('code'),
                                           (obj or {}).get('message')))

    # ---- 23. 写操作: mkdir / 上传 / rename / copy / move / remove ----------
    work = '/_accept'
    work_dir = os.path.join(ROOT, 'testdata', '_accept')
    call('POST', '/api/fs/remove', {'dir': '/', 'names': ['_accept']}, token=token)
    resp, obj, raw = call('POST', '/api/fs/mkdir', {'path': work}, token=token)
    ok = ((obj or {}).get('code') == 200 and os.path.isdir(work_dir))
    record('POST /api/fs/mkdir', ok,
           'http=%d code=%s 目录已建=%s' % (resp.status, (obj or {}).get('code'),
                                           os.path.isdir(work_dir)))

    resp, obj, raw = call('POST', '/api/fs/mkdir', {'path': work}, token=token)
    ok = ((obj or {}).get('code') == 409)
    record('mkdir 同名 -> 409', ok,
           'code=%s message=%r' % ((obj or {}).get('code'), (obj or {}).get('message')))

    src_big = os.path.join(ROOT, 'testdata', u'大文件.bin')
    big_size = os.path.getsize(src_big) if os.path.isfile(src_big) else 0

    # ---- 23a. 整文件上传 PUT /api/fs/put -----------------------------------
    ok = False
    detail = 'testdata/大文件.bin 不存在'
    if big_size:
        put_fp = quote((work + '/put.bin').encode('utf-8'), safe='')
        resp, raw_body = client.upload_stream(
            'PUT', prefix + '/api/fs/put',
            {'File-Path': put_fp, 'Overwrite': 'true', 'Authorization': token},
            big_size, FileFeeder(src_big))
        try:
            obj = json.loads(raw_body.decode('utf-8'))
        except Exception:
            obj = {}
        disk = os.path.join(work_dir, 'put.bin')
        same = os.path.isfile(disk) and sha256_file(disk) == sha256_file(src_big)
        ok = (obj.get('code') == 200 and same)
        detail = 'http=%d code=%s 落盘=%d 字节 sha一致=%s' % (
            resp.status, obj.get('code'),
            os.path.getsize(disk) if os.path.isfile(disk) else -1, same)
    record('上传 PUT /api/fs/put (8MB 流式)', ok, detail)

    # ---- 23b. multipart 上传 PUT /api/fs/form ------------------------------
    ok = False
    detail = 'testdata/大文件.bin 不存在'
    if big_size:
        form_fp = quote((work + '/form.bin').encode('utf-8'), safe='')
        boundary, mp_path = build_multipart_file(src_big)
        try:
            resp, raw_body = client.upload_stream(
                'PUT', prefix + '/api/fs/form',
                {'File-Path': form_fp, 'Overwrite': 'true',
                 'Authorization': token,
                 'Content-Type': 'multipart/form-data; boundary=' + boundary},
                os.path.getsize(mp_path), FileFeeder(mp_path))
            try:
                obj = json.loads(raw_body.decode('utf-8'))
            except Exception:
                obj = {}
            disk = os.path.join(work_dir, 'form.bin')
            same = os.path.isfile(disk) and sha256_file(disk) == sha256_file(src_big)
            ok = (obj.get('code') == 200 and same)
            detail = 'http=%d code=%s sha一致=%s' % (resp.status, obj.get('code'), same)
        finally:
            try:
                os.remove(mp_path)
            except Exception:
                pass
    record('上传 PUT /api/fs/form (multipart)', ok, detail)

    # ---- 23c. 分片上传 Content-Range ---------------------------------------
    ok = False
    detail = 'testdata/大文件.bin 不存在'
    if big_size:
        chunk_fp = quote((work + '/chunk.bin').encode('utf-8'), safe='')
        half = big_size // 2
        try:
            r1, b1 = client.upload_stream(
                'PUT', prefix + '/api/fs/put',
                {'File-Path': chunk_fp, 'Overwrite': 'true',
                 'Authorization': token,
                 'Content-Range': 'bytes 0-%d/%d' % (half - 1, big_size)},
                half, FileFeeder(src_big, 0, half))
            r2, b2 = client.upload_stream(
                'PUT', prefix + '/api/fs/put',
                {'File-Path': chunk_fp, 'Overwrite': 'true',
                 'Authorization': token,
                 'Content-Range': 'bytes %d-%d/%d' % (half, big_size - 1, big_size)},
                big_size - half, FileFeeder(src_big, half, big_size - half))
            code1 = json.loads(b1.decode('utf-8')).get('code')
            code2 = json.loads(b2.decode('utf-8')).get('code')
            disk = os.path.join(work_dir, 'chunk.bin')
            same = os.path.isfile(disk) and sha256_file(disk) == sha256_file(src_big)
            ok = (code1 == 200 and code2 == 200 and same)
            detail = '片1=%s 片2=%s 合并sha一致=%s size=%s' % (
                code1, code2, same,
                os.path.getsize(disk) if os.path.isfile(disk) else -1)
        except Exception as exc:
            detail = '异常: %r' % (exc,)
    record('分片上传 Content-Range (2 片)', ok, detail)

    # ---- 23d. 上传后无临时残留 ---------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/list',
                          {'path': work, 'page': 1, 'per_page': 0}, token=token)
    names = [it.get('name') for it in ((obj or {}).get('data') or {}).get('content') or []]
    leftovers = [name for name in names if name.endswith('.oscpart')]
    ok = (not leftovers and u'put.bin' in names and u'form.bin' in names)
    record('上传后无 .oscpart 残留', ok, 'names=%r' % (names,))

    # ---- 23e. rename -------------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/rename',
                          {'path': work + '/put.bin', 'name': u'改名 中文.bin',
                           'overwrite': False}, token=token)
    ok = ((obj or {}).get('code') == 200 and
          os.path.isfile(os.path.join(work_dir, u'改名 中文.bin')) and
          not os.path.isfile(os.path.join(work_dir, 'put.bin')))
    record('POST /api/fs/rename', ok,
           'code=%s 新名存在=%s 旧名已消失=%s' % (
               (obj or {}).get('code'),
               os.path.isfile(os.path.join(work_dir, u'改名 中文.bin')),
               not os.path.isfile(os.path.join(work_dir, 'put.bin'))))

    # ---- 23f. copy ---------------------------------------------------------
    call('POST', '/api/fs/mkdir', {'path': work + '/sub'}, token=token)
    resp, obj, raw = call('POST', '/api/fs/copy',
                          {'src_dir': work, 'dst_dir': work + '/sub',
                           'names': [u'改名 中文.bin'], 'overwrite': False}, token=token)
    ok = ((obj or {}).get('code') == 200 and
          os.path.isfile(os.path.join(work_dir, 'sub', u'改名 中文.bin')) and
          os.path.isfile(os.path.join(work_dir, u'改名 中文.bin')))
    record('POST /api/fs/copy', ok,
           'code=%s 源还在=%s 副本已建=%s' % (
               (obj or {}).get('code'),
               os.path.isfile(os.path.join(work_dir, u'改名 中文.bin')),
               os.path.isfile(os.path.join(work_dir, 'sub', u'改名 中文.bin'))))

    # ---- 23g. move (目标已存在 + overwrite) --------------------------------
    resp, obj, raw = call('POST', '/api/fs/move',
                          {'src_dir': work + '/sub', 'dst_dir': work,
                           'names': [u'改名 中文.bin'], 'overwrite': True}, token=token)
    ok = ((obj or {}).get('code') == 200 and
          os.path.isfile(os.path.join(work_dir, u'改名 中文.bin')) and
          not os.path.isfile(os.path.join(work_dir, 'sub', u'改名 中文.bin')))
    record('POST /api/fs/move (覆盖)', ok,
           'code=%s 源已移走=%s' % ((obj or {}).get('code'),
                                  not os.path.isfile(os.path.join(work_dir, 'sub', u'改名 中文.bin'))))

    # ---- 23h. remove -------------------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/remove',
                          {'dir': work, 'names': ['form.bin', 'sub'],
                           'follow_seed': False}, token=token)
    ok = ((obj or {}).get('code') == 200 and
          not os.path.exists(os.path.join(work_dir, 'form.bin')) and
          not os.path.exists(os.path.join(work_dir, 'sub')))
    record('POST /api/fs/remove', ok,
           'code=%s form.bin已删=%s sub已删=%s' % (
               (obj or {}).get('code'),
               not os.path.exists(os.path.join(work_dir, 'form.bin')),
               not os.path.exists(os.path.join(work_dir, 'sub'))))

    # ---- 23i. /compat-upload 桥接 (ES3 上传页用) ---------------------------
    ok = False
    detail = 'testdata/中文文件.txt 不存在'
    src_cn = os.path.join(ROOT, 'testdata', u'中文文件.txt')
    if os.path.isfile(src_cn):
        params = ('?p=' + quote((work + '/compat.txt').encode('utf-8'), safe='') + '&o=1')
        boundary, mp_path = build_multipart_file(src_cn)
        try:
            resp, raw_body = client.upload_stream(
                'POST', prefix + '/compat-upload' + params,
                {'Authorization': token,
                 'Content-Type': 'multipart/form-data; boundary=' + boundary},
                os.path.getsize(mp_path), FileFeeder(mp_path))
            text = raw_body.decode('utf-8', 'replace')
            disk = os.path.join(work_dir, 'compat.txt')
            same = os.path.isfile(disk) and sha256_file(disk) == sha256_file(src_cn)
            ok = (u'"code": 200' in text and same)
            detail = 'http=%d 响应含code200=%s 落盘一致=%s' % (
                resp.status, u'"code": 200' in text, same)
        finally:
            try:
                os.remove(mp_path)
            except Exception:
                pass
    record('/compat-upload 桥接 (ES3)', ok, detail)

    # ---- 23j. 写操作的越权/穿越 --------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/mkdir', {'path': '/../evil'}, token=token)
    ok = ((obj or {}).get('code') == 403)
    record('写操作路径穿越 -> 403', ok,
           'code=%s message=%r' % ((obj or {}).get('code'), (obj or {}).get('message')))

    # ---- 23k. 清理 ---------------------------------------------------------
    call('POST', '/api/fs/remove', {'dir': '/', 'names': ['_accept']}, token=token)
    ok = not os.path.exists(work_dir)
    record('清理 /_accept', ok, '目录已删=%s' % (not os.path.exists(work_dir)))

    # ---- 24. keep-alive 连续请求 -------------------------------------------
    conn = httplib.HTTPConnection(host, port, timeout=30)
    ok = True
    detail = ''
    try:
        for k in range(5):
            payload = json.dumps({'path': '/', 'page': 1, 'per_page': 0})
            if not isinstance(payload, bytes):
                payload = payload.encode('utf-8')
            conn.request('POST', prefix + '/api/fs/list', body=payload,
                         headers={'Content-Type': 'application/json',
                                  'Content-Length': str(len(payload))})
            resp = conn.getresponse()
            data = resp.read()
            objk = json.loads(data.decode('utf-8'))
            if resp.status != 200 or objk.get('code') != 200:
                ok = False
                detail = '第 %d 个请求 status=%d code=%s' % (k + 1, resp.status, objk.get('code'))
                break
            if resp.will_close:
                ok = False
                detail = '第 %d 个请求后服务端关闭了连接' % (k + 1)
                break
        if ok:
            detail = '5 个连续 POST 全部 200, 连接复用正常'
    except Exception as exc:
        ok = False
        detail = '异常: %r' % (exc,)
    finally:
        conn.close()
    record('keep-alive 连续 POST', ok, detail)

    # ---- 25. 搜索 /api/fs/search -------------------------------------------
    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': u'中文', 'scope': 0,
                           'page': 1, 'per_page': 50, 'password': ''}, token=token)
    data = (obj or {}).get('data') or {}
    found = data.get('content') or []
    ok = ((obj or {}).get('code') == 200 and len(found) >= 1 and
          found[0].get('name') == u'中文文件.txt' and
          found[0].get('parent') == u'/' and 'is_dir' in found[0])
    record('POST /api/fs/search (关键词)', ok,
           'code=%s total=%s 首条=%r parent=%r' % (
               (obj or {}).get('code'), data.get('total'),
               found[0].get('name') if found else None,
               found[0].get('parent') if found else None))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': u'目录', 'scope': 1,
                           'page': 1, 'per_page': 50}, token=token)
    dirs = ((obj or {}).get('data') or {}).get('content') or []
    ok = (len(dirs) >= 1 and
          len([it for it in dirs if it.get('is_dir') is True]) == len(dirs))
    record('search scope=1 只看文件夹', ok,
           '命中=%r 全是目录=%s' % ([it.get('name') for it in dirs], ok))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': 'txt', 'scope': 2,
                           'page': 1, 'per_page': 50}, token=token)
    files = ((obj or {}).get('data') or {}).get('content') or []
    ok = (len(files) >= 2 and
          len([it for it in files if it.get('is_dir') is False]) == len(files))
    record('search scope=2 只看文件', ok,
           '命中 %d 条，全是文件=%s' % (len(files), ok))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': 'readme', 'scope': 0,
                           'page': 1, 'per_page': 10}, token=token)
    hits = ((obj or {}).get('data') or {}).get('content') or []
    ok = (len(hits) == 1 and hits[0].get('name') == 'README-plain')
    record('search 大小写不敏感', ok, 'readme -> %r' % ([it.get('name') for it in hits],))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': 'txt', 'scope': 0,
                           'page': 1, 'per_page': 1}, token=token)
    data = (obj or {}).get('data') or {}
    page_items = data.get('content') or []
    ok = (len(page_items) == 1 and int(data.get('total') or 0) >= 2)
    record('search 分页 per_page=1', ok,
           '返回=%d total=%s' % (len(page_items), data.get('total')))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': 'zzz-no-such-name',
                           'scope': 0, 'page': 1, 'per_page': 10}, token=token)
    data = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and data.get('content') == [] and
          int(data.get('total') or 0) == 0)
    record('search 无结果 -> 空数组', ok,
           'code=%s total=%s content=%r' % ((obj or {}).get('code'),
                                            data.get('total'), data.get('content')))

    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/../..', 'keywords': 'x', 'scope': 0,
                           'page': 1, 'per_page': 10}, token=token)
    ok = ((obj or {}).get('code') == 403)
    record('search 路径穿越 -> 403', ok,
           'code=%s message=%r' % ((obj or {}).get('code'), (obj or {}).get('message')))

    # 深层目录必须在深度上限处停住并标记 partial
    deep = '/_deep'
    call('POST', '/api/fs/remove', {'dir': '/', 'names': ['_deep']}, token=token)
    call('POST', '/api/fs/mkdir', {'path': deep}, token=token)
    walk = deep
    for level in range(1, 15):
        walk = walk + '/' + str(level)
        call('POST', '/api/fs/mkdir', {'path': walk}, token=token)
    resp, obj, raw = call('POST', '/api/fs/search',
                          {'parent': '/', 'keywords': '14', 'scope': 1,
                           'page': 1, 'per_page': 50}, token=token)
    data = (obj or {}).get('data') or {}
    ok = (data.get('partial') is True and int(data.get('total') or 0) == 0 and
          data.get('hint'))
    record('search 深度上限 -> partial', ok,
           'partial=%s total=%s hint=%r' % (data.get('partial'), data.get('total'),
                                            (data.get('hint') or u'')[:40]))
    call('POST', '/api/fs/remove', {'dir': '/', 'names': ['_deep']}, token=token)

    # ---- 汇总 --------------------------------------------------------------
    passed = 0
    failed = 0
    for name, ok_flag, detail in RESULTS:
        if ok_flag:
            passed += 1
        else:
            failed += 1
    sys.stdout.write('-' * 72 + '\n')
    sys.stdout.write('PASS %d / FAIL %d\n' % (passed, failed))

    say('')
    say(u'返回样例 (fs/list 第一项):')
    if items:
        sample = dict(items[0])
        say(json.dumps(sample, ensure_ascii=False, indent=2))
    return 0 if failed == 0 else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
