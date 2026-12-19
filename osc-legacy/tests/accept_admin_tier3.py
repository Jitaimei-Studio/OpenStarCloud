# -*- coding: utf-8 -*-
"""第三批验收: 设置页 OpenList 数组形态 + hide 堵漏 (CPython 2.6 可跑, 只用标准库)。

覆盖两件事:
    1) /api/admin/setting/list 的 data 直接是 OpenList 数组
       [{key,value,type,group,index,flag}], 对象形态保留在
       GET /api/admin/setting/obj; save 同时接受数组 body 和对象 body,
       只读项 (version) 只在 ignored 里回报。
    2) hide 正则对 fs/get / fs/search / GET /d/ / GET /p/ 全部生效;
       fs/list 列一个"自己或祖先被隐藏"的目录时直接 404 (与 fs/get 同一套
       not found), 未隐藏目录仍只剔除命中条目; 判定基于完整虚拟路径
       (父目录被隐藏 => 子路径也被隐藏), 未命中 hide 的文件五个入口都正常。

用法 (在项目根目录):
    python tests\\accept_admin_tier3.py
    python tests\\accept_admin_tier3.py --keep
"""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time

try:
    import httplib
    from urllib import quote
except ImportError:  # py3
    import http.client as httplib
    from urllib.parse import quote

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SERVER_PY = os.path.join(ROOT, 'osc_server.py')
HOST = '127.0.0.1'

RESULTS = []


def to_text(value):
    if value is None:
        return u''
    if isinstance(value, unicode):
        return value
    try:
        return value.decode('utf-8')
    except Exception:
        return value.decode('utf-8', 'replace')


def say(text):
    text = to_text(text)
    enc = getattr(sys.stdout, 'encoding', None) or 'utf-8'
    try:
        data = text.encode(enc, 'replace')
    except Exception:
        data = text.encode('utf-8', 'replace')
    sys.stdout.write(data + '\n')
    sys.stdout.flush()


def record(name, ok, detail):
    RESULTS.append((name, bool(ok)))
    line = (u'PASS: ' if ok else u'FAIL: ') + to_text(name)
    if detail:
        text = to_text(detail)
        if len(text) > 400:
            text = text[:400] + u'...'
        line = line + u' | ' + text
    say(line)


def write_json(path, obj):
    data = json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=True)
    if isinstance(data, unicode):
        data = data.encode('utf-8')
    f = open(path, 'wb')
    try:
        f.write(data)
        f.write('\n')
    finally:
        f.close()


def read_json(path):
    f = open(path, 'rb')
    try:
        raw = f.read()
    finally:
        f.close()
    if raw[:3] == '\xef\xbb\xbf':
        raw = raw[3:]
    return json.loads(raw.decode('utf-8'))


def write_bytes(path, data):
    f = open(path, 'wb')
    try:
        f.write(data)
    finally:
        f.close()


def free_port():
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    try:
        sock.bind((HOST, 0))
        return sock.getsockname()[1]
    finally:
        sock.close()


class Client(object):
    def __init__(self, port, timeout=20):
        self.port = port
        self.timeout = timeout

    def request(self, method, path, body=None, token=None):
        conn = httplib.HTTPConnection(HOST, self.port, timeout=self.timeout)
        headers = {}
        if body is not None:
            if not isinstance(body, bytes):
                body = body.encode('utf-8')
            headers['Content-Type'] = 'application/json; charset=utf-8'
            headers['Content-Length'] = str(len(body))
        if token:
            headers['Authorization'] = token
        try:
            conn.request(method, path, body=body, headers=headers)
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
        return resp, obj


class ServerProc(object):
    def __init__(self, cfg_path, log_path):
        self.cfg_path = cfg_path
        self.log_path = log_path
        self.proc = None
        self.handle = None
        self.port = None

    def _wait_ready(self, port, proc):
        client = Client(port, timeout=2)
        deadline = time.time() + 25
        while time.time() < deadline:
            if proc.poll() is not None:
                return False
            try:
                resp, obj = client.json_api('GET', '/api/public/settings')
                if resp.status == 200 and (obj or {}).get('code') == 200:
                    return True
            except Exception:
                pass
            time.sleep(0.2)
        return False

    def start(self, tries=3):
        last_log = u''
        for attempt in range(tries):
            port = free_port()
            handle = open(self.log_path, 'ab')
            args = [sys.executable, SERVER_PY,
                    '--config', self.cfg_path,
                    '--port', str(port),
                    '--host', HOST,
                    '--no-log-file']
            proc = subprocess.Popen(args, stdout=handle,
                                    stderr=subprocess.STDOUT, cwd=ROOT)
            if self._wait_ready(port, proc):
                self.proc = proc
                self.handle = handle
                self.port = port
                return port
            last_log = self.read_log()
            try:
                proc.terminate()
                proc.wait()
            except Exception:
                pass
            handle.close()
        raise RuntimeError(u'服务启动失败, 日志:\n' + last_log)

    def stop(self):
        if self.proc is not None:
            try:
                self.proc.terminate()
                self.proc.wait()
            except Exception:
                pass
            self.proc = None
        if self.handle is not None:
            try:
                self.handle.close()
            except Exception:
                pass
            self.handle = None

    def read_log(self):
        try:
            f = open(self.log_path, 'rb')
            try:
                return f.read().decode('utf-8', 'replace')
            finally:
                f.close()
        except Exception:
            return u''


