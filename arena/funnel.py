"""Funnel Rush: 8 characters and 180 tiny glossy balls pour from a bucket down a tall machine: a funnel, zig-zag
ramps, spinning paddle wheels, a peg forest and a final funnel. Everything collides for real (pymunk), the camera
follows the leader down. First character through the finish gate wins; the rest get their places."""
import math
from pathlib import Path

import pymunk
import skia

from .engine import H, W, background, clamp, hook, level_badge, rgb, text
from .kit2d import Game

R, BR, FIN = 30, 9, 5600
CHAR, BALL, WALL = 1, 2, 3


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    g = Game(seed, out, level, sim, 60, "fruits", 8)
    rng, c, dt = g.rng, g.c, g.dt
    space = pymunk.Space()
    space.gravity = (0, 900)
    space.iterations = 15
    sb = space.static_body
    walls, spinners = [], []

    def seg(a, b, w=9, col=(230, 230, 245)):
        s = pymunk.Segment(sb, a, b, w)
        s.elasticity, s.friction, s.collision_type = 0.35, 0.4, WALL
        space.add(s)
        walls.append((a, b, w, col))

    seg((40, -400), (40, FIN + 400), 14); seg((W - 40, -400), (W - 40, FIN + 400), 14)
    seg((40, 560), (W / 2 - 95, 820), 12, (255, 200, 90)); seg((W - 40, 560), (W / 2 + 95, 820), 12, (255, 200, 90))  # funnel 1
    y = 1050
    for k in range(6):                                      # zig-zag ramps
        if k % 2 == 0:
            seg((40, y), (W - 230, y + 190), 11, (110, 210, 255))
        else:
            seg((W - 40, y), (230, y + 190), 11, (255, 130, 170))
        y += 330
    for k, (x, yy) in enumerate([(W * 0.33, 3200), (W * 0.67, 3200), (W * 0.5, 3600)]):   # paddle wheels
        wb = pymunk.Body(body_type=pymunk.Body.KINEMATIC)
        wb.position = (x, yy)
        wb.angular_velocity = (1 if k % 2 else -1) * 2.2
        arms = []
        for j in range(4):
            a = j * math.pi / 2
            s = pymunk.Segment(wb, (0, 0), (math.cos(a) * 165, math.sin(a) * 165), 12)
            s.elasticity, s.friction, s.collision_type = 0.5, 0.3, WALL
            arms.append(s)
        space.add(wb, *arms)
        spinners.append(wb)
    for row in range(9):                                    # peg forest
        yy = 4000 + row * 110
        for k in range(8):
            x = 110 + k * 125 + (62 if row % 2 else 0)
            if x > W - 80:
                continue
            s = pymunk.Circle(sb, 15, (x, yy))
            s.elasticity, s.friction, s.collision_type = 0.6, 0.2, WALL
            space.add(s)
            walls.append(((x, yy), None, 15, (255, 225, 90)))
    seg((40, 5050), (W / 2 - 80, 5380), 12, (255, 200, 90)); seg((W - 40, 5050), (W / 2 + 80, 5380), 12, (255, 200, 90))  # final funnel
    seg((W / 2 - 80, 5380), (W / 2 - 80, FIN + 60), 10); seg((W / 2 + 80, 5380), (W / 2 + 80, FIN + 60), 10)
    gate = pymunk.Segment(sb, (40, 520), (W - 40, 520), 10)       # bucket floor, opens at GO
    gate.elasticity = 0.2
    space.add(gate)
    catch = pymunk.Segment(sb, (40, FIN + 700), (W - 40, FIN + 700), 20)
    space.add(catch)
    bodies = []
    for i, ch in enumerate(g.chars):
        b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
        b.position = (150 + (i % 4) * 250 + rng.uniform(-30, 30), 300 + (i // 4) * 80)
        s = pymunk.Circle(b, R)
        s.elasticity, s.friction, s.collision_type = 0.4, 0.3, CHAR
        space.add(b, s)
        bodies.append({"ch": ch, "b": b, "fin": None, "still": 0.0})
    pal = [(255, 90, 120), (255, 180, 60), (255, 230, 80), (110, 220, 120), (90, 180, 255), (190, 120, 255)]
    balls = []
    for i in range(180):
        b = pymunk.Body(0.25, pymunk.moment_for_circle(0.25, 0, BR))
        b.position = (70 + rng.random() * (W - 140), 80 + rng.random() * 400)
        s = pymunk.Circle(b, BR)
        s.elasticity, s.friction, s.collision_type = 0.5, 0.2, BALL
        space.add(b, s)
        balls.append((b, pal[i % len(pal)]))
    state = {"t": 0.0}

    def on_hit(arb, sp_, data):
        t = state["t"]
        if arb.total_impulse.length > 120 and t - state.get("last", -1) > 0.07:
            state["last"] = t
            g.mix.play(t, "bump" if arb.total_impulse.length < 400 else "plate", clamp(arb.total_impulse.length / 900, 0.15, 0.7), gap=0.0)
        for s in arb.shapes:
            if s.collision_type == CHAR:
                next(x for x in bodies if x["b"] is s.body)["ch"].hit(0.5)

    def on_tick(arb, sp_, data):
        t = state["t"]
        if t - state.get("lt", -1) > 0.045 and arb.total_impulse.length > 25:
            state["lt"] = t
            g.mix.play(t, "tick", 0.12, gap=0.0)

    space.on_collision(CHAR, WALL, post_solve=on_hit)
    space.on_collision(CHAR, CHAR, post_solve=on_hit)
    space.on_collision(BALL, WALL, post_solve=on_tick)
    hk = rng.choice(["Pick a fruit! First one down wins", "Which fruit reaches the bottom first?", "180 balls, 8 racers..."])
    go, cam, place = 2.4, 0.0, 0
    for fi in range(int(g.total * 60)):
        t = fi * dt
        state["t"] = t
        g.countdown(t, go)
        if abs(t - go) < dt / 2:
            space.remove(gate)
            g.mix.play(t, "pep", 0.8, gap=0.0)
        for _ in range(3):
            space.step(dt / 3)
        for x in bodies:
            b = x["b"]
            if x["fin"] is None and b.position.y > FIN:
                place += 1
                x["fin"] = place
                g.mix.play(t, "coin" if place > 1 else "power", 0.8, gap=0.0)
                g.pop(W / 2, FIN - 120 - cam + cam, f"#{place} {x['ch'].name}", (255, 225, 90) if place == 1 else (255, 255, 255))
                if place == 1:
                    g.winner_first = x["ch"]
                    x["ch"].crown = True
                    g.fx.confetti(160)
            # stuck on a ledge or a peg for 1.5 s: the machine shakes it loose
            x["still"] = x["still"] + dt if t > go and x["fin"] is None and b.velocity.length < 25 else 0
            if x["still"] > 1.5:
                b.velocity = (rng.choice([-1, 1]) * 250, -150)
                x["still"] = 0
            x["ch"].update(dt, *b.velocity)
        for b, _ in balls:                                   # stuck tiny balls are nudged too (keeps it flowing)
            if b.velocity.length < 4 and t > go + 2 and rng.random() < 0.01:
                b.velocity = (rng.uniform(-120, 120), -60)
        if g.end_t is None and (place >= 6 or t > g.total - 6):
            g.finish_round(t + 0.0, g.__dict__.get("winner_first") or min(bodies, key=lambda x: -x["b"].position.y)["ch"])
        racing = [x for x in bodies if x["fin"] is None]
        lead = max(racing, key=lambda x: x["b"].position.y) if racing else max(bodies, key=lambda x: x["b"].position.y)
        target = clamp(lead["b"].position.y - H * 0.45, 0, FIN + 350 - H) if t > go else 0
        if g.end_t is not None:
            target = FIN + 350 - H
        cam += (target - cam) * 0.07
        g.step(dt)
        if g.end_t is not None and t > g.end_t + 4.4:
            g.frame()
            break
        if sim:
            continue
        # ------------------------------------------------------------ draw
        background(c, (30, 60, 90), (8, 16, 36), t)
        c.save()
        c.translate(0, -cam)
        for a, b, w, col in walls:
            if b is None:
                if cam - 50 < a[1] < cam + H + 50:
                    c.drawCircle(*a, w, skia.Paint(AntiAlias=True, Color=rgb(col)))
            elif max(a[1], b[1]) > cam - 50 and min(a[1], b[1]) < cam + H + 50:
                c.drawLine(*a, *b, skia.Paint(AntiAlias=True, Color=rgb(col), StrokeWidth=w * 2, StrokeCap=skia.Paint.kRound_Cap))
        for wb in spinners:
            if cam - 300 < wb.position.y < cam + H + 300:
                for j in range(4):
                    a = wb.angle + j * math.pi / 2
                    c.drawLine(*wb.position, wb.position.x + math.cos(a) * 165, wb.position.y + math.sin(a) * 165,
                               skia.Paint(AntiAlias=True, Color=rgb((255, 120, 90)), StrokeWidth=24, StrokeCap=skia.Paint.kRound_Cap))
                c.drawCircle(*wb.position, 26, skia.Paint(AntiAlias=True, Color=rgb((255, 230, 120))))
        if t < go:
            c.drawLine(40, 520, W - 40, 520, skia.Paint(AntiAlias=True, Color=rgb((255, 90, 90)), StrokeWidth=20))
        check = skia.Paint(AntiAlias=True)
        for k in range(8):
            check.setColor(skia.Color(255, 255, 255) if k % 2 else skia.Color(20, 20, 20))
            c.drawRect(skia.Rect.MakeXYWH(W / 2 - 80 + k * 20, FIN - 6, 20, 12), check)
        for b, col in balls:
            if cam - 20 < b.position.y < cam + H + 20:
                c.drawCircle(*b.position, BR, skia.Paint(AntiAlias=True, Color=rgb(col)))
                c.drawCircle(b.position.x - 3, b.position.y - 3, BR * 0.35, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 170)))
        for x in bodies:
            if cam - 60 < x["b"].position.y < cam + H + 60:
                x["ch"].draw(c, *x["b"].position, R * 1.15)
        g.fx.draw(c)
        g.draw_pops(c)
        c.restore()
        order = sorted(bodies, key=lambda x: (x["fin"] or 99, -x["b"].position.y))
        g.chars = [x["ch"] for x in order]
        g.standings(c, "FUNNEL RUSH", right=lambda ch: next(f"#{x['fin']}" if x["fin"] else f"{int(100 * clamp(x['b'].position.y / FIN, 0, 1))}%" for x in bodies if x["ch"] is ch))
        level_badge(c, level, y=H - 120)
        hook(c, t, hk, until=2.0, y=640)
        g.go_text(c, t, go)
        g.winner_card(c, t)
        if g.end_t is None and t > go + 3:
            ys = sorted((x["b"].position.y for x in racing), reverse=True)
            close = 1 / (abs(ys[0] - ys[1]) + 40) * 200 if len(ys) > 1 else 0
            g.hl.offer(close + lead["b"].position.y / FIN * 3, g.cv, "WHO WINS?", focus=(W / 2, H * 0.5), zoom=1.1)
        g.frame()
    return g.write({"game": "Funnel Rush", "hook": hk, "t": round(t, 1), "places": [x["ch"].name for x in sorted(bodies, key=lambda x: x["fin"] or 99)]})
