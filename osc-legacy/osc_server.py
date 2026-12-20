# -*- coding: utf-8 -*-
"""osc-legacy -- OpenStarCloud 轻量兼容后端 (第一里程碑)

目标环境: Windows 2000 / XP 上的 CPython 2.6, 以及测试环境 CPython 2.7。
只使用标准库, 不依赖任何第三方包。

实现的接口 (与 OpenList 前端接口兼容):
    GET  /api/public/settings
    POST /api/auth/login
    POST /api/auth/logout          (附带, 3 行)
    GET  /api/me
    POST /api/fs/list
    POST /api/fs/get
    GET  /api/site-custom-content  (附带, 页头/页脚自定义)
    GET  /api/admin/storage/list | get
    POST /api/admin/storage/create | update | delete | enable | disable
    GET  /api/admin/driver/list | info
    GET  /d/<path>                 下载, 支持 Range / 206
    GET  /p/<path>                 预览, 同一套文件管线, Content-Disposition: inline
    GET  / , /compat/...           静态前端 (ES5 标准版 + ES3 兼容版)

存储 (storages) 存在 config.json 里, 运行时增删改会立即重建挂载表;
旧的 roots 配置在首次启动时自动回填成一条 mount_path='/' 的存储。

统一返回体: {"code":200,"message":"success","data":...}
"""

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import shutil
import socket
import stat as statmod
import sys
import threading
import time
import traceback
from urlparse import parse_qs, urlsplit
from urllib import quote, unquote

from BaseHTTPServer import BaseHTTPRequestHandler, HTTPServer
from SocketServer import ThreadingMixIn

SERVER_NAME = 'osc-legacy'
# 自研 legacy 后端的对外版本号（不再沿用 OpenList 的版本号）。
# /api/public/settings 的 version、admin 设置页里只读的 version 项、
# HTTP Server 头都用这一个值。
VERSION = 'v0.1.0-legacy'
APP_VERSION = VERSION

GUEST_PERMISSION = 5376      # 与前端注释一致: 游客 5376, 没有 bit3(8) 写权限
ADMIN_PERMISSION = 4294967295
ROLE_GUEST = 0
ROLE_ADMIN = 2

MAX_JSON_BODY = 1024 * 1024
CHUNK_SIZE = 64 * 1024
PORT_FALLBACK_SPAN = 20
RANGE_UNSATISFIABLE = object()

# ---------------------------------------------------------------------------
# 日志
# ---------------------------------------------------------------------------

_LOG_LOCK = threading.Lock()
LOG_FILE = None
LOG_ECHO = True


def _now_text():
    return time.strftime('%Y-%m-%d %H:%M:%S', time.localtime())


def _emit(text):
    if not LOG_ECHO:
        return
    enc = getattr(sys.stdout, 'encoding', None) or 'utf-8'
    try:
        data = text.encode(enc, 'replace')
    except Exception:
        data = text.encode('utf-8', 'replace')
    try:
        sys.stdout.write(data + '\n')
        sys.stdout.flush()
    except Exception:
        pass


def log(msg, level='INFO'):
    """写一行日志。msg 可以是 str 或 unicode; 任何情况下都不记录 token。"""
    if not isinstance(msg, unicode):
        try:
            msg = msg.decode('utf-8', 'replace')
        except Exception:
            msg = unicode(msg)
    text = u'%s [%s] %s' % (_now_text(), level, msg)
    if LOG_ECHO:
        _emit(text)
    fn = LOG_FILE
    if fn:
        with _LOG_LOCK:
            try:
                f = open(fn, 'ab')
                try:
                    f.write(text.encode('utf-8') + '\n')
                finally:
                    f.close()
            except Exception:
                pass


def redact_url(text):
    """访问日志里去掉 query, 避免把 sign / token 写进日志。"""
    if '?' in text:
        return text.split('?', 1)[0] + '?<redacted>'
    return text


# ---------------------------------------------------------------------------
# 异常
# ---------------------------------------------------------------------------

class ApiError(Exception):
    """业务错误。code 进返回体, http_status 进状态行 (API 默认 200)。"""

    def __init__(self, code, message, http_status=None):
        Exception.__init__(self, message)
        self.code = code
        self.message = message
        self.http_status = http_status


# ---------------------------------------------------------------------------
# 文本/编码工具
# ---------------------------------------------------------------------------

def exc_text(exc):
    """异常 -> unicode。py2 里 str(exc) 常是 mbcs 字节, 直接塞进 u'' 会炸。"""
    if exc is None:
        return u''
    if isinstance(exc, unicode):
        return exc
    text = str(exc)
    for encoding in ('utf-8', 'mbcs'):
        try:
            return text.decode(encoding)
        except Exception:
            continue
    return text.decode('latin-1', 'replace')


def to_unicode(value):
    if value is None:
        return u''
    if isinstance(value, unicode):
        return value
    if isinstance(value, str):
        try:
            return value.decode('utf-8')
        except UnicodeDecodeError:
            try:
                return value.decode('mbcs', 'replace')
            except Exception:
                return value.decode('latin-1', 'replace')
    return unicode(value)


def _const_eq(a, b):
    """常数时间比较 (2.6 没有 hmac.compare_digest)。"""
    if a is None or b is None:
        return False
    if not isinstance(a, str):
        a = str(a)
    if not isinstance(b, str):
        b = str(b)
    if len(a) != len(b):
        return False
    diff = 0
    for i in range(len(a)):
        diff |= ord(a[i]) ^ ord(b[i])
    return diff == 0


def _to_int(value, default):
    try:
        if isinstance(value, bool):
            return int(value)
        if isinstance(value, (int, long)):
            return int(value)
        if isinstance(value, float):
            return int(value)
        if isinstance(value, basestring):
            text = value.strip()
            if text == '':
                return default
            return int(float(text))
    except (TypeError, ValueError):
        return default
    return default


def json_bytes(obj):
    text = json.dumps(obj, ensure_ascii=False)
    if isinstance(text, unicode):
        return text.encode('utf-8')
    return text


def rfc3339(ts):
    """本地时间 -> 2026-07-04T17:59:47.123456+08:00"""
    try:
        ts = float(ts)
    except (TypeError, ValueError):
        ts = 0.0
    lt = time.localtime(ts)
    frac = int(round((ts - int(ts)) * 1000000))
    if frac >= 1000000:
        frac = 999999
    if lt.tm_isdst and time.daylight:
        offset = -time.altzone
    else:
        offset = -time.timezone
    if offset >= 0:
        sign = '+'
    else:
        sign = '-'
        offset = -offset
    return '%s.%06d%s%02d:%02d' % (
        time.strftime('%Y-%m-%dT%H:%M:%S', lt),
        frac,
        sign,
        offset // 3600,
        (offset % 3600) // 60,
    )


def url_quote_path(vpath):
    """unicode 虚拟路径 -> 百分号编码的 ASCII 路径, 保留 '/'。"""
    segs = [s for s in vpath.split(u'/') if s]
    if not segs:
        return '/'
    out = []
    for seg in segs:
        out.append(quote(seg.encode('utf-8'), safe=''))
    return '/' + '/'.join(out)


def decode_url_path(raw):
    """百分号编码的 str 路径 -> unicode。'+' 保持字面 '+' (不用 unquote_plus)。"""
    if not isinstance(raw, str):
        raw = str(raw)
    data = unquote(raw)
    try:
        return data.decode('utf-8')
    except UnicodeDecodeError:
        return data.decode('utf-8', 'replace')


CONTENT_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.htm': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.bmp': 'image/bmp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.pdf': 'application/pdf',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.zip': 'application/zip',
    '.7z': 'application/x-7z-compressed',
    '.rar': 'application/x-rar-compressed',
    '.gz': 'application/gzip',
    '.tar': 'application/x-tar',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.apk': 'application/vnd.android.package-archive',
}


def guess_content_type(name):
    ext = os.path.splitext(name)[1].lower()
    ctype = CONTENT_TYPES.get(ext)
    if ctype:
        return ctype
    try:
        guessed = mimetypes.guess_type(name)[0]
    except Exception:
        guessed = None
    if guessed:
        # IE5 只认 text/javascript; 系统 mimetypes 可能给出 application/javascript
        if guessed in ('application/javascript', 'application/x-javascript'):
            return 'text/javascript; charset=utf-8'
        if guessed.startswith('text/'):
            return guessed + '; charset=utf-8'
        return guessed
    return 'application/octet-stream'


def content_disposition(disposition, filename):
    """RFC 5987: ASCII 兜底 + filename*=UTF-8''..."""
    name = to_unicode(filename)
    ascii_name = name.encode('ascii', 'replace')
    ascii_name = ascii_name.replace('"', '_').replace('\\', '_')
    ascii_name = ascii_name.replace('\r', '_').replace('\n', '_')
    encoded = quote(name.encode('utf-8'), safe='')
    return '%s; filename="%s"; filename*=UTF-8\'\'%s' % (disposition, ascii_name, encoded)


# ---------------------------------------------------------------------------
# 配置
# ---------------------------------------------------------------------------

# 站点设置: /api/admin/setting/* 与 /api/public/settings 共用同一份默认值。
# 布尔字段在 config.json 里永远是 JSON 布尔 (不是 "true" 字符串), 免得两个接口
# 一个返回 bool 一个返回 str。
SETTING_STRING_FIELDS = ('site_title', 'announcement', 'site_header', 'site_footer',
                         'favicon')
SETTING_BOOL_FIELDS = ('allow_indexed', 'allow_mounted')
SETTING_EDITABLE_FIELDS = SETTING_STRING_FIELDS + SETTING_BOOL_FIELDS
# 只读字段: 可以出现在请求体里 (前端会把整个 settings 数组回传), 但不会写入。
SETTING_READONLY_FIELDS = ('version',)

SETTING_DEFAULTS = {
    'site_title': u'OpenStarCloud',
    'announcement': u'',
    'site_header': u'',
    'site_footer': u'',
    'favicon': u'',
    'allow_indexed': True,
    'allow_mounted': True,
}

# OpenList 式表单元数据 (key, 类型, 分组, 组内序号, flag=2 表示只读)。
# 用 setting_items() 展开成数组, 就是 /api/admin/setting/list 的 data 本体:
# 自带前端 (admin.js / compat/admin.html) 按这个形状渲染, 不用改前端。
# 旧的对象形态 {字段: 值} 保留在 GET /api/admin/setting/obj。
SETTING_ITEM_DEFS = (
    ('site_title', 'string', 1, 0, 0),
    ('announcement', 'text', 1, 1, 0),
    ('favicon', 'string', 1, 2, 0),
    ('site_header', 'text', 1, 3, 0),
    ('site_footer', 'text', 1, 4, 0),
    ('allow_indexed', 'bool', 2, 0, 0),
    ('allow_mounted', 'bool', 2, 1, 0),
    ('version', 'string', 2, 2, 2),
)

CONFIG_DEFAULTS = {
    'port': 9178,
    'host': '0.0.0.0',
    'roots': ['testdata'],
    'admin_user': 'admin',
    'admin_password': 'admin',
    'version': APP_VERSION,
    'web_dir': 'web',
    'token_secret': '',
    'token_ttl_seconds': 7 * 24 * 3600,
    'log_file': 'logs/osc-server.log',
    'download_chunk_size': CHUNK_SIZE,
    'search_max_depth': 12,
    'search_max_nodes': 20000,
    'search_max_results': 2000,
    'search_max_seconds': 3.0,
    # 元数据 (/api/admin/meta/*), 每条一个 dict, 见 normalize_meta()
    'metas': [],
    # 搜索是否在"索引可用"时走索引; 关闭则始终现场遍历
    'search_use_index': True,
    # 索引线程每处理一个目录后 sleep 多少毫秒 (0 = 全速), 用于给后台任务降速
    'index_throttle_ms': 0,
}
CONFIG_DEFAULTS.update(SETTING_DEFAULTS)


# ---------------------------------------------------------------------------
# 站点设置: 归一化与返回体
# ---------------------------------------------------------------------------

def setting_value(cfg, key):
    """读一个设置项并按字段类型归一化: 布尔字段永远返回 bool。"""
    if key in SETTING_BOOL_FIELDS:
        return _to_bool(cfg.get(key), bool(SETTING_DEFAULTS.get(key, False)))
    raw = cfg.get(key)
    if raw is None:
        return SETTING_DEFAULTS.get(key, u'')
    return to_unicode(raw)


def setting_item_value(cfg, key):
    """data.items 里的 value: OpenList 前端按字符串处理, 布尔给 "true"/"false"。"""
    if key in SETTING_BOOL_FIELDS:
        if setting_value(cfg, key):
            return u'true'
        return u'false'
    if key == 'version':
        return to_unicode(cfg.get('version') or APP_VERSION)
    return setting_value(cfg, key)


def setting_items(cfg):
    """OpenList 数组形态: 每个设置项一个 dict。

    这就是 /api/admin/setting/list 的 data 本体: 自带前端 (admin.js /
    compat/admin.html) 直接 for 循环遍历 data, 用每一项的 type 决定控件,
    flag == 2 表示只读。
    """
    items = []
    for key, kind, group, index, flag in SETTING_ITEM_DEFS:
        items.append({
            'key': key,
            'value': setting_item_value(cfg, key),
            'type': kind,
            'group': group,
            'index': index,
            'flag': flag,
        })
    return items


def setting_object(cfg):
    """对象形态: {字段: 原生类型值} + version (旧契约里的字段部分)。"""
    data = {}
    for key in SETTING_EDITABLE_FIELDS:
        data[key] = setting_value(cfg, key)
    data['version'] = to_unicode(cfg.get('version') or APP_VERSION)
    return data


def setting_payload(cfg, ignored=None):
    """旧的对象形态返回体 (字段 + items + ignored)。

    /api/admin/setting/list 的 data 改成数组后, 这个形态仍然完整保留:
    GET /api/admin/setting/obj 直接返回它, save / default 的返回体也还是它,
    所以之前按 {字段: 值} 写的调用方不会丢数据。
    """
    data = setting_object(cfg)
    data['items'] = setting_items(cfg)
    data['ignored'] = list(ignored or [])
    return data


SETTING_GROUPS = dict([(item[0], item[2]) for item in SETTING_ITEM_DEFS])


def setting_body_to_map(body):
    """请求体既可以是 {字段: 值}, 也可以是 OpenList 式 [{key,value}, ...]。"""
    if isinstance(body, list):
        result = {}
        for item in body:
            if not isinstance(item, dict):
                continue
            key = to_unicode(item.get('key') or u'').strip()
            if key and key not in result:
                result[key] = item.get('value')
        return result
    if isinstance(body, dict):
        return body
    raise ApiError(400, u'settings 请求体必须是对象或数组', 400)


def setting_updates_from_body(cfg, body):
    """只挑出可写字段; 返回 (updates, ignored), 未传的字段不动。"""
    source = setting_body_to_map(body)
    updates = {}
    ignored = []
    for key in source.keys():
        text = to_unicode(key).strip()
        if text in SETTING_EDITABLE_FIELDS:
            if text in SETTING_BOOL_FIELDS:
                updates[text] = _to_bool(source[key], setting_value(cfg, text))
            else:
                updates[text] = to_unicode(source[key])
            continue
        if text not in ignored:
            ignored.append(text)
    ignored.sort()
    return updates, ignored


# ---------------------------------------------------------------------------
# 元数据 (Meta): 归一化 / 最近前缀匹配 / 列表加工
#
# 语义对齐参考实现 (OpenLFPanNext/api/acl.py):
#   - 匹配只按路径前缀, 取最长的一条 (父路径的元数据对子路径有效, 更具体的优先);
#   - 字段是否作用于子目录再看各自的 _sub 开关;
#   - hide 用正则过滤"当前目录列表里"的条目, readme/header 覆盖返回给前端的字段。
# 与参考实现的唯一差别: 没传 _sub 时默认 True (父元数据默认往下生效),
# 显式传 false 时只作用于该路径自身。
# ---------------------------------------------------------------------------

# 前端表单用短别名, 配置里两种写法都认
META_SUB_ALIASES = {
    'write_sub': 'w_sub',
    'hide_sub': 'h_sub',
    'readme_sub': 'r_sub',
    'password_sub': 'p_sub',
}

# 落进 config.json 的字段 (顺序固定, 便于人读)
META_FIELDS = ('id', 'path', 'password', 'password_sub', 'write', 'write_sub',
               'hide', 'hide_sub', 'readme', 'readme_sub', 'header', 'header_sub',
               'read_users', 'read_users_sub', 'write_users', 'write_users_sub')


def meta_users(value):
    """read_users / write_users 统一成去重后的整数列表, 非法项跳过。"""
    result = []
    if isinstance(value, basestring):
        value = value.split(u',')
    for item in (value or []):
        num = _to_int(item, None)
        if num is None or num in result:
            continue
        result.append(num)
    return result


def normalize_meta(raw, fallback_id=0, strict=False):
    """把一条配置 / 请求体补全成固定结构; 无法使用时返回 None。

    strict=True (来自接口调用) 时 hide 正则写坏直接 400;
    strict=False (来自 config.json) 时丢掉这个字段, 不让整站列表挂掉。
    """
    if not isinstance(raw, dict):
        return None
    raw_path = to_unicode(raw.get('path') or u'').strip()
    if raw_path == u'':
        return None
    try:
        path = normalize_vpath(raw_path)
    except ApiError:
        return None
    hide = to_unicode(raw.get('hide') or u'')
    pattern = None
    if hide != u'':
        try:
            pattern = re.compile(hide)
        except re.error as exc:
            if strict:
                raise ApiError(400, u'hide 不是合法的正则: %s' % exc_text(exc), 400)
            log(u'元数据 %s 的 hide 正则非法, 已忽略该字段: %s'
                % (path, exc_text(exc)), 'WARN')
            hide = u''
            pattern = None

    def sub(name):
        value = raw.get(name)
        alias = META_SUB_ALIASES.get(name)
        if value is None and alias is not None:
            value = raw.get(alias)
        if value is None:
            return True
        return _to_bool(value, True)

    meta = {
        'id': _to_int(raw.get('id'), fallback_id),
        'path': path,
        'password': to_unicode(raw.get('password') or u''),
        'password_sub': sub('password_sub'),
        'write': _to_bool(raw.get('write'), False),
        'write_sub': sub('write_sub'),
        'hide': hide,
        'hide_sub': sub('hide_sub'),
        'readme': to_unicode(raw.get('readme') or u''),
        'readme_sub': sub('readme_sub'),
        'header': to_unicode(raw.get('header') or u''),
        'header_sub': sub('header_sub'),
        'read_users': meta_users(raw.get('read_users')),
        'read_users_sub': sub('read_users_sub'),
        'write_users': meta_users(raw.get('write_users')),
        'write_users_sub': sub('write_users_sub'),
        '_pattern': pattern,
    }
    if meta['id'] <= 0:
        meta['id'] = 0
    return meta


def normalize_metas(raw_items):
    """config 里的 metas 数组 -> 归一化列表 (id 缺失或重复时自动补)。"""
    metas = []
    used = []
    if not isinstance(raw_items, list):
        return metas
    for item in raw_items:
        meta = normalize_meta(item, 0, strict=False)
        if meta is None:
            continue
        if meta['id'] <= 0 or meta['id'] in used:
            meta['id'] = max(used + [0]) + 1
        used.append(meta['id'])
        metas.append(meta)
    return metas


