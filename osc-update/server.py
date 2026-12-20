#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OpenStarCloud 更新服务：扫描 apks 目录，提供最新版本信息与下载。

接口：
  GET  /                 更新检查页（可带 ?v=0.4.1 与当前版本比对）
  GET  /api/latest       最新版本 JSON（Android）
  GET  /api/latest-win          Windows 桌面版清单（0.1.x 线）
  GET  /api/latest-win-legacy   Windows 2000/XP legacy 桌面版清单
  GET  /api/latest-linux        Linux 桌面版清单（可带 ?arch=amd64|i386 返回扁平包信息）
  GET  /api/download     下载最新 APK
  GET  /healthz          健康检查
"""

import fnmatch
import hashlib
import html
import json
import os
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

APK_DIR = os.environ.get("OSC_APK_DIR", os.path.join(os.path.dirname(os.path.abspath(__file__)), "apks"))
PORT = int(os.environ.get("OSC_UPDATE_PORT", "9199"))
HOST = os.environ.get("OSC_UPDATE_HOST", "0.0.0.0")
PUBLIC_BASE = os.environ.get("OSC_PUBLIC_BASE", "").rstrip("/")
NOTES_FILE = os.environ.get("OSC_NOTES_FILE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "notes.json"))
CODES_FILE = os.environ.get("OSC_CODES_FILE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "versioncodes.json"))
MIN_VERSION_CODE = int(os.environ.get("OSC_MIN_VERSION_CODE", "1"))
_HERE = os.path.dirname(os.path.abspath(__file__))
WIN_MANIFEST = os.environ.get("OSC_WIN_MANIFEST", os.path.join(_HERE, "latest-win.json"))
LEGACY_MANIFEST = os.environ.get("OSC_LEGACY_WIN_MANIFEST", os.path.join(_HERE, "latest-win-legacy.json"))
LINUX_MANIFEST = os.environ.get("OSC_LINUX_MANIFEST", os.path.join(_HERE, "latest-linux.json"))
WIN_DIR = os.environ.get("OSC_WIN_DIR", os.path.join(_HERE, "win"))
# 安卓清单的静态覆盖：文件存在就直接用它（下载地址指向 Star 网盘）。
# 没有这个文件时，退回扫描 apks/ 目录的旧逻辑，行为不变。
STATIC_LATEST = os.environ.get("OSC_STATIC_LATEST", os.path.join(_HERE, "latest.json"))

_NAME_RE = re.compile(r"^OpenStarCloud-(\d+)\.(\d+)\.(\d+)-android\.apk$")
_lock = threading.Lock()
_cache = {"key": None, "data": None}


def parse_versions():
    out = []
    try:
        names = os.listdir(APK_DIR)
    except OSError:
        return out
    for name in names:
        m = _NAME_RE.match(name)
        if not m:
            continue
        major, minor, patch = (int(x) for x in m.groups())
        out.append({
            "name": name,
            "version": "%d.%d.%d" % (major, minor, patch),
            "versionCode": major * 10000 + minor * 100 + patch,
            "path": os.path.join(APK_DIR, name),
        })
    out.sort(key=lambda x: x["versionCode"], reverse=True)
    return out


def load_notes():
    try:
        with open(NOTES_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_codes():
    try:
        with open(CODES_FILE, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def load_linux_manifest():
    try:
        with open(LINUX_MANIFEST, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def latest_info():
    try:
        with open(STATIC_LATEST, "r", encoding="utf-8") as fh:
            static = json.load(fh)
        if isinstance(static, dict) and static.get("version"):
            return {"code": 200, "message": "success", "data": static}
    except (OSError, ValueError):
        pass
    versions = parse_versions()
    if not versions:
        return {"code": 404, "message": "no apk", "data": None}
    top = versions[0]
    stat = os.stat(top["path"])
    key = (top["name"], stat.st_size, int(stat.st_mtime))
    with _lock:
        if _cache["key"] == key and _cache["data"]:
            return _cache["data"]
        notes = load_notes()
        codes = load_codes()
        base = PUBLIC_BASE or ""
        data = {
            "code": 200,
            "message": "success",
            "data": {
                "version": top["version"],
                "versionCode": int(codes.get(top["version"], top["versionCode"])),
                "fileName": top["name"],
                "size": stat.st_size,
                "sha256": sha256_of(top["path"]),
                "minVersionCode": MIN_VERSION_CODE,
                "downloadUrl": base + "/api/download",
                "notes": notes.get(top["version"], []),
            },
        }
        _cache["key"] = key
        _cache["data"] = data
        return data


def version_tuple(text):
    m = re.match(r"^v?(\d+)\.(\d+)\.(\d+)", (text or "").strip())
    if not m:
        return None
    return tuple(int(x) for x in m.groups())


PAGE = u"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>OpenStarCloud 更新检查</title>
<style>
  body{margin:0;background:#0f1420;color:#e6ebf5;font:15px/1.6 -apple-system,"Segoe UI",Roboto,"Microsoft YaHei",sans-serif}
  .wrap{max-width:640px;margin:0 auto;padding:28px 18px 60px}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:#8b97ab;font-size:13px;margin-bottom:22px}
  .card{background:#161d2c;border:1px solid #232b3d;border-radius:12px;padding:18px;margin-bottom:14px}
  .row{display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px dashed #232b3d}
  .row:last-child{border-bottom:0}
  .k{color:#8b97ab}
  .v{font-family:ui-monospace,Consolas,monospace}
  a.btn{display:block;text-align:center;background:#3b82f6;color:#fff;text-decoration:none;padding:12px;border-radius:10px;margin-top:14px;font-weight:600}
  .ok{color:#34d399}
  .warn{color:#fbbf24}
  ul{margin:8px 0 0;padding-left:18px;color:#c3ccdb}
  form{display:flex;gap:8px;margin:0}
  input{flex:1;background:#0f1420;border:1px solid #2a3448;color:#e6ebf5;border-radius:8px;padding:10px}
  button{background:#243049;color:#e6ebf5;border:1px solid #2a3448;border-radius:8px;padding:10px 16px}
  .foot{color:#5d6a80;font-size:12px;margin-top:26px;text-align:center}
</style>
</head>
<body>
<div class="wrap">
  <h1>OpenStarCloud 更新检查</h1>
  <div class="sub">检查最新安装包版本，并与你的当前版本比对</div>

  <div class="card">
    <div class="row"><span class="k">最新版本</span><span class="v">%(version)s</span></div>
    <div class="row"><span class="k">versionCode</span><span class="v">%(code)s</span></div>
    <div class="row"><span class="k">包大小</span><span class="v">%(size)s</span></div>
    <div class="row"><span class="k">SHA256</span><span class="v" style="word-break:break-all;font-size:12px">%(sha)s</span></div>
    %(notes)s
    <a class="btn" href="/api/download">下载最新安装包</a>
  </div>

  <div class="card">
    <div class="k" style="margin-bottom:8px">比对当前版本</div>
    <form method="get">
      <input name="v" placeholder="例如 0.4.1" value="%(input)s">
      <button type="submit">检查</button>
    </form>
    <div style="margin-top:12px">%(result)s</div>
  </div>

  %(linux)s

  <div class="foot">Jitaimei Studio · OpenStarCloud</div>
</div>
</body>
</html>
"""


