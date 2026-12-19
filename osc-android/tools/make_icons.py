import os
from PIL import Image, ImageDraw

ROOT = r"[workspace]\osc_android\app\src\main\res"
S = 4  # supersample


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def cloud(draw, cx, cy, w, color):
    """Draw a simple cloud made of circles + base rect, w = overall width."""
    r = w * 0.20
    # base
    draw.rounded_rectangle(
        [cx - w * 0.42, cy + w * 0.02, cx + w * 0.42, cy + w * 0.26],
        radius=w * 0.12, fill=color)
    # three bumps
    draw.ellipse([cx - w * 0.34, cy - w * 0.16, cx + w * 0.02, cy + w * 0.20], fill=color)
    draw.ellipse([cx - w * 0.06, cy - w * 0.30, cx + w * 0.30, cy + w * 0.16], fill=color)
    draw.ellipse([cx + w * 0.10, cy - w * 0.10, cx + w * 0.42, cy + w * 0.18], fill=color)


def star(draw, cx, cy, r, color):
    pts = []
    for i in range(8):
        import math
        ang = math.pi / 2 * (i / 2.0) + math.pi / 4
        rr = r if i % 2 == 0 else r * 0.32
        pts.append((cx + rr * math.cos(ang), cy - rr * math.sin(ang)))
    draw.polygon(pts, fill=color)


def make_launcher(size):
    canvas = size * S
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # background gradient approximated by two rounded rects
    rounded_rect(d, [0, 0, canvas - 1, canvas - 1], int(canvas * 0.22), (47, 107, 255, 255))
    rounded_rect(d, [0, int(canvas * 0.55), canvas - 1, canvas - 1],
                 int(canvas * 0.22), (27, 63, 168, 255))
    # re-round top part
    rounded_rect(d, [0, 0, canvas - 1, int(canvas * 0.60)], int(canvas * 0.22), (47, 107, 255, 255))
    cloud(d, canvas * 0.50, canvas * 0.55, canvas * 0.62, (255, 255, 255, 255))
    star(d, canvas * 0.74, canvas * 0.28, canvas * 0.14, (255, 255, 255, 240))
    return img.resize((size, size), Image.LANCZOS)


def make_stat(size):
    canvas = size * S
    img = Image.new("RGBA", (canvas, canvas), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    cloud(d, canvas * 0.50, canvas * 0.52, canvas * 0.80, (255, 255, 255, 255))
    return img.resize((size, size), Image.LANCZOS)


for density, px in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)]:
    out = os.path.join(ROOT, "mipmap-" + density, "ic_launcher.png")
    make_launcher(px).save(out, "PNG")
    print("wrote", out)

out = os.path.join(ROOT, "drawable-xxhdpi", "ic_stat.png")
make_stat(48).save(out, "PNG")
print("wrote", out)
