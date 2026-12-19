# -*- coding: utf-8 -*-
"""osc-legacy 多存储管理接口验收脚本 (CPython 2.6 可跑, 只用标准库)。

覆盖:
  * 旧 roots -> storages 回填, 并写回 config.json
  * GET  /api/admin/storage/list | get
  * POST /api/admin/storage/create | update | delete | enable | disable
  * GET  /api/admin/driver/list | info
  * 增删改后 /api/fs/list 立即生效 (不需要重启进程)
  * config.json 持久化 + 重启后仍然生效
  * 鉴权 (无 token / 坏 token) 与 mount_path 校验 (重复/不以 / 开头/含 .. 等)

用法 (在项目根目录):
    python tests\\accept_storage.py
    python tests\\accept_storage.py --keep    # 保留临时目录, 方便看 config.json
"""

import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time

try:
    import httplib
except ImportError:                      # py3 (脚本本身只要求 py2.6+)
    import http.client as httplib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SERVER_PY = os.path.join(ROOT, 'osc_server.py')
HOST = '127.0.0.1'

RFC3339 = re.compile(r'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?'
                     r'([+-]\d{2}:\d{2}|Z)$')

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


def read_json(path):
    f = open(path, 'rb')
    try:
        raw = f.read()
    finally:
        f.close()
    if raw[:3] == '\xef\xbb\xbf':
        raw = raw[3:]
    return json.loads(raw.decode('utf-8'))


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


def write_text(path, text):
    f = open(path, 'wb')
    try:
        f.write(text.encode('utf-8'))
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
        return resp, obj, data


class ServerProc(object):
    """用临时 config.json 起一个真实的 osc_server.py 子进程。"""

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
                resp, obj, raw = client.json_api('GET', '/api/public/settings')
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


