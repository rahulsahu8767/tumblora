"""Arena engine: 60 fps anti-aliased rendering (Skia straight into a numpy buffer), an ffmpeg video pipe,
a sample-based sound mixer (Kenney CC0 sounds) and small motion helpers (easing, springs, particles, text)."""
import math
import os
import random
import subprocess
import wave
from pathlib import Path

import numpy as np
import skia

W, H, FPS, SR = 1080, 1920, 60, 44100
HERE = Path(__file__).resolve().parent
SFX = HERE / "assets" / "sfx"
MUSIC = HERE.parent / "storytoon" / "assets" / "music"  # Kevin MacLeod (incompetech.com), CC BY 4.0
MUSIC_FOR = {"race": "Monkeys_Spinning_Monkeys.mp3", "battle": "Sneaky_Snitch.mp3", "plinko": "Fluffing_a_Duck.mp3",
             "rings": "Carefree.mp3", "colorwar": "Happy_Alley.mp3"}
FONTS = HERE / "assets" / "fonts"


def ffmpeg() -> str:
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        return "ffmpeg"


FF = ffmpeg()


# ------------------------------------------------------------------ colour + maths
def rgb(c, a=255):
    return skia.Color(int(c[0]), int(c[1]), int(c[2]), int(a))


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def lighten(c, t):
    return mix(c, (255, 255, 255), t)


def darken(c, t):
    return mix(c, (0, 0, 0), t)


def clamp(x, a, b):
    return a if x < a else b if x > b else x


def ease_out(t):
    t = clamp(t, 0, 1)
    return 1 - (1 - t) ** 3


def ease_in_out(t):
    t = clamp(t, 0, 1)
    return 3 * t * t - 2 * t * t * t


def ease_back(t):  # overshoots a little then settles: a "pop"
    t = clamp(t, 0, 1)
    c1, c3 = 1.70158, 2.70158
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2


class Spring:
    """Critically-damped-ish spring for squash/stretch and smooth camera moves."""

    def __init__(self, value=0.0, k=180.0, damp=14.0):
        self.x, self.v, self.target, self.k, self.d = value, 0.0, value, k, damp

    def kick(self, v):
        self.v += v

    def step(self, dt):
        a = -self.k * (self.x - self.target) - self.d * self.v
        self.v += a * dt
        self.x += self.v * dt
        return self.x


# ------------------------------------------------------------------ canvas
_ARR = {}  # skia canvas -> its numpy pixels (lets us blit a cached background with a fast numpy copy)


class Canvas:
    """A 1080x1920 Skia canvas drawing straight into a BGRA numpy buffer (no copies)."""

    def __init__(self):
        self.arr = np.zeros((H, W, 4), np.uint8)
        self.surface = skia.Surface(self.arr)
        self.c = self.surface.getCanvas()
        _ARR[id(self.c)] = self.arr

    def bytes(self) -> bytes:
        return self.arr.tobytes()


_TF = {}


def typeface(name="LuckiestGuy-Regular.ttf"):
    if name not in _TF:
        p = FONTS / name
        _TF[name] = skia.Typeface.MakeFromFile(str(p)) if p.exists() else skia.Typeface("Arial", skia.FontStyle.Bold())
    return _TF[name]


