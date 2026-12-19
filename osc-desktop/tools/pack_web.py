# -*- coding: utf-8 -*-
"""Build the embedded web package and application icon for OpenStarCloud Desktop.

Package format (little endian):
  magic   : b"OSCPK1"
  count   : uint32
  entries : uint16 pathLen, path(utf-8), uint64 originalLen, uint64 compLen, comp bytes
Compression is raw DEFLATE (zlib wbits=-15), which .NET DeflateStream reads directly.
"""
import hashlib
import io
import os
import re
import struct
import zlib

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = os.path.join(ROOT, "web")
BUILD = os.path.join(ROOT, "build")
SRC = os.path.join(ROOT, "src")
VERSION = "0.1.12"

COMPAT_GUARD = """<script>
(function () {
  try {
    var p = location.pathname || '';
    if (p.indexOf('/compat/') === 0) {
      var rel = p.substring('/compat/'.length) || 'compat.html';
      if (rel === 'index.html') rel = 'compat.html';
      location.replace('/assets/compat/' + rel + '?v=%s');
    }
  } catch (e) {
  }
})();</script>""" % VERSION


def extract_version(path, var):
    text = open(path, "r", encoding="utf-8").read()
    m = re.search(r"var\s+" + re.escape(var) + r"\s*=\s*'([^']+)'", text)
    if not m:
        raise SystemExit("version not found: %s in %s" % (var, path))
    return m.group(1)


def write_web_versions():
    app = os.path.join(WEB, "app.js")
    compat = os.path.join(WEB, "compat", "compat.js")
    es5 = extract_version(app, "APP_VERSION")
    es3 = extract_version(compat, "OSC_VERSION")
    content = (
        "namespace OpenStarCloud\r\n"
        "{\r\n"
        "    /// <summary>Versions extracted from web/app.js and web/compat/compat.js at pack time.</summary>\r\n"
        "    internal static class WebVersions\r\n"
        "    {\r\n"
        "        public const string Es5 = \"" + es5 + "\";\r\n"
        "        public const string Es3 = \"" + es3 + "\";\r\n"
        "    }\r\n"
        "}\r\n"
    )
    open(os.path.join(SRC, "WebVersions.cs"), "w", encoding="utf-8", newline="").write(content)
    import json
    open(os.path.join(BUILD, "web-versions.json"), "w", encoding="utf-8").write(
        json.dumps({"es5": es5, "es3": es3}, ensure_ascii=False, indent=2) + "\n")
    print("web versions: ES5=%s ES3=%s" % (es5, es3))


def brand_favicons():
    """All favicon assets come from the same 192px brand icon."""
    src = os.path.join(WEB, "assets", "icons", "osc-icon-192.png")
    img = Image.open(src).convert("RGBA")

    def png(size):
        out = io.BytesIO()
        img.resize((size, size), Image.LANCZOS).save(out, format="PNG")
        return out.getvalue()

    values = {}
    for size in (16, 32, 64, 192):
        values["assets/icons/favicon-%d.png" % size] = png(size)
    values["assets/icons/apple-touch-icon-180.png"] = png(180)
    values["assets/icons/osc-icon-32.png"] = png(32)
    values["assets/icons/osc-icon-16.png"] = png(16)
    ico = io.BytesIO()
    img.save(ico, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (256, 256)])
    values["assets/icons/favicon.ico"] = ico.getvalue()
    return values


def transform_compat(raw):
    """Compat pages are served from /assets/compat/ but may be reached via /compat/*."""
    text = raw.decode("utf-8")
    if '<base href="/assets/compat/">' not in text:
        text = text.replace("<head>", '<head>\n<base href="/assets/compat/">', 1)
    script = ('<script>(function(){try{var p=location.pathname;'
              'if(p.indexOf("/assets/compat/")===0){var rel=p.substring("/assets/compat/".length)||"index.html";'
              'if(rel==="compat.html")rel="index.html";'
              'history.replaceState(null,"","/compat/"+rel+location.search+location.hash);}}catch(e){}})();</script>')
    if "OSC_COMPAT_HISTORY" not in text:
        text = text.replace("<head>", "<head>\n<!-- OSC_COMPAT_HISTORY -->\n" + script, 1)
    return text.encode("utf-8")

