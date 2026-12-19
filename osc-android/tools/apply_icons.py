"""把老板给的 osc-icon.jpg 生成网页/App 图标，并替换对应引用。

用法：python tools/apply_icons.py
- 网页：<root>/app/src/main/assets/web/assets/icons/ + index.html / style.css / compat/*.html
- 源码同步：olfp_front/assets/icons/ + 同样的 HTML（如果目录存在）
- App：res/mipmap-*/ic_launcher.png
"""
import os
import re
import glob
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "osc-icon.jpg")

WEB_ROOTS = [
    os.path.join(ROOT, "app", "src", "main", "assets", "web"),
    os.path.join(os.path.dirname(ROOT), "olfp_front"),
]

FAVICON_LINKS = (
    '<link id="favicon" rel="icon" type="image/png" sizes="32x32" href="assets/icons/favicon-32.png">\n'
    '<link rel="icon" type="image/png" sizes="192x192" href="assets/icons/favicon-192.png">\n'
    '<link rel="apple-touch-icon" sizes="180x180" href="assets/icons/apple-touch-icon-180.png">'
)

BRAND_IMG = ('<img class="brand-fallback" id="brand-fallback" '
             'src="assets/icons/osc-icon-64.png" alt="">')


def save_png(img, path, size):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    out = img.resize((size, size), Image.LANCZOS)
    out.save(path, "PNG")
    print("  icon", os.path.relpath(path, ROOT), size)


def make_web_icons(web_root, img):
    icons = os.path.join(web_root, "assets", "icons")
    for name, size in [
        ("favicon-16.png", 16), ("favicon-32.png", 32), ("favicon-64.png", 64),
        ("favicon-192.png", 192), ("apple-touch-icon-180.png", 180),
        ("osc-icon-64.png", 64), ("osc-icon-192.png", 192), ("osc-icon-512.png", 512),
    ]:
        save_png(img, os.path.join(icons, name), size)

    # 多尺寸 .ico
    ico = os.path.join(icons, "favicon.ico")
    img.resize((64, 64), Image.LANCZOS).save(
        ico, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
    print("  icon", os.path.relpath(ico, ROOT), "16/32/48/64")


def patch_index(web_root):
    path = os.path.join(web_root, "index.html")
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8", errors="surrogateescape") as f:
        html = f.read()
    html2 = re.sub(r'<link id="favicon"[^>]*>', FAVICON_LINKS, html, count=1)
    html2 = re.sub(
        r'<span class="brand-fallback" id="brand-fallback">.*?</span>',
        BRAND_IMG, html2, count=1)
    if html2 != html:
        with open(path, "w", encoding="utf-8", errors="surrogateescape") as f:
            f.write(html2)
        print("  patched", os.path.relpath(path, ROOT))


def patch_css(web_root):
    path = os.path.join(web_root, "style.css")
    if not os.path.exists(path):
        return
    with open(path, "r", encoding="utf-8", errors="surrogateescape") as f:
        css = f.read()
    old = ".brand-fallback {\n  display: block;\n}"
    new = (".brand-fallback {\n  display: block;\n"
           "  width: 100%;\n  height: 100%;\n  object-fit: cover;\n  border-radius: inherit;\n}")
    if old in css:
        css = css.replace(old, new, 1)
        with open(path, "w", encoding="utf-8", errors="surrogateescape") as f:
            f.write(css)
        print("  patched", os.path.relpath(path, ROOT))


def patch_compat(web_root):
    files = glob.glob(os.path.join(web_root, "compat", "*.html"))
    changed = 0
    for path in files:
        with open(path, "r", encoding="utf-8", errors="surrogateescape") as f:
            html = f.read()
        orig = html
        if 'rel="icon"' not in html:
            # 插到 <head> 后第一个 meta 之后；没有 meta 就紧跟 <head>
            m = re.search(r'<meta[^>]*charset[^>]*>', html, re.I)
            link = '<link rel="icon" type="image/png" href="../assets/icons/favicon-32.png">'
            if m:
                html = html[:m.end()] + "\n" + link + html[m.end():]
            elif "<head>" in html:
                html = html.replace("<head>", "<head>\n" + link, 1)
        if '<span class="brand">OpenStarCloud</span>' in html:
            html = html.replace(
                '<span class="brand">OpenStarCloud</span>',
                '<span class="brand"><img src="../assets/icons/osc-icon-32.png" alt="" '
                'style="width:22px;height:22px;vertical-align:-5px;margin-right:6px;border-radius:5px">'
                'OpenStarCloud</span>', 1)
        if html != orig:
            with open(path, "w", encoding="utf-8", errors="surrogateescape") as f:
                f.write(html)
            changed += 1
    if changed:
        print("  patched compat html:", changed)


def make_app_icons(img):
    res = os.path.join(ROOT, "app", "src", "main", "res")
    for density, size in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96),
                          ("xxhdpi", 144), ("xxxhdpi", 192)]:
        save_png(img, os.path.join(res, "mipmap-" + density, "ic_launcher.png"), size)


def main():
    src = Image.open(SRC).convert("RGB")
    # 轻微留白，避免缩小时贴边
    side = max(src.size)
    canvas = Image.new("RGB", (side, side), (255, 255, 255))
    canvas.paste(src, ((side - src.size[0]) // 2, (side - src.size[1]) // 2))
    print("source", src.size)

    for web_root in WEB_ROOTS:
        if not os.path.isdir(web_root):
            continue
        print("web root:", web_root)
        make_web_icons(web_root, canvas)
        patch_index(web_root)
        patch_css(web_root)
        patch_compat(web_root)

    print("app icons:")
    make_app_icons(canvas)


if __name__ == "__main__":
    main()