# ---------------------------------------------------------------------------
# 测试数据: 被 hide 命中的 / 不命中的 / 父目录被隐藏的 / _sub=false 的
# ---------------------------------------------------------------------------

def make_tree(base):
    root = os.path.join(base, 'storageroot')
    os.makedirs(root)
    write_bytes(os.path.join(root, u'visible.txt'), u'visible-ok\n'.encode('utf-8'))
    write_bytes(os.path.join(root, u'secret.txt'), u'secret\n'.encode('utf-8'))
    # 父目录名字命中 hide: 其下所有条目都该跟着不可见
    secret_dir = os.path.join(root, u'secretdir')
    os.makedirs(secret_dir)
    write_bytes(os.path.join(secret_dir, u'inside.txt'), u'inside\n'.encode('utf-8'))
    os.makedirs(os.path.join(secret_dir, u'sub'))
    write_bytes(os.path.join(secret_dir, u'sub', u'note.txt'), u'note\n'.encode('utf-8'))
    # /partial 目录本身不隐藏, 只有里面个别条目命中 hide: 列表仍该 200
    partial = os.path.join(root, u'partial')
    os.makedirs(partial)
    write_bytes(os.path.join(partial, u'secret.txt'), u'partial-secret\n'.encode('utf-8'))
    write_bytes(os.path.join(partial, u'keep.txt'), u'partial-keep\n'.encode('utf-8'))
    plain = os.path.join(root, u'plain')
    os.makedirs(plain)
    write_bytes(os.path.join(plain, u'keep.txt'), u'keep\n'.encode('utf-8'))
    # /parent 上一条元数据 hide ^secret (默认 h_sub=true): 只影响该路径及其子路径
    parent = os.path.join(root, u'parent')
    os.makedirs(parent)
    write_bytes(os.path.join(parent, u'keep.txt'), u'parent-keep\n'.encode('utf-8'))
    write_bytes(os.path.join(parent, u'secret-noted.txt'), u'noted\n'.encode('utf-8'))
    os.makedirs(os.path.join(parent, u'sub'))
    write_bytes(os.path.join(parent, u'sub', u'ok.txt'), u'ok\n'.encode('utf-8'))
    write_bytes(os.path.join(parent, u'sub', u'secret-inner.txt'), u'inner\n'.encode('utf-8'))
    # /nosub 上一条元数据 h_sub=false: 只作用它自己那一级
    nosub = os.path.join(root, u'nosub')
    os.makedirs(nosub)
    write_bytes(os.path.join(nosub, u'keep.txt'), u'nosub-keep\n'.encode('utf-8'))
    write_bytes(os.path.join(nosub, u'secret-nosub.txt'), u'nosub-secret\n'.encode('utf-8'))
    os.makedirs(os.path.join(nosub, u'deep'))
    write_bytes(os.path.join(nosub, u'deep', u'secret-deep.txt'), u'deep-secret\n'.encode('utf-8'))
    return root


# ---------------------------------------------------------------------------
# 通用请求小工具
# ---------------------------------------------------------------------------

def fs_list(call, vpath, token=None):
    resp, obj = call('POST', '/api/fs/list',
                     {'path': vpath, 'page': 1, 'per_page': 0}, token)
    return (obj or {}).get('data') or {}


def names_of(data):
    return [item.get('name') for item in (data.get('content') or [])]


def fs_list_raw(call, vpath, token=None):
    """fs/list 的原始结果 (http, code, message, data), 用来断言 404 和不泄露。"""
    resp, obj = call('POST', '/api/fs/list',
                     {'path': vpath, 'page': 1, 'per_page': 0}, token)
    return (resp.status, (obj or {}).get('code'), (obj or {}).get('message'),
            (obj or {}).get('data') or {})


