"""Our own original cute characters (no famous / copyrighted ones): 12 round animal mascots drawn as vectors so
they stay crisp at any size. Each one blinks, looks where it is going, squashes on impacts and changes its face
(happy, scared, dizzy, angry, win, KO)."""
import math
import random

import skia

from .engine import Spring, clamp, darken, lighten, rgb

SPECIES = {
    # name: (body colour, accent colour)
    "cat": ((255, 170, 70), (255, 220, 170)),
    "bear": ((175, 115, 75), (230, 190, 150)),
    "bunny": ((245, 240, 250), (255, 180, 200)),
    "frog": ((110, 210, 90), (200, 245, 160)),
    "chick": ((255, 215, 60), (255, 150, 40)),
    "panda": ((250, 250, 250), (40, 40, 50)),
    "pig": ((255, 165, 185), (255, 120, 150)),
    "fox": ((255, 120, 50), (255, 245, 235)),
    "penguin": ((55, 70, 110), (250, 250, 255)),
    "mouse": ((175, 180, 200), (255, 175, 190)),
    "koala": ((150, 160, 175), (230, 230, 240)),
    "alien": ((150, 120, 255), (200, 255, 120)),
}
NAMES = {"cat": "Mango", "bear": "Coco", "bunny": "Snowy", "frog": "Pickle", "chick": "Sunny", "panda": "Bao",
         "pig": "Bubbles", "fox": "Rusty", "penguin": "Pingu", "mouse": "Squeak", "koala": "Kiwi", "alien": "Zip"}
INK = (40, 30, 50)

# every game gets its own world of characters: (body colour, accent colour, name)
WORLDS = {
    "robots": {"bolt": ((120, 190, 255), (255, 220, 80), "Bolt"), "gizmo": ((255, 120, 110), (120, 240, 255), "Gizmo"),
               "chip": ((140, 230, 140), (255, 120, 200), "Chip"), "rivet": ((255, 200, 70), (90, 220, 255), "Rivet"),
               "servo": ((190, 140, 255), (255, 240, 120), "Servo"), "pixel": ((255, 160, 210), (110, 255, 170), "Pixel"),
               "turbo": ((255, 150, 60), (140, 220, 255), "Turbo"), "nano": ((200, 205, 220), (255, 90, 120), "Nano")},
    "fruits": {"apple": ((235, 60, 70), (110, 200, 80), "Appy"), "orange": ((255, 150, 40), (90, 180, 70), "Sunny-O"),
               "lemon": ((255, 230, 70), (120, 200, 80), "Zesty"), "melon": ((110, 200, 90), (255, 110, 120), "Melo"),
               "grape": ((150, 90, 210), (120, 190, 80), "Grapey"), "berry": ((240, 70, 90), (90, 190, 80), "Berry"),
               "peach": ((255, 175, 140), (110, 190, 80), "Peachy"), "blue": ((90, 120, 230), (130, 200, 90), "Bloo"),
               "coco": ((150, 100, 70), (250, 245, 235), "Coco-Nut"), "lime": ((160, 220, 70), (90, 170, 60), "Limo")},
    "monsters": {"grub": ((140, 220, 90), (255, 240, 120), "Grub"), "fang": ((170, 90, 230), (255, 255, 255), "Fang"),
                 "blip": ((90, 200, 255), (255, 150, 200), "Blip"), "horn": ((255, 110, 90), (255, 230, 170), "Horno"),
                 "fuzz": ((255, 170, 60), (130, 80, 200), "Fuzz"), "ooze": ((120, 240, 200), (60, 140, 120), "Ooze"),
                 "gloop": ((255, 120, 200), (120, 70, 160), "Gloop"), "spike": ((120, 130, 255), (255, 220, 90), "Spike")},
    "candy": {"gum": ((255, 120, 170), (255, 255, 255), "Gummy"), "mint": ((120, 230, 200), (255, 255, 255), "Minty"),
              "choco": ((140, 90, 60), (255, 180, 200), "Choco"), "taffy": ((255, 200, 90), (255, 120, 120), "Taffy"),
              "berrypop": ((200, 110, 255), (255, 240, 120), "Popsy"), "cola": ((120, 180, 255), (255, 255, 255), "Fizzy")},
}
GAME_WORLD = {"race": "animals", "battle": "robots", "plinko": "fruits", "rings": "monsters", "colorwar": "candy"}
_WORLD_OF = {k: w for w, d in WORLDS.items() for k in d}