def text(c, s, x, y, size, fill=(255, 255, 255), stroke=(25, 20, 45), sw=None, face="LuckiestGuy-Regular.ttf",
         align="center", alpha=255, scale=1.0, shadow=True):
    """Big cartoon text with a thick outline and a soft drop shadow."""
    s = str(s)
    font = skia.Font(typeface(face), size * scale)
    font.setEdging(skia.Font.Edging.kAntiAlias)
    w = font.measureText(s)
    if align == "center":
        x -= w / 2
    elif align == "right":
        x -= w
    y += size * scale * 0.36
    sw = size * 0.16 * scale if sw is None else sw
    if shadow:
        sp = skia.Paint(AntiAlias=True, Color=skia.Color(0, 0, 0, int(alpha * 0.35)),
                        MaskFilter=skia.MaskFilter.MakeBlur(skia.kNormal_BlurStyle, 6))
        c.drawString(s, x + 4, y + 8, font, sp)
    if stroke and sw > 0:
        p = skia.Paint(AntiAlias=True, Color=rgb(stroke, alpha), Style=skia.Paint.kStroke_Style, StrokeWidth=sw,
                       StrokeJoin=skia.Paint.kRound_Join)
        c.drawString(s, x, y, font, p)
    c.drawString(s, x, y, font, skia.Paint(AntiAlias=True, Color=rgb(fill, alpha)))
    return w


def text_width(s, size, face="LuckiestGuy-Regular.ttf"):
    return skia.Font(typeface(face), size).measureText(str(s))


def rrect(c, x, y, w, h, r, fill, alpha=255, stroke=None, sw=4):
    rr = skia.RRect.MakeRectXY(skia.Rect.MakeXYWH(x, y, w, h), r, r)
    c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=rgb(fill, alpha)))
    if stroke:
        c.drawRRect(rr, skia.Paint(AntiAlias=True, Color=rgb(stroke, alpha), Style=skia.Paint.kStroke_Style, StrokeWidth=sw))


def pill(c, cx, cy, s, size, bg, fg=(255, 255, 255), alpha=255, face="LuckiestGuy-Regular.ttf"):
    w = text_width(s, size, face) + size * 1.1
    h = size * 1.55
    rrect(c, cx - w / 2, cy - h / 2 + 5, w, h, h / 2, darken(bg, 0.35), alpha)
    rrect(c, cx - w / 2, cy - h / 2, w, h, h / 2, bg, alpha)
    text(c, s, cx, cy, size, fill=fg, stroke=darken(bg, 0.45), sw=size * 0.1, face=face, alpha=alpha, shadow=False)


_BG = {}


def _bg_image(top, bottom):
    key = (tuple(top), tuple(bottom))
    if key not in _BG:
        arr = np.zeros((H, W, 4), np.uint8)
        s = skia.Surface(arr)
        cc = s.getCanvas()
        p = skia.Paint(Shader=skia.GradientShader.MakeLinear([skia.Point(0, 0), skia.Point(0, H)], [rgb(top), rgb(bottom)]))
        cc.drawRect(skia.Rect.MakeWH(W, H), p)
        vg = skia.Paint(Shader=skia.GradientShader.MakeRadial(skia.Point(W / 2, H * 0.45), H * 0.75,
                                                              [skia.Color(0, 0, 0, 0), skia.Color(0, 0, 0, 110)]))
        cc.drawRect(skia.Rect.MakeWH(W, H), vg)
        _BG[key] = (s.makeImageSnapshot(), arr)
    return _BG[key]