def human_size(n):
    for unit in ("B", "KB", "MB", "GB"):
        if n < 1024 or unit == "GB":
            return ("%.2f %s" % (n, unit)) if unit != "B" else ("%d B" % n)
        n /= 1024.0
    return str(n)


def render_linux_card():
    data = load_linux_manifest()
    if data is None:
        return (u'<div class="card"><div class="row">'
                u'<span class="k">Linux 版本</span>'
                u'<span class="v">清单未发布</span></div></div>')
    version = html.escape(str(data.get("version", "")))
    version_code = html.escape(str(data.get("versionCode", "")))
    archs = data.get("arch")
    if not isinstance(archs, dict):
        archs = {}
    rows = []
    links = []
    for arch in ("amd64", "i386"):
        item = archs.get(arch)
        if not isinstance(item, dict):
            continue
        name = html.escape(str(item.get("fileName", "")))
        try:
            size = human_size(int(item.get("size", 0)))
        except (TypeError, ValueError):
            size = html.escape(str(item.get("size", "")))
        sha = html.escape(str(item.get("sha256", ""))[:12])
        rows.append(u'<div class="row"><span class="k">%s</span>'
                    u'<span class="v" style="word-break:break-all;text-align:right">%s · %s · sha %s</span></div>'
                    % (html.escape(arch), name, size, sha))
        url = item.get("downloadUrl")
        if url:
            links.append(u'<a class="btn" href="%s">下载 Linux %s</a>'
                         % (html.escape(str(url), quote=True), html.escape(arch)))
    if not rows:
        rows.append(u'<div class="row"><span class="k">Linux 安装包</span><span class="v">暂无</span></div>')
    return (u'<div class="card">'
            u'<div class="row"><span class="k">Linux 最新版本</span><span class="v">%s</span></div>'
            u'<div class="row"><span class="k">versionCode</span><span class="v">%s</span></div>'
            u'%s%s</div>') % (version, version_code, u"".join(rows), u"".join(links))


