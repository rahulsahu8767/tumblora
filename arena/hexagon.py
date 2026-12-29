"""Hexagon Survival: 8 characters bounce inside a spinning hexagon with real gravity. Every wall bounce rings the next
note of a melody. Wall pieces crack and shatter one by one (faster and faster); whoever falls out through a hole is
out. Last one inside wins."""
import math
from pathlib import Path

import pymunk
import skia

from .engine import H, W, background, camera_shake, clamp, hook, level_badge, rgb
from .kit2d import Game

CX, CY, RAD, R, PER = W / 2, H * 0.54, 430, 34, 5      # 6 sides x 5 pieces
CHAR, WALL = 1, 2
NOTES = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 1.682, 1.498, 1.26, 1.122]


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    g = Game(seed, out, level, sim, 56, "animals", 8)
    rng, c, dt = g.rng, g.c, g.dt
    space = pymunk.Space()
    space.gravity = (0, 1100)
    hexb = pymunk.Body(body_type=pymunk.Body.KINEMATIC)
    hexb.position = (CX, CY)
    hexb.angular_velocity = rng.choice([-1, 1]) * 0.55
    space.add(hexb)
    corners = [(math.cos(k / 6 * math.tau) * RAD, math.sin(k / 6 * math.tau) * RAD) for k in range(6)]
    pieces = []
    for k in range(6):
        a, b = corners[k], corners[(k + 1) % 6]
        for j in range(PER):
            p0 = (a[0] + (b[0] - a[0]) * j / PER, a[1] + (b[1] - a[1]) * j / PER)
            p1 = (a[0] + (b[0] - a[0]) * (j + 1) / PER, a[1] + (b[1] - a[1]) * (j + 1) / PER)
            s = pymunk.Segment(hexb, p0, p1, 7)
            s.elasticity, s.friction, s.collision_type = 1.0, 0.0, WALL
            s.piece = len(pieces)
            space.add(s)
            pieces.append({"s": s, "p0": p0, "p1": p1, "alive": True, "crack": 0.0, "flash": 0.0,
                           "col": [(255, 90, 120), (255, 170, 60), (255, 225, 70), (110, 220, 120), (80, 180, 255), (180, 120, 255)][k]})
    balls = []
    for i, ch in enumerate(g.chars):
        b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
        b.position = (CX - 180 + (i % 4) * 120, CY - 120 + (i // 4) * 120)
        b.velocity = (rng.uniform(-300, 300), rng.uniform(-400, -100))
        s = pymunk.Circle(b, R)
        s.elasticity, s.friction, s.collision_type = 0.98, 0.0, CHAR
        s.ball = i
        balls.append({"ch": ch, "b": b, "s": s, "out": False})
    state = {"t": 0.0, "note": 0}

    def on_wall(arb, sp_, data):
        sh = arb.shapes[1] if arb.shapes[0].collision_type == CHAR else arb.shapes[0]
        bl = arb.shapes[0] if sh is arb.shapes[1] else arb.shapes[1]
        p = pieces[sh.piece]
        p["flash"] = 1.0
        if state["t"] - state.get("last", -1) > 0.06:
            state["last"] = state["t"]
            g.mix.play(state["t"], "glass", 0.4, pitch=NOTES[state["note"] % len(NOTES)] * 0.8, gap=0.0)
            state["note"] += 1
        bb = balls[bl.ball]["b"]
        if bb.velocity.length < 850:                       # keep the energy up
            bb.velocity = bb.velocity * (850 / max(1, bb.velocity.length))
        balls[bl.ball]["ch"].hit(0.6)

    def on_ball(arb, sp_, data):
        if state["t"] - state.get("lastb", -1) > 0.08:
            state["lastb"] = state["t"]
            g.mix.play(state["t"], "bump", 0.45, gap=0.0)
        for s in arb.shapes:
            balls[s.ball]["ch"].hit(0.5)

    space.on_collision(CHAR, WALL, post_solve=on_wall)
    space.on_collision(CHAR, CHAR, post_solve=on_ball)
    hk = rng.choice(["Last one inside wins!", "Pick one before the walls break!", "Who stays in the hexagon?"])
    go, next_break = 2.6, 6.0
    for fi in range(int(g.total * 60)):
        t = fi * dt
        state["t"] = t
        g.countdown(t, go)
        if abs(t - go) < dt / 2:
            for bl in balls:
                space.add(bl["b"], bl["s"])
        if t >= go and g.end_t is None:
            if t > next_break:                             # crack a piece, it shatters a moment later
                alive_p = [p for p in pieces if p["alive"] and p["crack"] == 0]
                if alive_p:
                    rng.choice(alive_p)["crack"] = 0.001
                next_break = t + max(1.2, 4.3 - (t - go) * 0.07)
            for p in pieces:
                if p["alive"] and p["crack"] > 0:
                    p["crack"] += dt
                    if p["crack"] > 0.9:
                        p["alive"] = False
                        space.remove(p["s"])
                        mx = sum(pt[0] for pt in (p["p0"], p["p1"])) / 2
                        my = sum(pt[1] for pt in (p["p0"], p["p1"])) / 2
                        ang = hexb.angle
                        wx = CX + mx * math.cos(ang) - my * math.sin(ang)
                        wy = CY + mx * math.sin(ang) + my * math.cos(ang)
                        g.fx.burst(wx, wy, p["col"], n=22, speed=500, life=0.8, gravity=900)
                        g.mix.play(t, "glassbreak", 0.6, gap=0.05)
                        g.shake = max(g.shake, 0.3)
            for _ in range(5):
                space.step(dt / 5)
            for bl in balls:
                if not bl["out"] and (bl["b"].position - (CX, CY)).length > RAD + 90:
                    bl["out"] = True
                    g.eliminate(bl["ch"], t, "IS OUT!", clamp(bl["b"].position.x, 150, W - 150), clamp(bl["b"].position.y, 300, H - 200))
            left = [bl for bl in balls if not bl["out"]]
            if len(left) == 1:
                g.finish_round(t, left[0]["ch"])
            elif t > g.total - 6 and left:
                g.finish_round(t, min(left, key=lambda bl: (bl["b"].position - (CX, CY)).length)["ch"])
        elif g.end_t is not None:
            for bl in balls:
                if not bl["out"]:
                    bl["b"].velocity = bl["b"].velocity * 0.9
            for _ in range(2):
                space.step(dt / 2)
        else:
            hexb.angle += hexb.angular_velocity * dt * 0.5
        for bl in balls:
            bl["ch"].update(dt, *bl["b"].velocity)
        for p in pieces:
            p["flash"] = max(0.0, p["flash"] - dt * 4)
        g.step(dt)
        if g.end_t is not None and t > g.end_t + 4.4:
            g.frame()
            break
        if sim:
            continue
        # ------------------------------------------------------------ draw
        background(c, (20, 30, 70), (6, 10, 30), t)
        c.save()
        camera_shake(c, g.shake * 0.6, t)
        ang = hexb.angle
        ca, sa = math.cos(ang), math.sin(ang)
        tw = lambda q: (CX + q[0] * ca - q[1] * sa, CY + q[0] * sa + q[1] * ca)  # noqa: E731
        for p in pieces:
            if not p["alive"]:
                continue
            a, b = tw(p["p0"]), tw(p["p1"])
            f = p["flash"]
            col = tuple(min(255, int(v + (255 - v) * 0.6 * f)) for v in p["col"])
            if p["crack"] > 0:                                 # cracking: blinks red
                col = (255, 60, 60) if int(p["crack"] * 12) % 2 else (255, 255, 255)
            c.drawLine(*a, *b, skia.Paint(AntiAlias=True, Color=rgb(p["col"], 70), StrokeWidth=34, StrokeCap=skia.Paint.kRound_Cap))
            c.drawLine(*a, *b, skia.Paint(AntiAlias=True, Color=rgb(col), StrokeWidth=16, StrokeCap=skia.Paint.kRound_Cap))
        for bl in balls:
            if bl["out"] and (bl["b"].position.y > H + 100):
                continue
            x, y = bl["b"].position if t >= go else (bl["b"].position.x, bl["b"].position.y + math.sin(t * 3 + bl["s"].ball) * 6)
            bl["ch"].draw(c, x, y, R * 1.1, alpha=150 if bl["out"] else 255)
        g.fx.draw(c)
        g.draw_pops(c)
        c.restore()
        alive = sum(1 for bl in balls if not bl["out"])
        g.standings(c, "HEXAGON SURVIVAL")
        level_badge(c, level, y=H - 120)
        hook(c, t, hk, until=2.0, y=430)
        g.go_text(c, t, go)
        g.winner_card(c, t)
        if g.end_t is None and t > go + 2:
            holes = sum(1 for p in pieces if not p["alive"])
            g.hl.offer(holes * 0.3 + (8 - alive) * 0.6 + (3 if alive == 2 else 0), g.cv, "FINAL 2!" if alive == 2 else "WHO SURVIVES?",
                       focus=(CX, CY), zoom=1.15)
        g.frame()
    return g.write({"game": "Hexagon Survival", "hook": hk, "t": round(t, 1), "outs": [ch.name for ch in g.out_order]})