def roster(seed, n, world="animals"):
    sp = list(SPECIES) if world == "animals" else list(WORLDS[world])
    random.Random(seed).shuffle(sp)
    sp = (sp * (n // len(sp) + 1))[:n]
    return [Character(s, seed + i) for i, s in enumerate(sp)]


class Character:
    def __init__(self, species: str, seed: int = 0, color=None):
        self.species = species
        self.world = _WORLD_OF.get(species, "animals")
        if self.world == "animals":
            self.name = NAMES[species]
            self.color, self.accent = SPECIES[species]
        else:
            self.color, self.accent, self.name = WORLDS[self.world][species]
        if color:
            self.color = color
        self.rng = random.Random(seed)
        self.squash = Spring(0.0, k=260, damp=11)
        self.mouth = Spring(0.0, k=120, damp=10)
        self.lx, self.ly = 0.0, 0.0
        self.tilt = 0.0
        self.next_blink = self.rng.uniform(0.5, 3.0)
        self.blink_t = -1.0
        self.expr = "happy"
        self.expr_until = 0.0
        self.t = 0.0
        self.crown = False

    # ---------------------------------------------------------------- motion state
    def hit(self, strength=1.0):
        """Called on a collision: squash + open mouth."""
        s = clamp(strength, 0, 2.5)
        self.squash.kick(4.5 * s)
        self.mouth.kick(9 * s)

    def feel(self, expr, seconds=0.8):
        self.expr, self.expr_until = expr, self.t + seconds

    def update(self, dt, vx=0.0, vy=0.0):
        self.t += dt
        self.squash.step(dt)
        self.mouth.step(dt)
        sp = math.hypot(vx, vy)
        tx, ty = (vx / sp, vy / sp) if sp > 30 else (0.0, 0.15)
        k = min(1.0, dt * 8)
        self.lx += (tx - self.lx) * k
        self.ly += (ty - self.ly) * k
        self.tilt += (clamp(vx * 0.02, -18, 18) - self.tilt) * min(1.0, dt * 6)
        if self.t >= self.next_blink:
            self.blink_t = self.t
            self.next_blink = self.t + self.rng.uniform(1.8, 4.2)
        if self.expr_until and self.t > self.expr_until and self.expr not in ("ko", "win"):
            self.expr, self.expr_until = "happy", 0.0

    # ---------------------------------------------------------------- drawing
    def draw(self, c, x, y, r, alpha=255, angle=None):
        sq = clamp(self.squash.x, -0.35, 0.35)
        c.save()
        c.translate(x, y)
        # soft contact shadow
        sh = skia.Paint(AntiAlias=True, Color=skia.Color(0, 0, 0, int(alpha * 0.22)),
                        MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, r * 0.18))
        c.drawOval(skia.Rect.MakeXYWH(-r * 0.85, r * 0.72, r * 1.7, r * 0.42), sh)
        c.rotate(self.tilt if angle is None else angle)
        c.scale(1 + sq * 0.9, 1 - sq)
        self._ears(c, r, alpha)
        self._body(c, r, alpha)
        self._face(c, r, alpha)
        if self.crown:
            self._crown(c, r, alpha)
        c.restore()

    def _p(self, col, alpha, **kw):
        return skia.Paint(AntiAlias=True, Color=rgb(col, alpha), **kw)

    def _ink(self, alpha, w):
        return skia.Paint(AntiAlias=True, Color=rgb(INK, alpha), Style=skia.Paint.kStroke_Style, StrokeWidth=w,
                          StrokeCap=skia.Paint.kRound_Cap, StrokeJoin=skia.Paint.kRound_Join)

    def _body(self, c, r, a):
        if self.world != "animals":
            return self._body_world(c, r, a)
        col = self.color
        sh = skia.GradientShader.MakeRadial(skia.Point(-r * 0.35, -r * 0.45), r * 1.55,
                                            [rgb(lighten(col, 0.35), a), rgb(col, a), rgb(darken(col, 0.28), a)],
                                            [0.0, 0.55, 1.0])
        c.drawCircle(0, 0, r, skia.Paint(AntiAlias=True, Shader=sh))
        c.drawCircle(0, 0, r, self._ink(a, max(2.5, r * 0.07)))
        s = self.species
        if s == "penguin":
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.68, -r * 0.55, r * 1.36, r * 1.45), self._p(self.accent, a))
        if s in ("fox",):
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.62, r * 0.05, r * 1.24, r * 0.8), self._p(self.accent, a))
        if s in ("bear", "koala"):
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.36, r * 0.08, r * 0.72, r * 0.5), self._p(lighten(self.accent, 0.1), a))
        if s == "panda":
            for sx in (-1, 1):
                c.save()
                c.translate(sx * r * 0.36, -r * 0.05)
                c.rotate(sx * -25)
                c.drawOval(skia.Rect.MakeXYWH(-r * 0.24, -r * 0.3, r * 0.48, r * 0.6), self._p(self.accent, a))
                c.restore()
        if s == "chick":  # little tuft
            p = skia.Path()
            p.moveTo(-r * 0.12, -r * 0.95)
            p.quadTo(-r * 0.2, -r * 1.35, r * 0.02, -r * 1.2)
            p.quadTo(r * 0.12, -r * 1.4, r * 0.16, -r * 0.95)
            c.drawPath(p, self._p(darken(self.color, 0.08), a))
            c.drawPath(p, self._ink(a, r * 0.05))
        if s == "alien":
            c.drawLine(0, -r, r * 0.15, -r * 1.35, self._ink(a, r * 0.07))
            c.drawCircle(r * 0.15, -r * 1.4, r * 0.13, self._p(self.accent, a))
            c.drawCircle(r * 0.15, -r * 1.4, r * 0.13, self._ink(a, r * 0.04))
        # glossy highlight
        c.drawOval(skia.Rect.MakeXYWH(-r * 0.62, -r * 0.78, r * 0.55, r * 0.32),
                   skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, int(a * 0.45))))

    def _ears(self, c, r, a):
        if self.world != "animals":
            return self._behind_world(c, r, a)
        s, col, acc = self.species, self.color, self.accent
        ink = self._ink(a, max(2, r * 0.06))
        if s in ("cat", "fox", "pig"):
            for sx in (-1, 1):
                p = skia.Path()
                h = 0.55 if s != "pig" else 0.35
                p.moveTo(sx * r * 0.25, -r * 0.8)
                p.lineTo(sx * r * 0.78, -r * (0.95 + h))
                p.lineTo(sx * r * 0.85, -r * 0.35)
                p.close()
                c.drawPath(p, self._p(darken(col, 0.05), a))
                c.drawPath(p, ink)
                q = skia.Path()
                q.moveTo(sx * r * 0.42, -r * 0.75)
                q.lineTo(sx * r * 0.74, -r * (0.85 + h * 0.75))
                q.lineTo(sx * r * 0.76, -r * 0.5)
                q.close()
                inner = (40, 30, 30) if s == "fox" else (255, 160, 180) if s == "cat" else darken(acc, 0.1)
                c.drawPath(q, self._p(inner, a))
        elif s in ("bear", "panda", "mouse", "koala"):
            big = {"mouse": 0.5, "koala": 0.48, "bear": 0.3, "panda": 0.3}[s]
            ec = acc if s == "panda" else col
            for sx in (-1, 1):
                cx, cy = sx * r * 0.7, -r * 0.72
                c.drawCircle(cx, cy, r * big, self._p(darken(ec, 0.05), a))
                c.drawCircle(cx, cy, r * big, ink)
                if s != "panda":
                    c.drawCircle(cx, cy, r * big * 0.55, self._p(acc if s != "bear" else lighten(acc, 0.1), a))
        elif s == "bunny":
            for sx in (-1, 1):
                c.save()
                c.translate(sx * r * 0.38, -r * 1.05)
                c.rotate(sx * 12 + math.sin(self.t * 3 + sx) * 4)
                c.drawOval(skia.Rect.MakeXYWH(-r * 0.2, -r * 0.6, r * 0.4, r * 1.0), self._p(col, a))
                c.drawOval(skia.Rect.MakeXYWH(-r * 0.2, -r * 0.6, r * 0.4, r * 1.0), ink)
                c.drawOval(skia.Rect.MakeXYWH(-r * 0.1, -r * 0.45, r * 0.2, r * 0.75), self._p(acc, a))
                c.restore()
        elif s == "frog":
            for sx in (-1, 1):
                c.drawCircle(sx * r * 0.42, -r * 0.62, r * 0.36, self._p(col, a))
                c.drawCircle(sx * r * 0.42, -r * 0.62, r * 0.36, ink)

    def _face(self, c, r, a):
        if self.world == "robots" and self.expr not in ("win", "ko", "dizzy"):
            return self._robot_face(c, r, a)
        e = self.expr
        blink = 0.0
        if self.blink_t >= 0 and self.t - self.blink_t < 0.14:
            blink = 1 - abs((self.t - self.blink_t) / 0.07 - 1)
        ey = -r * (0.62 if self.species == "frog" else 0.1)
        ex = r * (0.42 if self.species == "frog" else 0.36)
        cyclops = self.species in ("grub", "blip", "ooze")
        ink = self._ink(a, max(2.5, r * 0.08))
        for sx in ((0,) if cyclops else (-1, 1)):
            cx = sx * ex
            if cyclops and e not in ("win", "ko", "dizzy"):
                big_r = r * 0.36
                c.drawCircle(cx, ey - r * 0.05, big_r, self._p((255, 255, 255), a))
                c.drawCircle(cx, ey - r * 0.05, big_r, self._ink(a, max(2, r * 0.05)))
                if blink < 0.6:
                    pr = r * (0.11 if e == "scared" else 0.18)
                    px, py = cx + self.lx * r * 0.12, ey - r * 0.05 + self.ly * r * 0.12
                    c.drawCircle(px, py, pr, self._p(INK, a))
                    c.drawCircle(px - pr * 0.35, py - pr * 0.4, pr * 0.35, self._p((255, 255, 255), a))
                else:
                    c.drawLine(cx - big_r, ey, cx + big_r, ey, self._ink(a, r * 0.07))
                continue
            if e == "win":  # happy ^ ^ eyes
                p = skia.Path()
                p.moveTo(cx - r * 0.15, ey + r * 0.05)
                p.quadTo(cx, ey - r * 0.18, cx + r * 0.15, ey + r * 0.05)
                c.drawPath(p, ink)
                continue
            if e in ("ko", "dizzy"):
                if e == "ko":
                    d = r * 0.12
                    c.drawLine(cx - d, ey - d, cx + d, ey + d, ink)
                    c.drawLine(cx - d, ey + d, cx + d, ey - d, ink)
                else:
                    p = skia.Path()
                    for i in range(28):
                        ang = i * 0.5 + self.t * 9 * sx
                        rr = r * 0.01 + r * 0.006 * i
                        (p.moveTo if i == 0 else p.lineTo)(cx + math.cos(ang) * rr, ey + math.sin(ang) * rr)
                    c.drawPath(p, self._ink(a, max(2, r * 0.05)))
                continue
            big = 1.25 if e == "scared" else 1.0
            sw, shh = r * 0.2 * big, r * 0.25 * big * (1 - 0.9 * blink)
            c.drawOval(skia.Rect.MakeXYWH(cx - sw, ey - shh, sw * 2, shh * 2), self._p((255, 255, 255), a))
            c.drawOval(skia.Rect.MakeXYWH(cx - sw, ey - shh, sw * 2, shh * 2), self._ink(a, max(1.5, r * 0.04)))
            if blink < 0.6:
                pr = r * (0.075 if e == "scared" else 0.12)
                px, py = cx + self.lx * r * 0.08, ey + self.ly * r * 0.08
                c.drawCircle(px, py, pr, self._p(INK, a))
                c.drawCircle(px - pr * 0.35, py - pr * 0.4, pr * 0.38, self._p((255, 255, 255), a))
            if e == "angry":
                c.drawLine(cx - sx * r * 0.2, ey - r * 0.36, cx + sx * r * 0.14, ey - r * 0.24, ink)
        # cheeks
        c.drawOval(skia.Rect.MakeXYWH(-r * 0.66, r * 0.12, r * 0.26, r * 0.15),
                   skia.Paint(AntiAlias=True, Color=skia.Color(255, 110, 140, int(a * (0.7 if e == "win" else 0.45)))))
        c.drawOval(skia.Rect.MakeXYWH(r * 0.4, r * 0.12, r * 0.26, r * 0.15),
                   skia.Paint(AntiAlias=True, Color=skia.Color(255, 110, 140, int(a * (0.7 if e == "win" else 0.45)))))
        # nose / beak / snout
        s = self.species
        my = r * 0.3
        if s in ("chick", "penguin"):
            p = skia.Path()
            p.moveTo(-r * 0.13, r * 0.12)
            p.lineTo(r * 0.13, r * 0.12)
            p.lineTo(0, r * 0.3)
            p.close()
            c.drawPath(p, self._p((255, 160, 40), a))
            c.drawPath(p, self._ink(a, r * 0.04))
            my = r * 0.42
        elif s == "pig":
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.2, r * 0.08, r * 0.4, r * 0.26), self._p(self.accent, a))
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.2, r * 0.08, r * 0.4, r * 0.26), self._ink(a, r * 0.04))
            for sx in (-1, 1):
                c.drawCircle(sx * r * 0.07, r * 0.21, r * 0.035, self._p(INK, a))
            my = r * 0.45
        elif s == "koala":
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.13, r * 0.02, r * 0.26, r * 0.3), self._p((60, 60, 70), a))
            my = r * 0.45
        elif s != "frog":
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.07, r * 0.12, r * 0.14, r * 0.09), self._p(INK, a))
        if s == "cat":
            for sx in (-1, 1):
                for k in (-1, 1):
                    c.drawLine(sx * r * 0.45, r * 0.22 + k * r * 0.05, sx * r * 0.85, r * 0.17 + k * r * 0.11,
                               self._ink(a * 0.7, r * 0.025))
        # mouth
        op = clamp(self.mouth.x * 0.08, 0, 1)
        if e == "scared" or op > 0.35:
            h = r * (0.14 + 0.1 * op)
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.1, my - h * 0.4, r * 0.2, h), self._p((120, 30, 50), a))
            c.drawOval(skia.Rect.MakeXYWH(-r * 0.1, my - h * 0.4, r * 0.2, h), self._ink(a, r * 0.04))
        elif e in ("win", "happy") and (e == "win" or s == "frog"):
            p = skia.Path()
            w = r * (0.32 if s == "frog" else 0.24)
            p.moveTo(-w, my - r * 0.04)
            p.quadTo(0, my + r * 0.32, w, my - r * 0.04)
            p.close()
            c.drawPath(p, self._p((150, 40, 60), a))
            c.drawPath(p, self._ink(a, r * 0.045))
        elif e == "angry" or e == "ko":
            c.drawLine(-r * 0.14, my + r * 0.04, r * 0.14, my + r * 0.04, self._ink(a, r * 0.06))
        else:
            p = skia.Path()
            p.moveTo(-r * 0.14, my)
            p.quadTo(-r * 0.07, my + r * 0.1, 0, my)
            p.quadTo(r * 0.07, my + r * 0.1, r * 0.14, my)
            c.drawPath(p, self._ink(a, r * 0.055))
        if self.world == "monsters" and self.species in ("fang", "horn", "spike", "fuzz"):
            for sx in (-1, 1):
                p = skia.Path()
                p.moveTo(sx * r * 0.08, my - r * 0.01)
                p.lineTo(sx * r * 0.17, my - r * 0.01)
                p.lineTo(sx * r * 0.125, my + r * 0.13)
                p.close()
                c.drawPath(p, self._p((255, 255, 255), a))
                c.drawPath(p, self._ink(a, r * 0.025))
        if e == "scared":  # sweat drop
            p = skia.Path()
            p.moveTo(r * 0.75, -r * 0.45)
            p.quadTo(r * 0.92, -r * 0.15, r * 0.75, -r * 0.1)
            p.quadTo(r * 0.58, -r * 0.15, r * 0.75, -r * 0.45)
            c.drawPath(p, self._p((120, 200, 255), a))

    # ---------------------------------------------------------------- other worlds
    def _behind_world(self, c, r, a):
        w, s, col, acc = self.world, self.species, self.color, self.accent
        ink = self._ink(a, max(2, r * 0.06))
        if w == "robots":
            c.drawLine(0, -r * 0.95, 0, -r * 1.35, self._ink(a, r * 0.08))
            glow = 0.5 + 0.5 * math.sin(self.t * 6 + hash(s) % 7)
            c.drawCircle(0, -r * 1.42, r * 0.14, self._p(lighten(acc, 0.4 * glow), a))
            c.drawCircle(0, -r * 1.42, r * 0.14, self._ink(a, r * 0.04))
            for sx in (-1, 1):  # bolt ears
                rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(sx * r * 1.02 - r * 0.14, -r * 0.25, r * 0.28, r * 0.5), r * 0.08, r * 0.08)
                c.drawRRect(rr, self._p(darken(col, 0.25), a))
                c.drawRRect(rr, ink)
        elif w == "fruits":
            if s in ("melon", "coco", "blue"):
                return
            c.drawLine(0, -r * 0.9, r * 0.08, -r * 1.22, self._ink(a, r * 0.09))  # stem
            p = skia.Path()  # leaf
            p.moveTo(r * 0.06, -r * 1.12)
            p.quadTo(r * 0.45, -r * 1.45, r * 0.62, -r * 1.05)
            p.quadTo(r * 0.3, -r * 0.95, r * 0.06, -r * 1.12)
            c.drawPath(p, self._p(acc, a))
            c.drawPath(p, self._ink(a, r * 0.04))
        elif w == "monsters":
            if s in ("horn", "fang", "spike", "gloop"):
                for sx in (-1, 1):
                    p = skia.Path()
                    p.moveTo(sx * r * 0.28, -r * 0.82)
                    p.quadTo(sx * r * 0.75, -r * 1.25, sx * r * 0.72, -r * 1.42)
                    p.quadTo(sx * r * 0.55, -r * 1.05, sx * r * 0.62, -r * 0.62)
                    p.close()
                    c.drawPath(p, self._p(acc, a))
                    c.drawPath(p, ink)
            if s in ("fuzz", "spike", "grub"):  # spiky / fuzzy outline
                p = skia.Path()
                k = 18
                for i in range(k * 2):
                    rr = r * (1.16 if i % 2 == 0 else 0.96)
                    ang = i * math.pi / k + self.t * 0.6
                    (p.moveTo if i == 0 else p.lineTo)(math.cos(ang) * rr, math.sin(ang) * rr)
                p.close()
                c.drawPath(p, self._p(darken(col, 0.15), a))
                c.drawPath(p, ink)
        elif w == "candy":
            for sx in (-1, 1):  # wrapper twists
                p = skia.Path()
                p.moveTo(sx * r * 0.92, 0)
                p.lineTo(sx * r * 1.45, -r * 0.42)
                p.lineTo(sx * r * 1.45, r * 0.42)
                p.close()
                c.drawPath(p, self._p(acc if acc != (255, 255, 255) else lighten(col, 0.5), a))
                c.drawPath(p, ink)

    def _body_world(self, c, r, a):
        w, s, col, acc = self.world, self.species, self.color, self.accent
        ink = self._ink(a, max(2.5, r * 0.07))
        if w == "robots":
            sh = skia.GradientShader.MakeLinear([skia.Point(0, -r), skia.Point(0, r)],
                                                [rgb(lighten(col, 0.45), a), rgb(col, a), rgb(darken(col, 0.35), a)], [0, 0.45, 1])
            rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-r, -r * 0.95, r * 2, r * 1.9), r * 0.45, r * 0.45)
            c.drawRRect(rr, skia.Paint(AntiAlias=True, Shader=sh))
            c.drawRRect(rr, ink)
            c.drawLine(-r * 0.7, r * 0.55, r * 0.7, r * 0.55, self._ink(a * 0.5, r * 0.04))
            for x, y in ((-0.78, -0.72), (0.78, -0.72), (-0.78, 0.72), (0.78, 0.72)):
                c.drawCircle(r * x, r * y, r * 0.06, self._p(darken(col, 0.45), a))
        else:
            sq = 1.0 if s not in ("lemon",) else 0.86
            sh = skia.GradientShader.MakeRadial(skia.Point(-r * 0.35, -r * 0.45), r * 1.55,
                                                [rgb(lighten(col, 0.35), a), rgb(col, a), rgb(darken(col, 0.28), a)],
                                                [0.0, 0.55, 1.0])
            rect = skia.Rect.MakeXYWH(-r, -r * sq, r * 2, r * 2 * sq)
            c.drawOval(rect, skia.Paint(AntiAlias=True, Shader=sh))
            if s == "melon":
                for k in (-0.55, -0.18, 0.18, 0.55):
                    c.drawLine(r * k, -r * 0.95, r * k * 1.15, r * 0.95, self._ink(a * 0.35, r * 0.12))
            if s == "berry":
                for k in range(14):
                    ang = k * 2.4
                    rad = r * (0.25 + 0.6 * ((k * 37) % 10) / 10)
                    c.drawOval(skia.Rect.MakeXYWH(math.cos(ang) * rad - r * 0.04, math.sin(ang) * rad - r * 0.06,
                                                  r * 0.08, r * 0.12), self._p((255, 235, 140), a))
            if s == "coco":
                c.drawCircle(0, r * 0.1, r * 0.62, self._p(acc, a))
            if w == "candy":
                cols = [(255, 255, 255), (255, 230, 90), (120, 220, 255), (255, 140, 190), (150, 240, 140)]
                for k in range(16):
                    ang = k * 2.39996
                    rad = r * (0.35 + 0.5 * ((k * 53) % 10) / 10)
                    x, y = math.cos(ang) * rad, math.sin(ang) * rad * 0.9
                    if abs(y + r * 0.1) < r * 0.33 and abs(x) < r * 0.6:
                        continue  # keep the face clean
                    c.save()
                    c.translate(x, y)
                    c.rotate(k * 47)
                    c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-r * 0.08, -r * 0.025, r * 0.16, r * 0.05),
                                                      r * 0.025, r * 0.025), self._p(cols[k % len(cols)], a))
                    c.restore()
            if w == "monsters" and s in ("gloop", "ooze"):  # drippy bottom
                for k in (-0.5, 0.0, 0.45):
                    c.drawOval(skia.Rect.MakeXYWH(r * k - r * 0.13, r * 0.72, r * 0.26, r * 0.42), self._p(col, a))
            c.drawOval(rect, ink)
            if s == "peach":
                p = skia.Path()
                p.moveTo(0, -r * 0.95)
                p.quadTo(-r * 0.25, -r * 0.45, -r * 0.05, -r * 0.2)
                c.drawPath(p, self._ink(a * 0.5, r * 0.04))
        c.drawOval(skia.Rect.MakeXYWH(-r * 0.62, -r * 0.78, r * 0.55, r * 0.32),
                   skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, int(a * 0.45))))

    def _robot_face(self, c, r, a):
        e = self.expr
        # dark visor with two LED eyes
        vis = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-r * 0.72, -r * 0.42, r * 1.44, r * 0.62), r * 0.25, r * 0.25)
        c.drawRRect(vis, self._p((25, 30, 45), a))
        c.drawRRect(vis, self._ink(a, r * 0.04))
        led = lighten(self.accent, 0.2) if e != "angry" else (255, 80, 80)
        blink = self.blink_t >= 0 and self.t - self.blink_t < 0.12
        for sx in (-1, 1):
            cx = sx * r * 0.32 + self.lx * r * 0.08
            h = r * (0.06 if blink else (0.3 if e == "scared" else 0.24))
            glow = skia.Paint(AntiAlias=True, Color=rgb(led, int(a * 0.6)), MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, r * 0.08))
            rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(cx - r * 0.12, -r * 0.11 - h / 2, r * 0.24, h), r * 0.08, r * 0.08)
            c.drawRRect(rr, glow)
            c.drawRRect(rr, self._p(led, a))
            if e == "angry":
                c.drawLine(cx - sx * r * 0.18, -r * 0.36, cx + sx * r * 0.12, -r * 0.27, self._ink(a, r * 0.06))
        # speaker-grille mouth
        op = clamp(self.mouth.x * 0.08, 0, 1)
        mh = r * (0.1 + 0.15 * op + (0.12 if e == "scared" else 0))
        c.drawRRect(skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(-r * 0.28, r * 0.36 - mh / 2, r * 0.56, mh), r * 0.05, r * 0.05),
                    self._p((40, 40, 55), a))
        for k in (-0.14, 0.0, 0.14):
            c.drawLine(r * k, r * 0.36 - mh / 2 + 2, r * k, r * 0.36 + mh / 2 - 2, self._p(led, a, StrokeWidth=r * 0.03))

    def _crown(self, c, r, a):
        p = skia.Path()
        y0 = -r * 0.92
        pts = [(-0.45, 0), (-0.5, -0.5), (-0.22, -0.22), (0, -0.62), (0.22, -0.22), (0.5, -0.5), (0.45, 0)]
        p.moveTo(-r * 0.45, y0)
        for px, py in pts[1:]:
            p.lineTo(r * px, y0 + r * py)
        p.close()
        c.drawPath(p, skia.Paint(AntiAlias=True, Shader=skia.GradientShader.MakeLinear(
            [skia.Point(0, y0 - r * 0.6), skia.Point(0, y0)], [rgb((255, 240, 120), a), rgb((240, 170, 20), a)])))
        c.drawPath(p, self._ink(a, r * 0.05))
        for px in (-0.5, 0, 0.5):
            c.drawCircle(r * px, y0 + r * (-0.55 if px else -0.66), r * 0.07, skia.Paint(AntiAlias=True, Color=rgb((255, 80, 110), a)))
