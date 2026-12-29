"""Shared pieces for the 2D elimination games (spintop, hexagon, funnel, tower, lava): the frame loop plumbing,
standings panel, score pop-ups, 3-2-1-GO with voice, the winner card and the final write (audio, video, thumbnail)."""
import math
import random
from pathlib import Path

import skia

from .characters import roster
from .engine import (FPS, H, W, Canvas, Highlight, Mixer, Particles, Video, add_cover, clamp, ease_back, rgb, rrect,
                     text)


class Game:
    def __init__(self, seed: int, out: Path, level: int, sim: bool, total: float, world: str, n: int):
        self.rng = random.Random(seed)
        self.seed, self.out, self.level, self.sim, self.total = seed, out, level, sim, total
        self.mix = Mixer(total + 8, seed)
        self.vid = None if sim else Video(out / "video.mp4")
        self.hl = Highlight()
        self.cv = Canvas()
        self.c = self.cv.c
        self.fx = Particles(seed)
        self.chars = roster(seed, n, world)
        self.pops = []
        self.shake = 0.0
        self.out_order = []          # eliminated characters, first out first
        self.winner = None
        self.end_t = None
        self.dt = 1 / FPS

    # ------------------------------------------------------------------ events
    def pop(self, x, y, s, col=(255, 235, 120), size=54):
        self.pops.append([x, y, s, 0.0, col, size])

    def eliminate(self, ch, t, why="OUT!", x=None, y=None):
        if ch in self.out_order or ch is self.winner:
            return
        self.out_order.append(ch)
        ch.feel("ko", 99)
        self.mix.play(t, "down", 0.6, gap=0.0)
        if x is not None:
            self.pop(x, y, f"{ch.name} {why}", (255, 120, 120), 46)
            self.fx.burst(x, y, ch.color, n=30, speed=600, life=0.8)
        self.shake = max(self.shake, 0.5)

    def finish_round(self, t, winner):
        if self.end_t is not None:
            return
        self.winner, self.end_t = winner, t
        if winner:
            winner.crown = True
            winner.feel("win", 99)
        self.mix.play(t, "win", 0.9, pitch=1.0, gap=0.0)
        self.fx.confetti(200)

    def countdown(self, t, go):
        for k, f in ((1.5, "vo_3.ogg"), (1.0, "vo_2.ogg"), (0.5, "vo_1.ogg"), (0.0, "vo_go.ogg")):
            if abs(t - (go - k)) < self.dt / 2:
                self.mix.play(t, f, 1.0, pitch=1.0, gap=0.0)

    def step(self, dt):
        self.fx.step(dt)
        for p in self.pops:
            p[3] += dt
        self.pops[:] = [p for p in self.pops if p[3] < 1.1]
        self.shake = max(0.0, self.shake - dt * 3)

    # ------------------------------------------------------------------ drawing
    def draw_pops(self, c):
        for x, y, s, age, col, size in self.pops:
            text(c, s, x, y - age * 80, size, fill=col, alpha=int(255 * clamp((1.1 - age) * 2, 0, 1)), scale=ease_back(age / 0.25))

    def standings(self, c, title, y0=175, right=None):
        """names list: alive bright, out crossed; optional right-hand value per character."""
        n = len(self.chars)
        rrect(c, 24, y0, 340, 30 + n * 52, 22, (15, 10, 40), alpha=170)
        for k, ch in enumerate(self.chars):
            y = y0 + 40 + k * 52
            out = ch in self.out_order
            c.drawCircle(52, y, 14, skia.Paint(AntiAlias=True, Color=rgb((110, 110, 120) if out else ch.color)))
            text(c, ch.name, 78, y, 32, fill=(140, 140, 155) if out else (255, 255, 255), align="left", sw=5, shadow=False)
            if out:
                c.drawLine(74, y + 2, 340, y + 2, skia.Paint(AntiAlias=True, Color=skia.Color(255, 80, 90), StrokeWidth=5))
            elif right:
                text(c, right(ch), 352, y, 28, fill=(255, 225, 90), align="right", sw=4, shadow=False)
        rrect(c, W / 2 - 230, 70, 460, 76, 38, (40, 30, 90), alpha=220)
        text(c, title, W / 2, 106, 40)

    def go_text(self, c, t, go):
        if go - 1.5 <= t < go + 0.6:
            n = math.ceil((go - t) / 0.5) if t < go else 0
            text(c, str(n) if n else "GO!", W / 2, H * 0.45, 230, fill=(255, 228, 90) if n else (120, 255, 140))

    def winner_card(self, c, t, sub="Did you pick right? Comment!"):
        if self.end_t is None:
            return
        k = ease_back((t - self.end_t) / 0.45)
        c.save()
        c.translate(W / 2, H * 0.3)
        c.scale(k, k)
        rrect(c, -380, -150, 760, 300, 50, (15, 10, 35), alpha=215)
        text(c, "WINNER!", 0, -45, 120, fill=(255, 225, 70))
        text(c, self.winner.name.upper() if self.winner else "NOBODY", 0, 70, 90, fill=self.winner.color if self.winner else (255, 120, 120))
        c.restore()
        if t - self.end_t > 2.0:
            text(c, sub, W / 2, H - 260, 54)

    # ------------------------------------------------------------------ output
    def frame(self):
        if not self.sim:
            self.vid.add(self.cv)

    def write(self, info: dict) -> dict:
        if self.sim:
            return info
        dur = self.vid.n / FPS
        self.mix.buf = self.mix.buf[: int((dur + 0.2) * 44100)]
        self.mix.write(self.out / "audio.wav")
        self.vid.finish(self.out / "audio.wav")
        thumb = self.hl.save(self.out / "thumb.jpg")
        if thumb:
            add_cover(self.out / "video.mp4", thumb)
        return {**info, "level": self.level, "winner": self.winner.name if self.winner else None, "seconds": round(dur, 1),
                "won": True, "racers": len(self.chars)}
