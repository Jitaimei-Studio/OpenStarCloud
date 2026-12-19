# -*- coding: utf-8 -*-
"""OpenStarCloud 本地测试服务器（重写版）

- 静态文件：当前目录，带 gzip
- 反向代理：/api/*、/d/*、/p/*、/ad/*、/ap/*、/ae/*、/sd/* -> 上游 OpenList
- Office 预览：GET /api/preview/convert?path=...  用本机 LibreOffice 转 PDF，带缓存
"""
from __future__ import annotations

import gzip
import hashlib
import html
import http.client
import http.server
import io
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request

try:
    import pypdfium2 as pdfium
except Exception:
    pdfium = None

try:
    import pymupdf
except Exception:
    pymupdf = None

UPSTREAM = os.environ.get("OSC_UPSTREAM", "http://192.0.2.25:5244").rstrip("/")
PORT = int(os.environ.get("OSC_PORT", "9178"))
HOST = os.environ.get("OSC_HOST", "0.0.0.0")
ADMIN_USER = os.environ.get("OSC_ADMIN_USER", "admin")
ADMIN_PASS = os.environ.get("OSC_ADMIN_PASS", "")
SOFFICE = os.environ.get(
    "OPENSTARC_SOFFICE",
    "soffice",
)
CACHE_DIR = os.path.join(tempfile.gettempdir(), "osc-preview-cache")
PAGE_CACHE_DIR = os.path.join(tempfile.gettempdir(), "osc-page-cache")
PAGE_CACHE_TTL = 86400
PAGE_TIMEOUT = 30
CONVERT_TIMEOUT = 240
OFFICE_EXT = {"doc", "docx", "rtf", "xls", "xlsx", "ods", "ppt", "pptx", "odp", "odt"}
SEM = threading.Semaphore(2)

TEXT_SUFFIXES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    # IE5/IE6 只接受 text/javascript，application/javascript 会被静默跳过
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
}

_token_lock = threading.Lock()
_token_cache = {"value": None, "ts": 0}


def upstream_parts():
    u = urllib.parse.urlsplit(UPSTREAM)
    return u.scheme, u.hostname, u.port or (443 if u.scheme == "https" else 80)


def admin_token():
    with _token_lock:
        if _token_cache["value"] and time.time() - _token_cache["ts"] < 600:
            return _token_cache["value"]
    scheme, host, port = upstream_parts()
    conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    body = json.dumps({"username": ADMIN_USER, "password": ADMIN_PASS}).encode()
    conn = conn_cls(host, port, timeout=20)
    conn.request("POST", "/api/auth/login", body=body,
                 headers={"Content-Type": "application/json"})
    resp = conn.getresponse()
    data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    conn.close()
    token = (data.get("data") or {}).get("token")
    if token:
        with _token_lock:
            _token_cache["value"] = token
            _token_cache["ts"] = time.time()
    return token


def rewrite_raw_url(raw):
    """把 raw_url 改写成本实例 UPSTREAM 下的地址，只保留 path+query。

    边缘 OpenList 返回的 raw_url 常带它自己的内网/回环主机（例如
    http://127.0.0.1:5245/d/...?sign=...），本机访问会 WinError 10061。
    这里丢掉 raw_url 的 scheme+host+port，用当前实例的 UPSTREAM 重新组装，
    这样不管 raw_url 来自哪台 OpenList，都由本代理自己去下载。
    raw_url 也可能是以 / 开头的相对路径，此时同样直接拼 UPSTREAM。
    """
    target = (raw or "").strip()
    if not target:
        return target
    up = urllib.parse.urlsplit(UPSTREAM)
    parts = urllib.parse.urlsplit(target)
    path = parts.path or "/"
    if not path.startswith("/"):
        path = "/" + path
    return urllib.parse.urlunsplit((up.scheme, up.netloc, path, parts.query, ""))