def meta_to_config(meta):
    """归一化结构 -> 写进 config.json 的纯数据 (去掉 _pattern / 别名)。"""
    data = {}
    for key in META_FIELDS:
        value = meta.get(key)
        if key in ('read_users', 'write_users'):
            data[key] = list(value or [])
        elif key in ('id',):
            data[key] = int(value or 0)
        else:
            data[key] = value
    return data


def meta_public(meta):
    """返回给前端的结构: 规范字段 + OpenList 短别名。"""
    data = meta_to_config(meta)
    data['p_sub'] = bool(meta.get('password_sub'))
    data['w_sub'] = bool(meta.get('write_sub'))
    data['h_sub'] = bool(meta.get('hide_sub'))
    data['r_sub'] = bool(meta.get('readme_sub'))
    return data


def find_meta(metas, vpath):
    """最近前缀匹配: path 是当前路径的前缀 (或相等), 取最长的一条。"""
    target = vpath
    best = None
    for meta in metas:
        root = meta['path']
        if root == u'/':
            matched = True
        else:
            matched = (target == root or target.startswith(root + u'/'))
        if matched and (best is None or len(root) > len(best['path'])):
            best = meta
    return best


def meta_applies(meta, name, vpath):
    """字段是否作用于当前路径: 精确命中, 或该字段的 _sub 为真。"""
    if vpath == meta['path']:
        return True
    return bool(meta.get(name + '_sub'))


def meta_filter_hide(meta, vpath, items):
    """按 hide 正则过滤列表项 (名字匹配即隐藏)。"""
    if meta is None or not meta['hide'] or meta['_pattern'] is None:
        return items
    if not meta_applies(meta, 'hide', vpath):
        return items
    pattern = meta['_pattern']
    kept = []
    for item in items:
        name = item.get('name') or u''
        if pattern.search(name):
            continue
        kept.append(item)
    return kept


def meta_display(meta, vpath):
    """readme / header 覆盖; None 表示沿用默认 (空字符串不覆盖)。"""
    if meta is None:
        return None, None
    readme = None
    header = None
    if meta['readme'] and meta_applies(meta, 'readme', vpath):
        readme = meta['readme']
    if meta['header'] and meta_applies(meta, 'header', vpath):
        header = meta['header']
    return readme, header


def _vpath_name(vpath):
    """'/a/b' -> 'b'; '/' -> ''。"""
    text = to_unicode(vpath or u'/')
    if text == u'/' or text == u'':
        return u''
    idx = text.rfind(u'/')
    if idx < 0:
        return text
    return text[idx + 1:]


class MetaHideChecker(object):
    """判断"某个完整虚拟路径是否被 hide 隐藏", 一次请求建一次。

    判定语义完全沿用 /api/fs/list 已有的那套 (find_meta / meta_applies /
    hide 正则按名字过滤): 列目录 D 时, 由 find_meta(D) 命中的那条元数据决定
    hide 是否过滤 D 里的名字, 且只有 D == meta.path 或 meta.hide_sub 为真时
    才生效。要判断完整路径 P 是否不可见, 就沿 P 的祖先链逐级套用同一判定:
    任一级的"父目录 + 该级名字"命中, P 就不可见。于是:

      - 父目录被隐藏时, 其下所有条目都算被隐藏 (判定基于完整虚拟路径,
        不是只拿最后一段文件名去匹配);
      - _sub=false 的元数据只作用于它自己那一级, 和 list 完全一致。

    性能: 元数据先按 path 建字典做"路径前缀筛选", 每个路径只做 O(深度) 次
    字典查找; 只有真的命中带 hide 的元数据时才跑一次正则。没有 hide 元数据
    时 hidden() 直接返回 False, 不留正则开销。
    """

    def __init__(self, metas):
        self._by_path = {}
        self.enabled = False
        for meta in metas or []:
            self._by_path[meta['path']] = meta
            if meta.get('hide') and meta.get('_pattern') is not None:
                self.enabled = True

    def nearest(self, vpath):
        """find_meta 的字典版: 从 vpath 往上找第一条有元数据的路径。"""
        target = vpath
        while True:
            meta = self._by_path.get(target)
            if meta is not None:
                return meta
            if target == u'/' or target == u'':
                return None
            target = parent_vpath(target)

    def _step_hidden(self, directory, name):
        """列目录 directory 时, 名字 name 会不会被 hide 正则过滤掉。"""
        meta = self.nearest(directory)
        if meta is None or meta.get('_pattern') is None:
            return False
        if not meta_applies(meta, 'hide', directory):
            return False
        return meta['_pattern'].search(name) is not None

    def hidden(self, vpath):
        """True = 该虚拟路径不可见 (自己或任一祖先被 hide 命中)。"""
        if not self.enabled:
            return False
        target = to_unicode(vpath or u'/')
        while target and target != u'/':
            parent = parent_vpath(target)
            name = _vpath_name(target)
            if name and self._step_hidden(parent, name):
                return True
            target = parent
        return False


def meta_next_id(records):
    biggest = 0
    for item in records:
        value = _to_int(item.get('id'), 0)
        if value > biggest:
            biggest = value
    return biggest + 1


# ---------------------------------------------------------------------------
# 索引 / 扫描 (简化版: 只有"路径列表", 不做倒排/正文索引)
# ---------------------------------------------------------------------------

class _IndexStopped(Exception):
    """索引线程收到停止信号; 纯内部控制流, 不会返回给客户端。"""
    pass


def index_percent(done, total):
    """5% 起步 (统计阶段), 100% 只在真正建完之后才给。"""
    if total <= 0:
        return 99
    value = 5 + int(95.0 * done / total)
    if value < 5:
        value = 5
    if value > 99:
        value = 99
    return value


def server_root():
    try:
        here = os.path.abspath(os.path.dirname(to_unicode(__file__)))
    except Exception:
        here = os.getcwd()
    return here


def resolve_from_root(base, value):
    """相对路径按服务器目录解析; 返回 unicode 绝对路径。"""
    if not value:
        return None
    path = to_unicode(value)
    path = os.path.expanduser(path)
    if not os.path.isabs(path):
        path = os.path.join(base, path)
    return os.path.normpath(path)


def new_secret():
    return base64.b16encode(os.urandom(32)).lower()


def load_config(cfg_path, base_dir):
    cfg_path = to_unicode(cfg_path)
    if not os.path.exists(cfg_path):
        cfg = dict(CONFIG_DEFAULTS)
        cfg['token_secret'] = new_secret()
        save_config(cfg_path, cfg)
        log(u'已生成默认配置: %s' % cfg_path)
    try:
        f = open(cfg_path, 'rb')
        try:
            raw = f.read()
        finally:
            f.close()
    except (IOError, OSError) as exc:
        raise ApiError(500, u'无法读取配置文件 %s: %s' % (cfg_path, exc_text(exc)))
    if raw[:3] == '\xef\xbb\xbf':
        raw = raw[3:]
    try:
        loaded = json.loads(raw.decode('utf-8'))
    except Exception as exc:
        raise ApiError(500, u'配置文件不是合法 JSON (%s): %s' % (cfg_path, exc_text(exc)))
    if not isinstance(loaded, dict):
        raise ApiError(500, u'配置文件顶层必须是对象: %s' % cfg_path)
    cfg = dict(CONFIG_DEFAULTS)
    for key in loaded.keys():
        cfg[key] = loaded[key]
    if not cfg.get('token_secret'):
        cfg['token_secret'] = new_secret()
        save_config(cfg_path, cfg)
    return cfg


def save_config(cfg_path, cfg):
    cfg_path = to_unicode(cfg_path)
    text = json.dumps(cfg, ensure_ascii=False, indent=2, sort_keys=True)
    if isinstance(text, unicode):
        data = text.encode('utf-8')
    else:
        data = text
    tmp = cfg_path + u'.tmp'
    f = open(tmp, 'wb')
    try:
        f.write(data)
        f.write('\n')
        f.flush()
        try:
            os.fsync(f.fileno())
        except Exception:
            pass
    finally:
        f.close()
    if os.path.exists(cfg_path):
        try:
            os.remove(cfg_path)
        except OSError:
            pass
    os.rename(tmp, cfg_path)


# ---------------------------------------------------------------------------
# token
# ---------------------------------------------------------------------------

def _b64e(raw):
    return base64.urlsafe_b64encode(raw).rstrip('=')


def _b64d(text):
    pad = '=' * (4 - len(text) % 4)
    return base64.urlsafe_b64decode(text + pad)


def _hmac_digest(secret, payload):
    return hmac.new(secret.encode('utf-8') if isinstance(secret, unicode) else secret,
                    payload, hashlib.sha256).digest()


def make_token(secret, username, role, permission, ttl):
    expire = int(time.time()) + int(ttl)
    payload = {'u': username, 'r': int(role), 'p': int(permission), 'e': expire}
    raw = json.dumps(payload, separators=(',', ':'), sort_keys=True)
    body = _b64e(raw)
    sig = _b64e(_hmac_digest(secret, body))
    return body + '.' + sig


def verify_token(secret, token):
    if not token or '.' not in token:
        return None
    try:
        body, sig = token.split('.', 1)
        expect = _b64e(_hmac_digest(secret, body))
        if not _const_eq(sig, expect):
            return None
        payload = json.loads(_b64d(body))
        if not isinstance(payload, dict):
            return None
        if _to_int(payload.get('e'), 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


# ---------------------------------------------------------------------------
# 路径映射
# ---------------------------------------------------------------------------

WIN_RESERVED = set([
    'con', 'prn', 'aux', 'nul',
    'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
    'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
])


def _is_reserved_name(seg):
    """CON / NUL / COM1 / con.txt 之类在 Windows 上会被当成设备名。"""
    head = seg.split(u'.')[0].strip().lower()
    return head in WIN_RESERVED


def normalize_vpath(raw):
    """规范化虚拟路径。'..' 只在根内回退, 越过根直接 403。"""
    if raw is None:
        raw = u'/'
    text = to_unicode(raw)
    text = text.replace(u'\\', u'/')
    if u'\x00' in text:
        raise ApiError(400, u'invalid path')
    parts = []
    for seg in text.split(u'/'):
        if seg == u'' or seg == u'.':
            continue
        if seg == u'..':
            if not parts:
                raise ApiError(403, u'permission denied')
            parts.pop()
            continue
        parts.append(seg)
    return u'/' + u'/'.join(parts)


class Mount(object):
    def __init__(self, name, path):
        self.name = to_unicode(name)
        self.path = to_unicode(path)
        try:
            self.real = os.path.realpath(self.path)
        except Exception:
            self.real = self.path
        base = os.path.normcase(self.real)
        if base.endswith(os.sep):
            self.prefix = base
        else:
            self.prefix = base + os.sep

    def contains(self, real_path):
        target = os.path.normcase(real_path)
        if target == os.path.normcase(self.real):
            return True
        return target.startswith(self.prefix)


class Resolved(object):
    def __init__(self, kind, abs_path=None, real_path=None, mount=None,
                 vpath=u'/', name=u'', st=None):
        self.kind = kind
        self.abs = abs_path
        self.real = real_path
        self.mount = mount
        self.vpath = vpath
        self.name = name
        self.stat = st


class PathMapper(object):
    """虚拟路径 <-> 真实磁盘路径。

    根存储 (mount_path == '/') 的挂载名是空串, 直接占用 '/';
    其余存储按 mount_path 挂在对应的虚拟目录下, 允许多级 (/a/b)。
    """

    def __init__(self, roots, base_dir):
        entries = self._entries_from_roots(roots, base_dir)
        if len(entries) == 1:
            entries = [(u'', entries[0][1])]
        self.base_dir = to_unicode(base_dir)
        self._build(entries)

    @classmethod
    def from_entries(cls, entries, base_dir):
        """entries 是 [(挂载名, 绝对路径)]; 挂载名 '' 表示根存储。"""
        obj = cls.__new__(cls)
        obj.base_dir = to_unicode(base_dir)
        obj._build(entries)
        return obj

    @staticmethod
    def _entries_from_roots(roots, base_dir):
        entries = []
        raw_list = roots
        if isinstance(raw_list, basestring) or isinstance(raw_list, dict):
            raw_list = [raw_list]
        if not isinstance(raw_list, (list, tuple)):
            raw_list = []
        for item in raw_list:
            name = None
            path = None
            if isinstance(item, dict):
                name = item.get('name')
                path = item.get('path') or item.get('root') or item.get('dir')
            else:
                path = item
            if not path:
                continue
            abs_path = resolve_from_root(base_dir, path)
            if not abs_path:
                continue
            if not name:
                name = os.path.basename(abs_path.rstrip(os.sep)) or abs_path
            entries.append((to_unicode(name), abs_path))
        return entries

    def _build(self, entries):
        mounts = []
        used = set()
        for name, abs_path in entries:
            mount_name = to_unicode(name)
            key = mount_name.lower()
            if key in used:
                suffix = 2
                while (key + unicode(suffix)) in used:
                    suffix += 1
                key = key + unicode(suffix)
                mount_name = mount_name + u' (%d)' % suffix
            used.add(key)
            mounts.append(Mount(mount_name, abs_path))
        self.mounts = mounts
        self.root = None
        for mount in mounts:
            if mount.name == u'':
                self.root = mount
                break

    def names(self):
        return [m.name for m in self.mounts]

    def root_entry(self):
        """'/' 是否是虚拟目录 (而不是某个存储自己的根)。"""
        return self.root is None

    def find_mount(self, name):
        low = name.lower()
        for mount in self.mounts:
            if mount.name.lower() == low:
                return mount
        return None

    def match_mount(self, segs):
        """按最长前缀匹配挂载点, 返回 (mount, 剩余路径段)。"""
        best = self.root
        best_len = 0
        for mount in self.mounts:
            if mount is self.root:
                continue
            parts = [p for p in mount.name.split(u'/') if p]
            count = len(parts)
            if count == 0 or count > len(segs) or count <= best_len:
                continue
            matched = True
            for i in range(count):
                if segs[i].lower() != parts[i].lower():
                    matched = False
                    break
            if matched:
                best = mount
                best_len = count
        if best is None:
            return (None, segs)
        return (best, segs[best_len:])

    def child_mounts(self, vpath):
        """返回直接挂在 vpath 下的存储 (列表里需要合并显示这些挂载点)。"""
        norm = normalize_vpath(vpath)
        out = []
        for mount in self.mounts:
            if not mount.name or mount is self.root:
                continue
            parts = [p for p in mount.name.split(u'/') if p]
            if not parts:
                continue
            if len(parts) > 1:
                parent = u'/' + u'/'.join(parts[:-1])
            else:
                parent = u'/'
            if parent == norm:
                out.append(mount)
        return out

    def resolve(self, vpath):
        norm = normalize_vpath(vpath)
        segs = [s for s in norm.split(u'/') if s]
        mount, rest = self.match_mount(segs)
        if mount is None:
            if not segs:
                return Resolved('root', vpath=u'/')
            raise ApiError(404, u'object not found')

        target = mount.path
        for seg in rest:
            if _is_reserved_name(seg):
                raise ApiError(403, u'permission denied')
            target = os.path.join(target, seg)

        try:
            real = os.path.realpath(target)
        except Exception:
            real = target
        if not mount.contains(real):
            raise ApiError(403, u'permission denied')

        name = rest[-1] if rest else mount.name
        try:
            st = os.stat(target)
            exists = True
        except OSError:
            st = None
            exists = False
        if not exists:
            return Resolved('missing', abs_path=target, real_path=real,
                            mount=mount, vpath=norm, name=name)
        if statmod.S_ISDIR(st.st_mode):
            kind = 'dir'
        elif statmod.S_ISREG(st.st_mode):
            kind = 'file'
        else:
            kind = 'other'
        return Resolved(kind, abs_path=target, real_path=real, mount=mount,
                        vpath=norm, name=name, st=st)


# ---------------------------------------------------------------------------
# 多存储管理
#
# Storage 是 OpenList/Alist 形状的字典:
#   {"id":1,"mount_path":"/","driver":"Local","addition":"{\"root\":\"D:\\\\data\"}",
#    "order":0,"status":"work","remark":"","disabled":false,"modified":"..."}
# addition 一律是 JSON 文本 (不是嵌套对象); 持久化在 config.json 的 storages 里。
# ---------------------------------------------------------------------------

STORAGE_CONFIG_KEY = 'storages'
STORAGE_WORK = 'work'
STORAGE_DISABLED = 'disabled'
STORAGE_STATUSES = (STORAGE_WORK, STORAGE_DISABLED)
LOCAL_DRIVER = 'Local'
# Windows 文件名非法字符, 挂载路径里一律拒绝
MOUNT_BAD_CHARS = u'\\:*?"<>|'


def local_driver_addition():
    """兼容第一版契约的 addition 字段 (根路径 + 目录权限)。"""
    return {'root': u'', 'root_folder_path': u'', 'mkdir_perm': u'777'}


def local_driver_common():
    """通用字段。admin.js 的 storage 表单只从 common 里取 mount_path/remark/order,
    compat/admin.html 有独立输入框, 会跳过 mount_path/remark, 只用到 order。"""
    return [
        {'name': 'mount_path', 'type': 'string', 'required': True,
         'default': u'/', 'help': u'挂载路径, 必须以 / 开头'},
        {'name': 'remark', 'type': 'string', 'required': False,
         'default': u'', 'help': u''},
        {'name': 'order', 'type': 'number', 'required': False,
         'default': u'0', 'help': u'排序, 越小越靠前'},
    ]


def local_driver_fields():
    """Local 驱动的专属字段: OpenList 的真实字段名是 root_folder_path。"""
    return [
        {'name': 'root_folder_path', 'type': 'string', 'required': True,
         'default': u'', 'help': u'本地根目录绝对路径, 例如 D:\\data 或 /srv/data'},
    ]


def local_driver_info():
    """一份完整的 Local 驱动描述。

    admin.js 的 getDriverInfo() 会直接用 driver/list 缓存里的这个对象
    (drivers[driver]), 不再请求 driver/info, 所以 common/additional 必须
    在这里就齐全, 否则 openStorageForm 里 driverInfo.common.length 会崩。
    """
    return {
        'name': LOCAL_DRIVER,
        'local_sort': True,
        'only_local': True,
        'only_proxy': False,
        'no_cache': False,
        'no_upload': False,
        'need_ms': False,
        'common': local_driver_common(),
        'additional': local_driver_fields(),
        'config': {'alert': u''},
        # 第一版契约里的对象形式, 额外保留, 不影响两个前端
        'addition': local_driver_addition(),
    }


def driver_list_payload():
    """driver/list 必须是 {驱动名: 驱动信息} 的对象 (两个前端都按对象遍历)。"""
    return {LOCAL_DRIVER: local_driver_info()}


def _to_bool(value, default=False):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, long)):
        return value != 0
    text = to_unicode(value).strip().lower()
    if text in (u'1', u'true', u'yes', u'on'):
        return True
    if text in (u'0', u'false', u'no', u'off', u''):
        return False
    return default


def dump_addition(addition):
    """addition 必须是 JSON 文本, 不能是嵌套对象 (与 OpenList 一致)。"""
    text = json.dumps(addition, ensure_ascii=False, sort_keys=True,
                      separators=(',', ':'))
    return to_unicode(text)


def parse_addition(raw, strict=False):
    if isinstance(raw, dict):
        return dict(raw)
    text = to_unicode(raw or u'').strip()
    if not text:
        return {}
    try:
        obj = json.loads(text)
    except Exception:
        if strict:
            raise ApiError(400, u'addition 必须是合法的 JSON 文本', 400)
        return {}
    if not isinstance(obj, dict):
        if strict:
            raise ApiError(400, u'addition 必须是 JSON 对象文本', 400)
        return {}
    return obj


