"""Tower Topple: 8 characters sit on the floors of a tall block tower (every block is a real rigid body). A wrecking
ball on a chain swings in harder and harder, cannonballs fly in from the sides and the ground shakes. Blocks tumble,
characters fall; touching the ground = out. The last one still up on the tower wins."""
import math
from pathlib import Path

import pymunk
import skia

from .engine import H, W, background, camera_shake, clamp, hook, level_badge, rgb
from .kit2d import Game

GROUND, BW, BH, R = H - 300, 170, 62, 30
CHAR, BLOCK = 1, 2


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    g = Game(seed, out, level, sim, 58, "monsters", 8)
    rng, c, dt = g.rng, g.c, g.dt
    space = pymunk.Space()
    space.gravity = (0, 1400)
    space.iterations = 30
    space.sleep_time_threshold = 0.5
    floor = pymunk.Segment(space.static_body, (-400, GROUND), (W + 400, GROUND), 10)
    floor.friction, floor.elasticity = 1.0, 0.1
    space.add(floor)
    blocks = []
    cols = [(230, 140, 70), (210, 110, 60), (240, 170, 90)]
    y = GROUND
    floors_y = []
    for lvl in range(8):                                     # 8 floors: 2 pillars + a plank on top
        x0 = W / 2
        for dx in (-BW * 0.9, BW * 0.9):
            b = pymunk.Body(1.0, pymunk.moment_for_box(1.0, (40, BH * 1.6)))
            b.position = (x0 + dx, y - BH * 0.8)
            s = pymunk.Poly.create_box(b, (40, BH * 1.6))
            s.friction, s.elasticity, s.collision_type = 0.9, 0.05, BLOCK
            space.add(b, s)
            blocks.append((b, s, (40, BH * 1.6), cols[lvl % 3]))
        y -= BH * 1.6
        b = pymunk.Body(1.6, pymunk.moment_for_box(1.6, (BW * 2.4, 34)))
        b.position = (x0, y - 17)
        s = pymunk.Poly.create_box(b, (BW * 2.4, 34))
        s.friction, s.elasticity, s.collision_type = 0.9, 0.05, BLOCK
        space.add(b, s)
        blocks.append((b, s, (BW * 2.4, 34), (180, 110, 70)))
        y -= 34
        floors_y.append(y)
    chars = []
    for i, ch in enumerate(g.chars):                         # one character per floor, a little off centre
        b = pymunk.Body(0.6, pymunk.moment_for_circle(0.6, 0, R))
        b.position = (W / 2 + rng.uniform(-90, 90), floors_y[i] - R - 2)
        s = pymunk.Circle(b, R)
        s.friction, s.elasticity, s.collision_type = 0.9, 0.1, CHAR
        space.add(b, s)
        chars.append({"ch": ch, "b": b, "out": False})
    # the wrecking ball: a heavy ball on a pin joint from a crane arm, pushed a bit more every swing
    pivot = (W / 2 - 520, GROUND - 1100)
    wb = pymunk.Body(25, pymunk.moment_for_circle(25, 0, 70))
    wb.position = (pivot[0] - 160, pivot[1] + 560)
    ws = pymunk.Circle(wb, 70)
    ws.friction, ws.elasticity = 0.5, 0.2
    joint = pymunk.PinJoint(space.static_body, wb, pivot, (0, 0))
    space.add(wb, ws, joint)
    cannon = []
    state = {"t": 0.0}

    def on_hit(arb, sp_, data):
        t = state["t"]
        imp = arb.total_impulse.length
        if imp > 200 and t - state.get("last", -1) > 0.06:
            state["last"] = t
            g.mix.play(t, "crash" if imp > 3000 else "debris" if imp > 900 else "plate", clamp(imp / 3000, 0.2, 0.9), gap=0.0)
            if imp > 2500:
                g.shake = max(g.shake, 0.5)

    space.on_collision(BLOCK, BLOCK, post_solve=on_hit)
    space.on_collision(CHAR, BLOCK, post_solve=on_hit)
    hk = rng.choice(["Who stays on the tower?", "Pick one! Last one up wins", "The wrecking ball is coming..."])
    go, next_cannon, push = 2.6, 9.0, 0.0
    for fi in range(int(g.total * 60)):
        t = fi * dt
        state["t"] = t
        g.countdown(t, go)
        if t >= go and g.end_t is None:
            push = 1 + (t - go) * 0.06                       # every swing a little harder
            if wb.velocity.x > 0 and wb.position.x < pivot[0] + 100:
                wb.apply_force_at_local_point((9000 * push, 0))
            if t > next_cannon:                              # cannonballs from left and right
                side = rng.choice([-1, 1])
                cb = pymunk.Body(6, pymunk.moment_for_circle(6, 0, 28))
                up = [x for x in chars if not x["out"]]
                ty = (rng.choice(up)["b"].position.y + 10 if up and t > go + 20 and rng.random() < 0.6
                      else rng.choice(floors_y[: max(2, min(8, int(2 + (t - go) / 5)))]))   # later: aimed at the survivors
                cb.position = (W / 2 + side * 900, ty - 40)
                cb.velocity = (-side * rng.uniform(1300, 1700), -300)
                cs = pymunk.Circle(cb, 28)
                cs.elasticity, cs.friction = 0.3, 0.5
                space.add(cb, cs)
                cannon.append(cb)
                g.mix.play(t, "whoosh", 0.7, gap=0.0)
                g.mix.play(t, "stomp", 0.5, gap=0.0)
                next_cannon = t + max(1.6, 4.5 - (t - go) * 0.08)
            if t > go + 25 and int(t * 2) % 6 == 0:          # quake
                for b, *_ in blocks:
                    b.activate()
                    q = 40 + (t - go - 25) * 9               # the quake gets stronger
                    b.velocity += (rng.uniform(-q, q), rng.uniform(-q * 0.7, 0))
                g.shake = max(g.shake, 0.25)
                if int(t * 60) % 30 == 0:
                    g.mix.play(t, "stomp", 0.6, gap=0.2)
            for _ in range(6):
                space.step(dt / 6)
            for x in chars:
                p = x["b"].position
                if not x["out"] and (p.y > GROUND - R - 12 or p.x < -200 or p.x > W + 200):
                    x["out"] = True
                    g.eliminate(x["ch"], t, "FELL!", clamp(p.x, 160, W - 160), min(p.y, GROUND) - 80)
            left = [x for x in chars if not x["out"]]
            if len(left) == 1:
                g.finish_round(t, left[0]["ch"])
            elif not left:
                g.finish_round(t, g.out_order[-1])
            elif t > g.total - 6:
                g.finish_round(t, min(left, key=lambda x: x["b"].position.y)["ch"])
        elif g.end_t is not None:
            for _ in range(3):
                space.step(dt / 3)
        for x in chars:
            x["ch"].update(dt, *x["b"].velocity)
        g.step(dt)
        if g.end_t is not None and t > g.end_t + 4.4:
            g.frame()
            break
        if sim:
            continue
        # ------------------------------------------------------------ draw
        background(c, (120, 170, 230), (230, 240, 255), t, dots=False)
        c.save()
        camera_shake(c, g.shake * 0.7, t)
        c.drawRect(skia.Rect.MakeXYWH(0, GROUND, W, H - GROUND), skia.Paint(Color=rgb((110, 170, 80))))
        c.drawRect(skia.Rect.MakeXYWH(0, GROUND, W, 14), skia.Paint(Color=rgb((80, 130, 60))))
        c.drawLine(pivot[0] - 60, GROUND, pivot[0] - 60, pivot[1] - 40, skia.Paint(AntiAlias=True, Color=rgb((255, 200, 60)), StrokeWidth=26))
        c.drawLine(pivot[0] - 80, pivot[1] - 40, pivot[0] + 80, pivot[1] - 40, skia.Paint(AntiAlias=True, Color=rgb((255, 200, 60)), StrokeWidth=26))
        c.drawLine(*pivot, *wb.position, skia.Paint(AntiAlias=True, Color=rgb((60, 60, 70)), StrokeWidth=8))
        for b, s, (w, h), col in blocks:
            c.save()
            c.translate(*b.position)
            c.rotate(math.degrees(b.angle))
            rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-w / 2, -h / 2, w, h), 6, 6)
            c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=rgb(col)))
            c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=skia.Color(90, 50, 30), Style=skia.Paint.kStroke_Style, StrokeWidth=4))
            c.restore()
        c.drawCircle(*wb.position, 70, skia.Paint(AntiAlias=True, Color=rgb((60, 60, 75))))
        c.drawCircle(wb.position.x - 20, wb.position.y - 22, 18, skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 70)))
        for cb in cannon:
            c.drawCircle(*cb.position, 28, skia.Paint(AntiAlias=True, Color=rgb((30, 30, 40))))
        for x in chars:
            x["ch"].draw(c, *x["b"].position, R * 1.12, alpha=170 if x["out"] else 255)
        g.fx.draw(c)
        g.draw_pops(c)
        c.restore()
        g.standings(c, "TOWER TOPPLE")
        level_badge(c, level, y=H - 120)
        hook(c, t, hk, until=2.0, y=430)
        g.go_text(c, t, go)
        g.winner_card(c, t)
        alive = sum(1 for x in chars if not x["out"])
        if g.end_t is None and t > go + 2:
            fast = sum(min(3, b.velocity.length / 400) for b, *_ in blocks)
            g.hl.offer(fast * 0.2 + (8 - alive) * 0.4 + (3 if alive == 2 else 0), g.cv, "WHO STAYS UP?", focus=(W / 2, H * 0.55), zoom=1.15)
        g.frame()
    return g.write({"game": "Tower Topple", "hook": hk, "t": round(t, 1), "outs": [ch.name for ch in g.out_order]})
