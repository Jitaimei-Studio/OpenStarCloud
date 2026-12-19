#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""端到端验证：状态码 + 首字节 + 关键内容。"""
import hashlib
import json
import sys
from urllib.error import HTTPError
from urllib.request import Request, urlopen

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://192.0.2.25:9188"


def probe(path, nbytes=512, extra=None):
    req = Request(BASE + path, headers={"User-Agent": "osc-e2e/1", "Range": "bytes=0-%d" % (nbytes - 1)})
    for k, v in (extra or {}).items():
        req.add_header(k, v)
    try:
        resp = urlopen(req, timeout=20)
        status, headers = resp.status, dict(resp.headers)
        body = resp.read(nbytes)
    except HTTPError as e:
        status, headers, body = e.code, dict(e.headers or {}), e.read(nbytes)
    return status, headers, body


def show(path):
    status, headers, body = probe(path)
    ctype = headers.get("Content-Type", headers.get("content-type"))
    clen = headers.get("Content-Length", headers.get("content-length"))
    print("GET %-14s status=%s  content-type=%s  content-length=%s  first-bytes=%r"
          % (path, status, ctype, clen, body[:64]))
    return status, body


def main():
    print("== base:", BASE)
    show("/healthz")

    status, _, body = probe("/api/latest", 8192)
    data = json.loads(body.decode("utf-8"))
    d = data["data"]
    print("GET /api/latest    status=%s" % status)
    print("   version      =", d["version"])
    print("   versionCode  =", d["versionCode"])
    print("   fileName     =", d["fileName"])
    print("   size         =", d["size"])
    print("   sha256       =", d["sha256"])
    print("   downloadUrl  =", d["downloadUrl"])
    print("   minVersionCode =", d["minVersionCode"])
    print("   notes        =", json.dumps(d["notes"], ensure_ascii=False))

    for v in ("0.4.1", "0.4.2"):
        status, _, body = probe("/?v=" + v, 16384)
        text = body.decode("utf-8", "replace")
        verdict = "?"
        for key in ("发现新版本", "已经是最新版本", "比线上还新", "版本号格式不对"):
            if key in text:
                verdict = key
                break
        latest = ""
        if "最新版本" in text:
            idx = text.find("最新版本")
            latest = text[idx:idx + 60].replace("\n", " ")
        print("GET /?v=%-8s status=%s  verdict=%s" % (v, status, verdict))

    status, headers, body = probe("/api/download", 1024)
    ctype = headers.get("Content-Type", headers.get("content-type"))
    cdisp = headers.get("Content-Disposition", headers.get("content-disposition"))
    print("GET /api/download  status=%s  content-type=%s" % (status, ctype))
    print("   Content-Disposition =", cdisp)
    print("   first 16 bytes      =", body[:16])
    print("   APK(zip) magic      =", body.startswith(b"PK\x03\x04"))

    status, headers, body = probe("/api/nope", 256)
    print("GET /api/nope      status=%s  body=%r" % (status, body[:60]))


if __name__ == "__main__":
    main()
