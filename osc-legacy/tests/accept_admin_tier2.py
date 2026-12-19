# -*- coding: utf-8 -*-
"""第二批 admin 接口验收 (CPython 2.6 可跑, 只用标准库)。

覆盖三批接口:
    第一批  /api/admin/setting/{list,save,default}
    第二批  /api/admin/meta/{list,create,update,delete} + hide/readme/header 生效
    第三批  /api/admin/index/* 与 /api/admin/scan/* (后台线程索引)

用法 (在项目根目录):
    python tests\\accept_admin_tier2.py
    python tests\\accept_admin_tier2.py --keep
"""

import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time

try:
    import httplib
except ImportError:
    import http.client as httplib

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


def make_tree(base):
    """测试用存取根目录: 普通文件 + 隐藏规则目标 + 元数据子目录。"""
    root = os.path.join(base, 'storageroot')
    os.makedirs(root)
    write_bytes(os.path.join(root, u'visible.txt'), 'visible\n')
    write_bytes(os.path.join(root, u'secret-file.txt'), 'secret\n')
    os.makedirs(os.path.join(root, u'_meta'))
    write_bytes(os.path.join(root, u'_meta', u'inner.txt'), 'inner\n')
    os.makedirs(os.path.join(root, u'_meta', u'sub'))
    write_bytes(os.path.join(root, u'_meta', u'sub', u'hidden-note.txt'), 'hidden\n')
    write_bytes(os.path.join(root, u'_meta', u'sub', u'deep.txt'), 'deep\n')
    os.makedirs(os.path.join(root, u'_plain'))
    write_bytes(os.path.join(root, u'_plain', u'note.txt'), 'note\n')
    # 索引/扫描用: 20 个小目录, 配合 index_throttle_ms 让后台任务有可观测的时长
    for i in range(20):
        d = os.path.join(root, u'_bulk', u'dir%02d' % i)
        os.makedirs(d)
        for j in range(3):
            write_bytes(os.path.join(d, u'f%02d_%d.txt' % (i, j)), 'x\n')
    return root


# ---------------------------------------------------------------------------
# 第一批: 站点设置
# ---------------------------------------------------------------------------

def setting_items(items):
    """OpenList 数组形态 -> {key: item} (自带前端就是按数组遍历的)。"""
    return dict([(item.get('key'), item) for item in (items or [])
                 if isinstance(item, dict)])


def setting_obj(call, token):
    """对象形态入口 GET /api/admin/setting/obj 的 (code, data)。"""
    resp, obj = call('GET', '/api/admin/setting/obj', None, token)
    return (obj or {}).get('code'), ((obj or {}).get('data') or {})


def obj_map_of(items):
    """数组形态折算成和对象形态可比的 {key: 原生值} (布尔项按 "true"/"false")。"""
    result = {}
    for key, item in setting_items(items).items():
        value = item.get('value')
        if item.get('type') == 'bool':
            result[key] = (value == 'true')
        else:
            result[key] = value
    return result