def main(argv):
    keep = '--keep' in argv
    base = tempfile.mkdtemp(prefix='oscstorage_')
    root_dir = os.path.join(base, 'root')
    docs_dir = os.path.join(base, 'docs')
    persist_dir = os.path.join(base, 'persist')
    for path in (root_dir, docs_dir, persist_dir):
        os.makedirs(path)
    write_text(os.path.join(root_dir, 'root-file.txt'), u'根存储里的文件\n')
    write_text(os.path.join(docs_dir, 'a.txt'), u'AAA\n')
    write_text(os.path.join(docs_dir, 'b.txt'), u'BBB\n')
    write_text(os.path.join(persist_dir, 'keep.txt'), u'KEEP\n')

    cfg_path = os.path.join(base, 'config.json')
    write_json(cfg_path, {
        'admin_user': 'admin',
        'admin_password': 'admin',
        'host': HOST,
        'port': 9178,
        'roots': [root_dir],          # 旧字段: 用来验证 storages 回填
        'web_dir': os.path.join(ROOT, 'web'),
        'log_file': '',
        'site_title': u'OpenStarCloud-Test',
        'token_ttl_seconds': 3600,
    })

    say(u'临时目录: ' + base)
    say(u'配置: %s' % cfg_path)
    say('-' * 72)

    server = ServerProc(cfg_path, os.path.join(base, 'server.log'))
    code = 0
    try:
        try:
            port = server.start()
            record(u'启动真实服务进程 (临时端口)', True,
                   u'port=%d python=%s' % (port, sys.version.split()[0]))
        except Exception as exc:
            record(u'启动真实服务进程 (临时端口)', False, repr(exc))
            return 1

        client = Client(port)

        def call(method, path, payload=None, token=None):
            return client.json_api(method, path, payload, token)

        def fs_list(path, token=None):
            return call('POST', '/api/fs/list',
                        {'path': path, 'page': 1, 'per_page': 0,
                         'password': '', 'refresh': False}, token=token)

        # ---- 1. storages 从 roots 回填, 并已经写进 config.json -------------
        disk_cfg = read_json(cfg_path)
        disk_storages = disk_cfg.get('storages')
        root_storage = disk_storages[0] if isinstance(disk_storages, list) and disk_storages else {}
        addition_root = u''
        try:
            addition_root = to_text(json.loads(root_storage.get('addition') or '{}').get('root'))
        except Exception:
            addition_root = u'<addition 解析失败>'
        ok = (isinstance(disk_storages, list) and len(disk_storages) == 1 and
              root_storage.get('mount_path') == '/' and
              root_storage.get('driver') == 'Local' and
              isinstance(root_storage.get('addition'), basestring) and
              os.path.normcase(addition_root) == os.path.normcase(root_dir) and
              root_storage.get('status') == 'work' and
              root_storage.get('disabled') is False)
        record(u'启动时从旧 roots 回填 storages 并写回 config.json', ok,
               u'mount=%r addition=%r status=%r disabled=%r root=%r' % (
                   root_storage.get('mount_path'), root_storage.get('addition'),
                   root_storage.get('status'), root_storage.get('disabled'),
                   addition_root))

        # ---- 2. 登录 -------------------------------------------------------
        resp, obj, raw = call('POST', '/api/auth/login',
                              {'username': 'admin', 'password': 'admin'})
        token = ((obj or {}).get('data') or {}).get('token') or u''
        record(u'登录拿 token',
               resp.status == 200 and (obj or {}).get('code') == 200 and token != u'',
               u'http=%d code=%s token_len=%d' % (
                   resp.status, (obj or {}).get('code'), len(token)))

        # ---- 3. GET /api/admin/storage/list (分页形状 data.content/total) ---
        resp, obj, raw = call('GET', '/api/admin/storage/list', token=token)
        listed = (obj or {}).get('data')
        content = listed.get('content') if isinstance(listed, dict) else None
        required_keys = ['id', 'mount_path', 'driver', 'addition', 'order',
                         'status', 'remark', 'disabled', 'modified']
        missing = []
        if isinstance(content, list) and content:
            for key in required_keys:
                if key not in content[0]:
                    missing.append(key)
        ok = ((obj or {}).get('code') == 200 and isinstance(listed, dict) and
              isinstance(content, list) and len(content) == 1 and not missing and
              listed.get('total') == 1 and
              content[0].get('mount_path') == '/' and
              RFC3339.match(content[0].get('modified') or '') is not None)
        record(u'GET /api/admin/storage/list', ok,
               u'http=%d code=%s total=%r items=%d missing=%r modified=%r' % (
                   resp.status, (obj or {}).get('code'),
                   listed.get('total') if isinstance(listed, dict) else None,
                   len(content) if isinstance(content, list) else -1,
                   missing,
                   content[0].get('modified') if isinstance(content, list) and content else None))

        # ---- 3b. storage/list 分页 (admin.js 不传参, 桌面端传 page/per_page) --
        resp, obj, raw = call('GET',
                              '/api/admin/storage/list?page=1&per_page=100',
                              token=token)
        paged = (obj or {}).get('data') or {}
        ok = (isinstance(paged, dict) and isinstance(paged.get('content'), list) and
              paged.get('total') == 1)
        record(u'GET /api/admin/storage/list?page=1&per_page=100', ok,
               u'content=%d total=%r' % (len(paged.get('content') or []),
                                         paged.get('total')))

        # ---- 4. driver/list 与 driver/info ---------------------------------
        resp, obj, raw = call('GET', '/api/admin/driver/list', token=token)
        drivers = (obj or {}).get('data')
        local = drivers.get('Local') if isinstance(drivers, dict) else None
        common = (local or {}).get('common') or []
        additional = (local or {}).get('additional') or []
        driver_ok = (not isinstance(drivers, list) and isinstance(drivers, dict) and
                     local is not None and local.get('name') == 'Local' and
                     local.get('local_sort') is True and
                     local.get('only_local') is True and
                     local.get('only_proxy') is False and
                     local.get('no_cache') is False and
                     local.get('no_upload') is False and
                     local.get('need_ms') is False and
                     isinstance(common, list) and isinstance(additional, list) and
                     len([f for f in common if f.get('name') == 'mount_path']) == 1 and
                     len([f for f in additional
                          if f.get('name') == 'root_folder_path']) == 1)
        record(u'GET /api/admin/driver/list', driver_ok,
               u'http=%d code=%s is_list=%s keys=%r common=%r additional=%r' % (
                   resp.status, (obj or {}).get('code'), isinstance(drivers, list),
                   list(drivers.keys()) if isinstance(drivers, dict) else None,
                   [f.get('name') for f in common],
                   [f.get('name') for f in additional]))

        resp, obj, raw = call('GET', '/api/admin/driver/info?driver=Local',
                              token=token)
        info = (obj or {}).get('data') or {}
        addition = info.get('addition') or {}
        info_ok = (info.get('name') == 'Local' and addition.get('root') == '' and
                   addition.get('mkdir_perm') == '777' and
                   isinstance(info.get('common'), list) and
                   isinstance(info.get('additional'), list) and
                   isinstance(info.get('config'), dict) and
                   len([f for f in info.get('additional')
                        if f.get('name') == 'root_folder_path']) == 1)
        record(u'GET /api/admin/driver/info?driver=Local', info_ok,
               u'http=%d code=%s keys=%r addition=%r' % (
                   resp.status, (obj or {}).get('code'),
                   sorted(info.keys()), addition))

        # ---- 4b. storage/load_all (admin.js 的"重新加载全部") --------------
        resp, obj, raw = call('POST', '/api/admin/storage/load_all', None,
                              token=token)
        loaded = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and isinstance(loaded, dict) and
              isinstance(loaded.get('content'), list) and
              loaded.get('total') == 1 and
              loaded['content'][0].get('mount_path') == '/')
        record(u'POST /api/admin/storage/load_all', ok,
               u'http=%d code=%s content=%d total=%r' % (
                   resp.status, (obj or {}).get('code'),
                   len(loaded.get('content') or []), loaded.get('total')))

        # ---- 4c. 用户管理 (admin.js 按 data.content 读) ---------------------
        resp, obj, raw = call('GET', '/api/admin/user/list', token=token)
        data = (obj or {}).get('data') or {}
        users = data.get('content') or []
        admin_user = users[0] if users else {}
        ok = ((obj or {}).get('code') == 200 and isinstance(data, dict) and
              isinstance(users, list) and len(users) == 1 and
              data.get('total') == 1 and admin_user.get('id') == 1 and
              admin_user.get('username') == 'admin' and
              admin_user.get('role') == 2 and
              admin_user.get('disabled') is False and
              admin_user.get('password') == u'')
        record(u'GET /api/admin/user/list', ok,
               u'http=%d code=%s total=%r first=%r' % (
                   resp.status, (obj or {}).get('code'), data.get('total'),
                   admin_user))

        resp, obj, raw = call('POST', '/api/admin/user/create', {
            'username': u'guest1',
            'password': u'secret123',
            'base_path': u'/',
            'role': 0,
            'permission': 5376,
            'disabled': False,
            'allow_ldap': False,
        }, token=token)
        new_user = (obj or {}).get('data') or {}
        guest_id = new_user.get('id')
        ok = ((obj or {}).get('code') == 200 and guest_id == 2 and
              new_user.get('username') == u'guest1' and
              new_user.get('role') == 0 and new_user.get('permission') == 5376 and
              new_user.get('disabled') is False and
              new_user.get('password') == u'' and
              'password_hash' not in new_user and 'salt' not in new_user)
        record(u'POST /api/admin/user/create', ok,
               u'code=%s id=%r user=%r' % ((obj or {}).get('code'), guest_id,
                                           new_user))

        resp, obj, raw = call('POST', '/api/admin/user/create', {
            'username': u'guest1', 'password': u'x', 'role': 0,
        }, token=token)
        ok = ((obj or {}).get('code') == 400 and
              ((obj or {}).get('message') or u'') != u'')
        record(u'user/create 重名 -> 400', ok,
               u'code=%s message=%r' % ((obj or {}).get('code'),
                                        (obj or {}).get('message')))

        resp, obj, raw = call('GET', '/api/admin/user/get?id=%d' % guest_id,
                              token=token)
        got_user = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and got_user.get('id') == guest_id and
              got_user.get('username') == u'guest1')
        record(u'GET /api/admin/user/get', ok,
               u'code=%s user=%r' % ((obj or {}).get('code'), got_user))

        resp, obj, raw = call('POST', '/api/admin/user/update', {
            'id': guest_id,
            'username': u'guest1b',
            'password': u'',
            'base_path': u'/',
            'role': 1,
            'permission': 8,
            'disabled': True,
            'allow_ldap': True,
        }, token=token)
        updated_user = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and
              updated_user.get('id') == guest_id and
              updated_user.get('username') == u'guest1b' and
              updated_user.get('role') == 1 and
              updated_user.get('permission') == 8 and
              updated_user.get('disabled') is True and
              updated_user.get('allow_ldap') is True)
        record(u'POST /api/admin/user/update', ok,
               u'code=%s user=%r' % ((obj or {}).get('code'), updated_user))

        resp, obj, raw = call('GET', '/api/admin/user/list', token=token)
        data = (obj or {}).get('data') or {}
        users = data.get('content') or []
        names = sorted([u.get('username') for u in users])
        ok = (data.get('total') == 2 and names == [u'admin', u'guest1b'])
        record(u'user/list 包含新建用户', ok,
               u'total=%r names=%r' % (data.get('total'), names))

        resp, obj, raw = call('POST', '/api/admin/user/delete?id=1', token=token)
        ok = ((obj or {}).get('code') == 400 and
              ((obj or {}).get('message') or u'') != u'')
        record(u'user/delete 管理员 id=1 -> 400', ok,
               u'code=%s message=%r' % ((obj or {}).get('code'),
                                        (obj or {}).get('message')))

        resp, obj, raw = call('POST', '/api/admin/user/delete',
                              {'id': guest_id}, token=token)
        resp2, obj2, raw2 = call('GET', '/api/admin/user/list', token=token)
        total_after = ((obj2 or {}).get('data') or {}).get('total')
        ok = ((obj or {}).get('code') == 200 and
              (obj or {}).get('data') is None and total_after == 1)
        record(u'POST /api/admin/user/delete', ok,
               u'code=%s total_after=%r' % ((obj or {}).get('code'), total_after))

        disk_cfg = read_json(cfg_path)
        disk_users = disk_cfg.get('users')
        ok = (isinstance(disk_users, list) and len(disk_users) == 0)
        record(u'user/delete 后 config.json 的 users 已清空', ok,
               u'users=%r' % (disk_users,))

        # ---- 5. create /docs ----------------------------------------------
        docs_addition = json.dumps({'root': docs_dir}, ensure_ascii=False)
        create_body = {
            'mount_path': '/docs',
            'driver': 'Local',
            'addition': docs_addition,
            'order': 1,
            'status': 'work',
            'remark': u'文档目录',
        }
        resp, obj, raw = call('POST', '/api/admin/storage/create', create_body,
                              token=token)
        docs = (obj or {}).get('data') or {}
        docs_id = docs.get('id')
        created_root = u''
        try:
            created_root = to_text(json.loads(docs.get('addition') or '{}').get('root'))
        except Exception:
            created_root = u'<addition 解析失败>'
        ok = ((obj or {}).get('code') == 200 and
              isinstance(docs_id, int) and docs_id > 0 and
              docs.get('mount_path') == '/docs' and
              docs.get('driver') == 'Local' and
              isinstance(docs.get('addition'), basestring) and
              os.path.normcase(created_root) == os.path.normcase(docs_dir) and
              docs.get('status') == 'work' and docs.get('disabled') is False and
              docs.get('remark') == u'文档目录' and
              RFC3339.match(docs.get('modified') or '') is not None)
        record(u'POST /api/admin/storage/create (/docs, addition 是字符串)', ok,
               u'http=%d code=%s id=%r addition=%r status=%r disabled=%r' % (
                   resp.status, (obj or {}).get('code'), docs_id,
                   docs.get('addition'), docs.get('status'), docs.get('disabled')))

        # ---- 6. list 能看到它 ----------------------------------------------
        resp, obj, raw = call('GET', '/api/admin/storage/list', token=token)
        listed = ((obj or {}).get('data') or {}).get('content') or []
        names = [item.get('mount_path') for item in listed]
        ok = (len(listed) == 2 and u'/docs' in names and u'/' in names)
        record(u'storage/list 能看到 /docs', ok, u'mounts=%r' % (names,))

        # ---- 6b. 模拟桌面端 StorageApi.Load 的解析逻辑 ---------------------
        resp, obj, raw = call('GET',
                              '/api/admin/storage/list?page=1&per_page=100',
                              token=token)
        payload_data = (obj or {}).get('data')
        # StorageApi.Load: 先 Json.Array(data) (只有数组才非空), 再 data.content
        parsed_items = payload_data if isinstance(payload_data, list) else []
        if not parsed_items and isinstance(payload_data, dict):
            parsed_items = payload_data.get('content') or []
        need_keys = ['id', 'mount_path', 'driver', 'status', 'remark',
                     'addition', 'order', 'modified']
        first_item = parsed_items[0] if parsed_items else {}
        miss_keys = [k for k in need_keys if k not in first_item]
        ok = (len(parsed_items) == 2 and not miss_keys and
              isinstance(first_item.get('disabled'), bool) and
              isinstance(first_item.get('order'), int) and
              isinstance(first_item.get('addition'), basestring))
        record(u'桌面端 StorageApi.Load 形状兼容 (array / data.content)', ok,
               u'items=%d missing=%r keys=%r' % (
                   len(parsed_items), miss_keys,
                   sorted(first_item.keys()) if first_item else []))

        # ---- 6c. compat/admin.html 只回传 root_folder_path 也能挂载 --------
        compat_addition = json.dumps({'root_folder_path': docs_dir},
                                     ensure_ascii=False)
        resp, obj, raw = call('POST', '/api/admin/storage/create', {
            'mount_path': '/compatdocs',
            'driver': 'Local',
            'addition': compat_addition,
            'disabled': False,
            'status': 'work',
        }, token=token)
        cdocs = (obj or {}).get('data') or {}
        cdocs_id = cdocs.get('id')
        cdocs_parsed = {}
        try:
            cdocs_parsed = json.loads(cdocs.get('addition') or '{}')
        except Exception:
            cdocs_parsed = {}
        resp2, obj2, raw2 = fs_list('/compatdocs')
        cnames = [it.get('name')
                  for it in ((obj2 or {}).get('data') or {}).get('content') or []]
        ok = ((obj or {}).get('code') == 200 and
              os.path.normcase(to_text(cdocs_parsed.get('root'))) == os.path.normcase(docs_dir) and
              os.path.normcase(to_text(cdocs_parsed.get('root_folder_path'))) == os.path.normcase(docs_dir) and
              (obj2 or {}).get('code') == 200 and
              sorted(cnames) == [u'a.txt', u'b.txt'])
        record(u'create 只带 root_folder_path (compat 表单) 也能挂载', ok,
               u'code=%s addition=%r /compatdocs code=%s names=%r' % (
                   (obj or {}).get('code'), cdocs.get('addition'),
                   (obj2 or {}).get('code'), cnames))
        if cdocs_id:
            call('POST', '/api/admin/storage/delete', {'id': cdocs_id},
                 token=token)

        # ---- 7. /api/fs/list 根目录能看到 docs 挂载项 ----------------------
        resp, obj, raw = fs_list('/')
        data = (obj or {}).get('data') or {}
        items = data.get('content') or []
        docs_item = None
        for item in items:
            if item.get('name') == u'docs':
                docs_item = item
                break
        root_names = [item.get('name') for item in items]
        ok = ((obj or {}).get('code') == 200 and docs_item is not None and
              docs_item.get('is_dir') is True and docs_item.get('type') == 1 and
              u'root-file.txt' in root_names and
              int(data.get('total') or 0) == len(items))
        record(u'/api/fs/list 根目录出现 docs 挂载项', ok,
               u'code=%s total=%s names=%r' % ((obj or {}).get('code'),
                                               data.get('total'), root_names))

        # ---- 8. /api/fs/list 进 /docs 能看到文件 ---------------------------
        resp, obj, raw = fs_list('/docs')
        data = (obj or {}).get('data') or {}
        doc_names = [item.get('name') for item in (data.get('content') or [])]
        ok = ((obj or {}).get('code') == 200 and
              sorted(doc_names) == [u'a.txt', u'b.txt'])
        record(u'/api/fs/list /docs 能看到挂载里的文件', ok,
               u'code=%s names=%r' % ((obj or {}).get('code'), doc_names))

        # ---- 9. 挂载里的文件能通过 /d/ 下载 --------------------------------
        resp, obj, raw = call('POST', '/api/fs/get', {'path': '/docs/a.txt'})
        raw_url = ((obj or {}).get('data') or {}).get('raw_url') or u''
        body = b''
        http_status = 0
        if raw_url:
            resp2, body = client.request('GET', raw_url)
            http_status = resp2.status
        ok = (raw_url.startswith('/d/') and http_status == 200 and body == b'AAA\n')
        record(u'挂载里的文件 /d/ 下载', ok,
               u'raw_url=%r http=%d body=%r' % (raw_url, http_status, body))

        # ---- 10. update: remark / order / mount_path -----------------------
        update_body = {
            'id': docs_id,
            'mount_path': '/docs2',
            'driver': 'Local',
            'addition': docs_addition,
            'order': 7,
            'status': 'work',
            'remark': u'改过的备注',
        }
        resp, obj, raw = call('POST', '/api/admin/storage/update', update_body,
                              token=token)
        updated = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and
              updated.get('id') == docs_id and
              updated.get('mount_path') == '/docs2' and
              updated.get('remark') == u'改过的备注' and
              int(updated.get('order')) == 7)
        record(u'POST /api/admin/storage/update (remark/order/mount_path)', ok,
               u'code=%s mount=%r order=%r remark=%r' % (
                   (obj or {}).get('code'), updated.get('mount_path'),
                   updated.get('order'), updated.get('remark')))

        resp, obj, raw = call('GET', '/api/admin/storage/get?id=%d' % docs_id,
                              token=token)
        got = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and got.get('id') == docs_id and
              got.get('mount_path') == '/docs2' and
              got.get('remark') == u'改过的备注')
        record(u'GET /api/admin/storage/get 看到更新后的值', ok,
               u'code=%s mount=%r remark=%r' % ((obj or {}).get('code'),
                                                got.get('mount_path'),
                                                got.get('remark')))

        resp, obj, raw = fs_list('/')
        root_names = [it.get('name') for it in ((obj or {}).get('data') or {}).get('content') or []]
        ok = ((obj or {}).get('code') == 200 and u'docs2' in root_names and
              u'docs' not in root_names)
        record(u'update mount_path 后 /api/fs/list 根目录跟着变', ok,
               u'names=%r' % (root_names,))

        resp, obj, raw = fs_list('/docs2')
        new_names = [it.get('name') for it in ((obj or {}).get('data') or {}).get('content') or []]
        ok = ((obj or {}).get('code') == 200 and
              sorted(new_names) == [u'a.txt', u'b.txt'])
        record(u'update 后 /api/fs/list /docs2 正常', ok,
               u'code=%s names=%r' % ((obj or {}).get('code'), new_names))

        resp, obj, raw = fs_list('/docs')
        ok = ((obj or {}).get('code') == 404)
        record(u'旧挂载路径 /docs 已经消失', ok,
               u'code=%s message=%r' % ((obj or {}).get('code'),
                                        (obj or {}).get('message')))

        # ---- 11. disable -> 挂载立刻消失 -----------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/disable',
                              {'id': docs_id}, token=token)
        disabled = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and
              disabled.get('status') == 'disabled' and
              disabled.get('disabled') is True)
        record(u'POST /api/admin/storage/disable', ok,
               u'code=%s status=%r disabled=%r' % ((obj or {}).get('code'),
                                                   disabled.get('status'),
                                                   disabled.get('disabled')))

        resp, obj, raw = fs_list('/')
        root_names = [it.get('name') for it in ((obj or {}).get('data') or {}).get('content') or []]
        resp2, obj2, raw2 = fs_list('/docs2')
        ok = ((obj or {}).get('code') == 200 and u'docs2' not in root_names and
              (obj2 or {}).get('code') == 404)
        record(u'disable 后 /api/fs/list 里挂载立刻消失', ok,
               u'root_names=%r /docs2 code=%s' % (root_names, (obj2 or {}).get('code')))

        resp, obj, raw = call('GET', '/api/admin/storage/list', token=token)
        listed = ((obj or {}).get('data') or {}).get('content') or []
        target = None
        for item in listed:
            if item.get('id') == docs_id:
                target = item
                break
        ok = (target is not None and target.get('status') == 'disabled' and
              target.get('disabled') is True)
        record(u'storage/list 里 status/disabled 保持一致', ok,
               u'item=%r' % (target,))

        # ---- 12. enable -> 挂载回来 ----------------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/enable',
                              {'id': docs_id}, token=token)
        enabled = (obj or {}).get('data') or {}
        resp2, obj2, raw2 = fs_list('/docs2')
        new_names = [it.get('name') for it in ((obj2 or {}).get('data') or {}).get('content') or []]
        ok = ((obj or {}).get('code') == 200 and
              enabled.get('status') == 'work' and
              enabled.get('disabled') is False and
              (obj2 or {}).get('code') == 200 and
              sorted(new_names) == [u'a.txt', u'b.txt'])
        record(u'POST /api/admin/storage/enable 后挂载回来', ok,
               u'status=%r disabled=%r /docs2 code=%s names=%r' % (
                   enabled.get('status'), enabled.get('disabled'),
                   (obj2 or {}).get('code'), new_names))

        # ---- 12b. 并发: 读列表的同时反复 disable/enable ----------------------
        errors = []
        stop_flag = [False]

        def reader(index):
            while not stop_flag[0]:
                try:
                    resp, obj, raw = call('POST', '/api/fs/list',
                                          {'path': '/', 'page': 1, 'per_page': 0})
                    if resp.status >= 500 or (obj or {}).get('code') != 200:
                        errors.append(u'fs/list status=%d code=%r' % (
                            resp.status, (obj or {}).get('code')))
                        return
                    resp, obj, raw = call('GET', '/api/admin/storage/list',
                                          token=token)
                    if resp.status != 200 or (obj or {}).get('code') != 200:
                        errors.append(u'storage/list status=%d code=%r' % (
                            resp.status, (obj or {}).get('code')))
                        return
                except Exception as exc:
                    errors.append(u'reader %d: %r' % (index, exc))
                    return

        threads = []
        for index in range(6):
            thread = threading.Thread(target=reader, args=(index,))
            thread.setDaemon(True)
            thread.start()
            threads.append(thread)
        toggles_ok = True
        for _ in range(10):
            resp, obj, raw = call('POST', '/api/admin/storage/disable',
                                  {'id': docs_id}, token=token)
            if (obj or {}).get('code') != 200:
                toggles_ok = False
            resp, obj, raw = call('POST', '/api/admin/storage/enable',
                                  {'id': docs_id}, token=token)
            if (obj or {}).get('code') != 200:
                toggles_ok = False
        stop_flag[0] = True
        for thread in threads:
            thread.join(10)
        ok = (toggles_ok and not errors)
        record(u'并发 disable/enable 时读列表无 500 / 无异常', ok,
               u'toggles_ok=%s errors=%r' % (toggles_ok, errors[:3]))

        # ---- 12c. 并发 create/delete 不同挂载 ------------------------------
        write_errors = []

        def creator(index):
            path = '/conc%d' % index
            try:
                resp, obj, raw = call('POST', '/api/admin/storage/create', {
                    'mount_path': path,
                    'driver': 'Local',
                    'addition': json.dumps({'root': persist_dir}),
                    'order': 50 + index,
                    'status': 'work',
                    'remark': u'并发创建 %d' % index,
                }, token=token)
                if (obj or {}).get('code') != 200:
                    write_errors.append(u'create %s code=%r' % (
                        path, (obj or {}).get('code')))
                    return
                storage_id = ((obj or {}).get('data') or {}).get('id')
                resp, obj, raw = call('POST', '/api/admin/storage/delete',
                                      {'id': storage_id}, token=token)
                if (obj or {}).get('code') != 200:
                    write_errors.append(u'delete %s code=%r' % (
                        path, (obj or {}).get('code')))
            except Exception as exc:
                write_errors.append(u'creator %d: %r' % (index, exc))

        threads = []
        for index in range(4):
            thread = threading.Thread(target=creator, args=(index,))
            thread.setDaemon(True)
            thread.start()
            threads.append(thread)
        for thread in threads:
            thread.join(30)
        resp, obj, raw = call('GET', '/api/admin/storage/list', token=token)
        mounts = [item.get('mount_path')
                  for item in (((obj or {}).get('data') or {}).get('content') or [])]
        ok = (not write_errors and mounts == [u'/', u'/docs2'])
        record(u'并发 create/delete 不同挂载后列表干净', ok,
               u'errors=%r mounts=%r' % (write_errors[:3], mounts))

        # ---- 13. 非法 mount_path -> 400 -------------------------------------
        invalid_cases = [
            (u'重复挂载路径', {'mount_path': '/docs2', 'addition': docs_addition}),
            (u'不以 / 开头', {'mount_path': 'docs3', 'addition': docs_addition}),
            (u'含 ..', {'mount_path': '/a/../b', 'addition': docs_addition}),
            (u'含反斜杠', {'mount_path': '/bad\\name', 'addition': docs_addition}),
            (u'含 *', {'mount_path': '/bad*name', 'addition': docs_addition}),
            (u'多级挂载路径', {'mount_path': '/nested/deep',
                              'addition': docs_addition}),
            (u'Windows 保留名', {'mount_path': '/con', 'addition': docs_addition}),
            (u'第二个根挂载 /', {'mount_path': '/', 'addition': docs_addition}),
            (u'缺少 mount_path', {'addition': docs_addition}),
            (u'addition 非法 JSON', {'mount_path': '/bad-add', 'addition': '{oops'}),
            (u'addition.root 为空', {'mount_path': '/bad-root',
                                     'addition': json.dumps({'root': ''})}),
            (u'不支持的驱动', {'mount_path': '/bad-driver', 'driver': 'S3',
                              'addition': docs_addition}),
        ]
        bad = []
        for label, body in invalid_cases:
            resp, obj, raw = call('POST', '/api/admin/storage/create', body,
                                  token=token)
            code = (obj or {}).get('code')
            message = (obj or {}).get('message') or u''
            if resp.status != 400 or code != 400 or message == u'':
                bad.append(u'%s -> http=%d code=%r message=%r' % (
                    label, resp.status, code, message))
        record(u'非法 mount_path / addition -> 400 + 中文 message', not bad,
               u'; '.join(bad) if bad else u'%d 个用例 http 与 code 都是 400' % len(invalid_cases))

        # ---- 14. 鉴权 -------------------------------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/create', create_body)
        http_code = resp.status
        body_code = (obj or {}).get('code')
        ok = (http_code in (401, 403) and body_code in (401, 403))
        record(u'无 token 访问 create -> 401/403', ok,
               u'http=%d code=%r message=%r' % (http_code, body_code,
                                                (obj or {}).get('message')))

        resp, obj, raw = call('GET', '/api/admin/storage/list')
        ok = (resp.status in (401, 403) and (obj or {}).get('code') in (401, 403))
        record(u'无 token 访问 storage/list -> 401/403', ok,
               u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))

        resp, obj, raw = call('POST', '/api/admin/storage/create', create_body,
                              token='deadbeef.deadbeef')
        ok = (resp.status in (401, 403) and (obj or {}).get('code') in (401, 403))
        record(u'坏 token 访问 create -> 401/403', ok,
               u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))

        # ---- 15. get 不存在的 id -> 404 -------------------------------------
        resp, obj, raw = call('GET', '/api/admin/storage/get?id=99999',
                              token=token)
        ok = ((obj or {}).get('code') == 404)
        record(u'GET storage/get 不存在的 id -> 404', ok,
               u'code=%s message=%r' % ((obj or {}).get('code'),
                                        (obj or {}).get('message')))

        # ---- 16. delete (body 带 id) ---------------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/delete',
                              {'id': docs_id}, token=token)
        ok = ((obj or {}).get('code') == 200 and (obj or {}).get('data') is None)
        record(u'POST /api/admin/storage/delete (body.id)', ok,
               u'code=%s data=%r' % ((obj or {}).get('code'),
                                     (obj or {}).get('data')))

        resp, obj, raw = call('GET', '/api/admin/storage/list', token=token)
        listed = ((obj or {}).get('data') or {}).get('content') or []
        mounts = [item.get('mount_path') for item in listed]
        ok = (len(listed) == 1 and mounts == [u'/'])
        record(u'delete 后 storage/list 只剩根存储', ok, u'mounts=%r' % (mounts,))

        resp, obj, raw = fs_list('/')
        root_names = [it.get('name') for it in ((obj or {}).get('data') or {}).get('content') or []]
        resp2, obj2, raw2 = fs_list('/docs2')
        ok = ((obj or {}).get('code') == 200 and u'docs2' not in root_names and
              u'root-file.txt' in root_names and
              (obj2 or {}).get('code') == 404)
        record(u'delete 后 /api/fs/list 里对应目录立刻消失', ok,
               u'root_names=%r /docs2 code=%s' % (root_names, (obj2 or {}).get('code')))

        disk_cfg = read_json(cfg_path)
        disk_storages = disk_cfg.get('storages') or []
        disk_mounts = [item.get('mount_path') for item in disk_storages]
        ok = (len(disk_storages) == 1 and disk_mounts == [u'/'] and
              all(item.get('mount_path') != u'/docs2' for item in disk_storages))
        record(u'delete 后 config.json 里也没了', ok,
               u'storages_mounts=%r' % (disk_mounts,))

        # ---- 17. delete 用 query ?id= --------------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/create', {
            'mount_path': '/qtmp',
            'driver': 'Local',
            'addition': json.dumps({'root': persist_dir}),
            'order': 2,
            'status': 'work',
            'remark': u'query 删除用例',
        }, token=token)
        qtmp_id = ((obj or {}).get('data') or {}).get('id')
        resp, obj, raw = call('POST',
                              '/api/admin/storage/delete?id=%s' % qtmp_id,
                              None, token=token)
        ok = ((obj or {}).get('code') == 200 and
              (obj or {}).get('data') is None)
        record(u'POST /api/admin/storage/delete?id=N (query)', ok,
               u'id=%r code=%s' % (qtmp_id, (obj or {}).get('code')))

        resp, obj, raw = fs_list('/qtmp')
        ok = ((obj or {}).get('code') == 404)
        record(u'query 删除后 /qtmp 也消失', ok,
               u'code=%s' % ((obj or {}).get('code'),))

        # ---- 18. 重启后仍然生效 (持久化) -----------------------------------
        resp, obj, raw = call('POST', '/api/admin/storage/create', {
            'mount_path': '/persist',
            'driver': 'Local',
            'addition': json.dumps({'root': persist_dir}),
            'order': 3,
            'status': 'work',
            'remark': u'重启持久化用例',
        }, token=token)
        persist_id = ((obj or {}).get('data') or {}).get('id')
        created_ok = ((obj or {}).get('code') == 200)

        server.stop()
        try:
            port2 = server.start()
            client2 = Client(port2)

            def call2(method, path, payload=None, token=None):
                return client2.json_api(method, path, payload, token)

            resp, obj, raw = call2('POST', '/api/auth/login',
                                   {'username': 'admin', 'password': 'admin'})
            token2 = ((obj or {}).get('data') or {}).get('token') or u''
            resp, obj, raw = call2('GET', '/api/admin/storage/list',
                                   token=token2)
            listed = ((obj or {}).get('data') or {}).get('content') or []
            mounts = [item.get('mount_path') for item in listed]
            resp2, obj2, raw2 = call2('POST', '/api/fs/list',
                                      {'path': '/persist', 'page': 1,
                                       'per_page': 0})
            pnames = [it.get('name') for it in
                      ((obj2 or {}).get('data') or {}).get('content') or []]
            ok = (created_ok and u'/persist' in mounts and
                  (obj2 or {}).get('code') == 200 and pnames == [u'keep.txt'])
            record(u'重启进程后 /persist 还在且可访问 (持久化)', ok,
                   u'created=%s mounts=%r /persist code=%s names=%r' % (
                       created_ok, mounts, (obj2 or {}).get('code'), pnames))

            resp3, obj3, raw3 = call2('POST', '/api/fs/search',
                                      {'parent': '/', 'keywords': 'keep',
                                       'scope': 0, 'page': 1, 'per_page': 20})
            hits = ((obj3 or {}).get('data') or {}).get('content') or []
            ok = ((obj3 or {}).get('code') == 200 and len(hits) == 1 and
                  hits[0].get('name') == u'keep.txt' and
                  hits[0].get('parent') == u'/persist')
            record(u'搜索 / 时能搜到挂载目录里的文件', ok,
                   u'code=%s hits=%r' % ((obj3 or {}).get('code'),
                                         [(h.get('name'), h.get('parent')) for h in hits]))

            resp, obj, raw = call2('POST', '/api/admin/storage/delete',
                                   {'id': persist_id}, token=token2)
            ok = ((obj or {}).get('code') == 200)
            record(u'重启后删除 /persist', ok,
                   u'code=%s' % ((obj or {}).get('code'),))
        except Exception as exc:
            record(u'重启进程后 /persist 还在且可访问 (持久化)', False,
                   repr(exc))

        disk_cfg = read_json(cfg_path)
        disk_mounts = [item.get('mount_path')
                       for item in (disk_cfg.get('storages') or [])]
        ok = (u'/persist' not in disk_mounts)
        record(u'最终 config.json 只剩根存储', ok,
               u'mounts=%r' % (disk_mounts,))

    except Exception:
        import traceback
        record(u'脚本未预期异常', False, traceback.format_exc())
    finally:
        server.stop()
        log = server.read_log()
        say('-' * 72)
        say(u'服务日志末尾 8 行:')
        lines = log.splitlines()
        for line in lines[-8:]:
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