def fs_search(call, parent, keywords, token=None):
    resp, obj = call('POST', '/api/fs/search',
                     {'parent': parent, 'keywords': keywords, 'scope': 0,
                      'page': 1, 'per_page': 200}, token)
    return (obj or {}).get('code'), ((obj or {}).get('data') or {})


def search_names(call, parent, keywords, token=None):
    code, data = fs_search(call, parent, keywords, token)
    return code, [item.get('name') for item in (data.get('content') or [])], data


def fs_get(call, vpath, token=None):
    resp, obj = call('POST', '/api/fs/get', {'path': vpath}, token)
    return ((obj or {}).get('code'), ((obj or {}).get('data') or {}),
            (obj or {}).get('message'))


def raw_path(prefix, vpath):
    return prefix + quote(vpath.encode('utf-8'), safe='/')


def five_entrances(call, client, vpath, parent, name, token=None):
    """跑五个入口, 返回一个 dict 描述各自看到什么 (便于一条记录里断言)。"""
    listed = names_of(fs_list(call, parent, token))
    scode, hits, sdata = search_names(call, parent, name, token)
    gcode, gdata, gmsg = fs_get(call, vpath, token)
    dresp, dbody = client.request('GET', raw_path('/d', vpath))
    presp, pbody = client.request('GET', raw_path('/p', vpath))
    return {
        'name': name,
        'listed': name in listed,
        'parent_names': listed,
        'search_hits': [hit for hit in hits if hit == name],
        'search_code': scode,
        'search_indexed': sdata.get('indexed'),
        'get_code': gcode,
        'get_message': gmsg,
        'get_data': gdata,
        'd_status': dresp.status,
        'd_body': dbody,
        'p_status': presp.status,
        'p_body': pbody,
    }


def hidden_detail(vpath, seen):
    return (u'%s list=%s search=%r get=%s d=%s p=%s msg=%r' % (
        vpath, seen['listed'], seen['search_hits'], seen['get_code'],
        seen['d_status'], seen['p_status'], to_text(seen['get_message'])))


def visible_detail(vpath, seen, body):
    return (u'%s list=%s search=%r get=%s d=%s p=%s 内容一致=%s/%s' % (
        vpath, seen['listed'], seen['search_hits'], seen['get_code'],
        seen['d_status'], seen['p_status'],
        seen['d_body'] == body, seen['p_body'] == body))


def hidden_five(seen):
    """五个入口全堵住 (fs/list 也在内)。"""
    return (seen['listed'] is False and seen['search_hits'] == [] and
            seen['get_code'] == 404 and seen['d_status'] == 404 and
            seen['p_status'] == 404)


def hidden_four(seen):
    """fs/list 之外的四入口全堵住 (父目录被藏但文件名本身不命中, 见调用点注释)。"""
    return (seen['search_hits'] == [] and seen['get_code'] == 404 and
            seen['d_status'] == 404 and seen['p_status'] == 404)


def visible_five(seen, body):
    return (seen['listed'] is True and seen['search_hits'] == [seen['name']] and
            seen['get_code'] == 200 and seen['d_status'] == 200 and
            seen['p_status'] == 200 and seen['d_body'] == body and
            seen['p_body'] == body)


def leaks_hint(message):
    text = to_text(message).lower()
    return (u'隐藏' in text or 'hide' in text or 'hidden' in text or
            u'secret' in text)


# ---------------------------------------------------------------------------
# 第一批: 设置页数组形态
# ---------------------------------------------------------------------------

SETTING_KEYS = ['site_title', 'announcement', 'favicon', 'site_header',
                'site_footer', 'allow_indexed', 'allow_mounted', 'version']


def item_map(items):
    return dict([(item.get('key'), item) for item in items])