def transform_index(raw):
    """Root index: base for the official /assets route, compat shims, explicit compat entry."""
    text = raw.decode("utf-8")
    if '<base href="/assets/">' not in text:
        text = text.replace("<head>", '<head>\n<base href="/assets/">', 1)
    if "OSC_COMPAT_GUARD" not in text:
        text = text.replace("<head>", "<head>\n<!-- OSC_COMPAT_GUARD -->\n" + COMPAT_GUARD, 1)
    text = re.sub(
        r"var\s+COMPAT_ENTRY\s*=\s*window\.OSC_COMPAT_ENTRY\s*\|\|\s*'/compat/entry\.html';",
        "window.OSC_COMPAT_ENTRY = '/compat/index.html';\n"
        "var COMPAT_ENTRY = window.OSC_COMPAT_ENTRY || '/compat/index.html';",
        text,
        count=1,
    )
    # Static footer link and any other literal fallback in the page.
    text = text.replace("/compat/entry.html", "/compat/index.html")
    return text.encode("utf-8")


def pack_web():
    os.makedirs(BUILD, exist_ok=True)
    source = []
    for dirpath, dirnames, filenames in os.walk(WEB):
        dirnames.sort()
        for name in sorted(filenames):
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, WEB).replace("\\", "/")
            with open(full, "rb") as f:
                raw = f.read()
            if rel == "index.html":
                raw = transform_index(raw)
            elif rel.startswith("compat/"):
                raw = transform_compat(raw)
            source.append((rel, raw))

    # Brand favicons override the old OpenList/test favicon and cover every page layout.
    favicons = brand_favicons()
    for rel, raw in favicons.items():
        full = os.path.join(WEB, rel.replace("/", os.sep))
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(raw)
    # Keep the transformed root index on disk as well, so local smoke tests and
    # the packaged bundle always use the same compat shim.
    root_index = os.path.join(WEB, "index.html")
    index_raw = open(root_index, "rb").read()
    with open(root_index, "wb") as f:
        f.write(transform_index(index_raw))
    merged = {}
    order = []
    for rel, raw in source:
        if rel not in merged:
            order.append(rel)
        merged[rel] = raw
    for rel, raw in favicons.items():
        if rel not in merged:
            order.append(rel)
        merged[rel] = raw
    source = [(rel, merged[rel]) for rel in order]

    # Root copy (fork backend) + an assets/ copy (official backend).
    entries = []
    for rel, raw in source:
        entries.append((rel, raw))
    for rel, raw in source:
        entries.append(("assets/" + rel, raw))

    total_raw = 0
    packed = []
    for rel, raw in entries:
        comp = zlib.compress(raw, 9)
        comp = comp[2:-4]
        packed.append((rel, raw, comp))
        total_raw += len(raw)

    out = os.path.join(BUILD, "web.oscpack")
    with open(out, "wb") as f:
        f.write(b"OSCPK1")
        f.write(struct.pack("<I", len(packed)))
        for rel, raw, comp in packed:
            path = rel.encode("utf-8")
            f.write(struct.pack("<H", len(path)))
            f.write(path)
            f.write(struct.pack("<QQ", len(raw), len(comp)))
            f.write(comp)
    data = open(out, "rb").read()
    print("web.oscpack: %d files, raw=%d, packed=%d, sha256=%s"
          % (len(packed), total_raw, len(data), hashlib.sha256(data).hexdigest()))


def make_icon():
    os.makedirs(SRC, exist_ok=True)
    src = os.path.join(WEB, "assets", "icons", "osc-icon-192.png")
    img = Image.open(src).convert("RGBA")
    ico = os.path.join(SRC, "app.ico")
    img.save(ico, format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
    print("app.ico: %d bytes" % os.path.getsize(ico))
    brand = os.path.join(SRC, "brand.png")
    img.resize((72, 72), Image.LANCZOS).save(brand, format="PNG")
    print("brand.png: %d bytes" % os.path.getsize(brand))


if __name__ == "__main__":
    pack_web()
    write_web_versions()
    make_icon()
