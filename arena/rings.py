"""Ring Escape: a character is trapped inside spinning rings, each with a gap. It bounces with real gravity; every
bounce plays the next note of a melody; slipping through a gap shatters that ring. Escape them all to win."""
import colorsys
import math
import random
from pathlib import Path

import pymunk
import skia

from .characters import roster
from .engine import (Highlight, add_cover, FPS, H, W, Canvas, Mixer, Particles, Video, background, camera_shake, clamp, ease_back, hook,
                     level_badge, pill, rgb, text)

PALS = [((30, 20, 60), (10, 6, 24)), ((14, 34, 60), (4, 10, 24)), ((50, 16, 44), (16, 4, 14)), ((16, 44, 36), (4, 14, 12))]
CX, CY = W / 2, H * 0.53
R = 25
CHAR, RING = 2, 3
NOTES = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52, 2.997, 3.364]  # pentatonic-ish, climbing


def hue(h, s=0.65, v=1.0):
    r, g, b = colorsys.hsv_to_rgb(h % 1.0, s, v)
    return int(r * 255), int(g * 255), int(b * 255)


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    rng = random.Random(seed)
    top_c, bot_c = PALS[seed % len(PALS)]
    ch = roster(seed, 1, "monsters")[0]
    n = int(clamp(6 + level // 10, 6, 7))
    spacing = (440 - 130) / (n - 1)  # always more than the character's width, so it can travel between rings
    space = pymunk.Space()
    space.gravity = (0, 1350)
    rings = []
    h0 = rng.random()
    for k in range(n):
        rad = 130 + k * spacing
        # the gap must be wide enough for the character (in pixels, not degrees) so no ring stalls the video
        gap = max(math.radians(rng.uniform(48, 58) - k * 3.5), 3.3 * R / rad)  # inner rings open wider: fast start
        body = pymunk.Body(body_type=pymunk.Body.KINEMATIC)
        body.position = (CX, CY)
        body.angle = rng.uniform(0, math.tau)
        body.angular_velocity = (1 if k % 2 == 0 else -1) * rng.uniform(0.9, 1.6)
        space.add(body)
        shapes = []
        steps = 72
        for i in range(steps):
            a0, a1 = i / steps * math.tau, (i + 1) / steps * math.tau
            mid = (a0 + a1) / 2
            if mid < gap:  # the gap sits at angle 0..gap in the ring's own frame
                continue
            s = pymunk.Segment(body, (math.cos(a0) * rad, math.sin(a0) * rad), (math.cos(a1) * rad, math.sin(a1) * rad), 5)
            s.elasticity, s.friction, s.collision_type = 1.0, 0.0, RING
            s.ring = k
            shapes.append(s)
        space.add(*shapes)
        rings.append({"k": k, "r": rad, "gap": gap, "body": body, "shapes": shapes, "alive": True,
                      "col": hue(h0 + k / n * 0.8), "flash": 0.0})
    outer = []
    for i in range(90):  # outer wall keeps the escaped character on screen
        a0, a1 = i / 90 * math.tau, (i + 1) / 90 * math.tau
        s = pymunk.Segment(space.static_body, (CX + math.cos(a0) * 520, CY + math.sin(a0) * 520),
                           (CX + math.cos(a1) * 520, CY + math.sin(a1) * 520), 8)
        s.elasticity = 0.9
        outer.append(s)
    space.add(*outer)
    b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
    b.position = (CX, CY - 20)
    b.velocity = (rng.uniform(-300, 300), -200)
    bs = pymunk.Circle(b, R)
    bs.elasticity, bs.friction, bs.collision_type = 1.0, 0.0, CHAR
    space.add(b, bs)

    total = 52.0
    mix_ = Mixer(total + 6, seed)
    vid = None if sim else Video(out / "video.mp4")
    hl = Highlight()
    cv = Canvas()
    c = cv.c
    fx = Particles(seed)
    state = {"t": 0.0, "note": 0, "shake": 0.0}
    pops = []

    def on_bounce(arb, sp, data):
        t = state["t"]
        other = arb.shapes[1] if arb.shapes[0].collision_type == CHAR else arb.shapes[0]
        rg = rings[other.ring]
        rg["flash"] = 1.0
        mix_.play(t, "glass", 0.55, pitch=NOTES[state["note"] % len(NOTES)] * 0.75, gap=0.05)
        state["note"] += 1
        ch.hit(0.7)
        # keep the energy up so it never just rolls at the bottom
        v = b.velocity
        if v.length < 950:
            b.velocity = v * (950 / max(v.length, 1))

    space.on_collision(CHAR, RING, post_solve=on_bounce)
    hk = rng.choice([f"Can {ch.name} escape {n} rings?", f"{n} rings. 45 seconds.", "Wait for the last ring...",
                     "This is SO satisfying"])
    escaped, end_t, won = 0, None, None
    dt = 1 / FPS
    start = 1.4
    for fi in range(int(total * FPS)):
        t = fi * dt
        state["t"] = t
        if t >= start and end_t is None:
            for _ in range(5):
                space.step(dt / 5)
        dist = (b.position - (CX, CY)).length
        for rg in rings:
            if rg["alive"] and dist > rg["r"] + R + 6:
                rg["alive"] = False
                space.remove(*rg["shapes"])
                escaped += 1
                state["shake"] = 0.7
                for i in range(26):  # the ring shatters into its own colour
                    a = i / 26 * math.tau + rg["body"].angle
                    fx.burst(CX + math.cos(a) * rg["r"], CY + math.sin(a) * rg["r"], rg["col"], n=2, speed=520,
                             life=0.8, gravity=600, size=(6, 12))
                mix_.play(t, "power" if escaped == n else "coin", 0.7, gap=0.0)
                pops.append([b.position.x, b.position.y - 70, f"{n - escaped} LEFT" if escaped < n else "FREE!", 0.0])
                state.setdefault("esc", []).append(round(t, 1))
                ch.feel("win", 0.6)
                if escaped == n:
                    won, end_t = True, t
                    ch.crown = True
                    ch.feel("win", 99)
                    mix_.play(t + 0.25, "win", 0.9, pitch=1.0, gap=0.1)
                    fx.confetti(180)
        if end_t is None and t > total * 0.55:                 # the rings open up: every round ends with the escape
            for rg in rings:
                if rg["alive"]:
                    want = math.radians(170) if t > total - 6 else rg["gap"] + math.radians(0.5) / 60 * 10
                    if want > rg["gap"] + 0.01:
                        rg["gap"] = min(math.radians(170), want)
                        space.remove(*rg["shapes"])
                        rg["shapes"] = [sh for sh in rg["shapes"] if (math.atan2(sh.a.y + sh.b.y, sh.a.x + sh.b.x) % math.tau) >= rg["gap"]]
                        space.add(*rg["shapes"])
        ch.update(dt, b.velocity.x, b.velocity.y)
        mix_.motion(t, slide=(b.velocity.length / 1500) if end_t is None and t > start else 0)
        for rg in rings:
            rg["flash"] = max(0.0, rg["flash"] - dt * 4)
        fx.step(dt)
        for p in pops:
            p[3] += dt
        pops[:] = [p for p in pops if p[3] < 1.0]
        state["shake"] = max(0.0, state["shake"] - dt * 3)
        if end_t is not None and t > end_t + 4.2:
            if not sim:
                vid.add(cv)
            break
        if sim:
            continue

        # ---------------------------------------------------------- draw
        background(c, top_c, bot_c, t)
        c.save()
        camera_shake(c, state["shake"] * 0.5, t)
        c.drawCircle(CX, CY, 520, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 40),
                                             Style=skia.Paint.kStroke_Style, StrokeWidth=6))
        for rg in rings:
            if not rg["alive"]:
                continue
            ang = math.degrees(rg["body"].angle + rg["gap"])
            sweep = 360 - math.degrees(rg["gap"])
            rect = skia.Rect.MakeXYWH(CX - rg["r"], CY - rg["r"], rg["r"] * 2, rg["r"] * 2)
            f = rg["flash"]
            col = tuple(min(255, int(v + (255 - v) * 0.6 * f)) for v in rg["col"])
            glow = skia.Paint(AntiAlias=True, Color=rgb(rg["col"], 90 + int(120 * f)), Style=skia.Paint.kStroke_Style,
                              StrokeWidth=22 + 10 * f, StrokeCap=skia.Paint.kRound_Cap,
                              MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 10))
            c.drawArc(rect, ang, sweep, False, glow)
            c.drawArc(rect, ang, sweep, False, skia.Paint(AntiAlias=True, Color=rgb(col), Style=skia.Paint.kStroke_Style,
                                                          StrokeWidth=13, StrokeCap=skia.Paint.kRound_Cap))
        ch.draw(c, b.position.x, b.position.y, R * 1.12)
        fx.draw(c)
        for x, y, s_, age in pops:
            text(c, s_, x, y - age * 70, 50, fill=(255, 235, 120), alpha=int(255 * clamp((1 - age) * 2, 0, 1)),
                 scale=ease_back(age / 0.25))
        c.restore()
        level_badge(c, level)
        left = n - escaped
        pill(c, W / 2, 250, f"RINGS LEFT: {left}", 46, (60, 45, 110))
        secs = max(0, int(math.ceil(total - 5 - t))) if end_t is None else 0
        pill(c, W / 2, H - 200, f"{secs}s", 50, (200, 60, 90) if secs <= 10 else (40, 30, 80))
        hook(c, t, hk, until=2.2, y=420)
        if end_t is not None:
            k = t - end_t
            c.save()
            c.translate(W / 2, H * 0.53)
            c.scale(ease_back(k / 0.45), ease_back(k / 0.45))
            c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-360, -150, 720, 300), 50, 50),
                        skia.Paint(AntiAlias=True, Color=skia.Color(15, 10, 35, 215)))
            if won:
                text(c, "ESCAPED!", 0, -40, 120, fill=(255, 225, 70))
                text(c, f"{ch.name} beat all {n} rings", 0, 70, 50)
            else:
                text(c, "SO CLOSE!", 0, -40, 120, fill=(255, 110, 110))
                text(c, f"{left} ring{'s' if left != 1 else ''} left...", 0, 70, 50)
            c.restore()
        if end_t is None and t > start + 1:
            hl.offer(escaped + 0.4 * max(rg["flash"] for rg in rings), cv,
                     "1 RING LEFT!" if n - escaped == 1 else f"CAN {ch.name.upper()} ESCAPE?",
                     focus=(CX, CY), zoom=1.15)
        vid.add(cv)
    if sim:
        return {"t": round(t, 1), "won": won, "escaped": escaped, "n": n, "esc": state.get("esc", [])}
    dur = vid.n / FPS
    mix_.buf = mix_.buf[: int((dur + 0.2) * 44100)]
    mix_.write(out / "audio.wav")
    vid.finish(out / "audio.wav")
    thumb = hl.save(out / "thumb.jpg")
    if thumb:
        add_cover(out / "video.mp4", thumb)
    return {"game": "Ring Escape", "won": bool(won), "level": level, "hook": hk, "rings": n, "winner": ch.name,
            "seconds": round(dur, 1)}