def background(c, top, bottom, t=0.0, dots=True):
    """Clean plain gradient with a soft vignette (rendered once, then reused every frame) and very faint drifting
    dots so it never feels flat."""
    img, pix = _bg_image(top, bottom)
    dst = _ARR.get(id(c))
    if dst is not None:
        np.copyto(dst, pix)  # 0.3 ms instead of ~120 ms for drawImage
    else:
        c.drawImage(img, 0, 0)
    if dots:
        dp = skia.Paint(AntiAlias=True, Color=skia.Color(255, 255, 255, 14))
        off = (t * 18) % 120
        for yy in range(-120, H + 120, 120):
            for xx in range(0, W + 120, 120):
                c.drawCircle(xx + (60 if (yy // 120) % 2 else 0), yy + off, 7, dp)


# ------------------------------------------------------------------ particles
class Particles:
    def __init__(self, seed=0):
        self.p = []
        self.rng = random.Random(seed)

    def burst(self, x, y, color, n=18, speed=520, size=(7, 14), life=0.9, gravity=900, kind="dot"):
        for _ in range(n):
            a = self.rng.uniform(0, math.tau)
            v = self.rng.uniform(0.35, 1.0) * speed
            self.p.append([x, y, math.cos(a) * v, math.sin(a) * v - speed * 0.25, self.rng.uniform(*size), color, life,
                           life, gravity, kind, self.rng.uniform(0, math.tau)])

    def confetti(self, n=160):
        cols = [(255, 90, 110), (255, 205, 60), (90, 210, 255), (130, 230, 120), (200, 120, 255), (255, 150, 60)]
        for _ in range(n):
            self.p.append([self.rng.uniform(0, W), self.rng.uniform(-400, -20), self.rng.uniform(-120, 120),
                           self.rng.uniform(250, 600), self.rng.uniform(10, 18), self.rng.choice(cols), 4.0, 4.0, 260,
                           "rect", self.rng.uniform(0, math.tau)])

    def step(self, dt):
        alive = []
        for q in self.p:
            q[2] *= 0.985
            q[3] += q[8] * dt
            q[0] += q[2] * dt
            q[1] += q[3] * dt
            q[6] -= dt
            q[10] += dt * 7
            if q[6] > 0 and q[1] < H + 60:
                alive.append(q)
        self.p = alive

    def draw(self, c, dy=0.0):
        for x, y, _, _, s, col, life, life0, _, kind, rot in self.p:
            a = int(255 * clamp(life / life0 * 1.6, 0, 1))
            p = skia.Paint(AntiAlias=True, Color=rgb(col, a))
            if kind == "rect":
                c.save()
                c.translate(x, y - dy)
                c.rotate(math.degrees(rot))
                c.drawRect(skia.Rect.MakeXYWH(-s / 2, -s / 4 * (1 + math.sin(rot)), s, s / 2 * (1 + abs(math.sin(rot)))), p)
                c.restore()
            elif kind == "star":
                c.drawPath(star_path(x, y - dy, s, s * 0.45, rot), p)
            else:
                c.drawCircle(x, y - dy, s * clamp(life / life0 + 0.3, 0, 1), p)


def star_path(cx, cy, r1, r2, rot=0.0, n=5):
    path = skia.Path()
    for i in range(n * 2):
        r = r1 if i % 2 == 0 else r2
        a = rot - math.pi / 2 + i * math.pi / n
        (path.moveTo if i == 0 else path.lineTo)(cx + math.cos(a) * r, cy + math.sin(a) * r)
    path.close()
    return path


# ------------------------------------------------------------------ sound
_SND = {}


def load_sound(name: str) -> np.ndarray:
    if name not in _SND:
        raw = subprocess.run([FF, "-v", "error", "-i", str(SFX / name), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                             capture_output=True, check=True).stdout
        _SND[name] = np.frombuffer(raw, np.float32).copy()
    return _SND[name]


GROUPS = {
    "bump": ["impactSoft_medium_000.ogg", "impactSoft_medium_001.ogg", "impactSoft_medium_002.ogg",
             "impactSoft_medium_003.ogg", "impactSoft_medium_004.ogg"],
    "punch": ["impactPunch_medium_000.ogg", "impactPunch_medium_001.ogg", "impactPunch_medium_002.ogg"],
    "plate": ["impactPlate_light_000.ogg", "impactPlate_light_001.ogg", "impactPlate_light_002.ogg"],
    "pluck": ["pluck_001.ogg", "pluck_002.ogg"],
    "glass": ["glass_001.ogg", "glass_002.ogg", "glass_003.ogg"],
    "tick": ["tick_001.ogg", "tick_002.ogg"],
    "drop": ["drop_001.ogg", "drop_002.ogg", "drop_003.ogg"],
    "coin": ["chips-collide-1.ogg", "chips-collide-2.ogg", "chips-collide-3.ogg"],
    "chip": ["chip-lay-1.ogg", "chip-lay-2.ogg"],
    "power": ["powerUp2.ogg", "powerUp7.ogg", "powerUp11.ogg"],
    "down": ["phaserDown1.ogg", "phaserDown3.ogg"],
    "pep": ["pepSound1.ogg", "pepSound3.ogg"],
    "bell": ["impactBell_heavy_000.ogg"],
    "ok": ["confirmation_001.ogg", "confirmation_002.ogg"],
    "error": ["error_004.ogg", "error_006.ogg"],
    "win": ["jingles_PIZZI00.ogg", "jingles_PIZZI04.ogg", "jingles_PIZZI07.ogg"],
    "lose": ["jingles_HIT03.ogg"],
    "roar": ["syn_roar_0.wav", "syn_roar_1.wav", "syn_roar_2.wav"],   # syn_* = made by code (arena/synth_sfx.py)
    "growl": ["syn_growl_0.wav", "syn_growl_1.wav", "syn_growl_2.wav"],
    "whoosh": ["syn_whoosh_0.wav", "syn_whoosh_1.wav", "syn_whoosh_2.wav"],
    "zap": ["syn_zap_0.wav", "syn_zap_1.wav"], "fire": ["syn_fire_0.wav", "syn_fire_1.wav"],
    "ice": ["syn_ice_0.wav", "syn_ice_1.wav"], "stomp": ["syn_stomp_0.wav", "syn_stomp_1.wav"], "heli": ["syn_heli_0.wav"],
    "crash": ["impactMetal_heavy_000.ogg", "impactMetal_heavy_001.ogg", "impactMetal_heavy_002.ogg", "impactMetal_heavy_003.ogg"],
    "glassbreak": ["impactGlass_heavy_000.ogg", "impactGlass_heavy_001.ogg", "impactGlass_heavy_002.ogg"],
    "debris": ["impactPlate_heavy_000.ogg", "impactPlate_heavy_001.ogg", "impactWood_heavy_000.ogg", "impactMining_000.ogg"],
}


class Mixer:
    def __init__(self, seconds: float, seed=0):
        self.buf = np.zeros(int((seconds + 3) * SR), np.float32)
        self.rng = random.Random(seed)
        self.last = {}
        self.mt, self.roll, self.slide = [], [], []  # per-frame movement loudness (from the physics)
        self.track = None
        self.gate = None      # optional [(t0, t1), ...]: music only inside these windows (musical chairs)

    def motion(self, t: float, roll: float = 0.0, slide: float = 0.0):
        """roll: things rolling on a surface (0..1); slide: things sliding / flying fast (0..1). Called every frame."""
        self.mt.append(t)
        self.roll.append(max(0.0, min(1.0, roll)))
        self.slide.append(max(0.0, min(1.0, slide)))

    def music(self, name: str):
        self.track = name

    def _bed(self, n: int) -> np.ndarray:
        out = np.zeros(n, np.float32)
        if self.mt:
            ts = np.arange(n) / SR
            r = np.interp(ts, self.mt, self.roll).astype(np.float32)
            s = np.interp(ts, self.mt, self.slide).astype(np.float32)
            noise = np.random.default_rng(7).standard_normal(n).astype(np.float32)

            def lp(x, k):  # moving-average low-pass via cumulative sum (fast)
                c = np.cumsum(np.concatenate([np.zeros(k, np.float32), x]))
                return (c[k:] - c[:-k]) / k
            rumble = lp(noise, 60) * 7.0          # low wooden rolling rumble
            swish = lp(noise, 4) - lp(noise, 30)  # airy slide / whoosh
            out += r * rumble * 0.22 + s * swish * 0.20
        if self.track:
            p = MUSIC / self.track
            if p.exists():
                raw = subprocess.run([FF, "-v", "error", "-i", str(p), "-f", "f32le", "-ac", "1", "-ar", str(SR), "-"],
                                     capture_output=True, check=True).stdout
                m = np.frombuffer(raw, np.float32)
                if len(m):
                    m = np.tile(m, n // len(m) + 1)[:n] / max(1e-6, float(np.abs(m).max()))
                    fade = np.ones(n, np.float32)
                    k1, k2 = int(0.4 * SR), int(1.2 * SR)
                    fade[:k1] = np.linspace(0, 1, k1)
                    fade[-k2:] = np.linspace(1, 0, k2)
                    if self.gate:
                        ts = np.arange(n) / SR
                        mask = np.zeros(n, np.float32)
                        for a, b in self.gate:
                            mask = np.maximum(mask, np.clip(np.minimum((ts - a) / 0.05, (b - ts) / 0.08), 0, 1).astype(np.float32))
                        out += m * mask * 0.26
                    else:
                        out += m * fade * 0.11
        return out

    def play(self, t: float, group: str, gain=0.6, pitch=None, gap=0.04):
        if t - self.last.get(group, -9) < gap:
            return
        self.last[group] = t
        names = [n for n in GROUPS.get(group, [group]) if (SFX / n).exists()]
        if not names:
            return
        s = load_sound(self.rng.choice(names))
        pitch = pitch if pitch is not None else self.rng.uniform(0.93, 1.08)
        if abs(pitch - 1) > 0.01:
            idx = np.arange(0, len(s) - 1, pitch)
            s = np.interp(idx, np.arange(len(s)), s).astype(np.float32)
        a = int(t * SR)
        b = min(len(self.buf), a + len(s))
        if b > a:
            self.buf[a:b] += s[: b - a] * gain

    def write(self, path: Path):
        x = self.buf
        peak = float(np.abs(x).max()) or 1.0
        x = x / max(peak, 1e-6) * 0.92
        if self.track:  # music only where a game asks for it (the 3D games); 2D Shorts stay effects-only
            x = x + self._bed(len(x))
        x = np.tanh(x * 1.2) / np.tanh(1.2)
        pcm = (np.clip(x, -1, 1) * 32000).astype(np.int16)
        st = np.repeat(pcm[:, None], 2, axis=1)
        with wave.open(str(path), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(st.tobytes())


# ------------------------------------------------------------------ video
class Video:
    def __init__(self, path: Path):
        self.path = Path(path)
        self.tmp = self.path.with_suffix(".noaudio.mp4")
        self.n = 0
        self.p = subprocess.Popen([FF, "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}",
                                   "-r", str(FPS), "-i", "-", "-c:v", "libx264", "-preset", os.environ.get("ARENA_PRESET", "veryfast"),
                                   "-crf", "19", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(self.tmp)],
                                  stdin=subprocess.PIPE)

    def add(self, cv: Canvas):
        self.p.stdin.write(cv.bytes())
        self.n += 1

    def finish(self, audio: Path):
        self.p.stdin.close()
        self.p.wait()
        subprocess.run([FF, "-y", "-v", "error", "-i", str(self.tmp), "-i", str(audio), "-c:v", "copy", "-c:a", "aac",
                        "-b:a", "192k", "-shortest", str(self.path)], check=True)
        self.tmp.unlink(missing_ok=True)


# ------------------------------------------------------------------ shared UI bits
def hook(c, t, s, until=2.4, y=330):
    """The first-seconds question that stops the scroll: pops in, wobbles, fades."""
    if t > until:
        return
    k = ease_back(t / 0.35)
    a = int(255 * clamp((until - t) / 0.3, 0, 1))
    wob = math.sin(t * 9) * 2.5 * (1 - clamp(t / until, 0, 1))
    c.save()
    c.translate(W / 2, y)
    c.rotate(wob)
    c.scale(k, k)
    lines = wrap(s, 16)
    for i, ln in enumerate(lines):
        text(c, ln, 0, (i - (len(lines) - 1) / 2) * 92, 82, fill=(255, 235, 90), alpha=a)
    c.restore()


def wrap(s, n):
    words, lines, cur = s.split(), [], ""
    for w_ in words:
        if len(cur) + len(w_) + 1 > n and cur:
            lines.append(cur)
            cur = w_
        else:
            cur = f"{cur} {w_}".strip()
    return lines + ([cur] if cur else [])


def level_badge(c, level, y=110):
    pill(c, W / 2, y, f"LEVEL {level}", 46, (60, 50, 110))


def camera_shake(c, amount, t):
    if amount <= 0.01:
        return
    c.translate(math.sin(t * 71) * amount * 16, math.cos(t * 53) * amount * 16)


# ------------------------------------------------------------------ best-moment thumbnail + Short cover
class Highlight:
    """Keeps the single most exciting frame of a game (each game scores its own drama per frame). That frame becomes
    the thumbnail and the first 0.4 s of the Short, so the feed shows a real game moment, not a template."""

    def __init__(self):
        self.best, self.img, self.label = -1.0, None, ""

    def offer(self, score: float, cv: "Canvas", label: str, focus=None, zoom: float = 1.0):
        if score > self.best:
            self.best, self.img, self.label = score, cv.arr.copy(), label
            self.focus, self.zoom = focus or (W / 2, H / 2), zoom

    def save(self, path: Path) -> Path | None:
        if self.img is None:
            return None
        from PIL import Image, ImageEnhance
        from PIL import Image as _I
        cv = Canvas()
        img = self.img
        if self.zoom > 1.01:  # crop in on the action so the characters are big even as a tiny feed thumbnail
            cw, chh = W / self.zoom, H / self.zoom
            x0 = clamp(self.focus[0] - cw / 2, 0, W - cw)
            y0 = clamp(self.focus[1] - chh * 0.55, 0, H - chh)
            im = _I.fromarray(img).crop((int(x0), int(y0), int(x0 + cw), int(y0 + chh))).resize((W, H), _I.LANCZOS)
            img = np.asarray(im)
        np.copyto(cv.arr, img)
        c = cv.c
        band = skia.Paint(Shader=skia.GradientShader.MakeLinear(
            [skia.Point(0, 0), skia.Point(0, 560)], [skia.Color(0, 0, 0, 200), skia.Color(0, 0, 0, 0)]))
        c.drawRect(skia.Rect.MakeWH(W, 560), band)
        lines = wrap(self.label.upper(), 13)
        for i, ln in enumerate(lines):
            text(c, ln, W / 2, 230 + i * 150 - (len(lines) - 1) * 75, 150, fill=(255, 230, 70), sw=26)
        im = Image.fromarray(cv.arr[:, :, [2, 1, 0]])
        im = ImageEnhance.Color(im).enhance(1.3)
        im = ImageEnhance.Contrast(im).enhance(1.08)
        path = Path(path)
        im.save(path, quality=90)
        return path


def add_cover(video: Path, cover: Path, secs: float = 0.4):
    """Put the thumbnail frame in front of the Short (0.4 s, silent) so the feed shows it."""
    tmp = video.with_suffix(".cover.mp4")
    subprocess.run([FF, "-y", "-v", "error", "-loop", "1", "-framerate", str(FPS), "-t", str(secs), "-i", str(cover),
                    "-i", str(video), "-filter_complex",
                    f"[0:v]scale={W}:{H},format=yuv420p,setsar=1[c];[1:v]setsar=1[v];[c][v]concat=n=2:v=1:a=0[vv];"
                    f"[1:a]adelay={int(secs * 1000)}|{int(secs * 1000)}[aa]",
                    "-map", "[vv]", "-map", "[aa]", "-c:v", "libx264", "-preset", os.environ.get("ARENA_PRESET", "veryfast"),
                    "-crf", "19", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(tmp)],
                   check=True)
    tmp.replace(video)