def test_settings(client, token, cfg_path, call):
    resp, obj = call('GET', '/api/admin/setting/list', None, token)
    data = (obj or {}).get('data')
    want = ['site_title', 'announcement', 'site_header', 'site_footer', 'favicon',
            'allow_indexed', 'allow_mounted', 'version']
    arr = setting_items(data) if isinstance(data, list) else {}
    missing = [k for k in want if k not in arr]
    bad = []
    for key, item in arr.items():
        for field in ('key', 'value', 'type', 'group', 'flag'):
            if field not in item:
                bad.append(u'%s 缺 %s' % (key, field))
    ok = ((obj or {}).get('code') == 200 and isinstance(data, list) and
          not missing and not bad)
    record(u'setting/list 返回对象且字段齐全', ok,
           u'code=%s data_type=%s 缺字段=%r 字段不全=%r keys=%r' % (
               (obj or {}).get('code'), type(data).__name__, missing, bad[:3],
               sorted(arr.keys())))

    code, objdata = setting_obj(call, token)
    ok = (code == 200 and
          isinstance(objdata.get('allow_indexed'), bool) and
          isinstance(objdata.get('allow_mounted'), bool) and
          isinstance(objdata.get('site_title'), basestring) and
          isinstance(objdata.get('announcement'), basestring) and
          isinstance(objdata.get('favicon'), basestring) and
          isinstance(objdata.get('site_header'), basestring) and
          isinstance(objdata.get('site_footer'), basestring) and
          isinstance(objdata.get('version'), basestring) and objdata.get('version') != '' and
          objdata.get('version') == u'v-test-1' and
          arr.get('allow_indexed', {}).get('value') in ('true', 'false') and
          arr.get('allow_mounted', {}).get('value') in ('true', 'false') and
          arr.get('allow_indexed', {}).get('type') == 'bool' and
          arr.get('site_title', {}).get('type') == 'string' and
          arr.get('announcement', {}).get('type') == 'text')
    record(u'setting/list 字段类型正确 (bool 就是 bool)', ok,
           u'obj.allow_indexed=%r(%s) obj.allow_mounted=%r(%s) version=%r array.allow_indexed=%r type=%r' % (
               objdata.get('allow_indexed'), type(objdata.get('allow_indexed')).__name__,
               objdata.get('allow_mounted'), type(objdata.get('allow_mounted')).__name__,
               objdata.get('version'), arr.get('allow_indexed', {}).get('value'),
               arr.get('allow_indexed', {}).get('type')))

    resp, obj = call('GET', '/api/public/settings', None, None)
    pub = (obj or {}).get('data') or {}
    ok = (isinstance(pub.get('allow_indexed'), bool) and
          pub.get('allow_indexed') == objdata.get('allow_indexed') and
          isinstance(pub.get('allow_mounted'), bool) and
          pub.get('allow_mounted') == objdata.get('allow_mounted') and
          pub.get('allow_indexed') == (arr.get('allow_indexed', {}).get('value') == 'true'))
    record(u'public/settings 与 setting/list 的布尔类型一致', ok,
           u'public.allow_indexed=%r(%s) obj.allow_indexed=%r array.allow_indexed=%r(%s)' % (
               pub.get('allow_indexed'), type(pub.get('allow_indexed')).__name__,
               objdata.get('allow_indexed'),
               arr.get('allow_indexed', {}).get('value'),
               type(arr.get('allow_indexed', {}).get('value')).__name__))

    # 局部保存: favicon 不动, allow_indexed 用字符串 "false" (前端表单就是这样传的)
    resp, obj = call('POST', '/api/admin/setting/save', {
        'site_title': u'改造后的站点',
        'announcement': u'## 公告\n维护中',
        'allow_indexed': 'false',
    }, token)
    saved = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and
          saved.get('site_title') == u'改造后的站点' and
          saved.get('announcement') == u'## 公告\n维护中' and
          saved.get('allow_indexed') is False and
          saved.get('favicon') == u'')
    record(u'setting/save 只更新传了的字段', ok,
           u'code=%s title=%r announcement=%r allow_indexed=%r favicon=%r' % (
               (obj or {}).get('code'), saved.get('site_title'),
               saved.get('announcement'), saved.get('allow_indexed'),
               saved.get('favicon')))

    resp, obj = call('GET', '/api/admin/setting/list', None, token)
    again = obj_map_of((obj or {}).get('data') or [])
    code, again_obj = setting_obj(call, token)
    ok = (again.get('site_title') == u'改造后的站点' and
          again.get('announcement') == u'## 公告\n维护中' and
          again.get('allow_indexed') is False and
          again_obj.get('site_title') == again.get('site_title') and
          again_obj.get('allow_indexed') is again.get('allow_indexed'))
    record(u'setting/save 后 list 能读回', ok,
           u'array.title=%r array.announcement=%r array.allow_indexed=%r obj.title=%r obj.allow_indexed=%r' % (
               again.get('site_title'), again.get('announcement'),
               again.get('allow_indexed'), again_obj.get('site_title'),
               again_obj.get('allow_indexed')))

    disk = read_json(cfg_path)
    ok = (disk.get('site_title') == u'改造后的站点' and
          disk.get('allow_indexed') is False and
          disk.get('announcement') == u'## 公告\n维护中')
    record(u'setting/save 真的写进 config.json', ok,
           u'config.site_title=%r config.allow_indexed=%r' % (
               disk.get('site_title'), disk.get('allow_indexed')))

    resp, obj = call('GET', '/api/public/settings', None, None)
    pub = (obj or {}).get('data') or {}
    ok = (pub.get('site_title') == u'改造后的站点' and
          pub.get('allow_indexed') is False)
    record(u'public/settings 立即反映保存结果', ok,
           u'title=%r allow_indexed=%r' % (pub.get('site_title'),
                                           pub.get('allow_indexed')))

    # version 只读: 传了也不写, 并且在 ignored 里明确告知
    resp, obj = call('POST', '/api/admin/setting/save',
                     {'version': u'v9.9.9-hacked', 'site_title': u'还是我'}, token)
    out = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and
          out.get('version') == u'v-test-1' and
          u'version' in (out.get('ignored') or []) and
          out.get('site_title') == u'还是我')
    record(u'version 只读, 写了也不生效', ok,
           u'code=%s version=%r ignored=%r' % ((obj or {}).get('code'),
                                               out.get('version'),
                                               out.get('ignored')))
    disk = read_json(cfg_path)
    ok = disk.get('version') == u'v-test-1'
    record(u'version 没被写进 config.json', ok, u'config.version=%r' % (disk.get('version'),))

    # OpenList 式数组 body 也能保存 (自带前端回传的就是整个 settings 数组)
    resp, obj = call('POST', '/api/admin/setting/save', [
        {'key': 'site_title', 'value': u'数组形态', 'type': 'string'},
        {'key': 'allow_mounted', 'value': 'false', 'type': 'bool'},
        {'key': 'version', 'value': u'v0.0.0', 'type': 'string'},
    ], token)
    out = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and out.get('site_title') == u'数组形态' and
          out.get('allow_mounted') is False and out.get('version') == u'v-test-1')
    record(u'setting/save 接受 OpenList 式数组 body', ok,
           u'code=%s title=%r allow_mounted=%r version=%r' % (
               (obj or {}).get('code'), out.get('site_title'),
               out.get('allow_mounted'), out.get('version')))

    # 恢复默认
    resp, obj = call('POST', '/api/admin/setting/default', None, token)
    out = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and
          out.get('site_title') == u'OpenStarCloud' and
          out.get('announcement') == u'' and
          out.get('allow_indexed') is True and
          out.get('allow_mounted') is True and
          out.get('version') == u'v-test-1')
    record(u'setting/default 复原内置默认值', ok,
           u'code=%s title=%r announcement=%r allow_indexed=%r allow_mounted=%r' % (
               (obj or {}).get('code'), out.get('site_title'),
               out.get('announcement'), out.get('allow_indexed'),
               out.get('allow_mounted')))
    disk = read_json(cfg_path)
    ok = (disk.get('site_title') == u'OpenStarCloud' and
          disk.get('allow_indexed') is True)
    record(u'setting/default 写回 config.json', ok,
           u'config.site_title=%r config.allow_indexed=%r' % (
               disk.get('site_title'), disk.get('allow_indexed')))

    # 分组恢复: 只动第 2 组 (allow_indexed / allow_mounted)
    call('POST', '/api/admin/setting/save',
         {'site_title': u'分组测试', 'allow_indexed': False}, token)
    resp, obj = call('POST', '/api/admin/setting/default?group=2', None, token)
    out = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and out.get('site_title') == u'分组测试' and
          out.get('allow_indexed') is True)
    record(u'setting/default?group=2 只恢复该分组', ok,
           u'code=%s title=%r allow_indexed=%r' % (
               (obj or {}).get('code'), out.get('site_title'),
               out.get('allow_indexed')))

    for path in ('/api/admin/setting/list', '/api/admin/setting/save',
                 '/api/admin/setting/default'):
        method = 'GET' if path.endswith('list') else 'POST'
        resp, obj = call(method, path, None, None)
        ok = (resp.status in (401, 403) and
              (obj or {}).get('code') in (401, 403))
        record(u'无 token ' + path + ' -> 401/403', ok,
               u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))

