"""Character Race: 8 characters roll down a tall physics course (zig-zag ramps, peg fields, spinning bars, bouncy
bumpers, funnels). Real rigid-body physics (pymunk), smooth leader camera, live leaderboard, photo finish."""
import math
import random
from pathlib import Path

import pymunk
import skia

from .characters import roster
from .engine import (Highlight, add_cover, FPS, H, W, Canvas, Mixer, Particles, Video, background, clamp, darken, ease_back, hook,
                     level_badge, lighten, pill, rgb, text)

PALS = [((80, 60, 150), (30, 22, 70), (255, 170, 60)), ((30, 110, 150), (12, 40, 70), (255, 120, 120)),
        ((150, 60, 110), (60, 20, 50), (120, 220, 255)), ((40, 120, 90), (14, 50, 40), (255, 210, 80))]
R = 52  # character radius
STATIC, CHAR, PEG, BUMP, SPIN = 1, 2, 3, 4, 5
GATE_Y = 760


def build_course(space, rng, top):
    """Returns (drawables, finish_y). Every section is built so a ball can always get through."""
    draw = []
    y = top

    def seg(a, b, kind="ramp", thick=11, body=None, ctype=STATIC):
        s = pymunk.Segment(body or space.static_body, a, b, thick)
        s.elasticity, s.friction, s.collision_type = 0.35, 0.5, ctype
        space.add(s)
        draw.append({"k": kind, "s": s, "body": body})
        return s

    sections = ["zigzag", "pegs", "spinners", "zigzag", "bumpers", "funnel", "pegs", "spinners", "zigzag"]
    rng.shuffle(sections)
    sections = ["zigzag"] + [s for s in sections if s][:4] + ["funnel"]
    for sec in sections:
        if sec == "zigzag":
            n = rng.choice([3, 4])
            gap = 210
            for i in range(n):
                if i % 2 == 0:
                    seg((40, y), (W - gap, y + 230))
                else:
                    seg((W - 40, y), (gap, y + 230))
                y += 330
            y += 140
        elif sec == "pegs":
            rows = 5
            for r_ in range(rows):
                off = 0 if r_ % 2 == 0 else 85
                for x in range(120 + off, W - 80, 170):
                    p = pymunk.Circle(space.static_body, 15, (x, y))
                    p.elasticity, p.friction, p.collision_type = 0.6, 0.3, PEG
                    space.add(p)
                    draw.append({"k": "peg", "s": p, "flash": 0.0})
                y += 150
            y += 140
        elif sec == "spinners":
            for i in range(3):
                b = pymunk.Body(body_type=pymunk.Body.KINEMATIC)
                cx = [W * 0.3, W * 0.7, W * 0.5][i]
                b.position = (cx, y + 120)
                b.angular_velocity = rng.choice([-1, 1]) * rng.uniform(1.6, 2.6)
                space.add(b)
                seg((-170, 0), (170, 0), kind="spin", thick=13, body=b, ctype=SPIN)
                y += 260
            y += 150
        elif sec == "bumpers":
            for r_ in range(3):
                xs = [W * 0.25, W * 0.75] if r_ % 2 == 0 else [W * 0.5]
                for x in xs:
                    bm = pymunk.Circle(space.static_body, 58, (x, y + 70))
                    bm.elasticity, bm.friction, bm.collision_type = 1.25, 0.2, BUMP
                    space.add(bm)
                    draw.append({"k": "bump", "s": bm, "flash": 0.0})
                y += 230
            y += 140
        elif sec == "funnel":
            seg((40, y), (W / 2 - 85, y + 300))
            seg((W - 40, y), (W / 2 + 85, y + 300))
            y += 460
    finish = y + 80
    floor = y + 520
    seg((40, floor), (W - 40, floor), kind="floor", thick=14)
    for x in (30, W - 30):  # side walls (not drawn)
        s = pymunk.Segment(space.static_body, (x, -2000), (x, floor + 200), 20)
        s.elasticity, s.friction, s.collision_type = 0.4, 0.2, STATIC
        space.add(s)
    return draw, finish, floor


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    rng = random.Random(seed)
    top_c, bot_c, acc = PALS[seed % len(PALS)]
    chars = roster(seed, 8)
    space = pymunk.Space()
    space.gravity = (0, 2100)
    gate = pymunk.Segment(space.static_body, (60, GATE_Y), (W - 60, GATE_Y), 10)
    gate.friction = 0.6
    space.add(gate)
    draw, finish_y, floor_y = build_course(space, rng, GATE_Y + 240)
    bodies = []
    order = list(range(8))
    rng.shuffle(order)
    for i, ch in enumerate(chars):
        b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
        b.position = (130 + order[i] * 118, GATE_Y - R - 12)
        s = pymunk.Circle(b, R)
        s.elasticity, s.friction, s.collision_type = 0.45, 0.7, CHAR
        s.ch = i
        space.add(b, s)
        bodies.append(b)

    total = 62.0
    mix_ = Mixer(total + 6, seed)
    vid = None if sim else Video(out / "video.mp4")
    hl = Highlight()
    cv = Canvas()
    c = cv.c
    fx = Particles(seed)
    state = {"t": 0.0}
    last_hit = {}

    def on_hit(arb, sp, data):
        imp = arb.total_impulse.length
        if imp < 60:  # softer touches also make a sound
            return
        t = state["t"]
        a, b = arb.shapes
        chs = [s for s in (a, b) if s.collision_type == CHAR]
        other = b if a.collision_type == CHAR else a
        for s in chs:
            if t - last_hit.get(s.ch, -1) > 0.08:
                last_hit[s.ch] = t
                chars[s.ch].hit(imp / 900)
        g = clamp(imp / 1500, 0.08, 0.6)
        if other.collision_type == BUMP:
            mix_.play(t, "pluck", g + 0.25, pitch=rng.uniform(1.2, 1.5), gap=0.03)
            for d in draw:
                if d.get("s") is other:
                    d["flash"] = 1.0
            fx.burst(*arb.contact_point_set.points[0].point_a, acc, n=8, speed=380, life=0.5, gravity=500)
        elif other.collision_type == PEG:
            mix_.play(t, "glass", g * 0.6, pitch=0.8 + (other.offset.x / W) * 0.8, gap=0.025)
            for d in draw:
                if d.get("s") is other:
                    d["flash"] = 1.0
        elif other.collision_type == CHAR:
            mix_.play(t, "punch", g * 0.7, gap=0.06)
        else:
            mix_.play(t, "bump", g, gap=0.05)

    touching = set()

    def on_touch(arb, sp, data):
        for s_ in arb.shapes:
            if s_.collision_type == CHAR:
                touching.add(s_.ch)

    space.on_collision(CHAR, None, post_solve=on_hit, pre_solve=on_touch)

    cam = 0.0
    finished, fin_t = [], {}
    stuck = [0.0] * 8
    winner_t = None
    go_t = 3.6
    ticks = {int((go_t - k * 0.5) * FPS): k for k in (3, 2, 1)}
    hk = rng.choice(["Pick your racer NOW!", "Who wins this race?", "Comment your winner!", "Only 1 can win..."])
    steps = 4
    dt = 1 / FPS
    frames = int(total * FPS)
    for fi in range(frames):
        t = fi * dt
        state["t"] = t
        # countdown + gate
        if fi in ticks:
            mix_.play(t, "tick", 0.35, pitch=1.0 + (3 - ticks[fi]) * 0.15, gap=0.2)
            mix_.play(t, f"vo_{ticks[fi]}.ogg", 1.0, pitch=1.0, gap=0.0)  # human voice: "Three! Two! One!"
        if gate is not None and t >= go_t:
            space.remove(gate)
            gate = None
            mix_.play(t, "power", 0.45, gap=0.5)
            mix_.play(t, "vo_go.ogg", 1.0, pitch=1.0, gap=0.0)  # "Go!"
            for ch in chars:
                ch.feel("angry", 1.2)
        touching.clear()
        for _ in range(steps):
            space.step(dt / steps)
        sp_on = sum(bodies[i].velocity.length for i in touching if i not in fin_t)
        sp_air = sum(b.velocity.length for i, b in enumerate(bodies) if i not in touching and i not in fin_t)
        mix_.motion(t, roll=sp_on / 2600, slide=sp_air / 5200)
        for i, b in enumerate(bodies):
            v = b.velocity
            if v.length > 1700:
                b.velocity = v * (1700 / v.length)
            if gate is None and i not in fin_t:
                stuck[i] = stuck[i] + dt if v.length < 25 else 0.0
                if stuck[i] > 1.2:  # never let anyone get stuck forever
                    b.apply_impulse_at_local_point((rng.uniform(-350, 350), -300))
                    stuck[i] = 0.0
            if i not in fin_t and b.position.y > finish_y:
                fin_t[i] = t
                finished.append(i)
                place = len(finished)
                if place == 1:
                    winner_t = t
                    chars[i].feel("win")
                    chars[i].crown = True
                    mix_.play(t, "win", 0.9, pitch=1.0, gap=0.1)
                    fx.confetti(170)
                    fx.burst(b.position.x, b.position.y, (255, 220, 80), n=40, speed=900, kind="star")
                else:
                    mix_.play(t, "chip", 0.5, gap=0.05)
            chars[i].update(dt, v.x, v.y)
            if i not in fin_t and gate is None and v.length > 900:
                chars[i].feel("scared", 0.4)
        for d in draw:
            if "flash" in d:
                d["flash"] = max(0.0, d["flash"] - dt * 3)
        fx.step(dt)
        # camera: smooth follow of the leader (slightly ahead), clamped to the course
        ys = sorted((b.position.y for b in bodies), reverse=True)
        lead = (ys[0] * 0.5 + ys[1] * 0.3 + ys[2] * 0.2) if winner_t is None else bodies[finished[0]].position.y
        target = clamp(lead - H * 0.45, 0, floor_y + 120 - H)  # keep the leading pack in view, not just #1
        cam += (target - cam) * min(1.0, dt * 3.2)

        if sim:
            if winner_t is not None and t - winner_t > 4.6:
                break
            continue
        # ---------------------------------------------------------- draw
        background(c, top_c, bot_c, t)
        c.save()
        c.translate(0, -cam)
        _draw_course(c, draw, cam, t, acc, finish_y, gate)
        ranks = sorted(range(8), key=lambda i: (i not in fin_t, fin_t.get(i, 0), -bodies[i].position.y))
        for i in sorted(range(8), key=lambda i: bodies[i].position.y):
            p = bodies[i].position
            if cam - 100 < p.y < cam + H + 100:
                chars[i].draw(c, p.x, p.y, R)
                if ranks.index(i) < 3 or i in fin_t:
                    pill(c, p.x, p.y - R - 34, chars[i].name, 24, darken(chars[i].color, 0.25))
        fx.draw(c)
        c.restore()
        _leaderboard(c, chars, ranks, fin_t, t)
        level_badge(c, level)
        hook(c, t, hk, until=2.0, y=420)
        if go_t - 1.5 <= t < go_t + 0.5:
            n = max(1, math.ceil((go_t - t) / 0.5)) if t < go_t else 0
            k = (((go_t - t) % 0.5) * 2) if t < go_t else 1 - (t - go_t) * 2
            s_ = "GO!" if n == 0 else str(n)
            text(c, s_, W / 2, H * 0.5, 220, fill=(255, 230, 80) if n else (120, 255, 140), scale=ease_back(1 - k + 0.2),
                 alpha=int(255 * clamp(1.2 - (t - go_t) * 2, 0, 1)) if n == 0 else 255)
        if winner_t is not None:
            k = t - winner_t
            w = chars[finished[0]]
            c.save()
            c.translate(W / 2, H * 0.36)
            sc = ease_back(k / 0.45)
            c.scale(sc, sc)
            text(c, "WINNER!", 0, -150, 130, fill=(255, 225, 70))
            w.draw(c, 0, 40, 110)
            text(c, w.name.upper(), 0, 210, 90, fill=(255, 255, 255))
            c.restore()
            if k > 2.4:
                text(c, "Did you guess right?", W / 2, H * 0.72, 68, fill=(255, 255, 255),
                     alpha=int(255 * clamp((k - 2.4) * 3, 0, 1)))
            if k > 4.6:
                break
        if winner_t is None and gate is None:
            ys_ = sorted((b.position.y for b in bodies), reverse=True)
            lead_b = max(bodies, key=lambda b_: b_.position.y)
            hl.offer((ys_[0] / finish_y) ** 3 * 300 / (ys_[0] - ys_[1] + 40), cv, "PHOTO FINISH?",
                     focus=(lead_b.position.x, lead_b.position.y - cam - 60), zoom=1.7)
        vid.add(cv)
    if sim:
        return {"winner_t": winner_t, "finish_y": finish_y, "t": t}
    dur = vid.n / FPS
    mix_.buf = mix_.buf[: int((dur + 0.2) * 44100)]
    mix_.write(out / "audio.wav")
    vid.finish(out / "audio.wav")
    thumb = hl.save(out / "thumb.jpg")
    if thumb:
        add_cover(out / "video.mp4", thumb)
    win = chars[finished[0]].name if finished else "nobody"
    return {"game": "Character Race", "won": True, "level": level, "hook": hk, "winner": win, "racers": 8,
            "seconds": round(dur, 1)}


