import os
from PIL import Image, ImageDraw, ImageFont
root = r"[workspace]\osc_desktop"
icon = Image.open(os.path.join(root, "web", "assets", "icons", "osc-icon-192.png")).convert("RGBA")
# Wizard image 164x314
w, h = 164, 314
img = Image.new("RGB", (w, h), (16, 22, 34))
d = ImageDraw.Draw(img)
for y in range(h):
    t = y / float(h - 1)
    r = int(16 + (27 - 16) * t)
    g = int(22 + (42 - 22) * t)
    b = int(34 + (68 - 34) * t)
    d.line([(0, y), (w, y)], fill=(r, g, b))
# soft glow
for radius in range(90, 0, -6):
    a = int(28 * (1 - radius / 90.0))
    d.ellipse([30 - radius, 30 - radius, 30 + radius, 30 + radius], fill=(30 + a, 50 + a, 90 + a))
logo = icon.resize((72, 72), Image.LANCZOS)
img.paste(logo, (46, 62), logo)
font_path = r"C:\Windows\Fonts\msyh.ttc"
f1 = ImageFont.truetype(font_path, 17)
f2 = ImageFont.truetype(font_path, 11)
f3 = ImageFont.truetype(font_path, 10)
d.text((18, 160), "OpenStarCloud", font=f1, fill=(232, 238, 248))
d.text((18, 184), "桌面版", font=f2, fill=(120, 170, 255))
d.line([(18, 208), (146, 208)], fill=(58, 74, 100), width=1)
d.text((18, 220), "轻量文件浏览", font=f3, fill=(147, 164, 188))
d.text((18, 238), "兼容 IE · 本地运行", font=f3, fill=(147, 164, 188))
d.text((18, 286), "v0.1.0", font=f3, fill=(107, 124, 148))
img.save(os.path.join(root, "installer", "wizard.bmp"), format="BMP")
# Small 55x55
small = Image.new("RGB", (55, 55), (16, 22, 34))
sl = icon.resize((45, 45), Image.LANCZOS)
small.paste(sl, (5, 5), sl)
small.save(os.path.join(root, "installer", "wizard-small.bmp"), format="BMP")
print("wizard images written")