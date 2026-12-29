"""Floor Is Lava: 8 characters jump up a tower of platforms (some slide left and right) while bubbling lava rises from
below, faster and faster. Real jumps and bumps (pymunk): each character picks the next platform it can reach and
jumps; misjudged jumps fall back, crowded platforms push people off. Touch the lava = out. Last one alive wins."""
import math
from pathlib import Path

import pymunk
import skia

from .engine import H, W, background, clamp, hook, level_badge, rgb
from .kit2d import Game

R, PW, GAPY = 38, 240, 215
CHAR, PLAT = 1, 2


def make(seed: int, out: Path, level: int, sim: bool = False) -> dict:
    g = Game(seed, out, level, sim, 58, "animals", 8)
    rng, c, dt = g.rng, g.c, g.dt
    space = pymunk.Space()
    space.gravity = (0, 1700)
    sb = space.static_body
    for x in (20, W - 20):
        s = pymunk.Segment(sb, (x, -20000), (x, 3000), 20)
        s.friction, s.elasticity = 0.0, 0.3
        space.add(s)
    base_y = H - 160
    s = pymunk.Segment(sb, (20, base_y), (W - 20, base_y), 12)
    s.friction, s.collision_type = 1.0, PLAT
    space.add(s)
    plats = [{"b": sb, "s": s, "y": base_y, "x": W / 2, "w": W, "mov": 0}]
    y = base_y
    for k in range(70):                                      # the platform tower
        y -= GAPY + rng.uniform(-20, 25)
        x = rng.uniform(170, W - 170)
        mov = rng.choice([0, 0, 1]) if k > 2 else 0
        b = pymunk.Body(body_type=pymunk.Body.KINEMATIC)
        b.position = (x, y)
        w = PW * rng.uniform(0.85, 1.15)
        sh = pymunk.Segment(b, (-w / 2, 0), (w / 2, 0), 12)
        sh.friction, sh.elasticity, sh.collision_type = 1.0, 0.0, PLAT
        space.add(b, sh)
        plats.append({"b": b, "s": sh, "y": y, "x": x, "w": w, "mov": mov, "ph": rng.uniform(0, 6), "amp": rng.uniform(90, 170)})
    chars = []
    for i, ch in enumerate(g.chars):
        b = pymunk.Body(1.0, float("inf"))
        b.position = (140 + i * 115, base_y - R - 14)
        s = pymunk.Circle(b, R)
        s.friction, s.elasticity, s.collision_type = 1.0, 0.0, CHAR
        space.add(b, s)
        chars.append({"ch": ch, "b": b, "out": False, "next": 0.0, "skill": rng.uniform(0.72, 0.95), "best": base_y, "tgt": None})
    lava = {"y": base_y + 260, "v": 0.0}

    def one_way(arb, sp_, data):                             # platforms: jump through from below, stand on top
        ch_s = arb.shapes[0] if arb.shapes[0].collision_type == CHAR else arb.shapes[1]
        pl_s = arb.shapes[1] if ch_s is arb.shapes[0] else arb.shapes[0]
        top = pl_s.body.position.y + pl_s.a.y - 12 if pl_s.body.body_type != pymunk.Body.STATIC else pl_s.a.y - 12
        if ch_s.body.velocity.y < -40 or ch_s.body.position.y > top + 4:
            arb.process_collision = False

    space.on_collision(CHAR, PLAT, pre_solve=one_way)
    state = {"t": 0.0}

    def grounded(x):
        hits = []
        x["b"].each_arbiter(lambda arb: hits.append(arb) if arb.contact_point_set.normal.y * (1 if arb.shapes[0].body is x["b"] else -1) > 0.5 else None)
        return bool(hits)

    def jump(x, t):
        p = x["b"].position
        cand = [pl for pl in plats if p.y - 20 - GAPY * 1.6 < pl["y"] < p.y - 40]   # the next platforms up
        if not cand:
            return
        pl = min(cand, key=lambda pl: abs(pl["b"].position.x - p.x) + rng.uniform(0, 160))
        tx = pl["b"].position.x + pl["b"].velocity.x * 0.45 + rng.uniform(-pl["w"] * 0.3, pl["w"] * 0.3)
        dy = p.y - pl["y"] + R + 40
        vy = -math.sqrt(2 * 1700 * dy) * rng.uniform(1.0, 1.08)
        tf = (-vy + math.sqrt(max(0, vy * vy - 2 * 1700 * dy))) / 1700
        miss = (1 - x["skill"]) * rng.uniform(-1, 1) * 260
        x["b"].velocity = ((tx - p.x + miss) / max(0.3, tf), vy)
        x["tgt"] = pl
        g.mix.play(t, "pluck", 0.3, gap=0.08)

    hk = rng.choice(["The floor is lava! Pick one", "Who climbs the highest?", "Last one alive wins!"])
    go, cam = 2.6, 0.0
    for fi in range(int(g.total * 60)):
        t = fi * dt
        state["t"] = t
        g.countdown(t, go)
        for pl in plats:                                     # sliding platforms
            if pl["mov"]:
                nx = pl["x"] + math.sin(t * 1.3 + pl["ph"]) * pl["amp"]
                nx = clamp(nx, 40 + pl["w"] / 2, W - 40 - pl["w"] / 2)
                pl["b"].velocity = ((nx - pl["b"].position.x) / dt, 0)
        if t >= go and g.end_t is None:
            up = [x["b"].position.y for x in chars if not x["out"]]
            gap = lava["y"] - sorted(up)[len(up) // 2] if up else 0   # the pack (median) never gets far away: the lava catches up
            lava["v"] = 26 + (t - go) * 2.2 + max(0.0, t - go - 26) * 7 + min(90.0, max(0.0, gap - 1000) * 0.4)                  # px per second, faster and faster
            lava["y"] -= lava["v"] * dt
            for x in chars:
                if x["out"]:
                    continue
                if t > x["next"] and grounded(x):
                    jump(x, t)
                    x["next"] = t + rng.uniform(0.25, 0.7)
            for _ in range(4):
                space.step(dt / 4)
            for x in chars:
                p = x["b"].position
                x["best"] = min(x["best"], p.y)
                if not x["out"] and p.y + R > lava["y"]:
                    x["out"] = True
                    space.remove(x["b"], *x["b"].shapes)
                    g.mix.play(t, "fire", 0.8, gap=0.0)
                    g.fx.burst(p.x, lava["y"], (255, 120, 30), n=40, speed=600, life=0.9)
                    g.eliminate(x["ch"], t, "FELL IN THE LAVA!", clamp(p.x, 220, W - 220), lava["y"] - 90)
            left = [x for x in chars if not x["out"]]
            if len(left) == 1:
                g.finish_round(t, left[0]["ch"])
            elif t > g.total - 6 and left:
                g.finish_round(t, min(left, key=lambda x: x["b"].position.y)["ch"])
        elif g.end_t is not None:
            for x in chars:
                if not x["out"]:
                    x["b"].velocity = (0, x["b"].velocity.y)
            for _ in range(2):
                space.step(dt / 2)
        else:
            space.step(dt)
        for x in chars:
            x["ch"].update(dt, *x["b"].velocity)
        alive = [x for x in chars if not x["out"]]
        top = min((x["b"].position.y for x in alive), default=lava["y"])
        ys = sorted(x["b"].position.y for x in alive)
        med = ys[len(ys) // 2] if ys else lava["y"]
        target = min(lava["y"] - H + 300, med - H * 0.35) if t > go else 0   # the pack in the upper middle, the lava below
        if g.end_t is not None and g.winner:
            wy = next(x["b"].position.y for x in chars if x["ch"] is g.winner)
            target = wy - H * 0.55
        target = min(target, 0)
        cam += (target - cam) * 0.06
        if t > go and int(t * 3) != int((t - dt) * 3):
            g.mix.play(t, "fire", 0.12, gap=0.0)                # lava bubbling
        g.step(dt)
        if g.end_t is not None and t > g.end_t + 4.4:
            g.frame()
            break
        if sim:
            continue
        # ------------------------------------------------------------ draw
        background(c, (60, 20, 30), (20, 6, 12), t)
        c.save()
        c.translate(0, -cam)
        for pl in plats:
            py = pl["b"].position.y if pl["b"] is not sb else pl["y"]
            if cam - 40 < py < cam + H + 40:
                px, w = (pl["b"].position.x, pl["w"]) if pl["b"] is not sb else (W / 2, W - 40)
                col = (120, 200, 255) if pl["mov"] else (200, 160, 110)
                rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(px - w / 2, py - 12, w, 26), 13, 13)
                c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=rgb(col)))
                c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=skia.Color(40, 30, 50), Style=skia.Paint.kStroke_Style, StrokeWidth=4))
        for x in chars:
            if not x["out"]:
                x["ch"].draw(c, *x["b"].position, R * 1.15)
        ly = lava["y"]
        path = skia.Path()
        path.moveTo(0, ly + 600)
        for k in range(0, W + 40, 40):
            path.lineTo(k, ly + math.sin(k * 0.02 + t * 3) * 14 + math.sin(k * 0.05 - t * 2) * 8)
        path.lineTo(W, ly + 600)
        path.close()
        c.drawPath(path, skia.Paint(AntiAlias=True, Shader=skia.GradientShader.MakeLinear([(0, ly - 20), (0, ly + 400)],
                   [skia.Color(255, 200, 60), skia.Color(255, 90, 20), skia.Color(150, 20, 10)])))
        c.drawRect(skia.Rect.MakeXYWH(0, ly + 590, W, H * 3), skia.Paint(Color=rgb((150, 20, 10))))
        g.fx.draw(c)
        g.draw_pops(c)
        c.restore()
        g.standings(c, "FLOOR IS LAVA", right=lambda ch: next(f"{int((base_y - x['best']) / 100)}m" for x in chars if x["ch"] is ch))
        level_badge(c, level, y=H - 120)
        hook(c, t, hk, until=2.0, y=430)
        g.go_text(c, t, go)
        g.winner_card(c, t)
        if g.end_t is None and alive and t > go + 3:
            near = sum(1 for x in alive if x["b"].position.y + R > lava["y"] - 260)
            g.hl.offer(near * 1.5 + (8 - len(alive)) * 0.4 + (3 if len(alive) == 2 else 0), g.cv, "THE FLOOR IS LAVA!",
                       focus=(W / 2, H * 0.55), zoom=1.1)
        g.frame()
    return g.write({"game": "Floor Is Lava", "hook": hk, "t": round(t, 1), "outs": [ch.name for ch in g.out_order]})