def validate_mount_path(raw):
    """校验并规范化挂载路径, 非法时抛 400 (中文 message)。"""
    if raw is None:
        raise ApiError(400, u'挂载路径不能为空', 400)
    text = to_unicode(raw).strip()
    if text == u'':
        raise ApiError(400, u'挂载路径不能为空', 400)
    if u'\x00' in text:
        raise ApiError(400, u'挂载路径不能包含 NUL 字符', 400)
    for ch in text:
        if ord(ch) < 32:
            raise ApiError(400, u'挂载路径不能包含控制字符', 400)
    if not text.startswith(u'/'):
        raise ApiError(400, u'挂载路径必须以 / 开头', 400)
    segs = []
    for seg in text.split(u'/'):
        if seg == u'' or seg == u'.':
            continue
        if seg == u'..':
            raise ApiError(400, u'挂载路径不能包含 ".."', 400)
        bad = None
        for ch in seg:
            if ch in MOUNT_BAD_CHARS:
                bad = ch
                break
        if bad is not None:
            raise ApiError(400, u'挂载路径包含非法字符 "%s"' % bad, 400)
        if seg != seg.strip():
            raise ApiError(400, u'挂载路径的每一级不允许首尾空格: %s' % seg, 400)
        if _is_reserved_name(seg):
            raise ApiError(400, u'挂载路径不能用 Windows 保留名: %s' % seg, 400)
        segs.append(seg)
    if len(segs) > 1:
        raise ApiError(400, u'暂不支持多级挂载路径 (只允许 / 或 /一级目录): %s'
                       % text, 400)
    if not segs:
        return u'/'
    return u'/' + u'/'.join(segs)


def new_storage(storage_id, mount_path, driver, addition, order, status,
                remark, modified):
    return {
        'id': int(storage_id),
        'mount_path': to_unicode(mount_path),
        'driver': to_unicode(driver),
        'addition': to_unicode(addition),
        'order': int(order),
        'status': status,
        'remark': to_unicode(remark or u''),
        'disabled': status != STORAGE_WORK,
        'modified': to_unicode(modified),
    }


def storage_public(storage):
    """内部记录 -> 返回给前端的 Storage 对象。"""
    status = to_unicode(storage.get('status') or STORAGE_WORK)
    if status not in STORAGE_STATUSES:
        status = STORAGE_WORK
    return {
        'id': _to_int(storage.get('id'), 0),
        'mount_path': to_unicode(storage.get('mount_path') or u'/'),
        'driver': to_unicode(storage.get('driver') or LOCAL_DRIVER),
        'addition': to_unicode(storage.get('addition') or u''),
        'order': _to_int(storage.get('order'), 0),
        'status': status,
        'remark': to_unicode(storage.get('remark') or u''),
        'disabled': status != STORAGE_WORK,
        'modified': to_unicode(storage.get('modified') or u''),
    }


def storage_addition_root(addition):
    """addition 里的根路径: root (本契约) 与 root_folder_path (OpenList 前端) 都认。"""
    if not isinstance(addition, dict):
        return u''
    return to_unicode(addition.get('root')
                      or addition.get('root_folder_path') or u'').strip()


def storage_mount_path(storage, base_dir):
    """存储的 addition 根路径 -> 真实绝对路径; 拿不到返回 None。"""
    addition = parse_addition(storage.get('addition'))
    root = storage_addition_root(addition)
    if not root:
        return None
    return resolve_from_root(base_dir, root)


def build_mapper_from_storages(storages, base_dir):
    """按 storages 重建挂载表 (disabled 的存储不参与)。"""
    entries = []
    for storage in storages:
        status = to_unicode(storage.get('status') or STORAGE_WORK)
        if status != STORAGE_WORK:
            continue
        mount_path = validate_mount_path(storage.get('mount_path'))
        abs_path = storage_mount_path(storage, base_dir)
        if not abs_path:
            continue
        if mount_path == u'/':
            name = u''
        else:
            name = mount_path.strip(u'/')
        entries.append((name, abs_path))
    return PathMapper.from_entries(entries, base_dir)


def normalize_loaded_storage(raw, base_dir):
    """把 config.json 里的记录规整成内部结构; 非法时返回 None。"""
    if not isinstance(raw, dict):
        return None
    try:
        mount_path = validate_mount_path(raw.get('mount_path'))
    except ApiError:
        return None
    driver = to_unicode(raw.get('driver') or LOCAL_DRIVER)
    if driver.lower() != LOCAL_DRIVER.lower():
        log(u'忽略不支持的驱动 %r (挂载 %s)' % (driver, mount_path), 'WARN')
        return None
    try:
        addition = parse_addition(raw.get('addition'), strict=True)
    except ApiError:
        return None
    root = storage_addition_root(addition)
    if not root:
        return None
    addition['root'] = root
    status = to_unicode(raw.get('status') or u'').strip().lower()
    if status not in STORAGE_STATUSES:
        if _to_bool(raw.get('disabled'), False):
            status = STORAGE_DISABLED
        else:
            status = STORAGE_WORK
    modified = to_unicode(raw.get('modified') or u'')
    if not modified:
        modified = rfc3339(time.time())
    return new_storage(_to_int(raw.get('id'), 0), mount_path, LOCAL_DRIVER,
                       dump_addition(addition), _to_int(raw.get('order'), 0),
                       status, raw.get('remark'), modified)


def storages_from_roots(roots, base_dir):
    """旧的 roots 配置 -> storages (单根挂 '/', 多根按目录名挂载)。"""
    raw_list = roots
    if isinstance(raw_list, basestring) or isinstance(raw_list, dict):
        raw_list = [raw_list]
    if not isinstance(raw_list, (list, tuple)):
        raw_list = []
    cleaned = []
    for item in raw_list:
        name = None
        root = None
        if isinstance(item, dict):
            name = item.get('name')
            root = item.get('path') or item.get('root') or item.get('dir')
        else:
            root = item
        if not root:
            continue
        cleaned.append((name, to_unicode(root)))
    single = len(cleaned) == 1
    now = rfc3339(time.time())
    storages = []
    seen = set()
    for index, pair in enumerate(cleaned):
        name = pair[0]
        root = pair[1]
        if single:
            mount_path = u'/'
        else:
            if name:
                base_name = to_unicode(name).strip()
            else:
                base_name = os.path.basename(root.rstrip(u'\\/'))
            base_name = to_unicode(base_name).strip()
            if not base_name:
                base_name = root
            mount_path = u'/' + base_name.strip(u'/')
        try:
            mount_path = validate_mount_path(mount_path)
        except ApiError:
            mount_path = u'/'
        if mount_path.lower() in seen:
            suffix = 2
            while (mount_path + u'-' + unicode(suffix)).lower() in seen:
                suffix += 1
            mount_path = mount_path + u'-' + unicode(suffix)
        seen.add(mount_path.lower())
        storages.append(new_storage(index + 1, mount_path, LOCAL_DRIVER,
                                    dump_addition({'root': root}), index,
                                    STORAGE_WORK, u'', now))
    return storages


def load_storages(cfg, base_dir):
    """读取 cfg['storages']; 键不存在时从旧的 roots 回填。"""
    if STORAGE_CONFIG_KEY in cfg and isinstance(cfg.get(STORAGE_CONFIG_KEY), list):
        storages = []
        for raw in cfg.get(STORAGE_CONFIG_KEY):
            storage = normalize_loaded_storage(raw, base_dir)
            if storage is None:
                log(u'忽略一条非法的存储配置: %r' % (raw,), 'WARN')
                continue
            storages.append(storage)
        used = set()
        for storage in storages:
            storage_id = storage['id']
            if storage_id <= 0 or storage_id in used:
                storage_id = 1
                while storage_id in used:
                    storage_id += 1
            storage['id'] = storage_id
            used.add(storage_id)
        # 挂载路径去重 (配置被手改坏时不至于启动即崩)
        unique = []
        seen = set()
        for storage in storages:
            key = storage['mount_path'].lower()
            if key in seen:
                log(u'忽略重复挂载路径的存储: %s' % storage['mount_path'], 'WARN')
                continue
            seen.add(key)
            unique.append(storage)
        return (unique, False)
    return (storages_from_roots(cfg.get('roots'), base_dir), True)


# ---------------------------------------------------------------------------
# 用户管理 (config.json 里的 admin 账号 + users 数组)
# ---------------------------------------------------------------------------

USER_ROLES = (0, 1, 2)


def new_user_salt():
    return base64.b16encode(os.urandom(8)).lower()


def hash_user_password(password, salt):
    data = (to_unicode(salt) + to_unicode(password)).encode('utf-8')
    return hashlib.sha256(data).hexdigest()


def admin_user_record(cfg):
    """config.json 的 admin 账号映射成用户对象 (id 固定为 1)。"""
    return {
        'id': 1,
        'username': to_unicode(cfg.get('admin_user') or u'admin'),
        'salt': u'',
        'password_hash': u'',
        'base_path': u'/',
        'role': ROLE_ADMIN,
        'permission': ADMIN_PERMISSION,
        'disabled': False,
        'sso_id': u'',
        'allow_ldap': False,
    }


def normalize_loaded_user(raw, fallback_id):
    """config.json users[] 里的一条 -> 内部记录; 非法返回 None。"""
    if not isinstance(raw, dict):
        return None
    username = to_unicode(raw.get('username') or u'').strip()
    if not username:
        return None
    role = _to_int(raw.get('role'), 0)
    if role not in USER_ROLES:
        role = 0
    return {
        'id': _to_int(raw.get('id'), fallback_id),
        'username': username,
        'salt': to_unicode(raw.get('salt') or u''),
        'password_hash': to_unicode(raw.get('password_hash') or u''),
        'base_path': to_unicode(raw.get('base_path') or u'/') or u'/',
        'role': role,
        'permission': _to_int(raw.get('permission'), 0),
        'disabled': _to_bool(raw.get('disabled'), False),
        'sso_id': to_unicode(raw.get('sso_id') or u''),
        'allow_ldap': _to_bool(raw.get('allow_ldap'), False),
    }


def user_public(record):
    """内部用户记录 -> 返回给前端的对象 (密码永远为空串)。"""
    return {
        'id': _to_int(record.get('id'), 0),
        'username': to_unicode(record.get('username') or u''),
        'password': u'',
        'base_path': to_unicode(record.get('base_path') or u'/') or u'/',
        'role': _to_int(record.get('role'), 0),
        'permission': _to_int(record.get('permission'), 0),
        'disabled': bool(record.get('disabled')),
        'sso_id': to_unicode(record.get('sso_id') or u''),
        'allow_ldap': bool(record.get('allow_ldap')),
    }


# ---------------------------------------------------------------------------
# Range
# ---------------------------------------------------------------------------

_RANGE_RE = re.compile(r'^\s*bytes\s*=\s*(.+)$', re.I)


def parse_range(header, size):
    """返回 (start, end) / RANGE_UNSATISFIABLE / None(忽略)。仅取第一段。"""
    if not header:
        return None
    match = _RANGE_RE.match(header)
    if not match:
        return None
    spec = match.group(1).split(',')[0].strip()
    if '-' not in spec:
        return None
    start_text, end_text = spec.split('-', 1)
    start_text = start_text.strip()
    end_text = end_text.strip()

    if start_text == '':
        if end_text == '':
            return None
        try:
            suffix = int(end_text)
        except ValueError:
            return None
        if suffix <= 0 or size == 0:
            return RANGE_UNSATISFIABLE
        start = size - suffix
        if start < 0:
            start = 0
        return (start, size - 1)

    try:
        start = int(start_text)
    except ValueError:
        return None
    if start < 0:
        return None
    if start >= size:
        return RANGE_UNSATISFIABLE
    if end_text == '':
        return (start, size - 1)
    try:
        end = int(end_text)
    except ValueError:
        return None
    if end < start:
        return RANGE_UNSATISFIABLE
    if end >= size:
        end = size - 1
    return (start, end)


# ---------------------------------------------------------------------------
# 写操作 / 上传 (流式落盘, 不把整个文件读进内存)
# ---------------------------------------------------------------------------

UPLOAD_CHUNK = 4 * 1024 * 1024      # 每次从 socket 读 4MB
BODY_BUF = 256 * 1024               # multipart 解析缓冲区上限
TEMP_SUFFIX = '.oscpart'            # 上传中的临时后缀, 列表里隐藏
WRITE_BIT = 8


class BodyReader(object):
    """按 Content-Length 从 rfile 读取, 带固定上限的缓冲区。"""

    def __init__(self, rfile, length, chunk=BODY_BUF):
        self.rfile = rfile
        self.chunk = chunk
        self.remaining = int(length) if length and int(length) > 0 else 0
        self.buf = ''

    def exhausted(self):
        return self.remaining <= 0

    def fill(self, want):
        while len(self.buf) < want and self.remaining > 0:
            size = self.chunk
            if size > self.remaining:
                size = self.remaining
            try:
                data = self.rfile.read(size)
            except (socket.error, IOError):
                data = ''
            if not data:
                self.remaining = 0
                break
            self.remaining -= len(data)
            self.buf = self.buf + data
        return self.buf

    def drain(self, limit=1024 * 1024):
        total = 0
        while self.remaining > 0 and total < limit:
            size = self.chunk
            if size > self.remaining:
                size = self.remaining
            total += size
            self.fill(len(self.buf) + size)
            self.buf = ''
        self.buf = ''

    def read_line(self, limit=32768):
        while '\r\n' not in self.buf and self.remaining > 0 and len(self.buf) < limit:
            self.fill(len(self.buf) + 4096)
        if '\r\n' in self.buf:
            line, rest = self.buf.split('\r\n', 1)
            self.buf = rest
            return line
        line = self.buf
        self.buf = ''
        return line

    def stream_until(self, delim, out):
        """把数据写到 out, 直到 delim。返回 (写出字节数, 是否找到 delim)。"""
        keep = len(delim)
        written = 0
        while True:
            if len(self.buf) <= keep and self.remaining > 0:
                want = len(self.buf) + 8192
                if want < keep + 1:
                    want = keep + 1
                self.fill(want)
            idx = self.buf.find(delim)
            if idx >= 0:
                if out is not None and idx > 0:
                    out.write(self.buf[:idx])
                    written += idx
                self.buf = self.buf[idx + keep:]
                return (written, True)
            if self.remaining <= 0:
                if out is not None and self.buf:
                    out.write(self.buf)
                    written += len(self.buf)
                self.buf = ''
                return (written, False)
            safe = len(self.buf) - keep
            if safe > 0:
                if out is not None:
                    out.write(self.buf[:safe])
                    written += safe
                self.buf = self.buf[safe:]


def parse_multipart_boundary(content_type):
    if not content_type:
        return None
    items = content_type.split(';')
    if items[0].strip().lower() != 'multipart/form-data':
        return None
    for item in items[1:]:
        item = item.strip()
        if item.lower().startswith('boundary='):
            value = item[9:].strip()
            if len(value) >= 2 and value[0] == '"' and value[-1] == '"':
                value = value[1:-1]
            return value
    return None


def header_param(value, key):
    """从 Content-Disposition 里取 name= / filename= (支持引号)。"""
    if not value:
        return None
    for item in value.split(';')[1:]:
        item = item.strip()
        if '=' not in item:
            continue
        name, val = item.split('=', 1)
        if name.strip().lower() != key.lower():
            continue
        val = val.strip()
        if len(val) >= 2 and val[0] == '"' and val[-1] == '"':
            val = val[1:-1]
        return val
    return None


def parse_content_range(value):
    """'bytes 0-99/1000' -> (0, 99, 1000); total 为 '*' 时给 -1。"""
    if not value:
        return None
    match = re.match(r'^\s*bytes\s+(\d+)-(\d+)/(\d+|\*)\s*$', value.strip(), re.I)
    if not match:
        return None
    start = int(match.group(1))
    end = int(match.group(2))
    if end < start:
        return None
    total = -1 if match.group(3) == '*' else int(match.group(3))
    return (start, end, total)


def validate_name(name):
    text = to_unicode(name)
    if text == u'' or text == u'.' or text == u'..':
        raise ApiError(400, 'invalid name')
    if u'/' in text or u'\\' in text or u'\x00' in text:
        raise ApiError(400, 'invalid name')
    if _is_reserved_name(text):
        raise ApiError(403, 'permission denied')
    return text


def join_vpath(parent, name):
    if parent is None:
        parent = u'/'
    parent = to_unicode(parent)
    if parent == u'' or parent == u'/':
        return u'/' + name
    return parent.rstrip(u'/') + u'/' + name


def parent_vpath(vpath):
    text = to_unicode(vpath or u'/')
    idx = text.rfind(u'/')
    if idx <= 0:
        return u'/'
    return text[:idx]


def _norm(path):
    try:
        return os.path.normcase(os.path.abspath(path))
    except Exception:
        return path


def _same_path(a, b):
    return _norm(a) == _norm(b)


def _is_within(child, parent):
    child_key = _norm(child)
    parent_key = _norm(parent)
    if child_key == parent_key:
        return True
    if parent_key.endswith(os.sep):
        return child_key.startswith(parent_key)
    return child_key.startswith(parent_key + os.sep)


def _try_remove(path):
    try:
        if os.path.isdir(path) and not os.path.islink(path):
            shutil.rmtree(path, True)
        else:
            os.remove(path)
    except Exception:
        pass


def remove_path(path):
    """删除文件/目录; 符号链接和 junction 只删链接本身, 不进目标。"""
    if os.path.islink(path):
        if os.path.isdir(path):
            os.rmdir(path)
        else:
            os.unlink(path)
        return
    try:
        real = os.path.realpath(path)
    except Exception:
        real = path
    if not _same_path(real, path):
        # Windows junction / 其它重解析点: realpath 指到别处, 只删链接
        os.rmdir(path)
        return
    if os.path.isdir(path):
        shutil.rmtree(path)
    else:
        os.unlink(path)


def copy_path(src, dst):
    if os.path.isdir(src) and not os.path.islink(src):
        shutil.copytree(src, dst)
    else:
        shutil.copy2(src, dst)


def _os_error(exc, message):
    code = getattr(exc, 'errno', None)
    if code in (2, 3):
        return ApiError(404, 'object not found')
    if code in (5, 13, 32, 33):
        return ApiError(403, 'permission denied')
    if code == 17:
        return ApiError(409, 'object already exists')
    if code == 28:
        return ApiError(507, 'no space left on device')
    if code == 36:
        return ApiError(400, 'file name too long')
    return ApiError(500, message + ': ' + exc_text(exc))


# ---------------------------------------------------------------------------
# 未实现功能的提示文案
# ---------------------------------------------------------------------------

# 未实现接口统一返回 501; message 按功能域给中文提示, 不再暴露路由路径。
# 顺序敏感: 前面的前缀优先匹配, 兜底放在最后。
UNSUPPORTED_ROUTE_MESSAGES = (
    ('/api/share', u'legacy 后端暂不支持分享功能'),
    ('/api/task', u'legacy 后端暂不支持任务管理功能'),
    ('/api/admin/plugin', u'legacy 后端暂不支持插件功能'),
    ('/api/public/media_status', u'legacy 后端暂不支持媒体库功能'),
    ('/api/public/media', u'legacy 后端暂不支持媒体库功能'),
    ('/api/auth/2fa', u'legacy 后端暂不支持两步验证功能'),
    ('/api/me/update', u'legacy 后端暂不支持修改个人资料功能'),
    ('/api/preview', u'legacy 后端暂不支持在线预览功能'),
    ('/api/fs/archive', u'legacy 后端暂不支持压缩包预览功能'),
)
UNSUPPORTED_FALLBACK_MESSAGE = u'legacy 后端暂不支持该功能'