def test_settings(call, token):
    resp, obj = call('GET', '/api/admin/setting/list', None, token)
    data = (obj or {}).get('data')
    ok = ((obj or {}).get('code') == 200 and isinstance(data, list) and len(data) > 0)
    record(u'setting/list 的 data 是数组 (OpenList 形态)', ok,
           u'code=%s data_type=%s len=%r' % ((obj or {}).get('code'),
                                             type(data).__name__,
                                             len(data) if isinstance(data, list) else data))

    bad = []
    if isinstance(data, list):
        for item in data:
            if not isinstance(item, dict):
                bad.append(repr(item))
                continue
            for field in ('key', 'value', 'type', 'group', 'flag'):
                if field not in item:
                    bad.append(u'%r 缺 %s' % (item.get('key'), field))
    record(u'数组里每项都有 key/value/type/group/flag', isinstance(data, list) and not bad,
           u'问题项=%r' % (bad[:6],) if bad else u'全部 %d 项字段齐全' % (
               len(data) if isinstance(data, list) else 0))

    got_keys = []
    flagged = None
    if isinstance(data, list):
        got_keys = [item.get('key') for item in data]
    missing = [key for key in SETTING_KEYS if key not in got_keys]
    ok = (not missing and isinstance(data, list))
    record(u'数组覆盖全部设置项 (含 version)', ok,
           u'缺=%r 实际=%r' % (missing, got_keys))

    ok = True
    detail = []
    if isinstance(data, list):
        items = item_map(data)
        version = items.get('version') or {}
        if version.get('flag') != 2:
            ok = False
        if version.get('type') != 'string':
            ok = False
        for key, want_type in (('site_title', 'string'), ('announcement', 'text'),
                               ('allow_indexed', 'bool'), ('allow_mounted', 'bool')):
            item = items.get(key) or {}
            if item.get('type') != want_type:
                ok = False
                detail.append(u'%s.type=%r' % (key, item.get('type')))
            if key not in ('version',) and item.get('flag') != 0:
                ok = False
                detail.append(u'%s.flag=%r' % (key, item.get('flag')))
        detail.append(u'version.flag=%r' % (version.get('flag'),))
    else:
        ok = False
        detail.append(u'data 不是数组')
    record(u'version 只读 flag=2, 其它项 flag=0, type 正确', ok, u' '.join(detail))

    # 布尔项在数组里是字符串 (OpenList 前端按字符串处理)
    ok = False
    detail = u''
    if isinstance(data, list):
        items = item_map(data)
        bool_item = items.get('allow_mounted') or {}
        ok = bool_item.get('value') in ('true', 'false')
        detail = u'allow_mounted.value=%r' % (bool_item.get('value'),)
    record(u'布尔项 value 是 "true"/"false" 字符串', ok, detail)

    # 用数组 body 保存 (自带前端回传的就是整个数组), 只读项 version 在 ignored 里
    payload = []
    for item in (data or []):
        one = dict(item)
        if one.get('key') == 'site_title':
            one['value'] = u'数组形态标题'
        if one.get('key') == 'announcement':
            one['value'] = u'数组形态公告'
        if one.get('key') == 'allow_indexed':
            one['value'] = 'false'
        if one.get('key') == 'version':
            one['value'] = u'v9.9.9-hacked'
        payload.append(one)
    resp, obj = call('POST', '/api/admin/setting/save', payload, token)
    out = (obj or {}).get('data') or {}
    ignored = out.get('ignored') or []
    ok = ((obj or {}).get('code') == 200 and ignored == ['version'] and
          out.get('site_title') == u'数组形态标题' and
          out.get('allow_indexed') is False and out.get('version') == u'v-test-1')
    record(u'setting/save 数组 body -> 200, version 只进 ignored', ok,
           u'code=%s ignored=%r title=%r allow_indexed=%r version=%r' % (
               (obj or {}).get('code'), ignored, out.get('site_title'),
               out.get('allow_indexed'), out.get('version')))

    # list 的数组里必须真的读到新值 (不是只有对象那份更新)
    resp, obj = call('GET', '/api/admin/setting/list', None, token)
    items = item_map((obj or {}).get('data') or [])
    title_item = items.get('site_title') or {}
    ann_item = items.get('announcement') or {}
    indexed_item = items.get('allow_indexed') or {}
    version_item = items.get('version') or {}
    ok = (title_item.get('value') == u'数组形态标题' and
          ann_item.get('value') == u'数组形态公告' and
          indexed_item.get('value') == 'false' and
          version_item.get('value') == u'v-test-1')
    record(u'save 后 list 数组读回新值', ok,
           u'title=%r announcement=%r allow_indexed=%r version=%r' % (
               title_item.get('value'), ann_item.get('value'),
               indexed_item.get('value'), version_item.get('value')))

    # 对象形态入口读到同样的值
    resp, obj = call('GET', '/api/admin/setting/obj', None, token)
    objdata = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and isinstance(objdata, dict) and
          objdata.get('site_title') == u'数组形态标题' and
          objdata.get('announcement') == u'数组形态公告' and
          objdata.get('allow_indexed') is False and
          objdata.get('version') == u'v-test-1' and
          isinstance(objdata.get('items'), list) and
          objdata.get('ignored') == [])
    record(u'对象形态入口 setting/obj 读到同样的值', ok,
           u'code=%s title=%r allow_indexed=%r version=%r items=%r' % (
               (obj or {}).get('code'), objdata.get('site_title'),
               objdata.get('allow_indexed'), objdata.get('version'),
               len(objdata.get('items') or [])))

    # 数组形态与对象形态逐项一致
    bad = []
    for key in SETTING_KEYS:
        item = items.get(key) or {}
        if key == 'version':
            if objdata.get('version') != item.get('value'):
                bad.append(u'version %r != %r' % (objdata.get('version'), item.get('value')))
            continue
        if item.get('type') == 'bool':
            want = (item.get('value') == 'true')
            if objdata.get(key) != want:
                bad.append(u'%s obj=%r array=%r' % (key, objdata.get(key), item.get('value')))
        else:
            if objdata.get(key) != item.get('value'):
                bad.append(u'%s obj=%r array=%r' % (key, objdata.get(key), item.get('value')))
    record(u'数组与对象两份形态逐项一致', not bad, u'不一致=%r' % (bad[:5],))

    # 对象 body 保存依然生效 (老调用方式)
    resp, obj = call('POST', '/api/admin/setting/save',
                     {'site_title': u'对象形态标题', 'allow_mounted': 'false'}, token)
    resp, obj2 = call('GET', '/api/admin/setting/list', None, token)
    items2 = item_map((obj2 or {}).get('data') or [])
    ok = (items2.get('site_title', {}).get('value') == u'对象形态标题' and
          items2.get('allow_mounted', {}).get('value') == 'false')
    record(u'对象 body 保存后 list 数组也更新', ok,
           u'title=%r allow_mounted=%r' % (
               items2.get('site_title', {}).get('value'),
               items2.get('allow_mounted', {}).get('value')))

    resp, obj = call('GET', '/api/admin/setting/obj', None, None)
    ok = (resp.status in (401, 403) and (obj or {}).get('code') in (401, 403))
    record(u'无 token /api/admin/setting/obj -> 401/403', ok,
           u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))