def render_page(current):
    info = latest_info()
    if info.get("code") != 200:
        return (500, u"<h1>暂无可用安装包</h1>")

    d = info["data"]
    notes_html = ""
    if d.get("notes"):
        items = "".join(u"<li>%s</li>" % html.escape(str(x)) for x in d["notes"])
        notes_html = u'<div style="margin-top:10px"><span class="k">更新说明</span><ul>%s</ul></div>' % items

    result = u'<span class="k">输入你当前的版本号，看看是否需要更新</span>'
    if current:
        cur = version_tuple(current)
        if cur is None:
            result = u'<span class="warn">版本号格式不对，应该是 0.4.1 这样</span>'
        else:
            latest = version_tuple(d["version"])
            if cur < latest:
                result = u'<span class="warn">发现新版本：%s → %s，建议更新</span>' % (
                    html.escape(current), html.escape(d["version"]))
            elif cur == latest:
                result = u'<span class="ok">已经是最新版本（%s）</span>' % html.escape(d["version"])
            else:
                result = u'<span class="ok">你的版本（%s）比线上还新</span>' % html.escape(current)

    body = PAGE % {
        "version": html.escape(d["version"]),
        "code": d["versionCode"],
        "size": human_size(d["size"]),
        "sha": html.escape(d["sha256"]),
        "notes": notes_html,
        "input": html.escape(current or ""),
        "result": result,
        "linux": render_linux_card(),
    }
    return (200, body)