def unsupported_message(route):
    """未实现路由 -> 中文提示。纯函数: 只做前缀匹配, 命中不了就给兜底文案。"""
    path = to_unicode(route or u'').strip()
    for prefix, message in UNSUPPORTED_ROUTE_MESSAGES:
        if path == prefix or path.startswith(prefix + '/'):
            return message
    return UNSUPPORTED_FALLBACK_MESSAGE


# ---------------------------------------------------------------------------
# HTTP 处理
# ---------------------------------------------------------------------------

class OscHandler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version = SERVER_NAME + '/' + VERSION
    sys_version = ''

    def version_string(self):
        return self.server_version

    # -- 日志: 不打印头部, 不打印 query --------------------------------------
    def log_request(self, code='-', size='-'):
        try:
            line = self.requestline or ''
        except Exception:
            line = ''
        log(u'access %s %s -> %s' % (self.client_address[0], to_unicode(redact_url(line)), code), 'ACCESS')

    def log_message(self, fmt, *args):
        try:
            text = fmt % args
        except Exception:
            text = str(fmt)
        log(u'http: %s' % to_unicode(redact_url(text)), 'HTTP')

    def log_error(self, fmt, *args):
        try:
            text = fmt % args
        except Exception:
            text = str(fmt)
        log(u'http error: %s' % to_unicode(text), 'WARN')

    # -- 入口 ----------------------------------------------------------------
    def handle_one_request(self):
        # 同一个 handler 实例会在 keep-alive 连接上复用, 每个请求都要重置 body 状态
        self._body_loaded = False
        self._body = ''
        BaseHTTPRequestHandler.handle_one_request(self)

    def do_GET(self):
        self._handle('GET')

    def do_HEAD(self):
        self._handle('HEAD')

    def do_POST(self):
        self._handle('POST')

    def do_PUT(self):
        self._handle('PUT')

    def do_DELETE(self):
        self._handle('DELETE')

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Allow', 'GET, HEAD, POST')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def _handle(self, method):
        try:
            parts = urlsplit(self.path)
            raw_path = parts.path or '/'
            query = parts.query
            # 上传: body 可能是几百 MB, 绝不能先整体读进内存
            if raw_path == '/compat-upload':
                self._handle_upload(query, multipart=True, compat=True)
                return
            if raw_path == '/api/fs/put' or raw_path == '/api/fs/form':
                if method not in ('PUT', 'POST'):
                    raise ApiError(405, 'method not allowed')
                self._handle_upload(query, multipart=(raw_path == '/api/fs/form'),
                                    compat=False)
                return
            # 其余请求先读完 body: 不解析 body 的分支不读干净会污染 keep-alive
            self._load_body()
            if raw_path == '/api' or raw_path.startswith('/api/'):
                self._handle_api(method, raw_path)
            elif raw_path == '/d' or raw_path.startswith('/d/'):
                self._handle_download(method, raw_path, query, inline=False)
            elif raw_path == '/p' or raw_path.startswith('/p/'):
                self._handle_download(method, raw_path, query, inline=True)
            else:
                self._handle_static(method, raw_path, query)
        except ApiError as exc:
            status = exc.http_status
            if status is None:
                status = 200
            self._send_json(exc.code, exc.message, None, http_status=status)
        except (socket.error, socket.timeout):
            self.close_connection = True
        except IOError:
            self.close_connection = True
        except Exception:
            log(u'未处理异常: %s' % to_unicode(traceback.format_exc()), 'ERROR')
            try:
                self._send_json(500, 'internal server error', None)
            except Exception:
                self.close_connection = True

    # -- 基础输出 ------------------------------------------------------------
    def _send_json(self, code, message, data, http_status=None, extra_headers=None):
        if http_status is None:
            http_status = 200
        body = json_bytes({'code': code, 'message': message, 'data': data})
        try:
            self.send_response(http_status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            if extra_headers:
                for name, value in extra_headers:
                    self.send_header(name, value)
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)
        except (socket.error, IOError):
            self.close_connection = True

    def _redirect(self, location, status=301):
        try:
            self.send_response(status)
            self.send_header('Location', location)
            self.send_header('Content-Length', '0')
            self.end_headers()
        except (socket.error, IOError):
            self.close_connection = True

    # -- 请求体 / 身份 -------------------------------------------------------
    def _load_body(self):
        """一次性读完请求体。任何分支都必须读完, 否则 keep-alive 连接会错位。"""
        if getattr(self, '_body_loaded', False):
            return self._body
        self._body_loaded = True
        self._body = ''
        try:
            length = int(self.headers.get('Content-Length') or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0:
            return self._body
        if length > MAX_JSON_BODY:
            self.close_connection = True
            raise ApiError(413, 'request body too large')
        try:
            self._body = self.rfile.read(length)
        except (socket.error, IOError):
            self._body = ''
            self.close_connection = True
        return self._body

    def _read_json(self):
        raw = self._load_body()
        if not raw:
            return {}
        if raw[:3] == '\xef\xbb\xbf':
            raw = raw[3:]
        try:
            text = raw.decode('utf-8')
        except UnicodeDecodeError:
            text = raw.decode('utf-8', 'replace')
        if not text.strip():
            return {}
        try:
            obj = json.loads(text)
        except Exception:
            raise ApiError(400, 'invalid json body')
        if not isinstance(obj, dict):
            raise ApiError(400, 'json body must be an object')
        return obj

    def _read_json_any(self):
        """同 _read_json, 但允许顶层是数组 (OpenList 式 settings 数组)。"""
        raw = self._load_body()
        if not raw:
            return {}
        if raw[:3] == '\xef\xbb\xbf':
            raw = raw[3:]
        try:
            text = raw.decode('utf-8')
        except UnicodeDecodeError:
            text = raw.decode('utf-8', 'replace')
        if not text.strip():
            return {}
        try:
            obj = json.loads(text)
        except Exception:
            raise ApiError(400, 'invalid json body')
        if not isinstance(obj, (dict, list)):
            raise ApiError(400, 'json body must be an object or array')
        return obj

    def _token_value(self):
        header = self.headers.get('Authorization')
        if header:
            value = header.strip()
            if value.lower().startswith('bearer '):
                value = value[7:].strip()
            if value:
                return value
        cookie = self.headers.get('Cookie') or ''
        for part in cookie.split(';'):
            part = part.strip()
            if part.startswith('osc_token='):
                value = unquote(part[len('osc_token='):]).strip()
                if value:
                    return value
        return None

    def _identity(self):
        token = self._token_value()
        if not token:
            return None
        payload = verify_token(self.server.secret, token)
        if payload is None:
            return None
        return {
            'id': 1,
            'username': to_unicode(payload.get('u', u'')),
            'role': _to_int(payload.get('r'), ROLE_GUEST),
            'permission': _to_int(payload.get('p'), GUEST_PERMISSION),
        }

    @staticmethod
    def _guest_identity():
        return {'id': 0, 'username': u'', 'role': ROLE_GUEST,
                'permission': GUEST_PERMISSION}

    # -- API 路由 ------------------------------------------------------------
    def _handle_api(self, method, path):
        route = path
        while len(route) > 1 and route.endswith('/'):
            route = route[:-1]

        if route == '/api/public/settings':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_settings()
        if route == '/api/auth/login':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_login()
        if route == '/api/auth/logout':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_logout()
        if route == '/api/me':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_me()
        if route == '/api/fs/list':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_list()
        if route == '/api/fs/get':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_get()
        if route == '/api/fs/search':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_search()
        if route == '/api/fs/mkdir':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_mkdir()
        if route == '/api/fs/rename':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_rename()
        if route == '/api/fs/remove':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_remove()
        if route == '/api/fs/move':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_copy_move(False)
        if route == '/api/fs/copy':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_fs_copy_move(True)
        if route == '/api/site-custom-content':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_site_custom()

        # -- 多存储管理 (全部要求管理员) -------------------------------------
        if route == '/api/admin/storage/list':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_list()
        if route == '/api/admin/storage/load_all':
            if method not in ('GET', 'HEAD', 'POST'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_load_all()
        if route == '/api/admin/storage/get':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_get()
        if route == '/api/admin/storage/create':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_create()
        if route == '/api/admin/storage/update':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_update()
        if route == '/api/admin/storage/delete':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_delete()
        if route == '/api/admin/storage/enable':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_status(True)
        if route == '/api/admin/storage/disable':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_storage_status(False)
        if route == '/api/admin/driver/list':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_driver_list()
        if route == '/api/admin/driver/info':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_driver_info()

        # -- 用户管理 (全部要求管理员) ---------------------------------------
        if route == '/api/admin/user/list':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_user_list()
        if route == '/api/admin/user/get':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_user_get()
        if route == '/api/admin/user/create':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_user_create()
        if route == '/api/admin/user/update':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_user_update()
        if route == '/api/admin/user/delete':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_user_delete()

        # -- 站点设置 (全部要求管理员) ---------------------------------------
        if route == '/api/admin/setting/list':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_setting_list()
        if route == '/api/admin/setting/obj':
            # 旧的对象形态入口; list 的 data 已经是 OpenList 数组
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_setting_obj()
        if route == '/api/admin/setting/save':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_setting_save()
        if route == '/api/admin/setting/default':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_setting_default()

        # -- 元数据 (全部要求管理员) -----------------------------------------
        if route == '/api/admin/meta/list':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_meta_list()
        if route == '/api/admin/meta/create':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_meta_create()
        if route == '/api/admin/meta/update':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_meta_update()
        if route == '/api/admin/meta/delete':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_meta_delete()

        # -- 索引与扫描 (全部要求管理员) -------------------------------------
        if route == '/api/admin/index/progress':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_index_progress()
        if route == '/api/admin/index/build':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_index_build()
        if route == '/api/admin/index/update':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_index_update()
        if route == '/api/admin/index/stop':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_index_stop()
        if route == '/api/admin/index/clear':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_index_clear()
        if route == '/api/admin/scan/progress':
            if method not in ('GET', 'HEAD'):
                raise ApiError(405, 'method not allowed')
            return self._api_admin_scan_progress()
        if route == '/api/admin/scan/start':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_scan_start()
        if route == '/api/admin/scan/stop':
            if method != 'POST':
                raise ApiError(405, 'method not allowed')
            return self._api_admin_scan_stop()

        # 写操作必须先过 token; 里程碑 1 未实现具体写接口
        if self._is_write_endpoint(route):
            if self._identity() is None:
                raise ApiError(401, 'unauthorized')
            raise ApiError(501, unsupported_message(route), http_status=501)
        raise ApiError(501, unsupported_message(route), http_status=501)

    @staticmethod
    def _is_write_endpoint(route):
        write_prefixes = (
            '/api/fs/mkdir', '/api/fs/rename', '/api/fs/remove', '/api/fs/move',
            '/api/fs/copy', '/api/fs/put', '/api/fs/form', '/api/fs/archive',
            '/api/fs/search', '/api/fs/regex_rename', '/api/task',
            '/api/share/create', '/api/share/update', '/api/share/delete',
            '/api/admin', '/api/user', '/api/storage',
        )
        for prefix in write_prefixes:
            if route == prefix or route.startswith(prefix + '/'):
                return True
        return False

    # -- GET /api/public/settings -------------------------------------------
    def _api_settings(self):
        cfg = self.server.cfg
        title = to_unicode(cfg.get('site_title', u''))
        data = {
            'title': title,
            'site_title': title,
            'announcement': to_unicode(cfg.get('announcement', u'')),
            'favicon': to_unicode(cfg.get('favicon', u'')),
            'version': to_unicode(cfg.get('version', APP_VERSION)),
            'allow_indexed': bool(cfg.get('allow_indexed', True)),
            'allow_mounted': bool(cfg.get('allow_mounted', True)),
            'allow_index': bool(cfg.get('allow_indexed', True)),
            'base_path': '/',
            'api_url': u'',
            'sso_login_enabled': False,
            'sso_login_platform': u'',
            'ldap_login_enabled': False,
            'webauthn_login_enabled': False,
            'hide_files': [],
            'robots': u'',
            'nonce': u'',
            'favicon_error': u'',
            'site_title_updated_at': u'',
            'announcement_updated_at': u'',
            'favicon_updated_at': u'',
        }
        self._send_json(200, 'success', data)

    # -- POST /api/auth/login ------------------------------------------------
    def _api_login(self):
        body = self._read_json()
        username = to_unicode(body.get('username', u'')).strip()
        password = to_unicode(body.get('password', u''))
        cfg = self.server.cfg
        expected_user = to_unicode(cfg.get('admin_user', u'admin'))
        expected_pass = to_unicode(cfg.get('admin_password', u''))
        if expected_pass == u'':
            log(u'登录被拒绝: 配置里 admin_password 为空', 'WARN')
            raise ApiError(403, 'login is disabled (empty admin password)')
        ok_user = (username == expected_user)
        ok_pass = _const_eq(password.encode('utf-8'), expected_pass.encode('utf-8'))
        if not (ok_user and ok_pass):
            log(u'登录失败 user=%r ip=%s' % (username, self.client_address[0]), 'WARN')
            raise ApiError(401, 'username or password is incorrect')
        ttl = _to_int(cfg.get('token_ttl_seconds'), 7 * 24 * 3600)
        token = make_token(self.server.secret, username, ROLE_ADMIN,
                           ADMIN_PERMISSION, ttl)
        log(u'登录成功 user=%r ip=%s' % (username, self.client_address[0]))
        self._send_json(200, 'success', {'token': token})

    # -- POST /api/auth/logout ----------------------------------------------
    def _api_logout(self):
        self._send_json(200, 'success', None)

    # -- GET /api/me ---------------------------------------------------------
    def _api_me(self):
        ident = self._identity()
        if ident is None:
            ident = self._guest_identity()
            data = {
                'id': 0,
                'username': u'guest',
                'password': u'',
                'base_path': '/',
                'role': ROLE_GUEST,
                'permission': GUEST_PERMISSION,
                'disabled': False,
                'sso_id': u'',
                'otp': False,
                'authn': u'',
                'groups': [],
                'group_names': [],
                'allow_ldap': False,
            }
        else:
            data = {
                'id': ident['id'],
                'username': ident['username'],
                'password': u'',
                'base_path': '/',
                'role': ident['role'],
                'permission': ident['permission'],
                'disabled': False,
                'sso_id': u'',
                'otp': False,
                'authn': u'',
                'groups': [],
                'group_names': [],
                'allow_ldap': False,
            }
        self._send_json(200, 'success', data)

    # -- GET /api/site-custom-content ---------------------------------------
    def _api_site_custom(self):
        cfg = self.server.cfg
        data = {
            'header': to_unicode(cfg.get('site_header', u'')),
            'footer': to_unicode(cfg.get('site_footer', u'')),
        }
        self._send_json(200, 'success', data)

    # -- 多存储管理 ----------------------------------------------------------
    def _require_admin(self):
        ident = self._identity()
        if ident is None:
            raise ApiError(401, u'未登录或 token 无效', 401)
        if ident['role'] != ROLE_ADMIN:
            raise ApiError(403, u'需要管理员权限', 403)
        return ident

    def _query_arg(self, name, default=None):
        try:
            query = urlsplit(self.path).query
        except Exception:
            return default
        if not query:
            return default
        try:
            params = parse_qs(query, keep_blank_values=True)
        except Exception:
            return default
        values = params.get(name)
        if not values:
            return default
        return values[0]

    def _storage_id_from(self, body):
        raw = body.get('id')
        if raw is None or to_unicode(raw).strip() == u'':
            raw = self._query_arg('id')
        if raw is None or to_unicode(raw).strip() == u'':
            raise ApiError(400, u'缺少 id 参数', 400)
        storage_id = _to_int(raw, -1)
        if storage_id <= 0:
            raise ApiError(400, u'id 必须是正整数', 400)
        return storage_id

    def _storage_list_payload(self):
        """admin.js / compat/admin.html 都按 data.content 读; 桌面端两种都兼容。"""
        items = self.server.storage_list()
        total = len(items)
        page = _to_int(self._query_arg('page'), 1)
        per_page = _to_int(self._query_arg('per_page'), 0)
        if per_page > 0:
            if page < 1:
                page = 1
            start = (page - 1) * per_page
            content = items[start:start + per_page]
        else:
            content = items
        return {'content': content, 'total': total}

    def _api_admin_storage_list(self):
        self._require_admin()
        self._send_json(200, 'success', self._storage_list_payload())

    def _api_admin_storage_load_all(self):
        self._require_admin()
        self.server.storage_reload_all()
        log(u'重新加载全部存储挂载')
        self._send_json(200, 'success', self._storage_list_payload())

    def _api_admin_storage_get(self):
        self._require_admin()
        raw = self._query_arg('id')
        if raw is None or to_unicode(raw).strip() == u'':
            raise ApiError(400, u'缺少 id 参数', 400)
        storage_id = _to_int(raw, -1)
        if storage_id <= 0:
            raise ApiError(400, u'id 必须是正整数', 400)
        self._send_json(200, 'success', self.server.storage_detail(storage_id))

    def _api_admin_storage_create(self):
        self._require_admin()
        body = self._read_json()
        storage = self.server.storage_create(body)
        log(u'新建存储 id=%s mount=%s driver=%s'
            % (storage['id'], storage['mount_path'], storage['driver']))
        self._send_json(200, 'success', storage)

    def _api_admin_storage_update(self):
        self._require_admin()
        body = self._read_json()
        storage_id = self._storage_id_from(body)
        storage = self.server.storage_update(body, storage_id)
        log(u'更新存储 id=%s mount=%s status=%s order=%s'
            % (storage['id'], storage['mount_path'], storage['status'],
               storage['order']))
        self._send_json(200, 'success', storage)

    def _api_admin_storage_delete(self):
        self._require_admin()
        body = self._read_json()
        storage_id = self._storage_id_from(body)
        self.server.storage_delete(storage_id)
        log(u'删除存储 id=%s' % storage_id)
        self._send_json(200, 'success', None)

    def _api_admin_storage_status(self, enabled):
        self._require_admin()
        body = self._read_json()
        storage_id = self._storage_id_from(body)
        status = STORAGE_WORK if enabled else STORAGE_DISABLED
        storage = self.server.storage_set_status(storage_id, status)
        log(u'%s 存储 id=%s mount=%s'
            % (u'启用' if enabled else u'禁用', storage['id'],
               storage['mount_path']))
        self._send_json(200, 'success', storage)

    def _api_admin_driver_list(self):
        self._require_admin()
        # 必须是 {驱动名: 驱动信息} 的对象; admin.js 按对象遍历, 数组会变成键 "0"
        self._send_json(200, 'success', driver_list_payload())

    def _api_admin_driver_info(self):
        self._require_admin()
        name = to_unicode(self._query_arg('driver') or u'').strip()
        if not name:
            name = LOCAL_DRIVER
        if name.lower() != LOCAL_DRIVER.lower():
            raise ApiError(400, u'未知驱动: %s' % name, 400)
        self._send_json(200, 'success', local_driver_info())

    # -- 用户管理 ------------------------------------------------------------
    def _api_admin_user_list(self):
        self._require_admin()
        self._send_json(200, 'success', self.server.user_list())

    def _api_admin_user_get(self):
        self._require_admin()
        raw = self._query_arg('id')
        if raw is None or to_unicode(raw).strip() == u'':
            raise ApiError(400, u'缺少 id 参数', 400)
        user_id = _to_int(raw, -1)
        if user_id <= 0:
            raise ApiError(400, u'id 必须是正整数', 400)
        self._send_json(200, 'success', self.server.user_get(user_id))

    def _api_admin_user_create(self):
        self._require_admin()
        body = self._read_json()
        user = self.server.user_create(body)
        log(u'新建用户 id=%s username=%s' % (user['id'], user['username']))
        self._send_json(200, 'success', user)

    def _api_admin_user_update(self):
        self._require_admin()
        body = self._read_json()
        user_id = self._storage_id_from(body)
        user = self.server.user_update(body, user_id)
        log(u'更新用户 id=%s username=%s' % (user['id'], user['username']))
        self._send_json(200, 'success', user)

    def _api_admin_user_delete(self):
        self._require_admin()
        body = self._read_json()
        user_id = self._storage_id_from(body)
        self.server.user_delete(user_id)
        log(u'删除用户 id=%s' % user_id)
        self._send_json(200, 'success', None)

    # -- 站点设置 (全部要求管理员) ------------------------------------------
    def _api_admin_setting_list(self):
        """data 直接是 OpenList 数组: [{key,value,type,group,index,flag}, ...]。

        自带前端 (admin.js / compat/admin.html) 就是按数组遍历 data 的,
        所以这里返回数组, 前端一行都不用改。
        """
        self._require_admin()
        with self.server.storage_lock:
            data = setting_items(self.server.cfg)
        self._send_json(200, 'success', data)

    def _api_admin_setting_obj(self):
        """旧的对象形态 (data = {字段: 值} + items + ignored)。

        list 的 data 变成数组后, 之前按对象形态写的调用方从这里拿同样的字段,
        不用再去猜数组里哪一项对应哪个字段。
        """
        self._require_admin()
        with self.server.storage_lock:
            data = setting_payload(self.server.cfg)
        self._send_json(200, 'success', data)

    def _api_admin_setting_save(self):
        self._require_admin()
        # 请求体既可以是 OpenList 式数组 [{key,value}], 也可以是 {字段: 值} 对象。
        # 只读项 (version) 不写入, 只在 ignored 里回报, 不算错误。
        body = self._read_json_any()
        data = self.server.settings_save(body)
        log(u'保存站点设置: %s'
            % u', '.join([u'%s=%r' % (k, data.get(k))
                          for k in SETTING_EDITABLE_FIELDS]))
        self._send_json(200, 'success', data)

    def _api_admin_setting_default(self):
        self._require_admin()
        # 可选 ?group=N: 只恢复该分组 (admin.js 的"恢复本组默认"); 不带则全部恢复。
        group = _to_int(self._query_arg('group'), 0)
        data = self.server.settings_reset(group)
        log(u'恢复站点设置默认值 group=%r' % (self._query_arg('group'),))
        self._send_json(200, 'success', data)

    # -- 元数据 /api/admin/meta/* (全部要求管理员) ---------------------------
    def _api_admin_meta_list(self):
        self._require_admin()
        items = self.server.meta_list()
        self._send_json(200, 'success', {'content': items, 'total': len(items)})

    def _api_admin_meta_create(self):
        self._require_admin()
        body = self._read_json()
        meta = self.server.meta_create(body)
        log(u'新建元数据 id=%s path=%s' % (meta['id'], meta['path']))
        self._send_json(200, 'success', meta)

    def _api_admin_meta_update(self):
        self._require_admin()
        body = self._read_json()
        meta_id = _to_int(body.get('id'), 0)
        if meta_id <= 0:
            meta_id = _to_int(self._query_arg('id'), 0)
        if meta_id <= 0:
            raise ApiError(400, u'缺少 id 参数', 400)
        meta = self.server.meta_update(body, meta_id)
        log(u'更新元数据 id=%s path=%s' % (meta['id'], meta['path']))
        self._send_json(200, 'success', meta)

    def _api_admin_meta_delete(self):
        self._require_admin()
        body = self._read_json()
        raw_id = body.get('id')
        if raw_id is None or to_unicode(raw_id).strip() == u'':
            raw_id = self._query_arg('id')
        meta_id = _to_int(raw_id, 0)
        path = None
        if meta_id <= 0:
            raw_path = body.get('path')
            if raw_path is None or to_unicode(raw_path).strip() == u'':
                raw_path = self._query_arg('path')
            text = to_unicode(raw_path).strip() if raw_path is not None else u''
            if text != u'':
                try:
                    path = normalize_vpath(text)
                except ApiError:
                    raise ApiError(400, u'path 不是合法的站内路径', 400)
        if meta_id <= 0 and path is None:
            raise ApiError(400, u'缺少 id 或 path 参数', 400)
        meta = self.server.meta_delete(meta_id, path)
        log(u'删除元数据 id=%s path=%s' % (meta['id'], meta['path']))
        self._send_json(200, 'success', None)

    # -- 索引 / 扫描 ---------------------------------------------------------
    def _api_admin_index_progress(self):
        self._require_admin()
        self._send_json(200, 'success', self.server.index_progress())

    def _api_admin_index_build(self):
        self._require_admin()
        body = self._read_json()
        data = self.server.index_start('index', body, rebuild=True)
        self._send_json(200, 'success', data)

    def _api_admin_index_update(self):
        self._require_admin()
        body = self._read_json()
        # 简化版: 没有增量引擎, update 就是重建 (只有 paths / max_depth 起作用)。
        data = self.server.index_start('index', body, rebuild=True)
        self._send_json(200, 'success', data)

    def _api_admin_index_stop(self):
        self._require_admin()
        self._read_json()
        data = self.server.index_stop()
        log(u'请求停止索引任务: %s' % to_unicode(data.get('message')))
        self._send_json(200, 'success', data)

    def _api_admin_index_clear(self):
        self._require_admin()
        self._read_json()
        data = self.server.index_clear()
        log(u'清空索引: %d 条' % _to_int(data.get('cleared'), 0))
        self._send_json(200, 'success', data)

    def _api_admin_scan_progress(self):
        self._require_admin()
        self._send_json(200, 'success', self.server.index_progress())

    def _api_admin_scan_start(self):
        self._require_admin()
        body = self._read_json()
        data = self.server.index_start('scan', body, rebuild=True)
        self._send_json(200, 'success', data)

    def _api_admin_scan_stop(self):
        self._require_admin()
        self._read_json()
        data = self.server.index_stop()
        log(u'请求停止扫描任务: %s' % to_unicode(data.get('message')))
        self._send_json(200, 'success', data)

    # -- 文件信息 ------------------------------------------------------------
    def _build_item(self, mount, vpath, name, st):
        is_dir = statmod.S_ISDIR(st.st_mode)
        size = 0 if is_dir else int(st.st_size)
        sign = u'' if is_dir else self.server.file_sign(vpath)
        return {
            'name': to_unicode(name),
            'size': size,
            'is_dir': is_dir,
            'modified': rfc3339(st.st_mtime),
            'created': rfc3339(st.st_ctime),
            'sign': sign,
            'thumb': u'',
            'type': 1 if is_dir else 0,
            'hashinfo': '{}',
            'hash_info': {},
        }

    def _mount_items(self, mounts=None):
        items = []
        if mounts is None:
            mounts = self.server.mapper.mounts
        for mount in mounts:
            if not mount.name:
                # 根存储自己就是 '/', 不在列表里重复出现
                continue
            try:
                st = os.stat(mount.path)
            except OSError:
                continue
            item = self._build_item(mount, u'/' + mount.name, mount.name, st)
            item['is_dir'] = True
            item['type'] = 1
            item['size'] = 0
            item['sign'] = u''
            items.append(item)
        return items

    def _dir_items(self, resolved):
        directory = resolved.abs
        try:
            names = os.listdir(directory)
        except OSError as exc:
            if getattr(exc, 'errno', None) in (13, 5):
                raise ApiError(403, 'permission denied')
            raise ApiError(404, 'object not found')
        items = []
        base = resolved.vpath
        if base != u'/':
            base = base + u'/'
        for name in names:
            if name.endswith(TEMP_SUFFIX):
                continue
            full = os.path.join(directory, name)
            try:
                st = os.stat(full)
            except OSError:
                continue
            if not (statmod.S_ISDIR(st.st_mode) or statmod.S_ISREG(st.st_mode)):
                continue
            vpath = base + name if base != u'/' else u'/' + name
            items.append(self._build_item(resolved.mount, vpath, name, st))
        items.sort(key=_item_sort_key)
        return items

    # -- POST /api/fs/list ---------------------------------------------------
    def _api_fs_list(self):
        body = self._read_json()
        vpath = body.get('path')
        if vpath is None or vpath == '':
            vpath = u'/'
        page = _to_int(body.get('page'), 1)
        per_page = _to_int(body.get('per_page'), 0)
        mapper = self.server.mapper
        resolved = mapper.resolve(vpath)

        if resolved.kind == 'missing':
            raise ApiError(404, 'object not found')
        # 被 hide 隐藏的目录 (自己或任一祖先命中) 一律当"不存在": 和 fs/get
        # 返回同一套 404, 不泄露"被隐藏"; 判定一次/请求, 不按条目重复跑。
        # 根路径 '/' 没有父目录/名字可判, MetaHideChecker.hidden() 恒为 False,
        # 所以"给 / 配了 hide"只会过滤根列表, 不会把根变成 404。
        if resolved.vpath != u'/' and self.server.meta_hide_checker().hidden(resolved.vpath):
            raise ApiError(404, 'object not found')
        if resolved.kind == 'root':
            items = self._mount_items(mapper.child_mounts(u'/'))
        elif resolved.kind == 'file':
            raise ApiError(400, 'not a directory')
        elif resolved.kind == 'other':
            raise ApiError(400, 'not a directory')
        else:
            items = self._dir_items(resolved)
            # 这个目录下如果还挂着别的存储, 把挂载点合进列表 (挂载优先)
            extra = mapper.child_mounts(resolved.vpath)
            if extra:
                existing_names = set([item.get('name') for item in items])
                for item in self._mount_items(extra):
                    if item.get('name') not in existing_names:
                        items.append(item)
                items.sort(key=_item_sort_key)

        # 元数据生效: 最近前缀匹配到的那条决定 hide 过滤和 readme/header 覆盖。
        # 放在合并挂载点之后、分页之前, 这样 total 也是过滤后的数量。
        meta = find_meta(self.server.metas(), resolved.vpath)
        if meta is not None:
            items = meta_filter_hide(meta, resolved.vpath, items)
        readme, header = meta_display(meta, resolved.vpath)

        total = len(items)
        if per_page > 0:
            if page < 1:
                page = 1
            start = (page - 1) * per_page
            end = start + per_page
            content = items[start:end]
        else:
            content = items

        ident = self._identity()
        can_write = ident is not None and (ident['permission'] & 8) == 8
        data = {
            'content': content,
            'total': total,
            'readme': readme or u'',
            'header': header or u'',
            'write': can_write,
            'write_content_bypass': can_write,
            'provider': u'osc-legacy',
            'storage': {
                'mount_path': resolved.vpath,
                'driver': u'Local',
                'order': 0,
                'status': u'work',
            },
        }
        self._send_json(200, 'success', data)

    # -- POST /api/fs/get ----------------------------------------------------
    def _api_fs_get(self):
        body = self._read_json()
        vpath = body.get('path')
        if vpath is None or vpath == '':
            vpath = u'/'
        resolved = self.server.mapper.resolve(vpath)
        if resolved.kind == 'missing':
            raise ApiError(404, 'object not found')
        # 被 hide 隐藏的路径 (自己或任一祖先命中) 一律当"不存在":
        # message 保持 not found 那一套, 不告诉调用方"这是被隐藏的"。
        if self.server.meta_hide_checker().hidden(resolved.vpath):
            raise ApiError(404, 'object not found')
        if resolved.kind == 'root':
            data = {
                'name': u'/',
                'size': 0,
                'is_dir': True,
                'modified': rfc3339(time.time()),
                'created': rfc3339(time.time()),
                'sign': u'',
                'thumb': u'',
                'type': 1,
                'hashinfo': '{}',
                'hash_info': {},
                'raw_url': u'',
            }
            self._send_json(200, 'success', data)
            return
        item = self._build_item(resolved.mount, resolved.vpath, resolved.name, resolved.stat)
        if resolved.kind == 'file':
            item['raw_url'] = u'/d' + url_quote_path(resolved.vpath)
        else:
            item['raw_url'] = u''
        self._send_json(200, 'success', item)

    # -- 搜索: 纯本地遍历 ----------------------------------------------------
    def _api_fs_search(self):
        body = self._read_json()
        keywords = to_unicode(body.get('keywords') or u'').strip()
        if keywords == u'':
            raise ApiError(400, 'keywords is required')
        scope = _to_int(body.get('scope'), 0)
        page = _to_int(body.get('page'), 1)
        per_page = _to_int(body.get('per_page'), 100)
        if page < 1:
            page = 1
        if per_page <= 0:
            per_page = 100
        if per_page > 500:
            per_page = 500

        cfg = self.server.cfg
        max_depth = _to_int(cfg.get('search_max_depth'), 12)
        max_nodes = _to_int(cfg.get('search_max_nodes'), 20000)
        max_results = _to_int(cfg.get('search_max_results'), 2000)
        try:
            max_seconds = float(cfg.get('search_max_seconds', 3.0))
        except (TypeError, ValueError):
            max_seconds = 3.0

        start = self.server.mapper.resolve(body.get('parent') or u'/')
        if start.kind == 'missing':
            raise ApiError(404, 'object not found')
        if start.kind == 'file':
            raise ApiError(400, 'not a directory')

        needle = keywords.lower()
        # hide 判定器: 一次请求建一次, 索引版和遍历版共用。
        # 被隐藏的条目不能出现在结果里; 命中的目录也不用再往下走
        # (父目录被隐藏 => 子路径按链式判定必然也隐藏)。
        hide = self.server.meta_hide_checker()

        # 有索引就走索引 (只在"没有任何任务在跑"时), 没有就退回现场遍历。
        entries, use_index = self.server.index_snapshot()
        if use_index:
            data = self._search_from_index(entries, start, needle, scope, page,
                                           per_page, max_results, hide)
            self._send_json(200, 'success', data)
            return

        stack = []
        if start.kind == 'root':
            for mount in self.server.mapper.mounts:
                if not mount.name:
                    continue
                stack.append((mount.path, u'/' + mount.name, 0, mount))
        else:
            stack.append((start.abs, start.vpath, 0, start.mount))
            # 根存储下还挂着别的存储时, 它们的挂载点也要一起搜
            if start.vpath == u'/' and start.mount is not None:
                for mount in self.server.mapper.child_mounts(u'/'):
                    stack.append((mount.path, u'/' + mount.name, 0, mount))

        matches = []
        nodes = 0
        partial = False
        deadline = time.time() + max_seconds

        while stack:
            current, current_vpath, depth, mount = stack.pop()
            try:
                names = os.listdir(current)
            except (OSError, IOError):
                continue
            names.sort()
            stop = False
            for name in names:
                if name.endswith(TEMP_SUFFIX):
                    continue
                nodes += 1
                if nodes > max_nodes or time.time() > deadline:
                    partial = True
                    stop = True
                    break
                full = os.path.join(current, name)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                is_dir = statmod.S_ISDIR(st.st_mode)
                if not (is_dir or statmod.S_ISREG(st.st_mode)):
                    continue
                vpath = join_vpath(current_vpath, name)
                if hide.hidden(vpath):
                    # 不可见: 不回报, 目录也不展开
                    continue
                matched = needle in name.lower()
                if matched and (scope == 0 or (scope == 1 and is_dir) or
                                (scope == 2 and not is_dir)):
                    item = self._build_item(mount, vpath, name, st)
                    item['parent'] = current_vpath
                    matches.append((vpath, item))
                    if len(matches) >= max_results:
                        partial = True
                        stop = True
                        break
                if is_dir:
                    if (depth + 1) <= max_depth:
                        stack.append((full, vpath, depth + 1, mount))
                    else:
                        partial = True
            if stop:
                break

        matches.sort(key=lambda pair: pair[0])
        total = len(matches)
        offset = (page - 1) * per_page
        page_items = [pair[1] for pair in matches[offset:offset + per_page]]
        hint = u''
        if partial:
            hint = (u'遍历达到保护上限(深度 %d / 节点 %d / 时间 %.0f 秒), 只返回部分结果'
                    % (max_depth, max_nodes, max_seconds))
            log(u'搜索达到保护上限 keywords=%r parent=%r 已访问节点=%d'
                % (keywords, start.vpath, nodes), 'WARN')
        data = {
            'content': page_items,
            'total': total,
            'partial': partial,
            'hint': hint,
            'provider': u'osc-legacy',
            'indexed': False,
        }
        self._send_json(200, 'success', data)

    def _index_item(self, entry, parent):
        """索引条目 -> 和 _build_item 同形状的列表项 (不需要再 stat 一次)。"""
        is_dir = bool(entry['is_dir'])
        return {
            'name': entry['name'],
            'size': 0 if is_dir else int(entry['size']),
            'is_dir': is_dir,
            'modified': rfc3339(entry['mtime']),
            'created': rfc3339(entry['ctime']),
            'sign': u'' if is_dir else self.server.file_sign(entry['path']),
            'thumb': u'',
            'type': 1 if is_dir else 0,
            'hashinfo': '{}',
            'hash_info': {},
            'parent': parent,
        }

    def _search_from_index(self, entries, start, needle, scope, page, per_page,
                           max_results, hide=None):
        """索引版搜索: 只按文件名子串匹配, 不读正文; 参数语义与遍历版一致。"""
        parent = start.vpath
        prefix = parent if parent == u'/' else parent + u'/'
        matches = []
        partial = False
        for entry in entries:
            vpath = entry['path']
            if parent != u'/' and not vpath.startswith(prefix):
                continue
            if needle not in entry['name'].lower():
                continue
            if hide is not None and hide.hidden(vpath):
                continue
            is_dir = bool(entry['is_dir'])
            if scope == 1 and not is_dir:
                continue
            if scope == 2 and is_dir:
                continue
            matches.append((vpath, self._index_item(entry, parent_vpath(vpath))))
            if len(matches) >= max_results:
                partial = True
                break
        matches.sort(key=lambda pair: pair[0])
        total = len(matches)
        offset = (page - 1) * per_page
        page_items = [pair[1] for pair in matches[offset:offset + per_page]]
        hint = u''
        if partial:
            hint = u'索引命中数达到上限 %d, 只返回部分结果' % max_results
        return {
            'content': page_items,
            'total': total,
            'partial': partial,
            'hint': hint,
            'provider': u'osc-legacy',
            'indexed': True,
        }

    # -- 写操作: mkdir / rename / remove / move / copy -----------------------
    def _require_write(self):
        ident = self._identity()
        if ident is None:
            raise ApiError(401, 'unauthorized')
        if (ident['permission'] & WRITE_BIT) != WRITE_BIT:
            raise ApiError(403, 'permission denied')
        return ident

    def _resolve_dir(self, vpath):
        resolved = self.server.mapper.resolve(vpath)
        if resolved.kind == 'missing':
            raise ApiError(404, 'object not found')
        if resolved.kind == 'root':
            raise ApiError(400, 'operation not allowed on the virtual root')
        if resolved.kind != 'dir':
            raise ApiError(400, 'not a directory')
        return resolved

    def _api_fs_mkdir(self):
        self._require_write()
        body = self._read_json()
        resolved = self.server.mapper.resolve(body.get('path') or u'/')
        if resolved.kind == 'root':
            raise ApiError(400, 'operation not allowed on the virtual root')
        if resolved.kind != 'missing':
            raise ApiError(409, 'object already exists')
        validate_name(resolved.name)
        try:
            os.mkdir(resolved.abs)
        except OSError as exc:
            raise _os_error(exc, 'failed to create folder')
        log(u'新建目录 %s' % resolved.vpath)
        self._send_json(200, 'success', None)

    def _api_fs_rename(self):
        self._require_write()
        body = self._read_json()
        src = self.server.mapper.resolve(body.get('path') or u'/')
        if src.kind in ('missing', 'root'):
            raise ApiError(404, 'object not found')
        new_name = validate_name(body.get('name') or u'')
        overwrite = bool(body.get('overwrite'))
        dst = self.server.mapper.resolve(join_vpath(parent_vpath(src.vpath), new_name))
        if _same_path(src.abs, dst.abs):
            self._send_json(200, 'success', None)
            return
        if dst.kind != 'missing':
            if not overwrite:
                raise ApiError(409, 'target already exists')
            if dst.kind == 'root':
                raise ApiError(400, 'cannot replace the mount root')
            remove_path(dst.abs)
        try:
            os.rename(src.abs, dst.abs)
        except OSError as exc:
            raise _os_error(exc, 'failed to rename')
        log(u'重命名 %s -> %s' % (src.vpath, dst.vpath))
        self._send_json(200, 'success', None)

    def _api_fs_remove(self):
        self._require_write()
        body = self._read_json()
        base = self._resolve_dir(body.get('dir') or u'/')
        names = body.get('names')
        if not isinstance(names, list) or not names:
            raise ApiError(400, 'names is required')
        for name in names:
            resolved = self.server.mapper.resolve(
                join_vpath(base.vpath, validate_name(name)))
            if resolved.kind == 'missing':
                continue
            if resolved.kind == 'root':
                raise ApiError(400, 'cannot remove the mount root')
            try:
                remove_path(resolved.abs)
            except OSError as exc:
                raise _os_error(exc, 'failed to remove')
            log(u'删除 %s' % resolved.vpath)
        self._send_json(200, 'success', None)

    def _api_fs_copy_move(self, is_copy):
        self._require_write()
        body = self._read_json()
        src_dir = self._resolve_dir(body.get('src_dir') or u'/')
        dst_dir = self._resolve_dir(body.get('dst_dir') or u'/')
        names = body.get('names')
        if not isinstance(names, list) or not names:
            raise ApiError(400, 'names is required')
        overwrite = bool(body.get('overwrite'))
        for name in names:
            source = self.server.mapper.resolve(
                join_vpath(src_dir.vpath, validate_name(name)))
            if source.kind == 'missing':
                raise ApiError(404, 'object not found')
            if source.kind == 'root':
                raise ApiError(400, 'cannot copy the mount root')
            dest = self.server.mapper.resolve(
                join_vpath(dst_dir.vpath, validate_name(name)))
            if _same_path(source.abs, dest.abs):
                continue
            if source.kind == 'dir' and _is_within(dest.abs, source.abs):
                raise ApiError(400, 'cannot copy a folder into itself')
            if dest.kind != 'missing':
                if not overwrite:
                    raise ApiError(409, 'target already exists')
                remove_path(dest.abs)
            try:
                if is_copy:
                    copy_path(source.abs, dest.abs)
                else:
                    shutil.move(source.abs, dest.abs)
            except (OSError, IOError) as exc:
                raise _os_error(exc, 'failed to copy' if is_copy else 'failed to move')
            log(u'%s %s -> %s' % (u'复制' if is_copy else u'移动',
                                  source.vpath, dest.vpath))
        self._send_json(200, 'success', {'message': u''})

    # -- 上传: 流式落盘 ------------------------------------------------------
    def _handle_upload(self, query, multipart, compat):
        try:
            self._require_write()
            if compat:
                params = parse_qs(query or '')
                target = to_unicode(params.get('p', [''])[0])
                flag = params.get('o', ['0'])[0]
                overwrite = flag in ('1', 'true', 'yes')
                if not target:
                    raise ApiError(400, 'missing p parameter')
                vpath = normalize_vpath(target)
            else:
                target = self.headers.get('File-Path') or ''
                overwrite = (self.headers.get('Overwrite') or '').strip().lower() == 'true'
                if not target:
                    raise ApiError(400, 'missing File-Path header')
                vpath = normalize_vpath(decode_url_path(target))

            resolved = self.server.mapper.resolve(vpath)
            if resolved.kind == 'root':
                raise ApiError(400, 'cannot upload to the virtual root')
            if resolved.kind == 'dir':
                raise ApiError(400, 'target is a directory')
            validate_name(resolved.name)
            if resolved.kind != 'missing' and not overwrite:
                raise ApiError(409, 'target already exists')

            length = self._content_length()
            if length <= 0:
                raise ApiError(411, 'Content-Length is required')

            content_range = None
            if not multipart:
                content_range = parse_content_range(self.headers.get('Content-Range'))

            target_abs = resolved.abs
            written = 0

            if content_range is not None:
                # 分片上传: 直接按偏移写, 支持断点续传
                start, end, total = content_range
                if os.path.exists(target_abs):
                    handle = open(target_abs, 'r+b')
                else:
                    handle = open(target_abs, 'w+b')
                try:
                    handle.seek(start)
                    written = self._receive_raw(handle, length)
                    handle.truncate()
                    handle.flush()
                finally:
                    try:
                        handle.close()
                    except Exception:
                        pass
                final_path = target_abs
            else:
                part_path = target_abs + TEMP_SUFFIX
                handle = open(part_path, 'wb')
                try:
                    try:
                        if multipart:
                            written = self._receive_multipart(handle, length)
                        else:
                            written = self._receive_raw(handle, length)
                        handle.flush()
                        try:
                            os.fsync(handle.fileno())
                        except Exception:
                            pass
                    finally:
                        try:
                            handle.close()
                        except Exception:
                            pass
                except Exception:
                    _try_remove(part_path)
                    raise
                if os.path.exists(target_abs):
                    try:
                        os.remove(target_abs)
                    except OSError as exc:
                        _try_remove(part_path)
                        raise _os_error(exc, 'failed to replace target')
                os.rename(part_path, target_abs)
                final_path = target_abs

            last_modified = self.headers.get('Last-Modified')
            if last_modified:
                try:
                    stamp = float(str(last_modified).strip())
                    if stamp > 1e11:
                        stamp = stamp / 1000.0
                    if stamp > 0:
                        os.utime(final_path, (stamp, stamp))
                except Exception:
                    pass

            log(u'上传完成 %s (%d 字节)' % (vpath, written))
            if compat:
                self._send_compat_result(200, 'success')
            else:
                self._send_json(200, 'success', None)
        except ApiError as exc:
            self.close_connection = True
            log(u'上传被拒绝: %s (%s)' % (exc.message, self.path.split('?')[0]), 'WARN')
            try:
                if compat:
                    self._send_compat_result(exc.code, exc.message)
                else:
                    self._send_json(exc.code, exc.message, None)
            except Exception:
                self.close_connection = True
        except (socket.error, IOError, OSError) as exc:
            self.close_connection = True
            log(u'上传中断: %s' % exc_text(exc), 'ERROR')
        except Exception:
            self.close_connection = True
            log(u'上传未处理异常: %s' % to_unicode(traceback.format_exc()), 'ERROR')

    def _content_length(self):
        try:
            return int(self.headers.get('Content-Length') or 0)
        except (TypeError, ValueError):
            return 0

    def _receive_raw(self, handle, length):
        remaining = length
        written = 0
        while remaining > 0:
            size = UPLOAD_CHUNK if remaining > UPLOAD_CHUNK else remaining
            try:
                data = self.rfile.read(size)
            except (socket.error, IOError):
                raise ApiError(400, 'connection lost during upload')
            if not data:
                raise ApiError(400, 'incomplete request body')
            handle.write(data)
            written += len(data)
            remaining -= len(data)
        return written

    def _receive_multipart(self, handle, length):
        boundary = parse_multipart_boundary(self.headers.get('Content-Type'))
        if not boundary:
            raise ApiError(400, 'expected multipart/form-data')
        reader = BodyReader(self.rfile, length)
        delim = '\r\n--' + boundary
        line = reader.read_line()
        guard = 0
        while line and not line.startswith('--') and guard < 16:
            guard += 1
            line = reader.read_line()
        if not line.startswith('--'):
            raise ApiError(400, 'malformed multipart body')

        saved = 0
        found_file = False
        parts = 0
        while parts < 256:
            parts += 1
            part_headers = {}
            for _ in range(64):
                line = reader.read_line()
                if line == '':
                    break
                if ':' in line:
                    key, value = line.split(':', 1)
                    part_headers[key.strip().lower()] = value.strip()
                if reader.exhausted() and not reader.buf:
                    break
            disposition = part_headers.get('content-disposition')
            field_name = header_param(disposition, 'name')
            filename = header_param(disposition, 'filename')
            is_file = False
            if field_name is not None and field_name.lower() == 'file':
                is_file = True
            elif filename is not None and not found_file:
                is_file = True
            if is_file:
                found_file = True
                count, closed = reader.stream_until(delim, handle)
                saved += count
            else:
                count, closed = reader.stream_until(delim, None)
            if not closed:
                raise ApiError(400, 'malformed multipart body')
            reader.fill(2)
            if reader.buf.startswith('--'):
                break
            if reader.buf.startswith('\r\n'):
                reader.buf = reader.buf[2:]
        if not found_file:
            raise ApiError(400, 'no file part in multipart body')
        reader.drain()
        return saved

    def _send_raw(self, status, body, ctype, extra_headers=None):
        if not isinstance(body, str):
            body = body.encode('utf-8')
        try:
            self.send_response(status)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            if extra_headers:
                for name, value in extra_headers:
                    self.send_header(name, value)
            self.end_headers()
            if self.command != 'HEAD':
                self.wfile.write(body)
        except (socket.error, IOError):
            self.close_connection = True

    def _send_compat_result(self, code, message):
        """给 ES3 上传页的隐藏 iframe 用: HTML 里塞一段 JSON, innerText 能被解析。"""
        payload = json_bytes({'code': code, 'message': message, 'data': None})
        safe = payload.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')
        page = ('<!DOCTYPE html><html><head>'
                '<meta http-equiv="Content-Type" content="text/html; charset=utf-8">'
                '<title>upload</title></head><body><pre>' + safe +
                '</pre></body></html>')
        self._send_raw(200, page, 'text/html; charset=utf-8')

    # -- 下载 / 预览 ---------------------------------------------------------
    def _handle_download(self, method, raw_path, query, inline):
        if method not in ('GET', 'HEAD'):
            raise ApiError(405, 'method not allowed', 405)
        if raw_path == '/d' or raw_path == '/p':
            raise ApiError(400, 'missing path', 400)
        prefix = '/p' if inline else '/d'
        vpath = decode_url_path(raw_path[len(prefix):])
        try:
            resolved = self.server.mapper.resolve(vpath)
        except ApiError as exc:
            # 下载/预览用真实 HTTP 状态, 浏览器和 curl 都看得懂
            if exc.http_status is None:
                exc.http_status = exc.code if 400 <= exc.code <= 599 else 400
            raise
        if resolved.kind == 'missing':
            raise ApiError(404, 'object not found', 404)
        # 被 hide 隐藏的路径同样按 not found 处理 (HTTP 404, 不透露原因)
        if self.server.meta_hide_checker().hidden(resolved.vpath):
            raise ApiError(404, 'object not found', 404)
        if resolved.kind == 'root':
            raise ApiError(400, 'cannot download a directory', 400)
        if resolved.kind != 'file':
            raise ApiError(400, 'cannot download a directory', 400)
        disposition = 'inline' if inline else 'attachment'
        self._serve_file(resolved.abs, disposition=disposition,
                         download_name=resolved.name)

    # -- 静态文件 ------------------------------------------------------------
    def _handle_static(self, method, raw_path, query):
        if method not in ('GET', 'HEAD'):
            raise ApiError(405, 'method not allowed', 405)
        web_root = self.server.web_dir
        if not web_root:
            raise ApiError(404, 'object not found', 404)
        rel = decode_url_path(raw_path)
        target = safe_join(web_root, rel)
        if target is None:
            raise ApiError(403, 'permission denied', 403)

        if os.path.isdir(target):
            if not raw_path.endswith('/'):
                location = raw_path + '/'
                if query:
                    location = location + '?' + query
                self._redirect(location, 301)
                return
            index = os.path.join(target, 'index.html')
            if os.path.isfile(index):
                target = index
            else:
                raise ApiError(404, 'object not found', 404)

        if not os.path.isfile(target):
            raise ApiError(404, 'object not found', 404)

        self._serve_file(target, disposition=None,
                         download_name=os.path.basename(target))

    # -- 文件输出核心 --------------------------------------------------------
    def _serve_file(self, abs_path, disposition=None, download_name=u''):
        try:
            st = os.stat(abs_path)
        except OSError:
            raise ApiError(404, 'object not found', 404)
        if not statmod.S_ISREG(st.st_mode):
            raise ApiError(400, 'not a regular file', 400)

        size = int(st.st_size)
        ctype = guess_content_type(download_name or abs_path)
        range_header = self.headers.get('Range')
        parsed = parse_range(range_header, size)

        if parsed is RANGE_UNSATISFIABLE:
            self._send_json(416, 'range not satisfiable', None, http_status=416,
                            extra_headers=[('Content-Range', 'bytes */%d' % size),
                                           ('Accept-Ranges', 'bytes')])
            return

        if parsed is None:
            start = 0
            length = size
            status = 200
            content_range = None
        else:
            start, end = parsed
            length = end - start + 1
            status = 206
            content_range = 'bytes %d-%d/%d' % (start, end, size)

        try:
            self.send_response(status)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(length))
            self.send_header('Accept-Ranges', 'bytes')
            if content_range:
                self.send_header('Content-Range', content_range)
            if disposition:
                self.send_header('Content-Disposition',
                                 content_disposition(disposition, download_name or u'file'))
            self.send_header('Last-Modified', self.date_time_string(st.st_mtime))
            self.send_header('Cache-Control', 'no-cache')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.end_headers()
        except (socket.error, IOError):
            self.close_connection = True
            return

        if self.command == 'HEAD':
            return
        if length <= 0:
            return

        try:
            handle = open(abs_path, 'rb')
        except (IOError, OSError):
            self.close_connection = True
            return
        try:
            self._pump(handle, start, length)
        finally:
            try:
                handle.close()
            except Exception:
                pass

    def _pump(self, handle, offset, length):
        chunk_size = self.server.chunk_size
        try:
            handle.seek(offset)
        except (IOError, OSError):
            self.close_connection = True
            return
        remaining = length
        try:
            while remaining > 0:
                want = chunk_size if remaining > chunk_size else remaining
                buf = handle.read(want)
                if not buf:
                    break
                self.wfile.write(buf)
                remaining -= len(buf)
        except (socket.error, IOError):
            self.close_connection = True


def _item_sort_key(item):
    is_dir = item.get('is_dir') is True
    name = item.get('name') or u''
    return (0 if is_dir else 1, name.lower(), name)


def safe_join(root, rel):
    """把 URL 相对路径拼到 root 下, 拒绝越界。"""
    if not rel:
        rel = u'/'
    rel = rel.replace(u'\\', u'/')
    current = root
    for seg in rel.split(u'/'):
        if seg == u'' or seg == u'.':
            continue
        if seg == u'..':
            return None
        if _is_reserved_name(seg):
            return None
        current = os.path.join(current, seg)
    try:
        real = os.path.realpath(current)
        root_real = os.path.realpath(root)
    except Exception:
        return None
    base = os.path.normcase(root_real)
    if base.endswith(os.sep):
        prefix = base
    else:
        prefix = base + os.sep
    target = os.path.normcase(real)
    if target != base and not target.startswith(prefix):
        return None
    return real


# ---------------------------------------------------------------------------
# 服务器
# ---------------------------------------------------------------------------

class OscServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def __init__(self, address, handler, cfg, mapper, web_dir, secret, chunk_size,
                 cfg_path=None, storages=None, base_dir=None):
        HTTPServer.__init__(self, address, handler)
        self.cfg = cfg
        self.mapper = mapper
        self.web_dir = web_dir
        self.secret = secret
        self.chunk_size = chunk_size
        self._sign_secret = secret
        self.cfg_path = cfg_path
        self.base_dir = base_dir or server_root()
        self.storages = storages if storages is not None else []
        # 重建 mapper / 写 config.json 都在这个锁里, ThreadingMixIn 下不能裸改
        self.storage_lock = threading.RLock()
        self.cfg[STORAGE_CONFIG_KEY] = self.storages
        # 归一化后的元数据缓存; 由 storage_lock 保护, 变更时置空
        self.metas_cache = None
        self._index_init()

    def file_sign(self, vpath):
        payload = to_unicode(vpath).encode('utf-8')
        return _b64e(_hmac_digest(self._sign_secret, b'file:' + payload))[:32]

    def handle_error(self, request, client_address):
        log(u'请求异常 %s: %s' % (client_address, to_unicode(traceback.format_exc())), 'ERROR')

    # -- 存储管理 (增删改后立即重建 mapper, 不需要重启) ----------------------
    @staticmethod
    def _sort_storages(storages):
        return sorted(storages, key=lambda item: (_to_int(item.get('order'), 0),
                                                  _to_int(item.get('id'), 0)))

    @staticmethod
    def _next_storage_id(storages):
        biggest = 0
        for item in storages:
            storage_id = _to_int(item.get('id'), 0)
            if storage_id > biggest:
                biggest = storage_id
        return biggest + 1

    def storage_list(self):
        with self.storage_lock:
            items = [storage_public(item) for item in self.storages]
        items.sort(key=lambda it: (it['order'], it['id']))
        return items

    def _storage_find(self, storage_id):
        for storage in self.storages:
            if _to_int(storage.get('id'), -1) == int(storage_id):
                return storage
        return None

    def storage_detail(self, storage_id):
        with self.storage_lock:
            storage = self._storage_find(storage_id)
            if storage is None:
                raise ApiError(404, u'存储不存在: id=%d' % storage_id, 404)
            return storage_public(storage)

    def _commit_storages(self, storages):
        """替换 storages + 重建 mapper + 写回 config.json; 失败整体回滚。"""
        old_storages = self.storages
        old_mapper = self.mapper
        try:
            mapper = build_mapper_from_storages(storages, self.base_dir)
        except ApiError:
            raise
        except Exception as exc:
            raise ApiError(500, u'重建存储映射失败: %s' % exc_text(exc), 500)
        self.storages = storages
        self.mapper = mapper
        self.cfg[STORAGE_CONFIG_KEY] = storages
        try:
            if self.cfg_path:
                save_config(self.cfg_path, self.cfg)
        except Exception as exc:
            self.storages = old_storages
            self.mapper = old_mapper
            self.cfg[STORAGE_CONFIG_KEY] = old_storages
            raise ApiError(500, u'写回 config.json 失败: %s' % exc_text(exc), 500)

    def _storage_from_body(self, body, existing, storages):
        """校验请求体并生成一条 storage 记录 (create 或 update)。"""
        now = rfc3339(time.time())
        if existing is not None:
            storage = dict(existing)
        else:
            storage = new_storage(0, u'', LOCAL_DRIVER, u'', 0, STORAGE_WORK,
                                  u'', now)

        # 1) mount_path
        if existing is None or 'mount_path' in body:
            storage['mount_path'] = validate_mount_path(body.get('mount_path'))
        else:
            storage['mount_path'] = validate_mount_path(storage.get('mount_path'))

        # 2) driver: 目前只实现 Local
        if 'driver' in body and to_unicode(body.get('driver') or u'').strip():
            driver = to_unicode(body.get('driver')).strip()
        else:
            driver = to_unicode(storage.get('driver') or LOCAL_DRIVER)
        if driver.lower() != LOCAL_DRIVER.lower():
            raise ApiError(400, u'暂不支持的驱动: %s (当前只支持 Local)' % driver, 400)
        storage['driver'] = LOCAL_DRIVER

        # 3) addition: 字符串形式的 JSON; root / root_folder_path 至少一个非空
        if existing is None or 'addition' in body:
            addition = parse_addition(body.get('addition'), strict=True)
        else:
            addition = parse_addition(storage.get('addition'), strict=True)
        root = storage_addition_root(addition)
        if not root and existing is not None:
            # admin.js 的编辑表单只回传 root_folder_path, 它会清掉旧的 root;
            # 这里回退到原记录的根, 避免"编辑一下备注就 400"。
            root = storage_addition_root(parse_addition(existing.get('addition')))
        if not root:
            raise ApiError(400, u'addition.root / root_folder_path 不能为空', 400)
        addition['root'] = root
        storage['addition'] = dump_addition(addition)

        # 4) order / remark
        if 'order' in body:
            storage['order'] = _to_int(body.get('order'), 0)
        else:
            storage['order'] = _to_int(storage.get('order'), 0)
        if 'remark' in body:
            storage['remark'] = to_unicode(body.get('remark') or u'')
        else:
            storage['remark'] = to_unicode(storage.get('remark') or u'')

        # 5) status / disabled 保持一致
        if 'status' in body and to_unicode(body.get('status') or u'').strip() != u'':
            status = to_unicode(body.get('status')).strip().lower()
            if status not in STORAGE_STATUSES:
                raise ApiError(400, u'status 只能是 work 或 disabled', 400)
        elif 'disabled' in body:
            if _to_bool(body.get('disabled'), False):
                status = STORAGE_DISABLED
            else:
                status = STORAGE_WORK
        else:
            status = to_unicode(storage.get('status') or STORAGE_WORK).lower()
            if status not in STORAGE_STATUSES:
                status = STORAGE_WORK
        storage['status'] = status
        storage['disabled'] = (status != STORAGE_WORK)

        # 6) 挂载路径不能重复 (根挂载 '/' 也只有一个)
        key = storage['mount_path'].lower()
        for other in storages:
            if existing is not None and _to_int(other.get('id'), -1) == _to_int(existing.get('id'), -2):
                continue
            if to_unicode(other.get('mount_path') or u'').lower() == key:
                raise ApiError(400, u'挂载路径重复: %s' % storage['mount_path'], 400)

        # 7) id / modified
        if existing is None:
            storage['id'] = self._next_storage_id(storages)
        storage['modified'] = now

        abs_path = storage_mount_path(storage, self.base_dir)
        if abs_path and not os.path.isdir(abs_path):
            log(u'存储 %s 的根目录不存在: %s' % (storage['mount_path'], abs_path), 'WARN')
        return storage

    def storage_create(self, body):
        with self.storage_lock:
            storages = [dict(item) for item in self.storages]
            storage = self._storage_from_body(body, None, storages)
            storages.append(storage)
            self._commit_storages(self._sort_storages(storages))
            return storage_public(storage)

    def storage_update(self, body, storage_id):
        with self.storage_lock:
            current = self._storage_find(storage_id)
            if current is None:
                raise ApiError(404, u'存储不存在: id=%d' % storage_id, 404)
            storages = [dict(item) for item in self.storages]
            updated = self._storage_from_body(body, current, storages)
            for index in range(len(storages)):
                if _to_int(storages[index].get('id'), -1) == int(storage_id):
                    storages[index] = updated
                    break
            self._commit_storages(self._sort_storages(storages))
            return storage_public(updated)

    def storage_delete(self, storage_id):
        with self.storage_lock:
            storages = []
            found = False
            for item in self.storages:
                if _to_int(item.get('id'), -1) == int(storage_id):
                    found = True
                    continue
                storages.append(dict(item))
            if not found:
                raise ApiError(404, u'存储不存在: id=%d' % storage_id, 404)
            self._commit_storages(self._sort_storages(storages))
            return None

    def storage_set_status(self, storage_id, status):
        with self.storage_lock:
            storages = [dict(item) for item in self.storages]
            target = None
            for item in storages:
                if _to_int(item.get('id'), -1) == int(storage_id):
                    item['status'] = status
                    item['disabled'] = (status != STORAGE_WORK)
                    item['modified'] = rfc3339(time.time())
                    target = item
                    break
            if target is None:
                raise ApiError(404, u'存储不存在: id=%d' % storage_id, 404)
            self._commit_storages(self._sort_storages(storages))
            return storage_public(target)

    def storage_reload_all(self):
        """重新读 config.json 的 storages 并重建挂载表 (admin.js 的"重新加载全部")。"""
        with self.storage_lock:
            if not self.cfg_path:
                return self.storage_list()
            try:
                handle = open(self.cfg_path, 'rb')
                try:
                    raw = handle.read()
                finally:
                    handle.close()
            except (IOError, OSError) as exc:
                raise ApiError(500, u'读取 config.json 失败: %s' % exc_text(exc), 500)
            if raw[:3] == '\xef\xbb\xbf':
                raw = raw[3:]
            try:
                disk_cfg = json.loads(raw.decode('utf-8'))
            except Exception as exc:
                raise ApiError(500, u'config.json 不是合法 JSON: %s' % exc_text(exc), 500)
            if not isinstance(disk_cfg, dict):
                raise ApiError(500, u'config.json 顶层必须是对象', 500)
            storages, _migrated = load_storages(disk_cfg, self.base_dir)
            self._commit_storages(self._sort_storages(storages))
            return self.storage_list()

    # -- 用户管理 ------------------------------------------------------------
    def _load_users(self):
        raw = self.cfg.get('users')
        if not isinstance(raw, list):
            return []
        records = []
        for item in raw:
            record = normalize_loaded_user(item, 0)
            if record is None:
                log(u'忽略一条非法的用户配置: %r' % (item,), 'WARN')
                continue
            records.append(record)
        records.sort(key=lambda item: item['id'])
        users = []
        used = set()
        next_id = 2
        for record in records:
            user_id = record['id']
            if user_id < 2 or user_id in used:
                user_id = next_id
                while user_id in used:
                    user_id += 1
            record['id'] = user_id
            used.add(user_id)
            if user_id >= next_id:
                next_id = user_id + 1
            users.append(record)
        return users

    def _commit_users(self, users):
        old = self.cfg.get('users')
        self.cfg['users'] = users
        try:
            if self.cfg_path:
                save_config(self.cfg_path, self.cfg)
        except Exception as exc:
            if old is None:
                self.cfg.pop('users', None)
            else:
                self.cfg['users'] = old
            raise ApiError(500, u'写回 config.json 失败: %s' % exc_text(exc), 500)

    def user_list(self):
        with self.storage_lock:
            users = [user_public(admin_user_record(self.cfg))]
            for record in self._load_users():
                users.append(user_public(record))
        return {'content': users, 'total': len(users)}

    def _find_user(self, users, user_id):
        for record in users:
            if _to_int(record.get('id'), -1) == int(user_id):
                return record
        return None

    def user_get(self, user_id):
        with self.storage_lock:
            if int(user_id) == 1:
                return user_public(admin_user_record(self.cfg))
            record = self._find_user(self._load_users(), user_id)
            if record is None:
                raise ApiError(404, u'用户不存在: id=%d' % user_id, 404)
            return user_public(record)

    def _check_username(self, username, users, skip_id):
        low = username.lower()
        if to_unicode(self.cfg.get('admin_user') or u'admin').lower() == low and skip_id != 1:
            raise ApiError(400, u'用户名已存在: %s' % username, 400)
        for other in users:
            if _to_int(other.get('id'), -2) == skip_id:
                continue
            if to_unicode(other.get('username') or u'').lower() == low:
                raise ApiError(400, u'用户名已存在: %s' % username, 400)

    def _user_from_body(self, body, existing, users):
        if existing is not None:
            record = dict(existing)
            skip_id = _to_int(existing.get('id'), -1)
        else:
            record = {'id': 0, 'username': u'', 'salt': u'',
                      'password_hash': u'', 'base_path': u'/', 'role': 0,
                      'permission': 0, 'disabled': False, 'sso_id': u'',
                      'allow_ldap': False}
            skip_id = -1

        if existing is None or 'username' in body:
            username = to_unicode(body.get('username') or u'').strip()
            if username == u'':
                raise ApiError(400, u'用户名不能为空', 400)
            if u'/' in username or u'\\' in username:
                raise ApiError(400, u'用户名不能包含斜杠', 400)
            self._check_username(username, users, skip_id)
            record['username'] = username
        if 'base_path' in body and to_unicode(body.get('base_path') or u'').strip():
            base_path = to_unicode(body.get('base_path')).strip()
            if not base_path.startswith(u'/'):
                raise ApiError(400, u'base_path 必须以 / 开头', 400)
            record['base_path'] = base_path
        if 'role' in body:
            role = _to_int(body.get('role'), -1)
            if role not in USER_ROLES:
                raise ApiError(400, u'role 只能是 0 / 1 / 2', 400)
            record['role'] = role
        if 'permission' in body:
            permission = _to_int(body.get('permission'), 0)
            if permission < 0:
                permission = 0
            record['permission'] = permission
        if 'disabled' in body:
            record['disabled'] = _to_bool(body.get('disabled'), False)
        if 'allow_ldap' in body:
            record['allow_ldap'] = _to_bool(body.get('allow_ldap'), False)
        if 'sso_id' in body:
            record['sso_id'] = to_unicode(body.get('sso_id') or u'')
        password = body.get('password')
        if password is not None:
            text = to_unicode(password)
            if text != u'':
                salt = new_user_salt()
                record['salt'] = to_unicode(salt)
                record['password_hash'] = hash_user_password(text, salt)
            elif existing is None:
                raise ApiError(400, u'密码不能为空', 400)
        return record

    def user_create(self, body):
        with self.storage_lock:
            users = self._load_users()
            record = self._user_from_body(body, None, users)
            record['id'] = 1
            for item in users:
                if _to_int(item.get('id'), 0) >= record['id']:
                    record['id'] = _to_int(item.get('id'), 0) + 1
            if record['id'] < 2:
                record['id'] = 2
            users.append(record)
            users.sort(key=lambda item: item['id'])
            self._commit_users(users)
            return user_public(record)

    def user_update(self, body, user_id):
        with self.storage_lock:
            if int(user_id) == 1:
                return self._update_admin_user(body)
            users = self._load_users()
            current = self._find_user(users, user_id)
            if current is None:
                raise ApiError(404, u'用户不存在: id=%d' % user_id, 404)
            updated = self._user_from_body(body, current, users)
            updated['id'] = int(user_id)
            for index in range(len(users)):
                if _to_int(users[index].get('id'), -1) == int(user_id):
                    users[index] = updated
                    break
            self._commit_users(users)
            return user_public(updated)

    def _update_admin_user(self, body):
        """id=1 就是 config.json 里的 admin 账号。"""
        if 'disabled' in body and _to_bool(body.get('disabled'), False):
            raise ApiError(400, u'不能禁用管理员账号', 400)
        username = to_unicode(body.get('username') or u'').strip()
        if username != u'':
            if u'/' in username or u'\\' in username:
                raise ApiError(400, u'用户名不能包含斜杠', 400)
            self._check_username(username, self._load_users(), 1)
            self.cfg['admin_user'] = username
        password = to_unicode(body.get('password') or u'')
        if password != u'':
            self.cfg['admin_password'] = password
        try:
            if self.cfg_path:
                save_config(self.cfg_path, self.cfg)
        except Exception as exc:
            raise ApiError(500, u'写回 config.json 失败: %s' % exc_text(exc), 500)
        return user_public(admin_user_record(self.cfg))

    def user_delete(self, user_id):
        with self.storage_lock:
            if int(user_id) == 1:
                raise ApiError(400, u'不能删除管理员账号', 400)
            users = self._load_users()
            kept = [item for item in users
                    if _to_int(item.get('id'), -1) != int(user_id)]
            if len(kept) == len(users):
                raise ApiError(404, u'用户不存在: id=%d' % user_id, 404)
            self._commit_users(kept)
            return None

    # -- 站点设置 ------------------------------------------------------------
    def _persist_cfg(self):
        """原子写回 config.json (save_config 内部是 tmp + rename); 失败转 500。"""
        if not self.cfg_path:
            return
        try:
            save_config(self.cfg_path, self.cfg)
        except Exception as exc:
            raise ApiError(500, u'写回 config.json 失败: %s' % exc_text(exc), 500)

    def settings_save(self, body):
        """只写请求体里出现的可写字段; 写失败整单回滚。"""
        with self.storage_lock:
            updates, ignored = setting_updates_from_body(self.cfg, body)
            backup = {}
            for key in updates.keys():
                backup[key] = self.cfg.get(key)
                self.cfg[key] = updates[key]
            try:
                self._persist_cfg()
            except ApiError:
                for key in backup.keys():
                    if backup[key] is None:
                        self.cfg.pop(key, None)
                    else:
                        self.cfg[key] = backup[key]
                raise
            return setting_payload(self.cfg, ignored)

    def settings_reset(self, group=0):
        """恢复内置默认值; group=1/2 时只恢复该分组, 其它值全部恢复。"""
        with self.storage_lock:
            keys = []
            for key in SETTING_EDITABLE_FIELDS:
                if group in (1, 2) and SETTING_GROUPS.get(key) != group:
                    continue
                keys.append(key)
            if not keys:
                raise ApiError(400, u'未知的设置分组: %s' % group, 400)
            backup = {}
            for key in keys:
                backup[key] = self.cfg.get(key)
                self.cfg[key] = SETTING_DEFAULTS[key]
            try:
                self._persist_cfg()
            except ApiError:
                for key in backup.keys():
                    if backup[key] is None:
                        self.cfg.pop(key, None)
                    else:
                        self.cfg[key] = backup[key]
                raise
            return setting_payload(self.cfg)

    # -- 元数据 (config.json 的 metas 数组) ---------------------------------
    def metas(self):
        """归一化元数据快照 (带缓存); 任何变更都会把缓存置空。"""
        with self.storage_lock:
            if self.metas_cache is None:
                self.metas_cache = normalize_metas(self.cfg.get('metas'))
            return self.metas_cache

    def meta_hide_checker(self):
        """请求级 hide 判定器: 调用方建一次, 对候选路径反复 hidden()。

        列表/搜索是热点, 所以不按条目重跑 find_meta: 判定器内部把元数据按
        path 建字典做前缀筛选, 只有命中带 hide 的元数据才跑正则。
        """
        return MetaHideChecker(self.metas())

    def _metas_config_copy(self):
        """config 形态的副本; 调用方必须已持 storage_lock。"""
        metas = []
        for meta in self.metas():
            metas.append(meta_to_config(meta))
        return metas

    def _commit_metas(self, records):
        """整份替换 cfg['metas'] + 清缓存 + 原子写回; 失败回滚。"""
        with self.storage_lock:
            old_records = self.cfg.get('metas')
            old_cache = self.metas_cache
            self.cfg['metas'] = records
            self.metas_cache = None
            try:
                self._persist_cfg()
            except ApiError:
                self.cfg['metas'] = old_records
                self.metas_cache = old_cache
                raise

    def meta_list(self):
        items = [meta_public(meta) for meta in self.metas()]
        items.sort(key=lambda item: (item['path'], item['id']))
        return items

    def meta_create(self, body):
        meta = normalize_meta(body, 0, strict=True)
        if meta is None:
            raise ApiError(400, u'元数据 path 不能为空或不是合法站内路径', 400)
        with self.storage_lock:
            records = self._metas_config_copy()
            for item in records:
                if to_unicode(item.get('path')) == meta['path']:
                    raise ApiError(400, u'该路径已存在元数据: %s' % meta['path'], 400)
            meta['id'] = meta_next_id(records)
            records.append(meta_to_config(meta))
            self._commit_metas(records)
            return meta_public(meta)

    def meta_update(self, body, meta_id):
        with self.storage_lock:
            records = self._metas_config_copy()
            index = -1
            for i in range(len(records)):
                if _to_int(records[i].get('id'), -1) == int(meta_id):
                    index = i
                    break
            if index < 0:
                raise ApiError(404, u'元数据不存在: id=%d' % int(meta_id), 404)
            merged = dict(records[index])
            for key in body.keys():
                merged[key] = body[key]
            merged['id'] = int(meta_id)
            meta = normalize_meta(merged, int(meta_id), strict=True)
            if meta is None:
                raise ApiError(400, u'元数据 path 不能为空或不是合法站内路径', 400)
            for i in range(len(records)):
                if i == index:
                    continue
                if to_unicode(records[i].get('path')) == meta['path']:
                    raise ApiError(400, u'该路径已存在元数据: %s' % meta['path'], 400)
            records[index] = meta_to_config(meta)
            self._commit_metas(records)
            return meta_public(meta)

    def meta_delete(self, meta_id=0, path=None):
        with self.storage_lock:
            records = self._metas_config_copy()
            removed = None
            kept = []
            for item in records:
                matched = False
                if meta_id > 0 and _to_int(item.get('id'), -1) == int(meta_id):
                    matched = True
                elif path is not None and to_unicode(item.get('path')) == path:
                    matched = True
                if matched and removed is None:
                    removed = item
                    continue
                kept.append(item)
            if removed is None:
                raise ApiError(404, u'元数据不存在: id=%r path=%r'
                               % (meta_id, path), 404)
            self._commit_metas(kept)
            meta = normalize_meta(removed, _to_int(removed.get('id'), 0))
            if meta is None:
                return {'id': _to_int(removed.get('id'), 0), 'path': path or u'/'}
            return meta_public(meta)

    # -- 索引 / 扫描 ---------------------------------------------------------
    def _index_init(self):
        """初始化索引任务状态。线程模型见 _index_worker 的注释。"""
        self.index_lock = threading.RLock()
        self.index_stop_event = threading.Event()
        self.index_thread = None
        self.index_entries = []
        self.index_state = self._index_state_new(u'idle', u'尚未建立索引')
        self.index_path = self._index_file_path()
        self.index_load()

    @staticmethod
    def _index_state_new(state, message, kind=u'index'):
        return {
            'state': state,
            'progress': 0,
            'total': 0,
            'done': 0,
            'message': message,
            'kind': kind,
            'started_at': u'',
            'finished_at': u'',
        }

    def _index_file_path(self):
        configured = to_unicode(self.cfg.get('index_file') or u'').strip()
        if configured != u'':
            return resolve_from_root(self.base_dir, configured)
        if self.cfg_path:
            # 落在 config.json 旁边: 临时配置目录的索引不会污染真正的工程目录
            return os.path.join(os.path.dirname(to_unicode(self.cfg_path)),
                                'index.json')
        return os.path.join(self.base_dir, 'index.json')

    def index_progress(self):
        with self.index_lock:
            state = dict(self.index_state)
            count = len(self.index_entries)
        return {
            'state': state['state'],
            'progress': int(state['progress']),
            'total': int(state['total']),
            'done': int(state['done']),
            'message': to_unicode(state['message']),
            'kind': state['kind'],
            'started_at': state['started_at'],
            'finished_at': state['finished_at'],
            # 自带前端读的是 is_done / obj_count, 顺手给上
            'is_done': state['state'] != 'running',
            'indexed': count > 0,
            'obj_count': count,
        }

    @staticmethod
    def _index_paths_from_body(body):
        raw = body.get('paths')
        if raw is None:
            raw = body.get('path')
        if isinstance(raw, basestring):
            items = [raw]
        elif isinstance(raw, list):
            items = raw
        else:
            items = []
        result = []
        for item in items:
            text = to_unicode(item or u'').strip()
            if text == u'':
                continue
            try:
                vpath = normalize_vpath(text)
            except ApiError:
                raise ApiError(400, u'索引路径非法: %s' % text, 400)
            if vpath not in result:
                result.append(vpath)
        if not result:
            result = [u'/']
        return result

    def _index_delay(self):
        """每个目录处理完后的礼让时间 (config: index_throttle_ms, 默认 0)。"""
        ms = _to_int(self.cfg.get('index_throttle_ms'), 0)
        if ms <= 0:
            return 0.0
        if ms > 1000:
            ms = 1000
        return ms / 1000.0

    def index_start(self, kind, body, rebuild=True):
        """启动后台索引/扫描任务; 同一时刻只允许一个。返回启动瞬间的状态。"""
        if not isinstance(body, dict):
            body = {}
        paths = self._index_paths_from_body(body)
        max_depth = _to_int(body.get('max_depth'), -1)
        limit = _to_int(body.get('limit'), 0)
        if limit < 0:
            limit = 0
        with self.index_lock:
            thread = self.index_thread
            if thread is not None and thread.isAlive():
                raise ApiError(409, u'已有索引/扫描任务在运行, 请先停止', 409)
            self.index_stop_event.clear()
            if rebuild:
                # 重建期间先撤掉旧索引: 搜索会退回现场遍历, 不会读到半成品
                self.index_entries = []
            self.index_state = self._index_state_new(
                u'running', u'正在统计待索引条目', kind)
            self.index_state['started_at'] = rfc3339(time.time())
            worker = threading.Thread(target=self._index_worker,
                                      args=(kind, paths, max_depth, limit))
            worker.setDaemon(True)
            self.index_thread = worker
            worker.start()
        return self.index_progress()

    def index_stop(self):
        """置停止位并等线程收尾 (最多 5 秒); 状态由工作线程自己写。"""
        with self.index_lock:
            thread = self.index_thread
            running = thread is not None and thread.isAlive()
            if running:
                self.index_stop_event.set()
                self.index_state['message'] = u'正在停止, 请稍候'
        if running and thread is not threading.current_thread():
            thread.join(5.0)
        with self.index_lock:
            still = self.index_thread is not None and self.index_thread.isAlive()
            if not running and not still:
                self.index_state['message'] = u'没有正在运行的索引/扫描任务'
            elif still:
                self.index_state['message'] = u'已请求停止, 线程还在收尾'
        return self.index_progress()

    def index_clear(self):
        with self.index_lock:
            thread = self.index_thread
            if thread is not None and thread.isAlive():
                raise ApiError(409, u'索引/扫描任务正在运行, 请先停止再清空', 409)
            cleared = len(self.index_entries)
            self.index_entries = []
            self.index_state = self._index_state_new(u'idle', u'索引已清空')
        self._index_remove_file()
        data = self.index_progress()
        data['cleared'] = cleared
        return data

    def index_snapshot(self):
        """索引可用时返回 (entries, True), 否则 (None, False)。

        返回的是内部列表本身: 工作线程只会整份替换 (self.index_entries = entries),
        不会原地改, 所以遍历时不需要持锁。
        """
        if not _to_bool(self.cfg.get('search_use_index'), True):
            return None, False
        with self.index_lock:
            thread = self.index_thread
            if thread is not None and thread.isAlive():
                return None, False
            if not self.index_entries:
                return None, False
            return self.index_entries, True

    def _index_fail(self, message):
        with self.index_lock:
            self.index_state['state'] = 'error'
            self.index_state['message'] = to_unicode(message)
            self.index_state['finished_at'] = rfc3339(time.time())
        log(u'索引/扫描任务失败: %s' % to_unicode(message).split(u'\n')[0], 'ERROR')

    def _index_plan(self, paths):
        """把请求里的站内路径解析成 [(绝对目录, 站内路径), ...]。"""
        with self.storage_lock:
            mapper = self.mapper
            mounts = list(mapper.mounts)
        plan = []
        seen = set()
        for target in paths:
            if target == u'/':
                for mount in mounts:
                    vpath = u'/' + mount.name if mount.name else u'/'
                    self._index_add_plan(plan, seen, mount.path, vpath)
                continue
            resolved = mapper.resolve(target)
            if resolved.kind == 'missing':
                raise ApiError(404, u'索引路径不存在: %s' % target, 404)
            if resolved.kind == 'file':
                raise ApiError(400, u'索引路径不是目录: %s' % target, 400)
            self._index_add_plan(plan, seen, resolved.abs, resolved.vpath)
        if not plan:
            raise ApiError(400, u'没有可索引的存储 (storages 为空或全部 disabled)', 400)
        return plan

    @staticmethod
    def _index_add_plan(plan, seen, abs_path, vpath):
        key = os.path.normcase(to_unicode(abs_path))
        if key in seen:
            return
        seen.add(key)
        plan.append((to_unicode(abs_path), vpath))

    def _index_iter(self, plan, max_depth, limit):
        """逐条产出 (vpath, name, is_dir, stat); 每处理完一个目录检查停止。"""
        stop = self.index_stop_event
        delay = self._index_delay()
        produced = 0
        stack = []
        for abs_dir, vpath in plan:
            stack.append((abs_dir, vpath, 0))
        while stack:
            current, current_vpath, depth = stack.pop()
            if stop.is_set():
                raise _IndexStopped()
            try:
                names = os.listdir(current)
            except (OSError, IOError):
                continue
            names.sort()
            for name in names:
                if name.endswith(TEMP_SUFFIX):
                    continue
                full = os.path.join(current, name)
                try:
                    st = os.stat(full)
                except OSError:
                    continue
                is_dir = statmod.S_ISDIR(st.st_mode)
                if not (is_dir or statmod.S_ISREG(st.st_mode)):
                    continue
                produced += 1
                yield join_vpath(current_vpath, name), name, is_dir, st
                if limit > 0 and produced >= limit:
                    return
                if is_dir and (max_depth < 0 or depth + 1 <= max_depth):
                    stack.append((full, join_vpath(current_vpath, name), depth + 1))
            if delay:
                if stop.wait(delay):
                    raise _IndexStopped()

    def _index_count(self, plan, max_depth, limit):
        total = 0
        for item in self._index_iter(plan, max_depth, limit):
            total += 1
            if total % 50 == 0:
                with self.index_lock:
                    self.index_state['total'] = total
                    self.index_state['message'] = (u'正在统计待索引条目 (已发现 %d 项)'
                                                   % total)
        return total

    def _index_collect(self, plan, max_depth, limit, total):
        entries = []
        for vpath, name, is_dir, st in self._index_iter(plan, max_depth, limit):
            entries.append({
                'path': vpath,
                'name': to_unicode(name),
                'is_dir': is_dir,
                'size': 0 if is_dir else int(st.st_size),
                'mtime': float(st.st_mtime),
                'ctime': float(st.st_ctime),
            })
            if len(entries) % 50 == 0 or len(entries) == total:
                with self.index_lock:
                    self.index_state['done'] = len(entries)
                    self.index_state['progress'] = index_percent(len(entries), total)
        return entries

    def _index_worker(self, kind, paths, max_depth, limit):
        """后台线程主体。

        线程模型:
          1) 唯一持锁者: 本线程只在写 index_state / index_entries 的那一小段
             持 index_lock (RLock), 遍历文件系统时不持任何锁;
          2) 状态推进: 统计阶段把 index_state['total'] 往上加; 收集阶段按
             index_percent(done, total) 更新 progress, 只有全部结束才写 100;
          3) 停止: 请求线程置 index_stop_event (threading.Event) 后 join(5s),
             本线程每处理完一个目录检查一次 (_IndexStopped), 抓到后自己把
             state 改成 idle 并写 message, 不做半截提交;
          4) 单任务: index_start 用 index_thread.isAlive() 判定, 冲突返回 409。
        """
        label = u'索引' if kind == 'index' else u'扫描'
        started = time.time()
        try:
            plan = self._index_plan(paths)
            total = self._index_count(plan, max_depth, limit)
            if self.index_stop_event.is_set():
                raise _IndexStopped()
            with self.index_lock:
                self.index_state['total'] = total
                self.index_state['done'] = 0
                self.index_state['progress'] = 5
                self.index_state['message'] = (u'正在建立%s (共 %d 项)'
                                               % (label, total))
            entries = self._index_collect(plan, max_depth, limit, total)
            if self.index_stop_event.is_set():
                raise _IndexStopped()
            persist_error = self._index_persist(entries)
            with self.index_lock:
                self.index_entries = entries
                self.index_state['state'] = 'done'
                self.index_state['progress'] = 100
                self.index_state['total'] = len(entries)
                self.index_state['done'] = len(entries)
                self.index_state['finished_at'] = rfc3339(time.time())
                if persist_error:
                    self.index_state['message'] = (
                        u'完成: %s %d 项 (index.json 落盘失败: %s)'
                        % (label, len(entries), persist_error))
                else:
                    self.index_state['message'] = (u'完成: %s %d 项'
                                                   % (label, len(entries)))
            log(u'%s完成: %d 项, 耗时 %.1f 秒'
                % (label, len(entries), time.time() - started))
        except _IndexStopped:
            with self.index_lock:
                self.index_state['state'] = 'idle'
                self.index_state['finished_at'] = rfc3339(time.time())
                self.index_state['message'] = (u'已停止 (已处理 %d / %d 项)'
                                               % (self.index_state['done'],
                                                  self.index_state['total']))
            log(u'%s任务已按请求停止' % label)
        except ApiError as exc:
            self._index_fail(exc.message)
        except Exception:
            self._index_fail(u'%s失败: %s' % (label,
                                             exc_text(traceback.format_exc())))

    def _index_persist(self, entries):
        """把索引写到 index.json (tmp + rename); 返回错误文本或 None。"""
        path = self.index_path
        if not path:
            return None
        try:
            payload = {
                'version': 1,
                'built_at': rfc3339(time.time()),
                'count': len(entries),
                'entries': [],
            }
            for entry in entries:
                payload['entries'].append([
                    entry['path'], entry['name'], entry['is_dir'], entry['size'],
                    entry['mtime'], entry['ctime']])
            data = json.dumps(payload, ensure_ascii=False)
            if isinstance(data, unicode):
                data = data.encode('utf-8')
            tmp = path + u'.tmp'
            f = open(tmp, 'wb')
            try:
                f.write(data)
                f.flush()
                try:
                    os.fsync(f.fileno())
                except Exception:
                    pass
            finally:
                f.close()
            if os.path.exists(path):
                try:
                    os.remove(path)
                except OSError:
                    pass
            os.rename(tmp, path)
            return None
        except Exception as exc:
            log(u'写索引文件失败: %s' % exc_text(exc), 'WARN')
            return exc_text(exc)

    def _index_remove_file(self):
        path = self.index_path
        if not path or not os.path.isfile(path):
            return
        try:
            os.remove(path)
        except OSError as exc:
            log(u'删除索引文件失败: %s' % exc_text(exc), 'WARN')

    def index_load(self):
        """启动时尝试载入 index.json; 读坏了就忽略, 继续用现场遍历。"""
        path = self.index_path
        if not path or not os.path.isfile(path):
            return
        entries = []
        try:
            f = open(path, 'rb')
            try:
                raw = f.read()
            finally:
                f.close()
            payload = json.loads(raw.decode('utf-8'))
            rows = payload.get('entries') or []
            for row in rows:
                if isinstance(row, list) and len(row) >= 6:
                    entries.append({
                        'path': to_unicode(row[0]),
                        'name': to_unicode(row[1]),
                        'is_dir': bool(row[2]),
                        'size': _to_int(row[3], 0),
                        'mtime': float(row[4] or 0),
                        'ctime': float(row[5] or 0),
                    })
                elif isinstance(row, dict) and row.get('path'):
                    entries.append({
                        'path': to_unicode(row.get('path')),
                        'name': to_unicode(row.get('name') or u''),
                        'is_dir': bool(row.get('is_dir')),
                        'size': _to_int(row.get('size'), 0),
                        'mtime': float(row.get('mtime') or 0),
                        'ctime': float(row.get('ctime') or 0),
                    })
        except Exception as exc:
            log(u'读取索引文件失败, 已忽略: %s' % exc_text(exc), 'WARN')
            return
        if not entries:
            return
        with self.index_lock:
            self.index_entries = entries
            self.index_state = self._index_state_new(
                u'done', u'已从 index.json 载入 %d 项' % len(entries))
            self.index_state['progress'] = 100
            self.index_state['total'] = len(entries)
            self.index_state['done'] = len(entries)
            self.index_state['finished_at'] = rfc3339(time.time())
        log(u'已从 %s 载入索引 %d 项' % (path, len(entries)))


def bind_with_fallback(cfg, mapper, web_dir, secret, chunk_size, start_port,
                       cfg_path=None, storages=None, base_dir=None):
    host = cfg.get('host') or '0.0.0.0'
    tried = []
    last_error = None
    for offset in range(0, PORT_FALLBACK_SPAN + 1):
        port = start_port + offset
        if port > 65535:
            break
        tried.append(port)
        try:
            server = OscServer((host, port), OscHandler, cfg, mapper, web_dir,
                               secret, chunk_size, cfg_path=cfg_path,
                               storages=storages, base_dir=base_dir)
            return server, port, tried
        except socket.error as exc:
            last_error = exc
            log(u'端口 %d 不可用: %s' % (port, exc_text(exc)), 'WARN')
        except Exception as exc:
            last_error = exc
            log(u'端口 %d 绑定失败: %s' % (port, exc_text(exc)), 'WARN')
    log(u'端口全部被占用, 已尝试 %d..%d 共 %d 个端口; 最后一次错误: %s'
        % (tried[0] if tried else start_port,
           tried[-1] if tried else start_port,
           len(tried),
           exc_text(last_error)), 'ERROR')
    return None, None, tried


# ---------------------------------------------------------------------------
# 启动
# ---------------------------------------------------------------------------

def parse_args(argv):
    opts = {'config': None, 'port': None, 'host': None, 'web': None,
            'no_log_file': False, 'help': False}
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg in ('-h', '--help'):
            opts['help'] = True
        elif arg == '--config' and i + 1 < len(argv):
            i += 1
            opts['config'] = argv[i]
        elif arg == '--port' and i + 1 < len(argv):
            i += 1
            opts['port'] = argv[i]
        elif arg == '--host' and i + 1 < len(argv):
            i += 1
            opts['host'] = argv[i]
        elif arg == '--web' and i + 1 < len(argv):
            i += 1
            opts['web'] = argv[i]
        elif arg == '--no-log-file':
            opts['no_log_file'] = True
        else:
            sys.stderr.write('unknown argument: %s\n' % arg)
            opts['help'] = True
        i += 1
    return opts


def print_usage():
    sys.stderr.write(
        'usage: python osc_server.py [--config FILE] [--port N] [--host IP]\n'
        '                            [--web DIR] [--no-log-file]\n')


def main(argv):
    opts = parse_args(argv)
    if opts['help']:
        print_usage()
        return 0

    global LOG_FILE
    base = server_root()
    cfg_path = opts['config'] or os.path.join(base, 'config.json')
    cfg_path = resolve_from_root(base, cfg_path)

    try:
        cfg = load_config(cfg_path, base)
    except ApiError as exc:
        sys.stderr.write((exc.message + '\n').encode(sys.stderr.encoding or 'utf-8', 'replace'))
        return 1

    if opts['port']:
        cfg['port'] = _to_int(opts['port'], cfg.get('port', 9178))
    if opts['host']:
        cfg['host'] = opts['host']
    if opts['web']:
        cfg['web_dir'] = opts['web']

    if not opts['no_log_file'] and cfg.get('log_file'):
        log_path = resolve_from_root(base, cfg.get('log_file'))
        try:
            parent = os.path.dirname(log_path)
            if parent and not os.path.isdir(parent):
                os.makedirs(parent)
            LOG_FILE = log_path
        except Exception as exc:
            sys.stderr.write(('cannot open log file: %s\n' % exc))
            LOG_FILE = None

    log(u'%s %s 启动, 命令行参数=%r' % (SERVER_NAME, VERSION, argv))
    log(u'配置文件: %s' % cfg_path)

    try:
        storages, migrated = load_storages(cfg, base)
        if migrated:
            cfg[STORAGE_CONFIG_KEY] = storages
            save_config(cfg_path, cfg)
            log(u'已从旧的 roots 回填 %d 条存储配置并写回 %s'
                % (len(storages), cfg_path))
        mapper = build_mapper_from_storages(storages, base)
    except ApiError as exc:
        log(exc.message, 'ERROR')
        return 1
    if not mapper.mounts:
        log(u'当前没有启用的存储 (storages 为空或全部 disabled), '
            u'服务仍会启动, /api/fs/list 会返回空列表', 'WARN')
    for mount in mapper.mounts:
        exists = os.path.isdir(mount.path)
        log(u'挂载 %s -> %s%s' % (mount.name or u'/',
                                  mount.path,
                                  u'' if exists else u'  (目录不存在!)'))
        if not exists:
            log(u'警告: 存储根目录不存在: %s' % mount.path, 'WARN')

    web_dir = resolve_from_root(base, cfg.get('web_dir'))
    if web_dir and not os.path.isdir(web_dir):
        log(u'警告: 前端目录不存在: %s (静态页面将返回 404)' % web_dir, 'WARN')
    else:
        log(u'前端目录: %s' % web_dir)

    secret = to_unicode(cfg.get('token_secret'))
    chunk_size = _to_int(cfg.get('download_chunk_size'), CHUNK_SIZE)
    if chunk_size < 4096:
        chunk_size = 4096

    start_port = _to_int(cfg.get('port'), 9178)
    server, port, tried = bind_with_fallback(cfg, mapper, web_dir, secret,
                                             chunk_size, start_port,
                                             cfg_path=cfg_path,
                                             storages=storages,
                                             base_dir=base)
    if server is None:
        return 1

    host = cfg.get('host') or '0.0.0.0'
    if port != start_port:
        log(u'端口 %d 被占用, 已回退到 %d (尝试范围 %d..%d)'
            % (start_port, port, tried[0], tried[-1]), 'WARN')
    cfg['port'] = port
    try:
        save_config(cfg_path, cfg)
        log(u'配置已写回生效端口: %s' % cfg_path)
    except Exception as exc:
        log(u'写回配置失败: %s' % exc_text(exc), 'ERROR')

    log(u'listening on %s:%d' % (host, port))

    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        log(u'收到 Ctrl+C, 正在停止')
    finally:
        try:
            server.server_close()
        except Exception:
            pass
    log(u'已停止')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