# ---------------------------------------------------------------------------
# 第二批: hide 真的堵住
# ---------------------------------------------------------------------------

def create_meta(call, token, body):
    resp, obj = call('POST', '/api/admin/meta/create', body, token)
    data = (obj or {}).get('data') or {}
    return (obj or {}).get('code'), data.get('id')


def test_hide(call, client, token):
    visible_body = u'visible-ok\n'.encode('utf-8')

    # 隐藏前: 一切正常 (基准)
    seen = five_entrances(call, client, u'/visible.txt', u'/', u'visible.txt', token)
    ok = (seen['listed'] and seen['get_code'] == 200 and
          seen['d_status'] == 200 and seen['p_status'] == 200)
    record(u'隐藏前 visible.txt 五入口正常', ok, visible_detail(u'/visible.txt', seen, visible_body))

    # 根路径元数据: 名字以 secret 开头的全部隐藏
    code, root_id = create_meta(call, token, {'path': '/', 'hide': '^secret'})
    ok = (code == 200 and isinstance(root_id, int) and root_id > 0)
    record(u'建立 hide 元数据 path=/ hide=^secret', ok,
           u'code=%s id=%r' % (code, root_id))

    # 1) 直接命中 hide 的文件: fs/list
    root_names = names_of(fs_list(call, u'/', token))
    ok = (u'secret.txt' not in root_names and u'secretdir' not in root_names and
          u'visible.txt' in root_names and u'plain' in root_names)
    record(u'fs/list 不含被隐藏条目 (原有行为不变)', ok, u'names=%r' % (root_names,))

    # 2) 直接命中 hide 的文件: 五入口
    seen = five_entrances(call, client, u'/secret.txt', u'/', u'secret.txt', token)
    record(u'fs/get 隐藏文件 -> 404 且 message 不泄露',
           seen['get_code'] == 404 and not leaks_hint(seen['get_message']),
           hidden_detail(u'/secret.txt', seen))
    record(u'fs/search 搜不到隐藏文件',
           seen['search_code'] == 200 and seen['search_hits'] == [],
           hidden_detail(u'/secret.txt', seen))
    record(u'GET /d/ 隐藏文件 -> 404', seen['d_status'] == 404,
           u'http=%d body=%r' % (seen['d_status'], seen['d_body'][:60]))
    record(u'GET /p/ 隐藏文件 -> 404', seen['p_status'] == 404,
           u'http=%d body=%r' % (seen['p_status'], seen['p_body'][:60]))

    # 3) 父目录被隐藏 => 子路径也隐藏 (判定基于完整虚拟路径, 不是只看最后一段)
    #    注意 fs/list 按约定保持原行为 (只过滤"列出目录时命中的名字"), 所以
    #    名字本身不命中 hide 的 inside.txt 仍会出现在 /secretdir 的列表里;
    #    但 fs/search / fs/get / /d/ / /p/ 都必须堵住。名字命中的情况见下面
    #    /parent/sub/secret-inner.txt, 那里五个入口全部不可见。
    seen = five_entrances(call, client, u'/secretdir/inside.txt', u'/secretdir',
                          u'inside.txt', token)
    record(u'父目录被隐藏 => 子文件 search/get//d//p 全不可见',
           hidden_four(seen), hidden_detail(u'/secretdir/inside.txt', seen))

    seen = five_entrances(call, client, u'/secretdir/sub/note.txt', u'/secretdir/sub',
                          u'note.txt', token)
    record(u'更深一层子路径同样不可见', hidden_four(seen),
           hidden_detail(u'/secretdir/sub/note.txt', seen))

    gcode, gdata, gmsg = fs_get(call, u'/secretdir', token)
    dresp, dbody = client.request('GET', raw_path('/d', u'/secretdir'))
    ok = (gcode == 404 and not leaks_hint(gmsg) and dresp.status == 404)
    record(u'被隐藏的目录本身 fs/get|/d/ -> 404', ok,
           u'get=%s d=%d msg=%r' % (gcode, dresp.status, to_text(gmsg)))

    # 3b) 列隐藏目录本身: 必须 404 (不能把里面的文件名漏出去), 且不泄露原因
    http, code, msg, data = fs_list_raw(call, u'/secretdir', token)
    names = names_of(data)
    ok = (code == 404 and msg == u'object not found' and not leaks_hint(msg) and
          names == [])
    record(u'隐藏目录 fs/list -> 404 且 message 不泄露', ok,
           u'http=%d code=%s message=%r names=%r' % (http, code, to_text(msg), names))

    http, code, msg, data = fs_list_raw(call, u'/secretdir/sub', token)
    names = names_of(data)
    ok = (code == 404 and msg == u'object not found' and not leaks_hint(msg) and
          names == [])
    record(u'隐藏目录内的下一级 fs/list -> 404', ok,
           u'http=%d code=%s message=%r names=%r' % (http, code, to_text(msg), names))

    # 3c) 根路径不能被 hide 牵连成 404 (只是列表被过滤)
    http, code, msg, data = fs_list_raw(call, u'/', token)
    names = names_of(data)
    ok = (code == 200 and u'secretdir' not in names and
          u'visible.txt' in names and u'plain' in names)
    record(u'存在 hide 规则时根路径 / 仍 200 (只过滤条目不 404)', ok,
           u'http=%d code=%s names=%r' % (http, code, names))

    # 4) 未命中 hide 的文件: 五入口都正常
    seen = five_entrances(call, client, u'/visible.txt', u'/', u'visible.txt', token)
    record(u'未命中 hide 的文件五入口正常', visible_five(seen, visible_body),
           visible_detail(u'/visible.txt', seen, visible_body))

    seen = five_entrances(call, client, u'/plain/keep.txt', u'/plain', u'keep.txt', token)
    ok = (seen['listed'] and seen['search_hits'] == [u'keep.txt'] and
          seen['get_code'] == 200 and seen['d_status'] == 200 and
          seen['p_status'] == 200 and seen['d_body'] == b'keep\n')
    record(u'子目录里的普通文件不受影响', ok, visible_detail(u'/plain/keep.txt', seen, b'keep\n'))

    # 5) 子路径继承: 父路径元数据隐藏 secret, 子目录里的 secret.txt 也看不见
    code, parent_id = create_meta(call, token, {'path': '/parent', 'hide': '^secret'})
    ok = (code == 200 and isinstance(parent_id, int) and parent_id > 0)
    record(u'建立子路径元数据 path=/parent hide=^secret', ok,
           u'code=%s id=%r' % (code, parent_id))

    seen = five_entrances(call, client, u'/parent/secret-noted.txt', u'/parent',
                          u'secret-noted.txt', token)
    record(u'父路径元数据: 该目录里的隐藏文件五入口全不可见',
           hidden_five(seen),
           hidden_detail(u'/parent/secret-noted.txt', seen))

    seen = five_entrances(call, client, u'/parent/sub/secret-inner.txt', u'/parent/sub',
                          u'secret-inner.txt', token)
    record(u'父路径元数据: 子目录里的 secret.txt 五入口全不可见',
           hidden_five(seen),
           hidden_detail(u'/parent/sub/secret-inner.txt', seen))

    seen = five_entrances(call, client, u'/parent/sub/ok.txt', u'/parent/sub', u'ok.txt', token)
    ok = (seen['listed'] and seen['search_hits'] == [u'ok.txt'] and
          seen['get_code'] == 200 and seen['d_status'] == 200 and
          seen['p_status'] == 200 and seen['d_body'] == b'ok\n')
    record(u'父路径元数据不影响未命中的兄弟文件', ok,
           visible_detail(u'/parent/sub/ok.txt', seen, b'ok\n'))

    sub_names = names_of(fs_list(call, u'/parent/sub', token))
    ok = (u'secret-inner.txt' not in sub_names and u'ok.txt' in sub_names)
    record(u'父路径元数据: 子目录 fs/list 同样过滤', ok, u'names=%r' % (sub_names,))

    # 5b) 父目录本身没被隐藏, 只是里面个别条目命中 hide: 列表仍 200, 只剔除命中项
    code, partial_id = create_meta(call, token,
                                   {'path': '/partial', 'hide': '^secret\\.txt$'})
    ok = (code == 200 and isinstance(partial_id, int) and partial_id > 0)
    record(u'建立只隐藏单个文件的元数据 path=/partial', ok,
           u'code=%s id=%r' % (code, partial_id))

    http, lcode, msg, data = fs_list_raw(call, u'/partial', token)
    names = names_of(data)
    ok = (lcode == 200 and u'secret.txt' not in names and u'keep.txt' in names)
    record(u'父目录未隐藏: fs/list 200 且只剔除 secret.txt', ok,
           u'http=%d code=%s names=%r' % (http, lcode, names))

    # 6) _sub=false: 只作用它自己那一级, 与 fs/list 的语义保持一致
    code, nosub_id = create_meta(call, token, {'path': '/nosub', 'hide': '^secret',
                                              'h_sub': False})
    ok = (code == 200 and isinstance(nosub_id, int) and nosub_id > 0)
    record(u'建立 _sub=false 元数据 path=/nosub', ok, u'code=%s id=%r' % (code, nosub_id))

    seen = five_entrances(call, client, u'/nosub/secret-nosub.txt', u'/nosub',
                          u'secret-nosub.txt', token)
    record(u'_sub=false: 本级命中的文件仍被隐藏', hidden_five(seen),
           hidden_detail(u'/nosub/secret-nosub.txt', seen))

    seen = five_entrances(call, client, u'/nosub/deep/secret-deep.txt', u'/nosub/deep',
                          u'secret-deep.txt', token)
    deep_names = names_of(fs_list(call, u'/nosub/deep', token))
    ok = (seen['listed'] and seen['get_code'] == 200 and seen['d_status'] == 200 and
          seen['p_status'] == 200 and seen['search_hits'] == [u'secret-deep.txt'] and
          seen['d_body'] == b'deep-secret\n' and u'secret-deep.txt' in deep_names)
    record(u'_sub=false: 子目录不被牵连 (和 fs/list 一致)', ok,
           visible_detail(u'/nosub/deep/secret-deep.txt', seen, b'deep-secret\n'))

    # 6b) _sub=false 对 fs/list 的边界: 本级 200 + 只过滤本级, 子目录 200 不受牵连
    http, lcode, msg, data = fs_list_raw(call, u'/nosub', token)
    names = names_of(data)
    ok = (lcode == 200 and u'secret-nosub.txt' not in names and u'keep.txt' in names)
    record(u'_sub=false: 本级 list 200 且只过滤本级命中项', ok,
           u'http=%d code=%s names=%r' % (http, lcode, names))

    http, lcode, msg, data = fs_list_raw(call, u'/nosub/deep', token)
    names = names_of(data)
    ok = (lcode == 200 and u'secret-deep.txt' in names)
    record(u'_sub=false: 子目录 list 仍 200, 不被本级规则牵连', ok,
           u'http=%d code=%s names=%r' % (http, lcode, names))

    # 7) 索引搜索路径也必须过滤
    resp, obj = call('POST', '/api/admin/index/build',
                     {'paths': ['/'], 'max_depth': -1}, token)
    started = (obj or {}).get('data') or {}
    deadline = time.time() + 40
    final = {}
    while time.time() < deadline:
        resp, obj2 = call('GET', '/api/admin/index/progress', None, token)
        final = (obj2 or {}).get('data') or {}
        if final.get('state') in ('done', 'error', 'idle'):
            break
        time.sleep(0.05)
    ok = (started.get('state') == 'running' and final.get('state') == 'done')
    record(u'建立索引以便测索引版搜索', ok,
           u'build=%r final.state=%r total=%r' % (started.get('state'),
                                                  final.get('state'),
                                                  final.get('total')))

    code, hits, sdata = search_names(call, u'/', u'secret', token)
    # secret-deep.txt 属于 _sub=false 的子目录, 本来就该可见; 其余 secret* 必须没有
    leaked = [hit for hit in hits if hit in (u'secret.txt', u'secretdir',
                                             u'secret-noted.txt',
                                             u'secret-inner.txt',
                                             u'secret-nosub.txt')]
    ok = (code == 200 and sdata.get('indexed') is True and leaked == [] and
          u'secret-deep.txt' in hits)
    record(u'索引版 fs/search 同样搜不到隐藏文件', ok,
           u'indexed=%r hits=%r total=%r 泄露=%r' % (sdata.get('indexed'), hits,
                                                     sdata.get('total'), leaked))

    code, hits, sdata = search_names(call, u'/', u'visible', token)
    ok = (code == 200 and sdata.get('indexed') is True and u'visible.txt' in hits)
    record(u'索引版 fs/search 仍能搜到未隐藏文件', ok,
           u'indexed=%r hits=%r' % (sdata.get('indexed'), hits))

    seen = five_entrances(call, client, u'/secret.txt', u'/', u'secret.txt', token)
    ok = (seen['get_code'] == 404 and seen['d_status'] == 404 and
          seen['p_status'] == 404 and seen['search_hits'] == [] and
          not leaks_hint(seen['get_message']))
    record(u'有索引时五个入口的封堵不依赖索引', ok, hidden_detail(u'/secret.txt', seen))

    call('POST', '/api/admin/index/clear', None, token)

    # 8) 删除元数据后恢复
    resp, obj = call('POST', '/api/admin/meta/delete?id=%d' % root_id, None, token)
    gcode, gdata, gmsg = fs_get(call, u'/secret.txt', token)
    dresp, dbody = client.request('GET', raw_path('/d', u'/secret.txt'))
    ok = ((obj or {}).get('code') == 200 and gcode == 200 and dresp.status == 200 and
          dbody == u'secret\n'.encode('utf-8'))
    record(u'删除 hide 元数据后文件恢复可见', ok,
           u'delete=%s get=%s d=%d body=%r' % ((obj or {}).get('code'), gcode,
                                               dresp.status, dbody[:20]))

    # 9) 索引清空后仍能正常搜索 (退回现场遍历)
    code, hits, sdata = search_names(call, u'/', u'keep', token)
    ok = (code == 200 and u'keep.txt' in hits)
    record(u'索引清空后 search 退回遍历仍正常', ok,
           u'indexed=%r hits=%r' % (sdata.get('indexed'), hits))


