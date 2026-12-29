"""Plinko Party: every character takes one drop through a real physics peg board and lands in a multiplier bucket.
Highest multiplier wins (ties: whoever landed first). Rising peg notes, bucket pops, jackpot moments, live scores."""
import math
import random
from pathlib import Path

import pymunk
import skia

from .characters import roster
from .engine import (Highlight, add_cover, FPS, H, W, Canvas, Mixer, Particles, Video, background, clamp, darken, ease_back, hook,
                     level_badge, lighten, pill, rgb, text)

PALS = [((40, 70, 140), (14, 22, 60), (255, 200, 70)), ((90, 40, 120), (30, 12, 50), (120, 230, 255)),
        ((20, 100, 110), (6, 34, 40), (255, 140, 90)), ((120, 50, 60), (40, 14, 20), (140, 240, 150))]
R = 30
CHAR, PEG, WALL = 2, 3, 1
VALUES = [10, 3, 1.5, 0.5, 0.2, 0.5, 1.5, 3, 10]
BUCKET_TOP = 1560
FLOOR = 1760


def bucket_col(v):
    return {10: (255, 70, 90), 3: (255, 150, 60), 1.5: (255, 210, 70), 0.5: (130, 210, 120), 0.2: (110, 170, 255)}[v]


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    rng = random.Random(seed)
    top_c, bot_c, acc = PALS[seed % len(PALS)]
    chars = roster(seed, 8, "fruits")
    space = pymunk.Space()
    space.gravity = (0, 1700)
    pegs = []
    rows, gap = 11, 96
    for r_ in range(rows):
        y = 600 + r_ * 86
        n = r_ + 3
        x0 = W / 2 - (n - 1) * gap / 2
        for k in range(n):
            x = x0 + k * gap
            if 50 < x < W - 50:
                p = pymunk.Circle(space.static_body, 12, (x, y))
                p.elasticity, p.friction, p.collision_type = 0.55, 0.2, PEG
                p.row = r_
                space.add(p)
                pegs.append({"s": p, "flash": 0.0})
    bw = (W - 60) / len(VALUES)
    for k in range(len(VALUES) + 1):
        x = 30 + k * bw
        s = pymunk.Segment(space.static_body, (x, BUCKET_TOP), (x, FLOOR), 7)
        s.elasticity, s.friction, s.collision_type = 0.2, 0.6, WALL
        space.add(s)
    for s in (pymunk.Segment(space.static_body, (30, FLOOR), (W - 30, FLOOR), 10),
              pymunk.Segment(space.static_body, (24, 300), (24, FLOOR), 10),
              pymunk.Segment(space.static_body, (W - 24, 300), (W - 24, FLOOR), 10)):
        s.elasticity, s.friction, s.collision_type = 0.3, 0.4, WALL
        space.add(s)

    bodies = [None] * 8
    drop_at = [1.8 + i * 1.35 for i in range(8)]
    landed = {}  # char -> (value, time)
    bucket_flash = [0.0] * len(VALUES)
    total = 40.0
    mix_ = Mixer(total + 6, seed)
    vid = None if sim else Video(out / "video.mp4")
    hl = Highlight()
    cv = Canvas()
    c = cv.c
    fx = Particles(seed)
    pops = []
    state = {"t": 0.0}
    last_note = {}
    still = [0.0] * 8
    inbin = [0.0] * 8

    def on_hit(arb, sp, data):
        a, b = arb.shapes
        ch_s = a if a.collision_type == CHAR else b
        other = b if ch_s is a else a
        imp = arb.total_impulse.length
        t = state["t"]
        if other.collision_type == PEG and t - last_note.get(ch_s.ch, -1) > 0.06:
            last_note[ch_s.ch] = t
            # each row a step up the scale: a falling ball plays a little melody
            scale = [1.0, 1.12, 1.26, 1.33, 1.5, 1.68, 1.89, 2.0, 2.24, 2.52, 2.67]
            mix_.play(t, "glass", 0.4, pitch=scale[other.row % len(scale)] * 0.8, gap=0.0)
            for p in pegs:
                if p["s"] is other:
                    p["flash"] = 1.0
            chars[ch_s.ch].hit(0.5)
        elif other.collision_type == CHAR and imp > 80:
            mix_.play(t, "bump", 0.3, gap=0.05)
            chars[ch_s.ch].hit(0.6)

    touching = set()

    def on_touch(arb, sp, data):
        for s_ in arb.shapes:
            if s_.collision_type == CHAR:
                touching.add(s_.ch)

    space.on_collision(CHAR, None, post_solve=on_hit, pre_solve=on_touch)
    hk = rng.choice(["Who gets x10?", "Pick a character!", "Only one hits the jackpot...", "Comment your pick!"])
    win_t, winner = None, None
    dt = 1 / FPS
    for fi in range(int(total * FPS)):
        t = fi * dt
        state["t"] = t
        for i in range(8):
            if bodies[i] is None and t >= drop_at[i]:
                b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
                b.position = (W / 2 + rng.uniform(-38, 38), 430)
                b.velocity = (rng.uniform(-60, 60), 0)
                s = pymunk.Circle(b, R)
                s.elasticity, s.friction, s.collision_type = 0.5, 0.3, CHAR
                s.ch = i
                space.add(b, s)
                bodies[i] = b
                mix_.play(t, "drop", 0.5, gap=0.05)
                chars[i].feel("scared", 1.5)
        touching.clear()
        for _ in range(4):
            space.step(dt / 4)
        live = [(i, b) for i, b in enumerate(bodies) if b is not None and i not in landed]
        mix_.motion(t, roll=sum(b.velocity.length for i, b in live if i in touching) / 1600,
                    slide=sum(b.velocity.length for i, b in live if i not in touching) / 3600)
        for i, b in enumerate(bodies):
            if b is None:
                chars[i].update(dt)
                continue
            chars[i].update(dt, b.velocity.x, b.velocity.y)
            if i not in landed:
                still[i] = still[i] + dt if b.velocity.length < 25 else 0.0
                inbin[i] = inbin[i] + dt if b.position.y > BUCKET_TOP - 25 else 0.0
                if still[i] > 0.9 and b.position.y < BUCKET_TOP - 25:  # balanced on a peg or a wall top: nudge it
                    b.apply_impulse_at_local_point((rng.choice([-1, 1]) * 160, -60))
                    still[i] = 0.0
            if i not in landed and b.position.y > BUCKET_TOP - 25 and (b.velocity.length < 140 or inbin[i] > 1.2):
                k = int(clamp((b.position.x - 30) // bw, 0, len(VALUES) - 1))
                v = VALUES[k]
                landed[i] = (v, t)
                bucket_flash[k] = 1.0
                col = bucket_col(v)
                pops.append([b.position.x, BUCKET_TOP - 30, f"x{v:g}", col, 0.0])
                if v >= 10:
                    mix_.play(t, "power", 0.8, gap=0.05)
                    mix_.play(t + 0.1, "coin", 0.7, gap=0.0)
                    fx.burst(b.position.x, BUCKET_TOP, (255, 220, 80), n=40, speed=900, kind="star", life=1.0)
                    pops.append([W / 2, 520, "JACKPOT!", (255, 220, 70), 0.0])
                    chars[i].feel("win", 2.0)
                elif v >= 1.5:
                    mix_.play(t, "coin", 0.6, gap=0.03)
                    fx.burst(b.position.x, BUCKET_TOP, col, n=16, speed=500, life=0.7)
                    chars[i].feel("win", 1.2)
                else:
                    mix_.play(t, "error", 0.35, gap=0.03)
                    chars[i].feel("dizzy", 1.5)
        if len(landed) == 8 and win_t is None:
            win_t = t + 0.6
            winner = max(landed, key=lambda i: (landed[i][0], -landed[i][1]))
        if win_t is not None and t >= win_t and not chars[winner].crown:
            chars[winner].crown = True
            chars[winner].feel("win", 99)
            mix_.play(t, "win", 0.9, pitch=1.0, gap=0.1)
            fx.confetti(170)
        for p in pegs:
            p["flash"] = max(0.0, p["flash"] - dt * 4)
        bucket_flash[:] = [max(0.0, f - dt * 2) for f in bucket_flash]
        fx.step(dt)
        for p in pops:
            p[4] += dt
        pops[:] = [p for p in pops if p[4] < 1.2]
        if win_t is not None and t > win_t + 4.4:
            if not sim:
                vid.add(cv)
            break
        if sim:
            continue

        # ---------------------------------------------------------- draw
        background(c, top_c, bot_c, t)
        _board(c, pegs, bucket_flash, bw, acc)
        for i, b in enumerate(bodies):
            if b is not None:
                chars[i].draw(c, b.position.x, b.position.y, R)
        # waiting line at the top
        waiting = [i for i in range(8) if bodies[i] is None]
        for k, i in enumerate(waiting[:6]):
            chars[i].draw(c, W / 2 + (k + 1) * 74 - 10, 430, 26, angle=0)
        fx.draw(c)
        for x, y, s_, col, age in pops:
            big = s_ == "JACKPOT!"
            text(c, s_, x, y - age * (40 if big else 80), 110 if big else 54, fill=col,
                 alpha=int(255 * clamp((1.2 - age) * 2, 0, 1)), scale=ease_back(age / 0.3))
        _scores(c, chars, landed, winner if (win_t is not None and t >= win_t) else None)
        level_badge(c, level)
        hook(c, t, hk, until=2.2, y=560)
        if win_t is not None and t >= win_t:
            k = t - win_t
            w = chars[winner]
            c.save()
            c.translate(W / 2, H * 0.47)
            c.scale(ease_back(k / 0.45), ease_back(k / 0.45))
            c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-330, -210, 660, 400), 50, 50),
                        skia.Paint(AntiAlias=True, Color=skia.Color(15, 10, 35, 215)))
            text(c, "WINNER!", 0, -140, 100, fill=(255, 225, 70))
            w.draw(c, 0, 10, 95, angle=0)
            text(c, f"{w.name.upper()}  x{landed[winner][0]:g}", 0, 150, 66)
            c.restore()
        if win_t is None:
            sc_, foc_ = 0.0, None
            for i_, b_ in enumerate(bodies):
                if b_ is not None and i_ not in landed:
                    v_ = (b_.position.y / BUCKET_TOP) ** 2 * abs(b_.position.x - W / 2) / (W / 2)
                    if v_ > sc_:
                        sc_, foc_ = v_, (b_.position.x, b_.position.y)
            hl.offer(sc_ + 0.05 * len(landed), cv, "JACKPOT?", focus=foc_, zoom=1.6)
        vid.add(cv)
    if sim:
        return {"t": t, "winner": chars[winner].name if winner is not None else None}
    dur = vid.n / FPS
    mix_.buf = mix_.buf[: int((dur + 0.2) * 44100)]
    mix_.write(out / "audio.wav")
    vid.finish(out / "audio.wav")
    thumb = hl.save(out / "thumb.jpg")
    if thumb:
        add_cover(out / "video.mp4", thumb)
    return {"game": "Plinko Party", "won": True, "level": level, "hook": hk,
            "winner": chars[winner].name if winner is not None else "nobody", "racers": 8, "seconds": round(dur, 1)}


