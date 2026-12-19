"""按 MainActivity 的 dp/sp/颜色绘制两张 UI 布局预览图（非真机截图）。

输出：
  docs/screenshots/main-ui-preview-masked.png    密码收起态
  docs/screenshots/main-ui-preview-revealed.png  密码展开态
"""
import os
from PIL import Image, ImageDraw, ImageFont

S = 2  # 2x 渲染
W, H = 390, 844

BG = (0x0B, 0x0F, 0x16)
CARD = (0x14, 0x1B, 0x26)
CARD2 = (0x10, 0x17, 0x22)
TEXT = (0xE8, 0xEE, 0xF7)
MUTED = (0x8B, 0x9B, 0xB0)
ACCENT = (0x2F, 0x6B, 0xFF)
BTN2 = (0x24, 0x30, 0x44)
GREEN = (0x3D, 0xDC, 0x84)
STOP_RED = (0x9B, 0x2C, 0x2C)

YAHEI = r"C:\Windows\Fonts\msyh.ttc"
YAHEI_BD = r"C:\Windows\Fonts\msyhbd.ttc"
CONSOLA = r"C:\Windows\Fonts\consola.ttf"
CONSOLA_BD = r"C:\Windows\Fonts\consolab.ttf"

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "screenshots")


def f(size, bold=False, mono=False):
    if mono:
        path = CONSOLA_BD if bold else CONSOLA
    else:
        path = YAHEI_BD if bold else YAHEI
    return ImageFont.truetype(path, int(size * S))


def rect(d, x, y, w, h, r, fill):
    d.rounded_rectangle([x * S, y * S, (x + w) * S, (y + h) * S], radius=r * S, fill=fill)


def text(d, x, y, s, size, color, bold=False, mono=False, anchor="la"):
    d.text((x * S, y * S), s, font=f(size, bold, mono), fill=color, anchor=anchor)


def button(d, x, y, w, h, label, fill, fg=TEXT, size=14, bold=False):
    rect(d, x, y, w, h, 10, fill)
    text(d, x + w / 2, y + h / 2, label, size, fg, bold, anchor="mm")


def draw(show_password):
    img = Image.new("RGB", (W * S, H * S), BG)
    d = ImageDraw.Draw(img)

    # 状态栏
    text(d, 18, 8, "12:24", 11, TEXT, True)
    text(d, W - 18, 8, "5G  ▮", 11, MUTED, anchor="ra")

    text(d, 20, 34, "OpenStarCloud", 26, TEXT, True)
    text(d, 20, 72, "手机上的 OpenList 文件服务", 13, MUTED)

    # 状态卡片
    rect(d, 20, 100, 350, 186, 16, CARD)
    d.ellipse([38 * S, 124 * S, 48 * S, 134 * S], fill=GREEN)
    text(d, 55, 118, "运行中", 14, GREEN, True)
    text(d, 38, 146, "http://192.0.2.9:9178", 24, TEXT, True, mono=True)
    text(d, 38, 188, "网络：WLAN · wlan0", 13, MUTED)
    text(d, 38, 210, "引擎：系统 WebView (Chromium 120)", 12, MUTED)

    # 大按钮
    button(d, 20, 324, 169, 48, "停止服务", STOP_RED, size=14)
    button(d, 201, 324, 169, 48, "打开界面", BTN2, size=14)

    # 三个小按钮
    button(d, 20, 382, 107, 36, "复制地址", BTN2, size=12)
    button(d, 131, 382, 107, 36, "复制账号", BTN2, size=12)
    button(d, 242, 382, 107, 36, "复制密码", BTN2, size=12)

    # 默认账号卡片
    rect(d, 20, 432, 350, 168, 14, CARD)
    text(d, 36, 446, "默认账号", 13, TEXT, True)
    text(d, 354, 447, "收起", 12, MUTED, anchor="ra")

    text(d, 36, 476, "用户名", 12, MUTED)
    text(d, 92, 472, "admin", 16, TEXT, True, mono=True)

    text(d, 36, 510, "密码", 12, MUTED)
    if show_password:
        text(d, 92, 506, "123", 16, TEXT, True, mono=True)
        button(d, 296, 502, 52, 28, "隐藏", BTN2, size=11)
    else:
        text(d, 92, 506, "••••••", 16, TEXT, True)
        button(d, 296, 502, 52, 28, "显示", BTN2, size=11)

    text(d, 36, 544, "改密入口：管理后台 → 个人资料。此处显示会自动跟随新密码。", 10, MUTED)
    text(d, 36, 562, "默认 admin / 123，可在管理后台修改。", 10, MUTED)

    # 数据目录说明
    text(d, 20, 616, "数据目录：/storage/emulated/0/OpenStarCloud", 11, MUTED)
    text(d, 20, 634, "端口：9178 · 同一局域网设备用浏览器访问上方地址", 11, MUTED)

    # 日志卡片
    rect(d, 20, 660, 350, 130, 12, CARD2)
    text(d, 34, 672, "运行日志", 12, MUTED, True)
    lines = [
        "[app] root=/storage/emulated/0/OpenStarCloud",
        "[app] 前端资源就绪: 32604 bytes index.html",
        "[app] 后端进程已启动",
        "[app] 后端已就绪: http://127.0.0.1:9178/",
        "[auth] 管理员自动登录成功",
        "[auth] 游客只读权限已是 5376",
    ]
    yy = 692
    for line in lines:
        text(d, 34, yy, line, 9, MUTED, mono=False)
        yy += 15

    text(d, W / 2, 812, "UI 布局预览（按 MainActivity 的 dp/sp 与配色绘制，非真机截图）", 9, (0x5A, 0x6A, 0x80), anchor="ma")

    name = "main-ui-preview-revealed.png" if show_password else "main-ui-preview-masked.png"
    os.makedirs(OUT, exist_ok=True)
    img.save(os.path.join(OUT, name), "PNG")
    print("wrote", os.path.join(OUT, name))


draw(False)
draw(True)
