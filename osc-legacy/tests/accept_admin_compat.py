# -*- coding: utf-8 -*-
"""admin 接口形状兼容性测试 (CPython 2.6 可跑, 只用标准库)。

两件事:
  1) 模拟桌面端 osc-desktop/legacy/src/StorageApi.cs 的真实调用与解析逻辑,
     逐个断言 list/create/enable/load_all/update/disable/delete 的返回能被它解析。
  2) 模拟 web/admin.js 与 web/compat/admin.html 的真实读取方式
     (driver/list 按对象取 data[驱动名], storage/list 与 user/list 读 data.content)。

用法 (在项目根目录):
    python tests\\accept_admin_compat.py
    python tests\\accept_admin_compat.py --keep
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


def storage_api_parse(result):
    """StorageApi.Load() 的解析逻辑 (py 版):
       先 Json.Array(data) —— 只有 data 是数组才非空;
       为空时再读 data.content。"""
    data = (result or {}).get('data')
    items = data if isinstance(data, list) else []
    if not items and isinstance(data, dict):
        items = data.get('content') or []
    return items


def main(argv):
    keep = '--keep' in argv
    base = tempfile.mkdtemp(prefix='oscadminshape_')
    data_root = os.path.join(base, 'storageroot')
    os.makedirs(data_root)
    f = open(os.path.join(data_root, 'hello.txt'), 'wb')
    try:
        f.write('hello\n')
    finally:
        f.close()

    cfg_path = os.path.join(base, 'config.json')
    write_json(cfg_path, {
        'admin_user': 'admin',
        'admin_password': 'admin',
        'host': HOST,
        'port': 9178,
        'roots': [data_root],
        'web_dir': os.path.join(ROOT, 'web'),
        'log_file': '',
        'token_ttl_seconds': 3600,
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

        # StorageApi.EnsureToken: POST /api/auth/login {username,password}
        resp, obj = call('POST', '/api/auth/login',
                         {'username': 'admin', 'password': 'admin'})
        token = ((obj or {}).get('data') or {}).get('token') or u''
        record(u'EnsureToken: 登录拿 token',
               (obj or {}).get('code') == 200 and token != u'',
               u'code=%s token_len=%d' % ((obj or {}).get('code'), len(token)))

        # admin.js: driver/list 必须是对象, data[驱动名] 能取到完整描述
        resp, obj = call('GET', '/api/admin/driver/list', token=token)
        drivers = (obj or {}).get('data')
        local = drivers.get('Local') if isinstance(drivers, dict) else None
        common = (local or {}).get('common') or []
        additional = (local or {}).get('additional') or []
        ok = (not isinstance(drivers, list) and isinstance(drivers, dict) and
              local is not None and local.get('name') == 'Local' and
              len([x for x in common if x.get('name') == 'mount_path']) == 1 and
              len([x for x in additional
                   if x.get('name') == 'root_folder_path']) == 1 and
              isinstance(local.get('config'), dict))
        record(u'admin.js: data[驱动名] 能取到完整驱动描述', ok,
               u'is_list=%s keys=%r common=%r additional=%r' % (
                   isinstance(drivers, list),
                   list(drivers.keys()) if isinstance(drivers, dict) else None,
                   [x.get('name') for x in common],
                   [x.get('name') for x in additional]))

        # driver/info: compat/admin.html 读 data.common / data.additional / data.config
        resp, obj = call('GET', '/api/admin/driver/info?driver=Local', token=token)
        info = (obj or {}).get('data') or {}
        ok = (isinstance(info.get('common'), list) and
              isinstance(info.get('additional'), list) and
              isinstance(info.get('config'), dict) and
              len([x for x in info.get('additional')
                   if x.get('name') == 'root_folder_path']) == 1 and
              len([x for x in info.get('common')
                   if x.get('name') == 'mount_path']) == 1)
        record(u'compat: driver/info 的 common/additional/config', ok,
               u'common=%r additional=%r' % (
                   [x.get('name') for x in (info.get('common') or [])],
                   [x.get('name') for x in (info.get('additional') or [])]))

        # StorageApi.Load: GET list?page=1&per_page=100 -> 两种形状都解析
        resp, obj = call('GET', '/api/admin/storage/list?page=1&per_page=100',
                         token=token)
        items = storage_api_parse(obj)
        ok = ((obj or {}).get('code') == 200 and len(items) == 1 and
              items[0].get('mount_path') == '/')
        record(u'StorageApi.Load: list?page=1&per_page=100 解析成功', ok,
               u'items=%d mounts=%r' % (len(items),
                                        [it.get('mount_path') for it in items]))

        # StorageApi.CreateLocal: 构造与 C# 完全一致的 body
        folder = data_root
        name = os.path.basename(folder.rstrip('\\/')) or 'storage'
        mount = '/' + name
        addition = json.dumps({'root': folder, 'root_folder_path': folder},
                              ensure_ascii=False)
        create_body = {
            'mount_path': mount,
            'driver': 'Local',
            'order': 0,
            'remark': u'',
            'status': 'work',
            'disabled': False,
            'addition': addition,
            'readonly': False,
        }
        resp, obj = call('POST', '/api/admin/storage/create', create_body,
                         token=token)
        created_id = ((obj or {}).get('data') or {}).get('id')
        ok = ((obj or {}).get('code') == 200 and isinstance(created_id, int) and
              created_id > 0 and
              ((obj or {}).get('data') or {}).get('mount_path') == mount)
        record(u'StorageApi.CreateLocal: create 的 body 被接受', ok,
               u'code=%s id=%r mount=%r' % ((obj or {}).get('code'), created_id,
                                            ((obj or {}).get('data') or {}).get('mount_path')))

        # StorageApi.PostId: body {"id":N} + query ?id=N
        resp, obj = call('POST',
                         '/api/admin/storage/enable?id=%d' % created_id,
                         {'id': created_id}, token=token)
        ok = ((obj or {}).get('code') == 200 and
              ((obj or {}).get('data') or {}).get('status') == 'work')
        record(u'StorageApi.PostId: enable (body+query id)', ok,
               u'code=%s status=%r' % ((obj or {}).get('code'),
                                       ((obj or {}).get('data') or {}).get('status')))

        # StorageApi: PostNoBody /api/admin/storage/load_all
        resp, obj = call('POST', '/api/admin/storage/load_all', None, token=token)
        loaded = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and isinstance(loaded, dict) and
              isinstance(loaded.get('content'), list))
        record(u'StorageApi: load_all (无 body) 返回 200', ok,
               u'code=%s content=%d' % ((obj or {}).get('code'),
                                        len(loaded.get('content') or [])))

        # StorageApi.Load 再看一次
        resp, obj = call('GET', '/api/admin/storage/list?page=1&per_page=100',
                         token=token)
        items = storage_api_parse(obj)
        found = None
        for it in items:
            if it.get('id') == created_id:
                found = it
                break
        ok = (found is not None and found.get('driver') == 'Local' and
              isinstance(found.get('addition'), basestring) and
              isinstance(found.get('disabled'), bool) and
              isinstance(found.get('order'), int) and
              found.get('modified') != '')
        record(u'StorageApi.Load: 新存储的字段完整', ok, u'item=%r' % (found,))

        # StorageApi.Update: 带 modified 的完整 body
        update_body = {
            'id': created_id,
            'mount_path': mount + '-renamed',
            'driver': 'Local',
            'addition': found.get('addition') if found else addition,
            'order': 5,
            'status': 'work',
            'remark': u'desktop 改名',
            'disabled': False,
            'modified': found.get('modified') if found else u'',
        }
        resp, obj = call('POST', '/api/admin/storage/update', update_body,
                         token=token)
        updated = (obj or {}).get('data') or {}
        ok = ((obj or {}).get('code') == 200 and
              updated.get('mount_path') == mount + '-renamed' and
              updated.get('order') == 5 and
              updated.get('remark') == u'desktop 改名')
        record(u'StorageApi.Update: update 的 body 被接受', ok,
               u'code=%s mount=%r order=%r' % (
                   (obj or {}).get('code'), updated.get('mount_path'),
                   updated.get('order')))

        # StorageApi.SetEnabled(false) + Load
        resp, obj = call('POST',
                         '/api/admin/storage/disable?id=%d' % created_id,
                         {'id': created_id}, token=token)
        resp2, obj2 = call('GET', '/api/admin/storage/list?page=1&per_page=100',
                           token=token)
        items = storage_api_parse(obj2)
        found = None
        for it in items:
            if it.get('id') == created_id:
                found = it
                break
        ok = ((obj or {}).get('code') == 200 and found is not None and
              found.get('disabled') is True and found.get('status') == 'disabled')
        record(u'StorageApi.SetEnabled(false) 后 Load 能看到 disabled', ok,
               u'code=%s item=%r' % ((obj or {}).get('code'), found))

        # compat/admin.html: storage/list 读 data.content
        resp, obj = call('GET', '/api/admin/storage/list', token=token)
        data = (obj or {}).get('data') or {}
        ok = (isinstance(data, dict) and isinstance(data.get('content'), list) and
              data.get('total') == len(data.get('content') or []))
        record(u'compat: storage/list 的 data.content 可分页读', ok,
               u'content=%d total=%r' % (len(data.get('content') or []),
                                         data.get('total')))

        # admin.js/compat: user/list 读 data.content
        resp, obj = call('GET', '/api/admin/user/list', token=token)
        data = (obj or {}).get('data') or {}
        users = data.get('content') or []
        ok = ((obj or {}).get('code') == 200 and isinstance(users, list) and
              data.get('total') == len(users) and len(users) == 1 and
              users[0].get('id') == 1 and users[0].get('username') == 'admin')
        record(u'admin.js/compat: user/list 的 data.content', ok,
               u'code=%s total=%r users=%r' % (
                   (obj or {}).get('code'), data.get('total'),
                   [u.get('username') for u in users]))

        # StorageApi.Delete + Load
        resp, obj = call('POST',
                         '/api/admin/storage/delete?id=%d' % created_id,
                         {'id': created_id}, token=token)
        resp2, obj2 = call('GET', '/api/admin/storage/list?page=1&per_page=100',
                           token=token)
        items = storage_api_parse(obj2)
        ok = ((obj or {}).get('code') == 200 and
              (obj or {}).get('data') is None and
              len([it for it in items if it.get('id') == created_id]) == 0 and
              len(items) == 1)
        record(u'StorageApi.Delete 后 Load 列表干净', ok,
               u'code=%s items=%d' % ((obj or {}).get('code'), len(items)))

        # load_all 真的会重读 config.json (admin.js 的"重新加载全部")
        cfg = json.loads(open(cfg_path, 'rb').read().decode('utf-8'))
        cfg.setdefault('storages', []).append({
            'id': 9,
            'mount_path': '/external',
            'driver': 'Local',
            'addition': json.dumps({'root': data_root}),
            'order': 9,
            'status': 'work',
            'remark': u'手工写进 config',
            'disabled': False,
            'modified': u'2026-01-01T00:00:00+08:00',
        })
        write_json(cfg_path, cfg)
        resp, obj = call('POST', '/api/admin/storage/load_all', None, token=token)
        resp2, obj2 = call('GET', '/api/admin/storage/list?page=1&per_page=100',
                           token=token)
        items = storage_api_parse(obj2)
        mounts = [it.get('mount_path') for it in items]
        resp3, obj3 = call('POST', '/api/fs/list',
                           {'path': '/', 'page': 1, 'per_page': 0})
        root_names = [it.get('name')
                      for it in ((obj3 or {}).get('data') or {}).get('content') or []]
        ok = ((obj or {}).get('code') == 200 and u'/external' in mounts and
              u'external' in root_names)
        record(u'load_all 重读 config.json 后新挂载立即生效', ok,
               u'code=%s mounts=%r root_names=%r' % (
                   (obj or {}).get('code'), mounts, root_names))

        # 鉴权: 无 token 的 admin 接口不能裸奔
        for path in ('/api/admin/storage/list', '/api/admin/user/list'):
            resp, obj = call('GET', path)
            ok = (resp.status in (401, 403) and
                  (obj or {}).get('code') in (401, 403))
            record(u'无 token ' + path + ' -> 401/403', ok,
                   u'http=%d code=%r' % (resp.status, (obj or {}).get('code')))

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