def _board(c, pegs, bucket_flash, bw, acc):
    for p in pegs:
        s, f = p["s"], p["flash"]
        x, y = s.offset
        col = lighten(acc, 0.15 + 0.7 * f)
        if f > 0.05:
            c.drawCircle(x, y, 26 * f + 12, skia.Paint(AntiAlias=True, Color=rgb(col, int(120 * f)),
                                                       MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 8)))
        c.drawCircle(x, y + 3, 13, skia.Paint(AntiAlias=True, Color=skia.Color(0, 0, 0, 80)))
        c.drawCircle(x, y, 12 + 3 * f, skia.Paint(AntiAlias=True, Color=rgb(col)))
        c.drawCircle(x - 3, y - 4, 3.5, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 210)))
    for k, v in enumerate(VALUES):
        x = 30 + k * bw
        col = bucket_col(v)
        f = bucket_flash[k]
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x + 6, BUCKET_TOP + 70, bw - 12, FLOOR - BUCKET_TOP - 70), 14, 14),
                    skia.Paint(AntiAlias=True, Color=rgb(lighten(col, 0.4 * f), 120 + int(100 * f))))
        text(c, f"x{v:g}", x + bw / 2, FLOOR + 50, 40 + 10 * f, fill=lighten(col, 0.2), sw=6)
    for k in range(len(VALUES) + 1):
        x = 30 + k * bw
        c.drawLine(x, BUCKET_TOP, x, FLOOR, skia.Paint(AntiAlias=True, Color=rgb((235, 235, 250)), StrokeWidth=12,
                                                       StrokeCap=skia.Paint.kRound_Cap))
    c.drawLine(30, FLOOR, W - 30, FLOOR, skia.Paint(AntiAlias=True, Color=rgb((235, 235, 250)), StrokeWidth=16,
                                                    StrokeCap=skia.Paint.kRound_Cap))


def _scores(c, chars, landed, winner):
    y = 230
    for i, ch in enumerate(chars):
        x = W / 2 + (i - 3.5) * 124
        old = ch.expr
        ch.draw(c, x, y, 36, angle=0)
        ch.expr = old
        if i in landed:
            v = landed[i][0]
            pill(c, x, y + 62, f"x{v:g}", 28, bucket_col(v))
        else:
            pill(c, x, y + 62, "?", 28, (70, 60, 110))
