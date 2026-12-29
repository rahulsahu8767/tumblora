"""Spin Top Battle: 8 spinning tops (each one a character) launched into a bowl arena. The bowl slopes to the middle,
tops crash into each other with real physics; every clash drains spin (the slower top loses more) and throws sparks.
A top that stops spinning wobbles and falls over; a top knocked over the rim flies out. Last one spinning wins."""
import math
from pathlib import Path

import pymunk
import skia

from .engine import H, W, background, camera_shake, clamp, hook, level_badge, rgb, text
from .kit2d import Game

CX, CY, RIM, R = W / 2, H * 0.55, 470, 44
TOP = 1


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    g = Game(seed, out, level, sim, 56, "robots", 8)
    rng, c, dt = g.rng, g.c, g.dt
    space = pymunk.Space()
    space.damping = 0.985
    tops = []
    for i, ch in enumerate(g.chars):
        a = i / 8 * math.tau
        b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
        b.position = (CX + math.cos(a) * 360, CY + math.sin(a) * 360)
        tang = (-math.sin(a), math.cos(a))
        sp = rng.uniform(520, 680)
        b.velocity = (tang[0] * sp - math.cos(a) * 120, tang[1] * sp - math.sin(a) * 120)
        s = pymunk.Circle(b, R)
        s.elasticity, s.friction, s.collision_type = 0.92, 0.0, TOP
        space.add(b, s)
        s.top = len(tops)
        tops.append({"ch": ch, "b": b, "spin": rng.uniform(88, 100), "stam": rng.uniform(0.85, 1.15), "ang": 0.0,
                     "out": None, "fall": 0.0, "dir": 1 if i % 2 else -1, "nextdash": rng.uniform(4, 7)})
    state = {"t": 0.0, "clash": 0.0}

    def on_clash(arb, sp_, data):
        t = state["t"]
        a, b2 = (tops[s.top] for s in arb.shapes)
        if a["out"] or b2["out"]:
            return
        rel = (a["b"].velocity - b2["b"].velocity).length
        if rel < 60:
            return
        hit = clamp(rel / 900, 0.1, 1.6)
        weak, strong = (a, b2) if a["spin"] < b2["spin"] else (b2, a)
        weak["spin"] -= hit * 7 / weak["stam"]
        strong["spin"] -= hit * 2.5 / strong["stam"]
        if hit > 1.0:                                             # a big hit sends the weaker top flying
            push = (weak["b"].position - strong["b"].position).normalized()
            weak["b"].velocity += push * 420 * (hit - 0.9)
        x, y = arb.contact_point_set.points[0].point_a if arb.contact_point_set.points else a["b"].position
        g.fx.burst(x, y, (255, 220, 120), n=int(8 + 14 * hit), speed=700, life=0.4, gravity=0, size=(4, 8))
        g.mix.play(t, "crash" if hit > 0.9 else "punch", clamp(0.3 + hit * 0.5, 0, 1), gap=0.05)
        weak["ch"].hit(hit)
        strong["ch"].hit(hit * 0.4)
        state["clash"] = max(state["clash"], hit)
        g.shake = max(g.shake, 0.35 * hit)

    space.on_collision(TOP, TOP, post_solve=on_clash)
    hk = rng.choice(["Pick your spin top!", "Last one spinning wins!", "Which top survives?"])
    go = 2.6
    for fi in range(int(g.total * 60)):
        t = fi * dt
        state["t"] = t
        g.countdown(t, go)
        alive = [p for p in tops if p["out"] is None]
        if t >= go and g.end_t is None:
            for p in alive:
                b = p["b"]
                d = b.position - (CX, CY)
                r = d.length
                b.apply_force_at_local_point((0, 0))
                # the bowl: a slope towards the middle (stronger near the rim), the spin keeps them circling
                pull = -d * (2.2 + 4.0 * (r / RIM) ** 3)
                tang = pymunk.Vec2d(-d.y, d.x).normalized() * (300 * p["dir"] * p["spin"] / 100)
                b.velocity += (pull + tang) * dt
                if r > RIM - 40:                                  # the lip of the bowl pushes back (a hard hit can still clear it)
                    b.velocity -= d.normalized() * (r - (RIM - 40)) * 30 * dt
                if b.velocity.length > 720:
                    b.velocity = b.velocity * (720 / b.velocity.length)
                p["spin"] -= dt * (1.1 + (1.6 if t > 34 else 0)) / p["stam"]
                if t > p["nextdash"] and p["spin"] > 25:       # attack the nearest top
                    p["nextdash"] = t + rng.uniform(2.5, 5.0)
                    others = [o for o in alive if o is not p]
                    if others:
                        o = min(others, key=lambda o: (o["b"].position - b.position).length)
                        v = (o["b"].position - b.position).normalized()
                        b.velocity += v * rng.uniform(420, 620)
                        g.mix.play(t, "whoosh", 0.25, gap=0.2)
            for _ in range(4):
                space.step(dt / 4)
            for p in alive:                                      # out: stopped spinning or over the rim
                r = (p["b"].position - (CX, CY)).length
                if p["spin"] <= 0:
                    p["out"], p["spin"] = "SPUN OUT!", 0
                elif r > RIM + 20:
                    p["out"] = "RING OUT!"
                if p["out"]:
                    space.remove(p["b"], *p["b"].shapes)
                    g.eliminate(p["ch"], t, p["out"], p["b"].position.x, p["b"].position.y - 60)
            alive = [p for p in tops if p["out"] is None]
            if len(alive) == 1:
                g.finish_round(t, alive[0]["ch"])
            elif t > g.total - 6:
                g.finish_round(t, max(alive, key=lambda p: p["spin"])["ch"])
        for p in tops:
            p["ang"] += dt * (6 + 20 * max(0, p["spin"]) / 100) * p["dir"]
            if p["out"]:
                p["fall"] = min(1.0, p["fall"] + dt * 1.6)
                if p["out"] == "RING OUT!":
                    p["b"].position += p["b"].velocity * dt
            p["ch"].update(dt, *p["b"].velocity)
        state["clash"] = max(0.0, state["clash"] - dt * 2)
        g.step(dt)
        if g.end_t is not None and t > g.end_t + 4.4:
            g.frame()
            break
        if sim:
            continue
        # ------------------------------------------------------------ draw
        background(c, (40, 22, 70), (12, 8, 28), t)
        c.save()
        camera_shake(c, g.shake * 0.6, t)
        c.drawCircle(CX, CY, RIM + 30, skia.Paint(AntiAlias=True, Color=skia.Color(44, 36, 84)))   # flat fill: a gradient this size was slow
        c.drawCircle(CX, CY, RIM * 0.55, skia.Paint(AntiAlias=True, Color=skia.Color(58, 48, 108)))
        for k in range(5):
            c.drawCircle(CX, CY, RIM * (0.2 + 0.2 * k), skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 20),
                         Style=skia.Paint.kStroke_Style, StrokeWidth=3))
        c.drawCircle(CX, CY, RIM + 30, skia.Paint(AntiAlias=True, Color=skia.Color(255, 210, 90), Style=skia.Paint.kStroke_Style, StrokeWidth=12))
        for p in sorted(tops, key=lambda p: p["out"] is None):
            ch, b = p["ch"], p["b"]
            x, y = b.position
            if p["out"] == "RING OUT!" and p["fall"] >= 1:
                continue
            sc = 1 - 0.35 * p["fall"] if p["out"] == "RING OUT!" else 1
            c.save()
            c.translate(x, y)
            if p["out"] == "SPUN OUT!":
                c.rotate(p["fall"] * 80)
            c.scale(sc, sc)
            col = ch.color
            spin = max(0, p["spin"]) / 100
            for k, a_ in ((1.55, 35), (1.38, 70)):                 # soft glow: 2 translucent rings, no blur filter
                c.drawCircle(0, 0, R * k, skia.Paint(AntiAlias=True, Color=rgb(col, int(a_ * (0.4 + spin)))))
            c.drawCircle(0, 0, R * 1.22, skia.Paint(AntiAlias=True, Color=rgb((235, 235, 245))))
            for k in range(6):                                   # the spinning blade ring
                a0 = math.degrees(p["ang"]) + k * 60
                c.drawArc(skia.Rect.MakeXYWH(-R * 1.22, -R * 1.22, R * 2.44, R * 2.44), a0, 34, True,
                          skia.Paint(AntiAlias=True, Color=rgb(col)))
            c.restore()
            ch.draw(c, x, y, R * 0.8 * sc, angle=p["fall"] * 80 if p["out"] == "SPUN OUT!" else 0)
            if not p["out"]:                                     # spin meter under each top
                w = 90
                c.drawRect(skia.Rect.MakeXYWH(x - w / 2, y + R * 1.4, w, 10), skia.Paint(Color=skia.Color(0, 0, 0, 140)))
                c.drawRect(skia.Rect.MakeXYWH(x - w / 2, y + R * 1.4, w * spin, 10),
                           skia.Paint(Color=rgb((120, 255, 140) if spin > 0.5 else (255, 210, 80) if spin > 0.25 else (255, 90, 90))))
        g.fx.draw(c)
        g.draw_pops(c)
        c.restore()
        g.standings(c, "SPIN TOP BATTLE", right=lambda ch: f"{max(0, int(next(p for p in tops if p['ch'] is ch)['spin']))}%")
        level_badge(c, level, y=H - 120)
        hook(c, t, hk, until=2.0, y=430)
        g.go_text(c, t, go)
        g.winner_card(c, t)
        if g.end_t is None and t > go + 1:
            g.hl.offer(state["clash"] * 2 + (8 - len(alive)) * 0.3 + (3 if len(alive) == 2 else 0), g.cv,
                       "FINAL 2!" if len(alive) == 2 else "WHO WINS?", focus=(CX, CY), zoom=1.2)
        g.frame()
    return g.write({"game": "Spin Top Battle", "hook": hk, "t": round(t, 1), "outs": [ch.name for ch in g.out_order]})