# ---------------------------------------------------------------------------
# 第二批: 元数据 + 生效逻辑
# ---------------------------------------------------------------------------

def fs_list(call, vpath, token=None):
    resp, obj = call('POST', '/api/fs/list',
                     {'path': vpath, 'page': 1, 'per_page': 0}, token)
    return (obj or {}).get('data') or {}


def names_of(data):
    return [item.get('name') for item in (data.get('content') or [])]


def meta_list(call, token):
    resp, obj = call('GET', '/api/admin/meta/list', None, token)
    data = (obj or {}).get('data') or {}
    return (obj or {}).get('code'), data


def test_metas(client, token, cfg_path, call):
    code, data = meta_list(call, token)
    ok = (code == 200 and data.get('content') == [] and data.get('total') == 0)
    record(u'meta/list 初始为空数组', ok,
           u'code=%s content=%r total=%r' % (code, data.get('content'),
                                             data.get('total')))

    resp, obj = call('POST', '/api/admin/meta/create', {
        'path': '/_meta/',
        'password': 'pw',
        'hide': '^hidden',
        'readme': u'父级 README',
        'header': u'<b>父级页头</b>',
        'read_users': [1],
        'write_users': [1, 2],
    }, token)
    created = (obj or {}).get('data') or {}
    meta_id = created.get('id')
    ok = ((obj or {}).get('code') == 200 and isinstance(meta_id, int) and
          meta_id > 0 and created.get('path') == u'/_meta' and
          created.get('hide') == u'^hidden' and created.get('h_sub') is True and
          created.get('readme') == u'父级 README' and
          created.get('header') == u'<b>父级页头</b>' and
          created.get('readme_sub') is True and
          created.get('password') == 'pw' and
          created.get('read_users') == [1] and
          created.get('write_users') == [1, 2])
    record(u'meta/create 字段完整, _sub 默认 true', ok,
           u'code=%s meta=%r' % ((obj or {}).get('code'), created))

    code, data = meta_list(call, token)
    items = data.get('content') or []
    ok = (code == 200 and data.get('total') == 1 and len(items) == 1 and
          items[0].get('path') == u'/_meta')
    record(u'meta/create 后 meta/list 能读到', ok,
           u'code=%s total=%r paths=%r' % (code, data.get('total'),
                                           [it.get('path') for it in items]))

    disk = read_json(cfg_path)
    ok = (isinstance(disk.get('metas'), list) and len(disk.get('metas')) == 1 and
          disk['metas'][0].get('path') == u'/_meta')
    record(u'meta 持久化到 config.json 的 metas 数组', ok,
           u'config.metas=%r' % (disk.get('metas'),))

    # 子路径继承父元数据: readme/header 出现, hide 正则把 hidden-* 过滤掉
    sub = fs_list(call, '/_meta/sub')
    ok = (sub.get('readme') == u'父级 README' and
          sub.get('header') == u'<b>父级页头</b>' and
          u'hidden-note.txt' not in names_of(sub) and
          u'deep.txt' in names_of(sub))
    record(u'子路径继承父元数据: readme/header + hide 过滤', ok,
           u'readme=%r header=%r names=%r' % (sub.get('readme'),
                                              sub.get('header'),
                                              names_of(sub)))

    parent = fs_list(call, '/_meta')
    ok = (parent.get('readme') == u'父级 README' and
          u'inner.txt' in names_of(parent))
    record(u'父路径自身命中元数据 (readme 覆盖)', ok,
           u'readme=%r names=%r' % (parent.get('readme'), names_of(parent)))

    root = fs_list(call, '/')
    ok = (root.get('readme') == u'' and u'secret-file.txt' in names_of(root) and
          u'_meta' in names_of(root))
    record(u'不相关路径不受元数据影响', ok,
           u'readme=%r names=%r' % (root.get('readme'), names_of(root)))

    # 更具体的路径优先
    resp, obj = call('POST', '/api/admin/meta/create', {
        'path': '/_meta/sub',
        'readme': u'子目录 README',
    }, token)
    sub_id = ((obj or {}).get('data') or {}).get('id')
    sub_list = fs_list(call, '/_meta/sub')
    parent_list = fs_list(call, '/_meta')
    ok = ((obj or {}).get('code') == 200 and
          sub_list.get('readme') == u'子目录 README' and
          parent_list.get('readme') == u'父级 README')
    record(u'最近前缀匹配: 更具体的路径优先', ok,
           u'sub.readme=%r parent.readme=%r' % (sub_list.get('readme'),
                                                parent_list.get('readme')))

    # 根路径元数据的 hide 作用于根列表
    resp, obj = call('POST', '/api/admin/meta/create', {
        'path': '/',
        'hide': '^(secret|_plain)',
    }, token)
    root_id = ((obj or {}).get('data') or {}).get('id')
    root = fs_list(call, '/')
    names = names_of(root)
    ok = ((obj or {}).get('code') == 200 and
          u'secret-file.txt' not in names and u'_plain' not in names and
          u'visible.txt' in names and u'_meta' in names and
          root.get('total') == len(names))
    record(u'根元数据的 hide 正则真的滤掉条目', ok,
           u'names=%r total=%r' % (names, root.get('total')))

    # update
    resp, obj = call('POST', '/api/admin/meta/update', {
        'id': meta_id,
        'hide': '^inner',
        'readme': u'更新后的 README',
    }, token)
    updated = (obj or {}).get('data') or {}
    parent = fs_list(call, '/_meta')
    ok = ((obj or {}).get('code') == 200 and
          updated.get('readme') == u'更新后的 README' and
          updated.get('hide') == u'^inner' and
          parent.get('readme') == u'更新后的 README' and
          u'inner.txt' not in names_of(parent))
    record(u'meta/update 生效 (hide 换成 ^inner)', ok,
           u'code=%s readme=%r names=%r' % ((obj or {}).get('code'),
                                            parent.get('readme'),
                                            names_of(parent)))

    resp, obj = call('POST', '/api/admin/meta/update',
                     {'id': meta_id, 'hide': '('}, token)
    code, data = meta_list(call, token)
    kept = None
    for item in (data.get('content') or []):
        if item.get('id') == meta_id:
            kept = item
    ok = ((obj or {}).get('code') == 400 and kept is not None and
          kept.get('hide') == u'^inner')
    record(u'meta/update 非法 hide 正则 -> 400 且不落库', ok,
           u'code=%s kept.hide=%r' % ((obj or {}).get('code'),
                                      kept.get('hide') if kept else None))

    resp, obj = call('POST', '/api/admin/meta/create', {'path': '/_meta'}, token)
    ok = ((obj or {}).get('code') == 400)
    record(u'meta/create 重复 path -> 400', ok,
           u'code=%s message=%r' % ((obj or {}).get('code'),
                                    (obj or {}).get('message')))

    # delete: admin.js 用 ?id= 且不带 body
    resp, obj = call('POST', '/api/admin/meta/delete?id=%d' % root_id, None, token)
    root = fs_list(call, '/')
    code, data = meta_list(call, token)
    ok = ((obj or {}).get('code') == 200 and
          u'secret-file.txt' in names_of(root) and data.get('total') == 2)
    record(u'meta/delete (query id) 后过滤解除', ok,
           u'code=%s total=%r names=%r' % ((obj or {}).get('code'),
                                           data.get('total'),
                                           names_of(root)))

    resp, obj = call('POST', '/api/admin/meta/delete',
                     {'path': '/_meta/sub'}, token)
    code, data = meta_list(call, token)
    ok = ((obj or {}).get('code') == 200 and data.get('total') == 1)
    record(u'meta/delete (body path)', ok,
           u'code=%s total=%r' % ((obj or {}).get('code'), data.get('total')))

    resp, obj = call('POST', '/api/admin/meta/delete',
                     {'id': meta_id}, token)
    code, data = meta_list(call, token)
    ok = ((obj or {}).get('code') == 200 and data.get('total') == 0)
    record(u'meta/delete 后列表清空', ok,
           u'code=%s total=%r' % ((obj or {}).get('code'), data.get('total')))

    for path, method in (('/api/admin/meta/list', 'GET'),
                         ('/api/admin/meta/create', 'POST'),
                         ('/api/admin/meta/update', 'POST'),
                         ('/api/admin/meta/delete?id=1', 'POST')):
        resp, obj = call(method, path, None, None)
        ok = (resp.status in (401, 403) and
              (obj or {}).get('code') in (401, 403))
        record(u'无 token ' + path + ' -> 401/403', ok,
               u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))