def main(argv):
    keep = '--keep' in argv
    base = tempfile.mkdtemp(prefix='osctier3_')
    root = make_tree(base)

    cfg_path = os.path.join(base, 'config.json')
    write_json(cfg_path, {
        'admin_user': 'admin',
        'admin_password': 'admin',
        'host': HOST,
        'port': 9178,
        'roots': [root],
        'web_dir': os.path.join(ROOT, 'web'),
        'log_file': '',
        'token_ttl_seconds': 3600,
        'version': 'v-test-1',
        'site_title': 'OSC 测试站',
        'index_throttle_ms': 0,
    })

    say(u'临时目录: ' + base)
    say('-' * 72)
    server = ServerProc(cfg_path, os.path.join(base, 'server.log'))
    try:
        try:
            port = server.start()
            client = Client(port)
            record(u'启动真实服务进程', True, u'port=%d' % port)
        except Exception as exc:
            record(u'启动真实服务进程', False, repr(exc))
            return 1

        def call(method, path, payload=None, token=None):
            return client.json_api(method, path, payload, token)

        resp, obj = call('POST', '/api/auth/login',
                         {'username': 'admin', 'password': 'admin'})
        token = ((obj or {}).get('data') or {}).get('token') or u''
        record(u'登录拿 token',
               (obj or {}).get('code') == 200 and token != u'',
               u'code=%s token_len=%d' % ((obj or {}).get('code'), len(token)))

        say('')
        say(u'== 第一批: 设置页数组形态 /api/admin/setting/* ==')
        test_settings(call, token)

        say('')
        say(u'== 第二批: hide 堵住 fs/get|fs/search|/d/|/p/ ==')
        test_hide(call, client, token)

    except Exception:
        import traceback
        record(u'脚本未预期异常', False, traceback.format_exc())
    finally:
        server.stop()
        log = server.read_log()
        say('-' * 72)
        say(u'服务日志末尾 5 行:')
        for line in log.splitlines()[-5:]:
            say(u'  ' + line)
        if keep:
            say(u'保留临时目录: ' + base)
        else:
            shutil.rmtree(base, True)

    passed = 0
    failed = 0
    for name, ok_flag in RESULTS:
        if ok_flag:
            passed += 1
        else:
            failed += 1
    say('-' * 72)
    sys.stdout.write('PASS %d / FAIL %d\n' % (passed, failed))
    return 0 if failed == 0 else 1


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