def fetch_raw_url(path, password=""):
    token = admin_token()
    if not token:
        return None, "admin login failed"
    scheme, host, port = upstream_parts()
    conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    payload = json.dumps({"path": path, "password": password}).encode()
    conn = conn_cls(host, port, timeout=30)
    conn.request("POST", "/api/fs/get", body=payload,
                 headers={"Content-Type": "application/json",
                          "Authorization": token})
    resp = conn.getresponse()
    data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
    conn.close()
    raw = (data.get("data") or {}).get("raw_url")
    if not raw:
        return None, (data.get("message") or "no raw_url")
    return rewrite_raw_url(raw), None


def download_file(url, dest):
    u = urllib.parse.urlsplit(url)
    scheme = u.scheme or "http"
    conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
    conn = conn_cls(u.hostname, u.port or (443 if scheme == "https" else 80), timeout=60)
    target = u.path + ("?" + u.query if u.query else "")
    conn.request("GET", target)
    resp = conn.getresponse()
    if resp.status >= 400:
        conn.close()
        raise RuntimeError("download failed: HTTP %s" % resp.status)
    with open(dest, "wb") as fh:
        shutil.copyfileobj(resp, fh)
    conn.close()


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "OpenStarCloudTest/2.0"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    # ---------- 入口 ----------
    def do_GET(self):
        self.dispatch("GET")

    def do_HEAD(self):
        self.dispatch("HEAD")

    def do_POST(self):
        self.dispatch("POST")

    def do_PUT(self):
        self.dispatch("PUT")

    def do_DELETE(self):
        self.dispatch("DELETE")

    def read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return b""
        return self.rfile.read(length)

    def dispatch(self, method):
        parsed = urllib.parse.urlsplit(self.path)
        path = parsed.path or "/"
        if path == "/api/preview/convert":
            self.handle_convert(parsed)
            return
        if path == "/api/preview/page":
            self.handle_page(parsed)
            return
        if path == "/api/site-custom-content":
            if method == "GET":
                self.handle_site_custom_get()
            elif method == "POST":
                self.handle_site_custom_save()
            else:
                self.send_json(405, {"code": 405, "message": "method not allowed"})
            return
        if path == "/compat-upload":
            if method == "POST":
                self.handle_compat_upload(parsed)
            else:
                self.send_json(405, {"code": 405, "message": "use POST"})
            return
        if path == "/compat-browse":
            if method in ("GET", "HEAD"):
                self.handle_compat_browse(parsed)
            else:
                self.send_json(405, {"code": 405, "message": "use GET"})
            return
        if (path.startswith("/api/") or path.startswith("/d/") or path.startswith("/p/")
                or path.startswith("/ad/") or path.startswith("/ap/")
                or path.startswith("/ae/") or path.startswith("/sd/")):
            self.proxy(method, path, parsed.query)
            return
        if method in ("GET", "HEAD"):
            self.serve_static(method, path)
        else:
            self.send_json(405, {"code": 405, "message": "method not allowed"})

    # ---------- 静态 ----------
    def serve_static(self, method, raw_path):
        root = os.path.dirname(os.path.abspath(__file__))
        clean = urllib.parse.unquote(raw_path)
        if clean == "/":
            clean = "/index.html"
        candidate = os.path.abspath(os.path.join(root, clean.lstrip("/")))
        if not candidate.startswith(root):
            self.send_text(403, "403 Forbidden")
            return
        if os.path.isdir(candidate):
            candidate = os.path.join(candidate, "index.html")
        if not os.path.isfile(candidate):
            self.send_text(404, "404 Not Found")
            return
        suffix = os.path.splitext(candidate)[1].lower()
        ctype = TEXT_SUFFIXES.get(suffix)
        if ctype is None:
            guess, _ = mimetypes.guess_type(candidate)
            ctype = guess or "application/octet-stream"
            if ctype.startswith("text/"):
                ctype += "; charset=utf-8"
        raw = open(candidate, "rb").read()
        accept = (self.headers.get("Accept-Encoding") or "").lower()
        compressible = (ctype.startswith("text/") or ctype.startswith("application/javascript")
                        or ctype.startswith("application/json") or ctype.startswith("image/svg"))
        use_gzip = compressible and len(raw) > 1024 and "gzip" in accept
        payload = gzip.compress(raw, 6) if use_gzip else raw
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(payload)))
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if method != "HEAD":
            self.wfile.write(payload)

    # ---------- 兼容版上传桥接 ----------
    def compat_token(self):
        raw = self.headers.get("Cookie") or ""
        for part in raw.split(";"):
            part = part.strip()
            if part.startswith("osc_token="):
                return part[len("osc_token="):]
        auth = (self.headers.get("Authorization") or "").strip()
        if auth:
            return auth
        return ""

    def send_compat_html(self, code, message, raw_json=None):
        """给隐藏 iframe 的响应: 必须是 text/html, 不能带 Content-Disposition/nosniff.
        老 IE 看到 application/json 会弹“文件下载”, 所以 JSON 只放在 <pre> 文本里。"""
        text = ""
        if raw_json is not None:
            if isinstance(raw_json, (bytes, bytearray)):
                text = raw_json.decode("utf-8", "replace")
            else:
                text = str(raw_json)
        if not text.strip().lstrip("\ufeff").startswith("{"):
            text = json.dumps({"code": code, "message": message, "data": None},
                              ensure_ascii=False)
        body = (
            '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" '
            '"http://www.w3.org/TR/html4/loose.dtd">\n'
            '<html><head><meta http-equiv="Content-Type" content="text/html; charset=utf-8">'
            '<title>compat-upload</title></head><body><pre>'
            + html.escape(text, quote=False) +
            '</pre></body></html>'
        )
        data = body.encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def handle_compat_upload(self, parsed):
        """老 IE 的 <form> 只能 POST, 而 OpenList 的表单上传是 PUT /api/fs/form.
        这里把 multipart POST 原样流式转发成 PUT, 并把 cookie 里的 token 放进
        Authorization. 响应一律 200 + text/html, JSON 文本放在 <pre> 里给 iframe 读。"""
        params = urllib.parse.parse_qs(parsed.query)
        fpath = (params.get("p") or [""])[0]
        over = (params.get("o") or ["1"])[0] != "0"
        if not fpath or not fpath.startswith("/"):
            self.send_compat_html(400, "bad File-Path")
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            self.send_compat_html(400, "empty upload body")
            return
        ctype = self.headers.get("Content-Type") or "multipart/form-data"
        if "multipart/form-data" not in ctype.lower():
            self.send_compat_html(400, "multipart/form-data required")
            return
        token = self.compat_token()
        headers = [
            ("Content-Type", ctype),
            ("Content-Length", str(length)),
            ("File-Path", urllib.parse.quote(fpath, safe="")),
            ("As-Task", "false"),
            ("Last-Modified", self.headers.get("Last-Modified") or str(int(time.time() * 1000))),
            ("Password", ""),
            ("Overwrite", "true" if over else "false"),
        ]
        if token:
            headers.append(("Authorization", token))
        scheme, host, port = upstream_parts()
        conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
        conn = conn_cls(host, port, timeout=600)
        try:
            conn.putrequest("PUT", "/api/fs/form", skip_accept_encoding=True)
            for name, value in headers:
                conn.putheader(name, value)
            conn.endheaders()
            remaining = length
            while remaining > 0:
                chunk = self.rfile.read(min(65536, remaining))
                if not chunk:
                    break
                conn.send(chunk)
                remaining -= len(chunk)
            resp = conn.getresponse()
            data = resp.read()
            self.send_compat_html(200, "success", data)
            sys.stderr.write("compat-upload %s -> upstream HTTP %s, html %d bytes\n" %
                             (fpath, resp.status, len(data)))
        except Exception as exc:
            self.send_compat_html(502, "bridge error: " + str(exc))
        finally:
            conn.close()

    # ---------- 兼容版目录选择 ----------
    def compat_role_ok(self, token):
        """用 cookie 里的 token 调一次上游 /api/me, 只放行 role=2 的管理员."""
        if not token:
            return False
        scheme, host, port = upstream_parts()
        conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
        conn = conn_cls(host, port, timeout=15)
        try:
            conn.request("GET", "/api/me", headers={"Authorization": token})
            resp = conn.getresponse()
            data = json.loads(resp.read().decode("utf-8", "replace") or "{}")
            return (data.get("data") or {}).get("role") == 2
        except Exception:
            return False
        finally:
            conn.close()

    def handle_compat_browse(self, parsed):
        """列出服务器上的目录, 给 Local 驱动的 root_folder_path 选择用.
        只返回目录, 不返回文件; 需要管理员 token. 支持 Linux 绝对路径和 Windows 盘符路径."""
        token = self.compat_token()
        if not self.compat_role_ok(token):
            self.send_json(403, {"code": 403, "message": "admin only"})
            return
        params = urllib.parse.parse_qs(parsed.query)
        raw = (params.get("path") or ["/"])[0].strip() or "/"
        if not raw.startswith("/") and not re.match(r"^[A-Za-z]:[\\/]", raw):
            self.send_json(400, {"code": 400, "message": "absolute path required"})
            return
        target = os.path.abspath(raw)
        if not os.path.isdir(target):
            self.send_json(404, {"code": 404, "message": "not a directory: " + target})
            return
        try:
            names = os.listdir(target)
        except Exception as exc:
            self.send_json(500, {"code": 500, "message": "list failed: " + str(exc)})
            return
        names.sort(key=lambda s: s.lower())
        dirs = []
        for name in names:
            full = os.path.join(target, name)
            try:
                if not os.path.isdir(full):
                    continue
            except Exception:
                continue
            dirs.append({"name": name, "path": full})
            if len(dirs) >= 500:
                break
        parent = os.path.dirname(target)
        if not parent:
            parent = target
        self.send_json(200, {
            "code": 200,
            "message": "success",
            "data": {
                "path": target,
                "parent": parent,
                "dirs": dirs,
                "total": len(dirs),
                "truncated": len(dirs) >= 500
            }
        })

    # ---------- 代理 ----------
    def proxy(self, method, path, query):
        body = self.read_body()
        scheme, host, port = upstream_parts()
        conn_cls = http.client.HTTPSConnection if scheme == "https" else http.client.HTTPConnection
        target = path + (("?" + query) if query else "")
        headers = {}
        for name, value in self.headers.items():
            if name.lower() in ("host", "content-length", "accept-encoding", "connection"):
                continue
            headers[name] = value
        if body:
            headers["Content-Length"] = str(len(body))
            ctype = (headers.get("Content-Type") or "").lower()
            stripped = body.lstrip()
            if stripped[:1] in (b"{", b"[") and (
                    ctype == "" or ctype.startswith("text/plain")
                    or ctype.startswith("application/x-www-form-urlencoded")):
                headers["Content-Type"] = "application/json"
        conn = conn_cls(host, port, timeout=120)
        try:
            conn.request(method, target, body=body or None, headers=headers)
            resp = conn.getresponse()
            data = resp.read()
            self.send_response(resp.status)
            for name, value in resp.getheaders():
                if name.lower() in ("transfer-encoding", "connection", "content-length"):
                    continue
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if method != "HEAD":
                self.wfile.write(data)
        finally:
            conn.close()

    # ---------- 页面栅格 ----------
    def handle_page(self, parsed):
        params = urllib.parse.parse_qs(parsed.query)
        path = (params.get("path") or [""])[0]
        try:
            page_no = max(1, int((params.get("page") or ["1"])[0]))
            width = max(200, min(2400, int((params.get("w") or ["1000"])[0])))
        except ValueError:
            self.send_json(400, {"code": 400, "message": "bad page/w"})
            return
        if not path:
            self.send_json(400, {"code": 400, "message": "path required"})
            return
        if pdfium is None and pymupdf is None:
            self.send_json(503, {"code": 503, "message": "no PDF rasterizer (pypdfium2/pymupdf)"})
            return
        ext = os.path.splitext(path)[1].lower().lstrip(".")
        if ext not in OFFICE_EXT and ext != "pdf":
            self.send_json(400, {"code": 400, "message": "unsupported type: " + ext})
            return
        os.makedirs(PAGE_CACHE_DIR, exist_ok=True)
        key = hashlib.sha256(("%s|%s|%s|%s" % (path, page_no, width, ext)).encode("utf-8")).hexdigest()
        cached = os.path.join(PAGE_CACHE_DIR, key + ".jpg")
        if os.path.isfile(cached) and time.time() - os.path.getmtime(cached) < PAGE_CACHE_TTL:
            self.send_jpeg(cached, hit=True)
            return
        workdir = None
        try:
            workdir = tempfile.mkdtemp(prefix="osc-page-")
            if ext in OFFICE_EXT:
                pdf_path = self.office_pdf_for_page(path, workdir)
                if not pdf_path:
                    self.send_json(502, {"code": 502, "message": "office convert failed"})
                    return
            else:
                raw, err = fetch_raw_url(path)
                if not raw:
                    self.send_json(502, {"code": 502, "message": "no raw url: " + str(err)})
                    return
                pdf_path = os.path.join(workdir, "src.pdf")
                download_file(raw, pdf_path)
            data = self.raster_page(pdf_path, page_no, width)
            if not data:
                self.send_json(502, {"code": 502, "message": "page render failed"})
                return
            with open(cached, "wb") as fh:
                fh.write(data)
            self.send_jpeg(cached, hit=False)
        except Exception as exc:
            self.send_json(500, {"code": 500, "message": str(exc)})
        finally:
            if workdir:
                shutil.rmtree(workdir, ignore_errors=True)

    def office_pdf_for_page(self, path, workdir):
        url = "http://127.0.0.1:%d/api/preview/convert?path=%s" % (
            PORT, urllib.parse.quote(path, safe=""))
        try:
            resp = urllib.request.urlopen(url, timeout=CONVERT_TIMEOUT)
            data = resp.read()
            resp.close()
        except Exception:
            return None
        if not data.startswith(b"%PDF"):
            return None
        out = os.path.join(workdir, "office.pdf")
        with open(out, "wb") as fh:
            fh.write(data)
        return out

    def raster_page(self, pdf_path, page_no, width):
        if pdfium is not None:
            doc = pdfium.PdfDocument(pdf_path)
            try:
                if page_no > len(doc):
                    return None
                page = doc[page_no - 1]
                scale = float(width) / max(1.0, float(page.get_width()))
                bitmap = page.render(scale=scale)
                image = bitmap.to_pil().convert("RGB")
                out = io.BytesIO()
                image.save(out, "JPEG", quality=82, optimize=True)
                return out.getvalue()
            finally:
                try:
                    doc.close()
                except Exception:
                    pass
        document = pymupdf.open(pdf_path)
        try:
            if page_no > document.page_count:
                return None
            page = document.load_page(page_no - 1)
            zoom = float(width) / max(1.0, page.rect.width)
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            return pix.tobytes("jpeg")
        finally:
            document.close()

    def send_jpeg(self, path, hit=False):
        data = open(path, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", "image/jpeg")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=86400")
        self.send_header("X-Preview-Cache", "hit" if hit else "miss")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    # ---------- Office 转 PDF ----------
    def handle_convert(self, parsed):
        params = urllib.parse.parse_qs(parsed.query)
        path = (params.get("path") or [""])[0]
        password = (params.get("password") or [""])[0]
        if not path:
            self.send_json(400, {"code": 400, "message": "path required"})
            return
        ext = os.path.splitext(path)[1].lower().lstrip(".")
        if ext == "pdf":
            workdir = tempfile.mkdtemp(prefix="osc-pdf-")
            try:
                raw, err = fetch_raw_url(path, password)
                if not raw:
                    self.send_json(502, {"code": 502, "message": "no raw url: " + str(err)})
                    return
                dest = os.path.join(workdir, "src.pdf")
                download_file(raw, dest)
                self.send_pdf(dest, hit=False)
            finally:
                shutil.rmtree(workdir, ignore_errors=True)
            return
        if ext not in OFFICE_EXT:
            self.send_json(400, {"code": 400, "message": "unsupported type: " + ext})
            return
        if not os.path.exists(SOFFICE):
            self.send_json(501, {"code": 501, "message": "LibreOffice not found"})
            return
        os.makedirs(CACHE_DIR, exist_ok=True)
        key = hashlib.sha256(("%s|%s" % (UPSTREAM, path)).encode("utf-8")).hexdigest()
        cached = os.path.join(CACHE_DIR, key + ".pdf")
        if os.path.isfile(cached) and time.time() - os.path.getmtime(cached) < 86400:
            self.send_pdf(cached, hit=True)
            return
        if not SEM.acquire(timeout=120):
            self.send_json(503, {"code": 503, "message": "busy"})
            return
        workdir = None
        try:
            raw, err = fetch_raw_url(path, password)
            if not raw:
                self.send_json(502, {"code": 502, "message": "no raw url: " + str(err)})
                return
            workdir = tempfile.mkdtemp(prefix="osc-conv-")
            src = os.path.join(workdir, "src." + ext)
            download_file(raw, src)
            profile = "file:///" + os.path.join(workdir, "profile").replace("\\", "/")
            cmd = [SOFFICE, "--headless", "--norestore", "--nolockcheck",
                   "--nofirststartwizard", "-env:UserInstallation=" + profile,
                   "--convert-to", "pdf", "--outdir", workdir, src]
            subprocess.run(cmd, timeout=120, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
            out_pdf = os.path.join(workdir, "src.pdf")
            if not os.path.isfile(out_pdf):
                self.send_json(504, {"code": 504, "message": "convert timeout or failed"})
                return
            shutil.copyfile(out_pdf, cached)
            self.send_pdf(cached, hit=False)
        finally:
            SEM.release()
            if workdir:
                shutil.rmtree(workdir, ignore_errors=True)

    def send_pdf(self, path, hit=False):
        data = open(path, "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Preview-Cache", "hit" if hit else "miss")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    # ---------- 工具 ----------
    def site_custom_path(self):
        return os.path.join(os.path.dirname(os.path.abspath(__file__)), "site-content.json")

    def read_site_custom(self):
        path = self.site_custom_path()
        try:
            with open(path, "r", encoding="utf-8") as fh:
                data = json.load(fh)
            if not isinstance(data, dict):
                data = {}
        except Exception:
            data = {}
        return {"header": str(data.get("header") or ""), "footer": str(data.get("footer") or "")}

    def clean_custom_html(self, value):
        text = str(value or "")
        text = re.sub(r"(?is)<script\b.*?</script\s*>", "", text)
        text = re.sub(r"(?is)\s+on[a-z0-9_-]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", text)
        text = re.sub(r"(?is)(href|src)\s*=\s*(\"|')\s*javascript:[^\"']*(\"|')", "", text)
        return text[:20000]

    def handle_site_custom_get(self):
        self.send_json(200, {"code": 200, "message": "success", "data": self.read_site_custom()})

    def handle_site_custom_save(self):
        token = self.compat_token()
        if not self.compat_role_ok(token):
            self.send_json(403, {"code": 403, "message": "admin only"})
            return
        try:
            payload = json.loads(self.read_body().decode("utf-8", "replace") or "{}")
        except Exception:
            self.send_json(400, {"code": 400, "message": "invalid json"})
            return
        data = {
            "header": self.clean_custom_html(payload.get("header")),
            "footer": self.clean_custom_html(payload.get("footer"))
        }
        try:
            with open(self.site_custom_path(), "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, indent=2)
        except Exception as exc:
            self.send_json(500, {"code": 500, "message": "save failed: " + str(exc)})
            return
        self.send_json(200, {"code": 200, "message": "success", "data": data})

    def send_json(self, code, obj):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def send_text(self, code, text):
        data = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def main():
    os.makedirs(CACHE_DIR, exist_ok=True)
    server = http.server.ThreadingHTTPServer((HOST, PORT), Handler)
    print("listening on %s:%d, upstream %s" % (HOST, PORT, UPSTREAM))
    server.serve_forever()


if __name__ == "__main__":
    main()
