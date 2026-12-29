"""Battle Royale: characters bounce around a shrinking arena; whoever hits harder deals more damage. Hearts heal,
spikes double the next hit. Last one standing wins. Real pymunk collisions, HP bars, damage numbers, KO poofs."""
import math
import random
from pathlib import Path

import pymunk
import skia

from .characters import roster
from .engine import (Highlight, add_cover, FPS, H, W, Canvas, Mixer, Particles, Video, background, camera_shake, clamp, darken,
                     ease_back, hook, level_badge, lighten, pill, rgb, star_path, text)

PALS = [((60, 40, 120), (20, 14, 50), (255, 90, 120)), ((20, 90, 120), (8, 30, 50), (255, 200, 70)),
        ((110, 40, 70), (40, 12, 28), (110, 230, 255)), ((40, 90, 60), (12, 34, 24), (255, 140, 60))]
CX, CY = W / 2, H * 0.53
R = 56
CHAR = 2


def make(seed: int, out: Path, level: int) -> dict:
    rng = random.Random(seed)
    top_c, bot_c, acc = PALS[seed % len(PALS)]
    n = rng.choice([6, 7, 8])
    chars = roster(seed, n, "robots")
    space = pymunk.Space()
    space.gravity = (0, 0)
    bodies, hp, alive, power = [], [100.0] * n, [True] * n, [1.0] * n
    ko_t = [None] * n
    speed0 = 560.0
    for i in range(n):
        a = i / n * math.tau
        b = pymunk.Body(1.0, pymunk.moment_for_circle(1.0, 0, R))
        b.position = (CX + math.cos(a) * 300, CY + math.sin(a) * 300)
        d = a + math.pi + rng.uniform(-0.6, 0.6)
        b.velocity = (math.cos(d) * speed0, math.sin(d) * speed0)
        s = pymunk.Circle(b, R)
        s.elasticity, s.friction, s.collision_type = 1.0, 0.0, CHAR
        s.ch = i
        space.add(b, s)
        bodies.append(b)

    total = 58.0
    mix_ = Mixer(total + 5, seed)
    vid = Video(out / "video.mp4")
    hl = Highlight()
    cv = Canvas()
    c = cv.c
    fx = Particles(seed)
    pops = []  # floating damage numbers [x, y, text, colour, age]
    state = {"t": 0.0, "shake": 0.0}
    items = []  # [x, y, kind, born]
    next_item = 5.0
    last_pair = {}

    def on_hit(arb, sp, data):
        a, b = arb.shapes
        i, j = a.ch, b.ch
        if not (alive[i] and alive[j]):
            return
        t = state["t"]
        key = (min(i, j), max(i, j))
        if t - last_pair.get(key, -1) < 0.25:
            return
        last_pair[key] = t
        nrm = arb.normal  # from a to b
        va, vb = bodies[i].velocity, bodies[j].velocity
        # who was moving INTO the other one hits harder
        push_a = max(0.0, va.dot(nrm)) / speed0
        push_b = max(0.0, -vb.dot(nrm)) / speed0
        # only the one that rammed harder deals damage: clearer to watch, bigger numbers
        atk, dfn, push = (i, j, push_a) if push_a >= push_b else (j, i, push_b)
        if push < 0.15:
            return
        for atk, dfn, push in ((atk, dfn, push),):
            dmg = (8 + 22 * clamp(push, 0, 1.3)) * power[atk]
            if power[atk] > 1:
                power[atk] = 1.0
                mix_.play(t, "glass", 0.7, pitch=0.7, gap=0.02)
            hp[dfn] -= dmg
            p = bodies[dfn].position
            pops.append([p.x + rng.uniform(-20, 20), p.y - R - 10, f"-{int(round(dmg))}", (255, 90, 90), 0.0])
            chars[atk].feel("angry", 0.5)
            chars[dfn].hit(dmg / 12)
            chars[dfn].feel("scared" if hp[dfn] < 35 else "angry", 0.6)
        pt = arb.contact_point_set.points[0].point_a
        big = max(push_a, push_b)
        fx.burst(pt.x, pt.y, (255, 240, 200), n=10 + int(big * 10), speed=420 + 300 * big, life=0.45, gravity=0,
                 kind="star", size=(6, 11))
        mix_.play(t, "punch", clamp(0.35 + big * 0.4, 0.3, 0.9), gap=0.03)
        state["shake"] = max(state["shake"], clamp(big * 0.8, 0.2, 1.0))
        if big > state.get("big", 0) * 0.9 or t - state.get("big_t", -9) > 3:
            state["big"], state["big_t"], state["big_pt"] = big, t, (pt.x, pt.y)

    space.on_collision(CHAR, CHAR, post_solve=on_hit)

    radius = 470.0
    winner, win_t = None, None
    hk = rng.choice(["Pick your fighter!", "Who survives?", "Comment your champion!", f"{n} fighters, 1 winner"])
    dt = 1 / FPS
    for fi in range(int(total * FPS)):
        t = fi * dt
        state["t"] = t
        # arena shrinks after 10 s (faster near the end so it always finishes)
        target_r = 470 - clamp((t - 10) / 30, 0, 1) * 190 - clamp((t - 40) / 10, 0, 1) * 110
        radius += (target_r - radius) * min(1.0, dt * 2)
        if winner is None:
            for _ in range(4):
                space.step(dt / 4)
        for i, b in enumerate(bodies):
            if not alive[i]:
                continue
            p, v = b.position, b.velocity
            # arena wall (manual, so it can shrink smoothly)
            d = (p - (CX, CY))
            dist = d.length
            if dist > radius - R:
                nrm = d / dist
                b.position = (CX, CY) + nrm * (radius - R)
                if v.dot(nrm) > 0:
                    b.velocity = v - 2 * v.dot(nrm) * nrm
                    mix_.play(t, "bump", 0.18, gap=0.05)
                    chars[i].hit(0.4)
            # keep everyone moving at a lively speed
            sp = b.velocity.length
            want = speed0 * (1 + 0.25 * clamp((t - 20) / 30, 0, 1))
            if sp < 1:
                b.velocity = (want, 0)
            else:
                b.velocity = b.velocity * (1 + (want / sp - 1) * min(1.0, dt * 3))
            b.angular_velocity = 0
            chars[i].update(dt, b.velocity.x, b.velocity.y)
            # items
            for it in items[:]:
                if (b.position - (it[0], it[1])).length < R + 34:
                    items.remove(it)
                    if it[2] == "heart":
                        hp[i] = min(100.0, hp[i] + 25)
                        pops.append([it[0], it[1] - 30, "+25", (120, 255, 140), 0.0])
                        mix_.play(t, "power", 0.6, gap=0.05)
                        fx.burst(it[0], it[1], (120, 255, 140), n=16, speed=380, life=0.6, gravity=0)
                    else:
                        power[i] = 2.0
                        pops.append([it[0], it[1] - 30, "x2 POWER", (255, 210, 60), 0.0])
                        mix_.play(t, "pep", 0.6, gap=0.05)
                        fx.burst(it[0], it[1], (255, 210, 60), n=16, speed=380, life=0.6, gravity=0, kind="star")
                    chars[i].feel("win", 0.7)
            if hp[i] <= 0 and alive[i]:
                alive[i] = False
                ko_t[i] = t
                chars[i].feel("ko", 99)
                chars[i].expr = "ko"
                for s in b.shapes:
                    space.remove(s)
                space.remove(b)
                mix_.play(t, "down", 0.7, gap=0.05)
                fx.burst(b.position.x, b.position.y, chars[i].color, n=34, speed=700, life=0.9, gravity=300)
                state["shake"] = 1.0
                left = [k for k in range(n) if alive[k]]
                if len(left) == 1 and winner is None:
                    winner, win_t = left[0], t
                    chars[winner].crown = True
                    chars[winner].feel("win")
                    mix_.play(t + 0.3, "win", 0.9, pitch=1.0, gap=0.1)
                    fx.confetti(180)
                elif len(left) > 1:
                    pops.append([CX, CY - radius - 70, f"{len(left)} LEFT!", (255, 255, 255), 0.0])
        if t >= next_item and winner is None:
            next_item = t + rng.uniform(3.5, 5.5)
            a, rr = rng.uniform(0, math.tau), rng.uniform(0, radius - 120)
            items.append([CX + math.cos(a) * rr, CY + math.sin(a) * rr, rng.choice(["heart", "heart", "spike"]), t])
            mix_.play(t, "drop", 0.35, gap=0.1)
        mv = [bodies[k].velocity.length for k in range(n) if alive[k]]
        mix_.motion(t, roll=sum(mv) / (speed0 * 9), slide=max(mv, default=0) / (speed0 * 2.4) if winner is None else 0)
        fx.step(dt)
        for p in pops:
            p[4] += dt
        pops[:] = [p for p in pops if p[4] < 1.0]
        state["shake"] = max(0.0, state["shake"] - dt * 3)

        # ---------------------------------------------------------- draw
        background(c, top_c, bot_c, t)
        c.save()
        camera_shake(c, state["shake"] * 0.6, t)
        _arena(c, radius, acc, t)
        for it in items:
            age = t - it[3]
            s_ = ease_back(age / 0.4) * (1 + 0.08 * math.sin(t * 6))
            _item(c, it[0], it[1], it[2], s_)
        for i in range(n):
            b = bodies[i]
            if alive[i]:
                chars[i].draw(c, b.position.x, b.position.y, R)
                _hpbar(c, b.position.x, b.position.y - R - 26, hp[i], power[i] > 1)
            elif ko_t[i] is not None and t - ko_t[i] < 0.7:
                k = (t - ko_t[i]) / 0.7
                c.save()
                c.translate(b.position.x, b.position.y - k * 60)
                c.rotate(k * 200)
                chars[i].draw(c, 0, 0, R * (1 - 0.3 * k), alpha=int(255 * (1 - k)), angle=0)
                c.restore()
        fx.draw(c)
        for x, y, s_, col, age in pops:
            text(c, s_, x, y - age * 90, 46, fill=col, alpha=int(255 * clamp((1 - age) * 2, 0, 1)),
                 scale=ease_back(age / 0.25))
        c.restore()
        # HUD: who is still alive
        left = [k for k in range(n) if alive[k]]
        for k, i in enumerate(range(n)):
            x = W / 2 + (k - (n - 1) / 2) * 120
            ch = chars[i]
            old = ch.expr
            ch.draw(c, x, 260, 40, alpha=255 if alive[i] else 90, angle=0)
            if not alive[i]:
                text(c, "X", x, 260, 70, fill=(255, 70, 70), sw=8)
            ch.expr = old
        level_badge(c, level)
        if winner is None:
            pill(c, W / 2, H - 230, f"{len(left)} FIGHTERS LEFT", 44, (40, 30, 80))
        hook(c, t, hk, until=2.4, y=520)
        if winner is not None:
            k = t - win_t
            w = chars[winner]
            c.save()
            c.translate(W / 2, CY)
            sc = ease_back(k / 0.5)
            c.scale(sc, sc)
            c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-330, -230, 660, 450), 50, 50),
                        skia.Paint(AntiAlias=True, Color=skia.Color(15, 10, 35, 220)))
            text(c, "CHAMPION!", 0, -160, 100, fill=(255, 225, 70))
            w.draw(c, 0, 10, 100, angle=0)
            text(c, f"{w.name.upper()} WINS", 0, 165, 70)
            c.restore()
            if k > 2.2:
                text(c, "Did you pick right?", W / 2, H * 0.92, 60, alpha=int(255 * clamp((k - 2.2) * 3, 0, 1)))
            if k > 4.4:
                vid.add(cv)
                break
        if winner is None and t - state.get("big_t", -9) < 0.05:
            hl.offer(state.get("big", 0) * (1 + 0.15 * (n - len(left))), cv, "WHO SURVIVES?",
                     focus=state.get("big_pt"), zoom=1.8)
        vid.add(cv)
    dur = vid.n / FPS
    mix_.buf = mix_.buf[: int((dur + 0.2) * 44100)]
    mix_.write(out / "audio.wav")
    vid.finish(out / "audio.wav")
    thumb = hl.save(out / "thumb.jpg")
    if thumb:
        add_cover(out / "video.mp4", thumb)
    return {"game": "Battle Royale", "won": True, "level": level, "hook": hk,
            "winner": chars[winner].name if winner is not None else "nobody", "racers": n, "seconds": round(dur, 1)}


