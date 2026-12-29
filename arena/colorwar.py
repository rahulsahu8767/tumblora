"""Color War: four characters own four colours on a grid. A character bounces inside its own colour; touching an
enemy cell paints it and bounces it back (so territory moves back and forth). Most cells after the timer wins.
Grid physics is exact (axis-separated collision against cells), with live percentage bars and a final count."""
import math
import random
from pathlib import Path

import numpy as np
import skia

from .characters import roster
from .engine import (Highlight, add_cover, FPS, H, W, Canvas, Mixer, Particles, Video, background, clamp, darken, ease_back, hook,
                     level_badge, lighten, pill, rgb, text)

TEAM = [(255, 95, 110), (80, 170, 255), (255, 205, 60), (120, 220, 120)]
CELL = 40
GX, GY = 25, 30
OX, OY = (W - GX * CELL) / 2, 420
R = 36


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    rng = random.Random(seed)
    chars = roster(seed, 4, "candy")
    for i, ch in enumerate(chars):
        ch.color = lighten(TEAM[i], 0.1)
    grid = np.zeros((GY, GX), np.int8)
    grid[: GY // 2, GX // 2:] = 1
    grid[GY // 2:, : GX // 2] = 2
    grid[GY // 2:, GX // 2:] = 3
    starts = [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)]
    balls = []
    for i, (fx_, fy_) in enumerate(starts):
        a = rng.uniform(0, math.tau)
        sp = rng.uniform(520, 600)
        balls.append([OX + fx_ * GX * CELL, OY + fy_ * GY * CELL, math.cos(a) * sp, math.sin(a) * sp])
    total = 34.0
    mix_ = Mixer(total + 7, seed)
    vid = None if sim else Video(out / "video.mp4")
    hl = Highlight()
    cv = Canvas()
    c = cv.c
    fx = Particles(seed)
    flash = np.zeros((GY, GX), np.float32)
    hk = rng.choice(["Which colour takes over?", "Pick a colour NOW!", "Wait for the comeback...", "Comment your colour!"])
    end_t = None
    dt = 1 / FPS
    start = 1.6
    last_tick = [0.0] * 4

    def cell_at(x, y):
        cx, cy = int((x - OX) // CELL), int((y - OY) // CELL)
        return cx, cy

    for fi in range(int((total + 6) * FPS)):
        t = fi * dt
        if start <= t < total and end_t is None:
            sub = 3
            for _ in range(sub):
                h = dt / sub
                for i, bl in enumerate(balls):
                    # move on x, check the cells the circle edge touches; then the same on y
                    for axis in (0, 1):
                        bl[axis] += bl[2 + axis] * h
                        lo = OX if axis == 0 else OY
                        hi = lo + (GX if axis == 0 else GY) * CELL
                        if bl[axis] - R < lo or bl[axis] + R > hi:
                            bl[axis] = clamp(bl[axis], lo + R, hi - R)
                            bl[2 + axis] *= -1
                            continue
                        sgn = 1 if bl[2 + axis] > 0 else -1
                        edge = list(bl[:2])
                        edge[axis] += sgn * R
                        hits = []
                        for off in (-R * 0.7, 0, R * 0.7):
                            pt = list(edge)
                            pt[1 - axis] += off
                            cx, cy = cell_at(*pt)
                            if 0 <= cx < GX and 0 <= cy < GY and grid[cy, cx] != i:
                                hits.append((cx, cy))
                        if hits:
                            for cx, cy in set(hits):
                                grid[cy, cx] = i
                                flash[cy, cx] = 1.0
                            bl[axis] -= bl[2 + axis] * h
                            bl[2 + axis] *= -1
                            if t - last_tick[i] > 0.05:
                                last_tick[i] = t
                                mix_.play(t, "pluck", 0.22, pitch=0.8 + i * 0.18 + rng.uniform(-0.03, 0.03), gap=0.0)
                            chars[i].hit(0.35)
                    # tiny random steering so paths never repeat forever
                    ang = math.atan2(bl[3], bl[2]) + rng.uniform(-0.01, 0.01)
                    sp = math.hypot(bl[2], bl[3])
                    bl[2], bl[3] = math.cos(ang) * sp, math.sin(ang) * sp
            # balls also bounce off each other
            for i in range(4):
                for j in range(i + 1, 4):
                    a, b = balls[i], balls[j]
                    dx, dy = b[0] - a[0], b[1] - a[1]
                    d = math.hypot(dx, dy)
                    if 0 < d < 2 * R:
                        nx, ny = dx / d, dy / d
                        rel = (a[2] - b[2]) * nx + (a[3] - b[3]) * ny
                        if rel > 0:
                            a[2] -= rel * nx
                            a[3] -= rel * ny
                            b[2] += rel * nx
                            b[3] += rel * ny
                            mix_.play(t, "bump", 0.4, gap=0.05)
                            chars[i].hit(1.0)
                            chars[j].hit(1.0)
                        push = (2 * R - d) / 2
                        a[0] -= nx * push
                        a[1] -= ny * push
                        b[0] += nx * push
                        b[1] += ny * push
        counts = [int((grid == i).sum()) for i in range(4)]
        if t >= total and end_t is None:
            end_t = t
            win = int(np.argmax(counts))
            chars[win].crown = True
            chars[win].feel("win", 99)
            for i in range(4):
                if i != win:
                    chars[i].feel("dizzy", 99)
            mix_.play(t, "win", 0.9, pitch=1.0, gap=0.1)
            fx.confetti(170)
        if end_t is None and total - 3.5 <= t < total and abs((t - int(t))) < dt:
            mix_.play(t, "tick", 0.8, pitch=1.3, gap=0.3)
        for i, bl in enumerate(balls):
            chars[i].update(dt, bl[2], bl[3])
        moving = start <= t < total and end_t is None
        mix_.motion(t, roll=0.45 if moving else 0.0, slide=0.15 if moving else 0.0)
        flash *= max(0.0, 1 - dt * 5)
        fx.step(dt)
        if end_t is not None and t > end_t + 4.5:
            if not sim:
                vid.add(cv)
            break
        if sim:
            continue

        # ---------------------------------------------------------- draw
        background(c, (40, 34, 70), (14, 12, 30), t)
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(OX - 14, OY - 14, GX * CELL + 28, GY * CELL + 28), 26, 26),
                    skia.Paint(AntiAlias=True, Color=skia.Color(10, 8, 25, 230)))
        paints = [skia.Paint(AntiAlias=True, Color=rgb(col)) for col in TEAM]
        darks = [skia.Paint(AntiAlias=True, Color=rgb(darken(col, 0.18))) for col in TEAM]
        for cy in range(GY):
            for cx in range(GX):
                k = grid[cy, cx]
                x, y = OX + cx * CELL, OY + cy * CELL
                f = flash[cy, cx]
                c.drawRect(skia.Rect.MakeXYWH(x, y, CELL, CELL), darks[k])
                inset = 3 - 3 * f
                c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x + inset, y + inset, CELL - 2 * inset,
                                                                     CELL - 2 * inset), 7, 7),
                            paints[k] if f < 0.05 else skia.Paint(AntiAlias=True, Color=rgb(lighten(TEAM[k], 0.6 * f))))
        for i, bl in enumerate(balls):
            chars[i].draw(c, bl[0], bl[1], R)
        fx.draw(c)
        _bars(c, chars, counts)
        level_badge(c, level)
        secs = max(0, int(math.ceil(total - t))) if end_t is None else 0
        pill(c, W / 2, OY + GY * CELL + 80, f"{secs}s", 50, (200, 60, 90) if secs <= 5 else (40, 30, 80))
        hook(c, t, hk, until=2.2, y=OY + GY * CELL / 2)
        if end_t is not None:
            k = t - end_t
            win = int(np.argmax(counts))
            c.save()
            c.translate(W / 2, OY + GY * CELL / 2)
            c.scale(ease_back(k / 0.45), ease_back(k / 0.45))
            c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-340, -220, 680, 430), 50, 50),
                        skia.Paint(AntiAlias=True, Color=skia.Color(15, 10, 35, 225)))
            text(c, "WINNER!", 0, -150, 100, fill=(255, 225, 70))
            chars[win].draw(c, 0, 10, 90, angle=0)
            text(c, f"{chars[win].name.upper()} {100 * counts[win] / (GX * GY):.0f}%", 0, 155, 66, fill=TEAM[win])
            c.restore()
        if end_t is None and t > start + 4:
            hl.offer((t / total) * (1 - (max(counts) - min(counts)) / (GX * GY) * 3), cv, "SO CLOSE!")
        vid.add(cv)
    counts = [int((grid == i).sum()) for i in range(4)]
    win = int(np.argmax(counts))
    if sim:
        return {"t": round(t, 1), "pct": [round(100 * x / (GX * GY)) for x in counts]}
    dur = vid.n / FPS
    mix_.buf = mix_.buf[: int((dur + 0.2) * 44100)]
    mix_.write(out / "audio.wav")
    vid.finish(out / "audio.wav")
    thumb = hl.save(out / "thumb.jpg")
    if thumb:
        add_cover(out / "video.mp4", thumb)
    return {"game": "Color War", "won": True, "level": level, "hook": hk, "winner": chars[win].name, "racers": 4,
            "seconds": round(dur, 1)}


def _bars(c, chars, counts):
    tot = sum(counts)
    x0, y0, w = 60, 200, W - 120
    x = x0
    for i, n in enumerate(counts):
        seg = w * n / tot
        c.drawRect(skia.Rect.MakeXYWH(x, y0, seg, 46), skia.Paint(AntiAlias=True, Color=rgb(TEAM[i])))
        if seg > 90:
            text(c, f"{100 * n / tot:.0f}%", x + seg / 2, y0 + 23, 34, sw=5)
        x += seg
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x0, y0, w, 46), 14, 14),
                skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 230), Style=skia.Paint.kStroke_Style, StrokeWidth=5))
    order = sorted(range(4), key=lambda i: -counts[i])
    for k, i in enumerate(range(4)):
        cx = W / 2 + (k - 1.5) * 230
        old = chars[i].expr
        chars[i].draw(c, cx - 50, 315, 34, angle=0)
        chars[i].expr = old
        text(c, f"#{order.index(i) + 1}", cx + 20, 315, 44, fill=TEAM[i], sw=6)