# ---------------------------------------------------------------------------
# 第三批: 索引 / 扫描
# ---------------------------------------------------------------------------

def wait_progress(call, token, path, want_done=True, timeout=40):
    """轮询进度, 返回 (最后一次 data, 是否看到过 running)。"""
    deadline = time.time() + timeout
    seen_running = False
    data = {}
    while time.time() < deadline:
        resp, obj = call('GET', path, None, token)
        data = (obj or {}).get('data') or {}
        if data.get('state') == 'running':
            seen_running = True
        elif data.get('state') in ('idle', 'done', 'error'):
            if not want_done or data.get('state') != 'running':
                return data, seen_running
        time.sleep(0.05)
    return data, seen_running


def test_index(client, token, cfg_path, call):
    base = os.path.dirname(cfg_path)
    index_file = os.path.join(base, 'index.json')

    resp, obj = call('GET', '/api/admin/index/progress', None, token)
    data = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and data.get('state') == 'idle' and
          data.get('progress') == 0 and data.get('total') == 0 and
          data.get('done') == 0 and isinstance(data.get('message'), basestring))
    record(u'index/progress 初始 idle', ok,
           u'state=%r progress=%r total=%r done=%r message=%r' % (
               data.get('state'), data.get('progress'), data.get('total'),
               data.get('done'), data.get('message')))

    resp, obj = call('POST', '/api/admin/index/build',
                     {'paths': ['/'], 'max_depth': -1}, token)
    started = (obj or {}).get('data') or {}
    record(u'index/build 启动后台任务', (obj or {}).get('code') == 200 and
           started.get('state') == 'running',
           u'code=%s state=%r progress=%r' % ((obj or {}).get('code'),
                                              started.get('state'),
                                              started.get('progress')))

    final, seen_running = wait_progress(call, token, '/api/admin/index/progress')
    ok = (final.get('state') == 'done' and final.get('progress') == 100 and
          int(final.get('total') or 0) > 0 and
          final.get('done') == final.get('total') and
          int(final.get('obj_count') or 0) == final.get('total') and
          final.get('is_done') is True and
          u'完成' in to_text(final.get('message')))
    record(u'index/build 能跑完, 进度到 100', ok,
           u'state=%r progress=%r total=%r done=%r seen_running=%s message=%r' % (
               final.get('state'), final.get('progress'), final.get('total'),
               final.get('done'), seen_running, final.get('message')))

    ok = os.path.isfile(index_file)
    disk = {}
    if ok:
        disk = read_json(index_file)
    ok = (ok and disk.get('count') == final.get('total') and
          isinstance(disk.get('entries'), list) and
          len(disk.get('entries')) == final.get('total'))
    record(u'索引落盘 index.json', ok,
           u'path=%s count=%r entries=%r' % (
               index_file, disk.get('count'),
               len(disk.get('entries') or [])))

    resp, obj = call('POST', '/api/fs/search',
                     {'parent': '/', 'keywords': u'f00_1', 'scope': 0,
                      'page': 1, 'per_page': 10}, token)
    data = (obj or {}).get('data') or {}
    hits = [it.get('name') for it in (data.get('content') or [])]
    ok = ((obj or {}).get('code') == 200 and data.get('indexed') is True and
          u'f00_1.txt' in hits)
    record(u'有索引时 fs/search 走索引', ok,
           u'indexed=%r hits=%r total=%r' % (data.get('indexed'), hits,
                                             data.get('total')))

    resp, obj = call('POST', '/api/fs/search',
                     {'parent': '/', 'keywords': u'dir0', 'scope': 1,
                      'page': 1, 'per_page': 50}, token)
    data = (obj or {}).get('data') or {}
    hits = (data.get('content') or [])
    ok = (data.get('indexed') is True and len(hits) > 0 and
          len([it for it in hits if it.get('is_dir') is True]) == len(hits))
    record(u'索引搜索结果里 scope=1 只看目录', ok,
           u'indexed=%r names=%r' % (data.get('indexed'),
                                     [it.get('name') for it in hits]))

    # 扫描 = 重建索引, 共用同一套任务框架
    resp, obj = call('POST', '/api/admin/scan/start',
                     {'path': '/', 'limit': 0}, token)
    started = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and started.get('state') == 'running' and
          started.get('kind') == 'scan')
    record(u'scan/start 启动扫描任务', ok,
           u'code=%s state=%r kind=%r' % ((obj or {}).get('code'),
                                          started.get('state'),
                                          started.get('kind')))
    final, seen_running = wait_progress(call, token, '/api/admin/scan/progress')
    ok = (final.get('state') == 'done' and final.get('kind') == 'scan' and
          final.get('progress') == 100 and int(final.get('total') or 0) > 0)
    record(u'scan/progress 能跑到 done', ok,
           u'state=%r kind=%r progress=%r total=%r' % (
               final.get('state'), final.get('kind'), final.get('progress'),
               final.get('total')))

    # 同一时刻只允许一个任务
    resp, obj = call('POST', '/api/admin/index/build',
                     {'paths': ['/'], 'max_depth': -1}, token)
    resp2, obj2 = call('POST', '/api/admin/index/build',
                       {'paths': ['/'], 'max_depth': -1}, token)
    ok = ((obj or {}).get('code') == 200 and (obj2 or {}).get('code') == 409)
    record(u'并发 build -> 409', ok,
           u'first=%r second=%r message=%r' % ((obj or {}).get('code'),
                                               (obj2 or {}).get('code'),
                                               (obj2 or {}).get('message')))

    # 停止: 请求停止后状态必须离开 running
    resp, obj = call('POST', '/api/admin/index/stop', None, token)
    stopped = (obj or {}).get('data') or {}
    time.sleep(0.2)
    resp3, obj3 = call('GET', '/api/admin/index/progress', None, token)
    after = (obj3 or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and stopped.get('state') != 'running' and
          after.get('state') != 'running' and
          (u'停止' in to_text(stopped.get('message')) or
           u'停止' in to_text(after.get('message'))))
    record(u'index/stop 能停下后台任务', ok,
           u'stop.state=%r stop.message=%r replay.state=%r replay.total=%r' % (
               stopped.get('state'), stopped.get('message'), after.get('state'),
               after.get('total')))

    # 重新建一次, 再测清空
    call('POST', '/api/admin/index/build', {'paths': ['/'], 'max_depth': -1}, token)
    final, seen_running = wait_progress(call, token, '/api/admin/index/progress')
    ok = (final.get('state') == 'done' and int(final.get('obj_count') or 0) > 0)
    record(u'停止后还能重新 build', ok,
           u'state=%r obj_count=%r' % (final.get('state'), final.get('obj_count')))

    resp, obj = call('POST', '/api/admin/index/clear', None, token)
    cleared = (obj or {}).get('data') or {}
    ok = ((obj or {}).get('code') == 200 and
          int(cleared.get('cleared') or 0) > 0 and
          cleared.get('state') == 'idle' and cleared.get('obj_count') == 0 and
          cleared.get('total') == 0 and cleared.get('progress') == 0)
    record(u'index/clear 清空内存索引', ok,
           u'code=%s cleared=%r state=%r obj_count=%r total=%r' % (
               (obj or {}).get('code'), cleared.get('cleared'),
               cleared.get('state'), cleared.get('obj_count'),
               cleared.get('total')))
    record(u'index/clear 删掉 index.json', not os.path.isfile(index_file),
           u'path=%s exists=%s' % (index_file, os.path.isfile(index_file)))

    resp, obj = call('POST', '/api/fs/search',
                     {'parent': '/', 'keywords': u'f00_1', 'scope': 0,
                      'page': 1, 'per_page': 10}, token)
    data = (obj or {}).get('data') or {}
    hits = [it.get('name') for it in (data.get('content') or [])]
    ok = ((obj or {}).get('code') == 200 and data.get('indexed') is False and
          u'f00_1.txt' in hits)
    record(u'无索引时 fs/search 退回现场遍历', ok,
           u'indexed=%r hits=%r' % (data.get('indexed'), hits))

    for path, method in (('/api/admin/index/progress', 'GET'),
                         ('/api/admin/index/build', 'POST'),
                         ('/api/admin/index/stop', 'POST'),
                         ('/api/admin/index/clear', 'POST'),
                         ('/api/admin/scan/progress', 'GET'),
                         ('/api/admin/scan/start', 'POST'),
                         ('/api/admin/scan/stop', 'POST')):
        resp, obj = call(method, path, None, None)
        ok = (resp.status in (401, 403) and
              (obj or {}).get('code') in (401, 403))
        record(u'无 token ' + path + ' -> 401/403', ok,
               u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))


def main(argv):
    keep = '--keep' in argv
    base = tempfile.mkdtemp(prefix='osctier2_')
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
        'index_throttle_ms': 40,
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
        say(u'== 第一批: 站点设置 /api/admin/setting/* ==')
        test_settings(client, token, cfg_path, call)

        say('')
        say(u'== 第二批: 元数据 /api/admin/meta/* ==')
        test_metas(client, token, cfg_path, call)

        say('')
        say(u'== 第三批: 索引与扫描 /api/admin/index|scan/* ==')
        test_index(client, token, cfg_path, call)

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
