"""Original sound effects made by code (no copyright): dinosaur roars, zombie growls, whoosh, zap, fire, ice, stomp,
helicopter. Run once: python -m arena.synth_sfx  -> arena/assets/sfx/syn_*.wav"""
import wave
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parent / "assets" / "sfx"


def bandpass(x, f, q=4.0):
    """2nd-order resonant band-pass (biquad), run sample by sample (short sounds only)."""
    w = 2 * np.pi * f / SR
    alpha = np.sin(w) / (2 * q)
    b0, b2, a0, a1, a2 = alpha, -alpha, 1 + alpha, -2 * np.cos(w), 1 - alpha
    y = np.zeros_like(x)
    x1 = x2 = y1 = y2 = 0.0
    for i, v in enumerate(x):
        o = (b0 * v + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, v, y1, o
        y[i] = o
    return y


def lowpass(x, k):
    c = np.cumsum(np.concatenate([[0.0], x]))
    return (c[k:] - c[:-k]) / k


def env(n, a, r):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-3)) * np.exp(-np.maximum(0, t - a) / r)
    return e


def save(name, x):
    x = x / (np.abs(x).max() + 1e-9) * 0.9
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def roar(seed, f0=95, dur=1.5):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f0 * (1.25 - 0.45 * t / dur) * (1 + 0.04 * np.sin(2 * np.pi * 7 * t)) * (1 + 0.02 * rng.standard_normal(n).cumsum() / np.sqrt(n))
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    noise = rng.standard_normal(n)
    src = saw * 0.7 + noise * 0.5
    voice = bandpass(src, 420 + rng.uniform(-60, 60), 3) + 0.8 * bandpass(src, 900 + rng.uniform(-80, 80), 4) + 0.5 * bandpass(src, 180, 2)
    return voice * env(n, 0.18, dur * 0.45) * (1 + 0.3 * np.sin(2 * np.pi * 13 * t))


def growl(seed, dur=0.9):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = 120 * (1 + 0.15 * np.sin(2 * np.pi * 3 * t))
    saw = 2 * ((np.cumsum(f) / SR) % 1) - 1
    src = saw * (0.6 + 0.4 * (np.sin(2 * np.pi * 31 * t) > 0)) + rng.standard_normal(n) * 0.6
    return (bandpass(src, 650, 3) + 0.6 * bandpass(src, 1300, 5)) * env(n, 0.08, dur * 0.5)


def whoosh(seed, dur=0.55):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    x = rng.standard_normal(n)
    y = np.zeros(n)
    for k, f in enumerate(np.linspace(500, 2600, 6)):  # rising band sweep in 6 slices
        a, b = k * n // 6, (k + 1) * n // 6
        y[a:b] = bandpass(x[a:b], f, 1.5)
    return y * np.sin(np.pi * np.arange(n) / n) ** 2


def zap(seed, dur=0.4):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    chirp = np.sin(2 * np.pi * np.cumsum(2400 - 1800 * t / dur) / SR)
    crack = rng.standard_normal(n) * (rng.random(n) < 0.08)
    return (chirp * 0.5 + crack) * env(n, 0.005, 0.15)


def fire(seed, dur=0.8):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    roarn = lowpass(rng.standard_normal(n + 40), 40)[:n] * 3
    crackle = rng.standard_normal(n) * (rng.random(n) < 0.01) * 0.8
    return (roarn + crackle) * env(n, 0.05, dur * 0.5)


def ice(seed, dur=0.6):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    tones = sum(np.sin(2 * np.pi * f * t + rng.uniform(0, 6)) for f in (2093, 2637, 3136, 4186))
    return (tones * 0.3 + bandpass(rng.standard_normal(n), 5000, 2) * 0.6) * env(n, 0.003, 0.18)


def stomp(seed, dur=0.5):
    rng = np.random.default_rng(seed)
    n = int(dur * SR)
    t = np.arange(n) / SR
    return (np.sin(2 * np.pi * (55 + 40 * np.exp(-t * 18)) * t) + 0.3 * lowpass(rng.standard_normal(n + 20), 20)[:n]) * env(n, 0.004, 0.12)


def heli(seed, dur=2.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    chop = (np.sin(2 * np.pi * 11 * t) > 0.6).astype(float)
    return lowpass(rng.standard_normal(n + 60), 60)[:n] * 4 * (0.3 + chop) * np.minimum(1, t / 0.3)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for i, (f0, d) in enumerate([(95, 1.5), (70, 1.8), (130, 1.1)]):
        save(f"syn_roar_{i}.wav", roar(i, f0, d))
    for i in range(3):
        save(f"syn_growl_{i}.wav", growl(10 + i, 0.8 + 0.2 * i))
        save(f"syn_whoosh_{i}.wav", whoosh(20 + i, 0.45 + 0.1 * i))
    for i in range(2):
        save(f"syn_zap_{i}.wav", zap(30 + i))
        save(f"syn_fire_{i}.wav", fire(40 + i))
        save(f"syn_ice_{i}.wav", ice(50 + i))
        save(f"syn_stomp_{i}.wav", stomp(60 + i))
    save("syn_heli_0.wav", heli(70))
    print("ok")