def _draw_course(c, draw, cam, t, acc, finish_y, gate):
    wood, wood_d = (255, 200, 120), (190, 120, 60)
    for d in draw:
        s = d["s"]
        if d["k"] in ("ramp", "floor", "spin"):
            b = d["body"]
            if b is not None:
                a = b.local_to_world(s.a)
                e = b.local_to_world(s.b)
            else:
                a, e = s.a, s.b
            if max(a.y, e.y) < cam - 60 or min(a.y, e.y) > cam + H + 60:
                continue
            th = s.radius * 2 + 10
            col = acc if d["k"] == "spin" else wood
            c.drawLine(a.x, a.y + 6, e.x, e.y + 6, skia.Paint(AntiAlias=True, Color=skia.Color(0, 0, 0, 70),
                                                             StrokeWidth=th, StrokeCap=skia.Paint.kRound_Cap))
            c.drawLine(a.x, a.y, e.x, e.y, skia.Paint(AntiAlias=True, Color=rgb(darken(col, 0.35)), StrokeWidth=th + 8,
                                                      StrokeCap=skia.Paint.kRound_Cap))
            c.drawLine(a.x, a.y, e.x, e.y, skia.Paint(AntiAlias=True, Color=rgb(col), StrokeWidth=th,
                                                      StrokeCap=skia.Paint.kRound_Cap))
            c.drawLine(a.x, a.y - th * 0.22, e.x, e.y - th * 0.22,
                       skia.Paint(AntiAlias=True, Color=rgb(lighten(col, 0.5)), StrokeWidth=th * 0.22,
                                  StrokeCap=skia.Paint.kRound_Cap))
            if d["k"] == "spin":
                ctr = b.position
                c.drawCircle(ctr.x, ctr.y, 20, skia.Paint(AntiAlias=True, Color=rgb(darken(acc, 0.45))))
                c.drawCircle(ctr.x, ctr.y, 10, skia.Paint(AntiAlias=True, Color=rgb((255, 255, 255))))
        elif d["k"] == "peg":
            p = s.offset
            if not cam - 40 < p.y < cam + H + 40:
                continue
            f = d["flash"]
            col = lighten(acc, 0.2 + 0.6 * f)
            c.drawCircle(p.x, p.y + 4, s.radius + 2, skia.Paint(AntiAlias=True, Color=skia.Color(0, 0, 0, 70)))
            c.drawCircle(p.x, p.y, s.radius + 3 + 6 * f, skia.Paint(AntiAlias=True, Color=rgb(darken(col, 0.4))))
            c.drawCircle(p.x, p.y, s.radius + 6 * f, skia.Paint(AntiAlias=True, Color=rgb(col)))
            c.drawCircle(p.x - 4, p.y - 5, 4, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 200)))
        elif d["k"] == "bump":
            p = s.offset
            if not cam - 90 < p.y < cam + H + 90:
                continue
            f = d["flash"]
            rr = s.radius * (1 + 0.12 * f)
            glow = skia.Paint(AntiAlias=True, Color=rgb((255, 120, 200), int(90 + 140 * f)),
                              MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 22))
            c.drawCircle(p.x, p.y, rr + 10, glow)
            c.drawCircle(p.x, p.y, rr, skia.Paint(AntiAlias=True, Shader=skia.GradientShader.MakeRadial(
                skia.Point(p.x - rr * 0.3, p.y - rr * 0.3), rr * 1.4, [rgb((255, 190, 230)), rgb((240, 60, 150))])))
            c.drawCircle(p.x, p.y, rr * 0.55, skia.Paint(AntiAlias=True, Color=rgb((255, 240, 250))))
            c.drawCircle(p.x, p.y, rr, skia.Paint(AntiAlias=True, Color=rgb((120, 20, 70)), Style=skia.Paint.kStroke_Style,
                                                  StrokeWidth=6))
    # gate
    if gate is not None:
        c.drawLine(60, GATE_Y, W - 60, GATE_Y, skia.Paint(AntiAlias=True, Color=rgb((240, 80, 80)), StrokeWidth=22,
                                                    StrokeCap=skia.Paint.kRound_Cap))
    # finish line (checkered)
    if cam - 60 < finish_y < cam + H + 60:
        sq = 30
        for i, x in enumerate(range(40, W - 40, sq)):
            for j in range(2):
                col = (255, 255, 255) if (i + j) % 2 else (25, 25, 35)
                c.drawRect(skia.Rect.MakeXYWH(x, finish_y - sq + j * sq, sq, sq), skia.Paint(Color=rgb(col)))
        text(c, "FINISH", W / 2, finish_y - 90, 70, fill=(255, 255, 255))


def _leaderboard(c, chars, ranks, fin_t, t):
    x, y = W - 250, 200
    rrect_ = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x - 20, y - 40, 250, 5 * 62 + 30), 26, 26)
    c.drawRRect(rrect_, skia.Paint(AntiAlias=True, Color=skia.Color(10, 8, 30, 150)))
    for k, i in enumerate(ranks[:5]):
        yy = y + k * 62
        ch = chars[i]
        text(c, f"{k + 1}", x + 8, yy, 40, fill=(255, 220, 80) if k == 0 else (255, 255, 255), sw=5)
        old = ch.expr
        ch.draw(c, x + 75, yy, 24, angle=0)
        text(c, ch.name, x + 112, yy, 34, align="left", sw=5,
             fill=(150, 255, 160) if i in fin_t else (255, 255, 255))
        ch.expr = old