def _arena(c, radius, acc, t):
    glow = skia.Paint(AntiAlias=True, Color=rgb(acc, 120), MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 30))
    c.drawCircle(CX, CY, radius + 14, glow)
    c.drawCircle(CX, CY, radius + 14, skia.Paint(AntiAlias=True, Color=rgb(darken(acc, 0.5))))
    floor = skia.GradientShader.MakeRadial(skia.Point(CX, CY - radius * 0.3), radius * 1.3,
                                           [rgb((70, 64, 110)), rgb((34, 30, 64))])
    c.drawCircle(CX, CY, radius, skia.Paint(AntiAlias=True, Shader=floor))
    ring = skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 30), Style=skia.Paint.kStroke_Style, StrokeWidth=3)
    for k in (0.33, 0.66):
        c.drawCircle(CX, CY, radius * k, ring)
    dash = skia.Paint(AntiAlias=True, Color=rgb(lighten(acc, 0.3)), Style=skia.Paint.kStroke_Style, StrokeWidth=10,
                      PathEffect=skia.DashPathEffect.Make([40, 26], t * 120))
    c.drawCircle(CX, CY, radius + 4, dash)


def _hpbar(c, x, y, hp, powered):
    w, h = 96, 16
    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x - w / 2 - 3, y - 3, w + 6, h + 6), 9, 9),
                skia.Paint(AntiAlias=True, Color=skia.Color(20, 15, 35, 220)))
    f = clamp(hp / 100, 0, 1)
    col = (110, 230, 110) if f > 0.5 else (255, 200, 60) if f > 0.25 else (255, 80, 80)
    if f > 0:
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x - w / 2, y, w * f, h), 7, 7),
                    skia.Paint(AntiAlias=True, Color=rgb(col)))
    if powered:
        c.drawPath(star_path(x + w / 2 + 18, y + h / 2, 16, 7), skia.Paint(AntiAlias=True, Color=rgb((255, 210, 60))))


def _item(c, x, y, kind, s):
    c.save()
    c.translate(x, y)
    c.scale(s, s)
    glow = skia.Paint(AntiAlias=True, Color=rgb((255, 255, 255), 90), MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 16))
    c.drawCircle(0, 0, 38, glow)
    if kind == "heart":
        p = skia.Path()
        p.moveTo(0, 22)
        p.cubicTo(-46, -8, -22, -40, 0, -16)
        p.cubicTo(22, -40, 46, -8, 0, 22)
        c.drawPath(p, skia.Paint(AntiAlias=True, Color=rgb((255, 70, 110))))
        c.drawPath(p, skia.Paint(AntiAlias=True, Color=rgb((120, 10, 40)), Style=skia.Paint.kStroke_Style, StrokeWidth=4))
    else:
        c.drawPath(star_path(0, 0, 34, 15, 0, 8), skia.Paint(AntiAlias=True, Color=rgb((255, 205, 50))))
        c.drawPath(star_path(0, 0, 34, 15, 0, 8), skia.Paint(AntiAlias=True, Color=rgb((140, 80, 0)),
                                                             Style=skia.Paint.kStroke_Style, StrokeWidth=4))
    c.restore()