class Handler(BaseHTTPRequestHandler):
    server_version = "OSCUpdate/1.0"

    def _send(self, code, body, ctype="application/json; charset=utf-8", extra=None):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _read_manifest(self, manifest_path, label):
        try:
            with open(manifest_path, "r", encoding="utf-8") as fh:
                text = fh.read()
        except OSError:
            self._send(404, json.dumps({"code": 404, "message": "%s manifest not published" % label},
                                       ensure_ascii=False))
            return None
        try:
            parsed = json.loads(text)
        except ValueError:
            self._send(500, json.dumps({"code": 500, "message": "%s manifest is not valid json" % label},
                                       ensure_ascii=False))
            return None
        if not isinstance(parsed, dict):
            self._send(500, json.dumps({"code": 500, "message": "%s manifest is not an object" % label},
                                       ensure_ascii=False))
            return None
        return text, parsed

    def _send_manifest(self, manifest_path, label):
        """输出桌面版清单。客户端同时接受 {code,data} 信封和裸对象，
        这里原样吐出文件内容，避免再做一次无意义的包装。"""
        data = self._read_manifest(manifest_path, label)
        if data is None:
            return
        self._send(200, data[0])

    def _send_linux_arch(self, arch):
        """返回 Linux 指定架构的扁平包信息。"""
        data = self._read_manifest(LINUX_MANIFEST, "linux")
        if data is None:
            return
        manifest = data[1]
        archs = manifest.get("arch")
        entry = archs.get(arch) if isinstance(archs, dict) else None
        if not isinstance(entry, dict):
            self._send(404, json.dumps({"code": 404, "message": "linux arch not published"},
                                       ensure_ascii=False))
            return
        payload = {
            "version": manifest.get("version"),
            "versionCode": manifest.get("versionCode"),
            "fileName": entry.get("fileName"),
            "size": entry.get("size"),
            "sha256": entry.get("sha256"),
            "downloadUrl": entry.get("downloadUrl"),
            "notes": manifest.get("notes") or [],
        }
        self._send(200, json.dumps({"code": 200, "message": "success", "data": payload},
                                   ensure_ascii=False))

    def _send_file(self, directory, pattern):
        """按通配符挑目录里最新的文件整包下发（Windows legacy 安装器用）。"""
        try:
            names = os.listdir(directory)
        except OSError:
            names = []
        candidates = []
        for name in names:
            if fnmatch.fnmatch(name, pattern):
                full = os.path.join(directory, name)
                if os.path.isfile(full):
                    candidates.append((os.path.getmtime(full), name, full))
        if not candidates:
            self._send(404, json.dumps({"code": 404, "message": "no windows installer"},
                                       ensure_ascii=False))
            return
        candidates.sort(reverse=True)
        _, name, full = candidates[0]
        size = os.path.getsize(full)
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Disposition", 'attachment; filename="%s"' % name)
        self.send_header("Content-Length", str(size))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        with open(full, "rb") as fh:
            while True:
                chunk = fh.read(256 * 1024)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        if path == "/healthz":
            self._send(200, json.dumps({"ok": True}))
            return
        if path == "/api/latest":
            info = latest_info()
            self._send(info.get("code", 500), json.dumps(info, ensure_ascii=False))
            return
        if path == "/api/latest-win":
            self._send_manifest(WIN_MANIFEST, "windows")
            return
        if path == "/api/latest-win-legacy":
            self._send_manifest(LEGACY_MANIFEST, "windows-legacy")
            return
        if path == "/api/latest-linux":
            qs = parse_qs(parsed.query)
            arch = (qs.get("arch") or [""])[0]
            if arch:
                if arch not in ("amd64", "i386"):
                    self._send(400, json.dumps({"code": 400, "message": "unknown arch"},
                                               ensure_ascii=False))
                    return
                self._send_linux_arch(arch)
                return
            self._send_manifest(LINUX_MANIFEST, "linux")
            return
        if path == "/latest-linux.json":
            self._send_manifest(LINUX_MANIFEST, "linux")
            return
        if path in ("/latest-win.json", "/latest-win-legacy.json"):
            self._send_manifest(LEGACY_MANIFEST if "legacy" in path else WIN_MANIFEST,
                                "windows-legacy" if "legacy" in path else "windows")
            return
        if path == "/api/download-win-legacy":
            self._send_file(WIN_DIR, "OpenStarCloud-Legacy-*.exe")
            return
        if path == "/api/download":
            versions = parse_versions()
            if not versions:
                self._send(404, json.dumps({"code": 404, "message": "no apk"}))
                return
            top = versions[0]
            size = os.path.getsize(top["path"])
            self.send_response(200)
            self.send_header("Content-Type", "application/vnd.android.package-archive")
            self.send_header("Content-Disposition", 'attachment; filename="%s"' % top["name"])
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with open(top["path"], "rb") as fh:
                while True:
                    chunk = fh.read(256 * 1024)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            return
        if path in ("/", "/index.html"):
            qs = parse_qs(parsed.query)
            current = (qs.get("v") or [""])[0]
            code, body = render_page(current)
            self._send(code, body, "text/html; charset=utf-8")
            return
        self._send(404, json.dumps({"code": 404, "message": "not found"}))

    def log_message(self, fmt, *args):
        print("[update] " + (fmt % args), flush=True)


def main():
    os.makedirs(APK_DIR, exist_ok=True)
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print("[update] listening on %s:%d apk_dir=%s" % (HOST, PORT, APK_DIR), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
