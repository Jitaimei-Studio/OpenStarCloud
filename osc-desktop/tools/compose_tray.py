import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter
root = r"[workspace]\osc_desktop"
menu = Image.open(os.path.join(root, "build", "shot-tray.png")).convert("RGBA")
icon = Image.open(os.path.join(root, "web", "assets", "icons", "osc-icon-192.png")).convert("RGBA")

W, H = 760, 480
img = Image.new("RGB", (W, H), (14, 20, 32))
d = ImageDraw.Draw(img)
for y in range(H):
    t = y / float(H - 1)
    d.line([(0, y), (W, y)], fill=(int(20 - 10*t), int(28 - 12*t), int(42 - 16*t)))
# glow
glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
for r in range(360, 0, -8):
    a = int(38 * (1 - r / 360.0))
    gd.ellipse([120 - r, 20 - r, 120 + r, 20 + r], fill=(40, 80, 150, a))
img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")
d = ImageDraw.Draw(img)

font_bold = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 26)
font_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 13)
font_small = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 12)
logo = icon.resize((48, 48), Image.LANCZOS)
img.paste(logo, (42, 36), logo)
d.text((102, 38), "OpenStarCloud", font=font_bold, fill=(232, 238, 248))
d.text((104, 72), "桌面版 · 系统托盘菜单", font=font_sub, fill=(120, 170, 255))

# menu shadow + 2x scale
scaled = menu.resize((menu.width * 2, menu.height * 2), Image.LANCZOS)
mx, my = 340, 92
shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
sd = ImageDraw.Draw(shadow)
sd.rectangle([mx + 8, my + 10, mx + scaled.width + 8, my + scaled.height + 10], fill=(0, 0, 0, 150))
shadow = shadow.filter(ImageFilter.GaussianBlur(14))
img = Image.alpha_composite(img.convert("RGBA"), shadow).convert("RGB")
img.paste(scaled, (mx, my), scaled)
d = ImageDraw.Draw(img)
d.rectangle([mx, my, mx + scaled.width, my + scaled.height], outline=(58, 74, 100), width=1)

d.text((42, 118), "打开界面 / 设置 / 打开数据目录", font=font_small, fill=(147, 164, 188))
d.text((42, 140), "重启服务 / 退出", font=font_small, fill=(147, 164, 188))
d.text((42, 430), "关闭窗口不退出进程，服务继续在托盘运行；双击托盘图标恢复界面。", font=font_small, fill=(107, 124, 148))
img.save(os.path.join(root, "build", "shot-tray-menu.png"), format="PNG")
print("saved", os.path.getsize(os.path.join(root, "build", "shot-tray-menu.png")))