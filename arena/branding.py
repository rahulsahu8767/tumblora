"""Channel logo (800x800) and banner (2560x1440, safe area respected) for Tumblora, drawn with our own characters."""
import sys
from pathlib import Path

import numpy as np
import skia
from PIL import Image

from .characters import Character
from .engine import rgb, star_path, text


def surface(w, h):
    arr = np.zeros((h, w, 4), np.uint8)
    return arr, skia.Surface(arr)


def bg(c, w, h):
    c.drawRect(skia.Rect.MakeWH(w, h), skia.Paint(Shader=skia.GradientShader.MakeLinear(
        [skia.Point(0, 0), skia.Point(w, h)], [rgb((120, 70, 230)), rgb((60, 30, 140)), rgb((25, 15, 70))])))
    glow = skia.Paint(AntiAlias=True, Shader=skia.GradientShader.MakeRadial(
        skia.Point(w / 2, h * 0.45), max(w, h) * 0.55, [skia.Color(255, 160, 240, 120), skia.Color(255, 160, 240, 0)]))
    c.drawRect(skia.Rect.MakeWH(w, h), glow)
    dot = skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 22))
    step = max(w, h) // 16
    for y in range(0, h + step, step):
        for x in range(0, w + step, step):
            c.drawCircle(x + (step // 2 if (y // step) % 2 else 0), y, step * 0.08, dot)


def save(arr, path):
    Image.fromarray(arr[:, :, [2, 1, 0]]).save(path, quality=95)


def logo(path):
    arr, s = surface(800, 800)
    c = s.getCanvas()
    bg(c, 800, 800)
    for x, y, r in ((400, 330, 150),):
        c.drawCircle(x, y + 10, r + 120, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 18)))
    trio = [("frog", 255, 360, 105, "win"), ("chick", 545, 360, 105, "happy"), ("cat", 400, 300, 135, "win")]
    for sp, x, y, r, e in trio:
        ch = Character(sp, 3)
        ch.expr, ch.t = e, 1.0
        ch.crown = sp == "cat"
        ch.draw(c, x, y, r, angle=0)
    for x, y, r in ((130, 170, 26), (680, 150, 20), (700, 470, 16), (110, 480, 18)):
        c.drawPath(star_path(x, y, r, r * 0.45), skia.Paint(AntiAlias=True, Color=rgb((255, 220, 80))))
    text(c, "TUMBLORA", 400, 590, 112, fill=(255, 225, 70), stroke=(40, 20, 80), sw=18)
    save(arr, path)


def banner(path):
    w, h = 2560, 1440
    arr, s = surface(w, h)
    c = s.getCanvas()
    bg(c, w, h)
    # safe area for all devices: 1546 x 423 in the middle
    groups = ((-1, ["fox", "panda", "frog"]), (1, ["chick", "bunny", "pig"]))
    for side, names in groups:
        for i, sp in enumerate(names):
            ch = Character(sp, i + (5 if side > 0 else 0))
            ch.expr, ch.t = ("win" if (i + (side > 0)) % 2 else "happy"), 1.0
            x = w / 2 + side * (640 + i * 150)
            y = h / 2 + 10 + (-55 if i == 1 else 25)
            ch.draw(c, x, y, 92 - i * 6, angle=side * (4 - i * 5))
    text(c, "TUMBLORA", w / 2, h / 2 - 50, 170, fill=(255, 225, 70), stroke=(40, 20, 80), sw=26)
    text(c, "RACE  •  BATTLE  •  BOUNCE", w / 2, h / 2 + 105, 64, fill=(255, 255, 255), stroke=(40, 20, 80), sw=10,
         face="Fredoka.ttf")
    text(c, "NEW SHORTS EVERY DAY", w / 2, h / 2 + 180, 46, fill=(150, 240, 255), stroke=(40, 20, 80), sw=8,
         face="Fredoka.ttf")
    save(arr, path)


if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    logo(out / "Tumblora_logo_800.png")
    banner(out / "Tumblora_banner_2560x1440.jpg")
    print("ok")
