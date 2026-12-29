"""3D games (arena3d/, Three.js + cannon-es in headless Chrome): render with Node, then add the sound (Kenney CC0 effects
from the game's event list, the 3-2-1-GO voice, a soft music bed), the best-moment thumbnail and the 0.4 s cover."""
import base64
import json
import os
import subprocess
from pathlib import Path

from .engine import FF, MUSIC, SR, Highlight, Mixer, add_cover

ROOT = Path(__file__).resolve().parent.parent
A3D = ROOT / "arena3d"
GAMES = {"obstacle": ("Obstacle Run", "Sneaky_Snitch.mp3"), "crash": ("Crash Lab", "Investigations.mp3"),
         "sumo": ("Sumo Push", "Comic_Plodding.mp3"), "paint": ("Paint War 3D", "Happy_Alley.mp3"),
         "plinko3d": ("Plinko Drop", "Fluffing_a_Duck.mp3"), "marble": ("Marble Race", "Life_of_Riley.mp3"),
         "tilefall": ("Tile Fall", "Sneaky_Adventure.mp3"), "dinorace": ("Dino Rampage", "Five_Armies.mp3"),
         "zombie": ("Zombie Escape", "Volatile_Reaction.mp3"), "heroes": ("Hero Clash", "Clash_Defiant.mp3"),
         "bridge": ("Bridge of Doom", "Movement_Proposition.mp3"),
         "kinghill": ("King of the Hill", "Hitman.mp3"), "tugwar": ("Animal Tug of War", "Rising_Game.mp3"),
         "dodgeball": ("Dodgeball Showdown", "Monkeys_Spinning_Monkeys.mp3"), "penalty": ("Penalty vs T-Rex", "Carefree.mp3"),
         "skydrop": ("Sky Drop", "Wholesome.mp3"), "hideseek": ("T-Rex Hide and Seek", "Sneaky_Snitch.mp3"),
         "chairs": ("Musical Chairs", "Monkeys_Spinning_Monkeys.mp3"),
         "snowball": ("Snowball Fight", "Carefree.mp3"),
         "eat": ("Donut Eating Contest", "Fluffing_a_Duck.mp3"),
         "tramp": ("Trampoline to the Stars", "Wholesome.mp3"),
         "pillow": ("Pillow Fight", "Sneaky_Adventure.mp3"),
         "pool": ("Pool Float Race", "Happy_Alley.mp3"),
         "cake": ("Cake Tower Bake-Off", "Life_of_Riley.mp3")}
HOOKS = {"obstacle": "Pick your runner!", "crash": "Will the driver survive?", "sumo": "Pick your fighter!",
         "paint": "Pick a color!", "plinko3d": "Pick a ball!", "marble": "Pick your marble!", "tilefall": "Pick your player!",
         "dinorace": "Pick your dino!", "zombie": "Who escapes the zombies?", "heroes": "Pick your hero!", "bridge": "Who makes it across?", "kinghill": "Pick your dino!",
         "tugwar": "Pick the strongest animal!", "dodgeball": "Red or blue?", "penalty": "Can they beat the T-Rex?",
         "skydrop": "Who lands on the bullseye?", "hideseek": "Who hides best?", "chairs": "Pick your animal!", "snowball": "Red or blue?", "eat": "Who eats the most?", "tramp": "Who reaches the star?", "pillow": "Who stays on the bed?", "pool": "Pick a swimmer!", "cake": "Which cake wins?"}
ZOOM = {"cake": 1.3, "pool": 1.3, "pillow": 1.3, "tramp": 1.3, "eat": 1.3, "chairs": 1.3, "snowball": 1.3, "dodgeball": 1.2, "penalty": 1.25, "skydrop": 1.3, "hideseek": 1.3, "kinghill": 1.3, "tugwar": 1.3, "bridge": 1.3, "dinorace": 1.3, "zombie": 1.3, "heroes": 1.4, "crash": 1.35, "paint": 1.25, "plinko3d": 1.4, "marble": 1.6, "tilefall": 1.5, "sumo": 1.5}  # thumbnail crop


def make(game: str, seed: int, out: Path, level: int) -> dict:
    out = Path(out).resolve()  # node runs inside arena3d/, so the folder must be absolute
    out.mkdir(parents=True, exist_ok=True)
    env = {**os.environ, "FFMPEG": FF}
    subprocess.run(["node", "render.mjs", game, str(out), str(seed), "60"], cwd=A3D, env=env, check=True, timeout=2400)
    game = game.split(":")[0]
    info = json.loads((out / "events.json").read_text(encoding="utf-8"))
    secs = float(info.get("seconds") or 30)
    mix = Mixer(secs + 2, seed)
    groups = {"punch": "punch", "jump": "pluck", "down": "down", "win": "win", "chip": "chip", "crash": "crash",
              "glassbreak": "glassbreak", "debris": "debris"}
    for e in info.get("events", []):
        name, g = e["s"], float(e.get("g", 0.6))
        if name == "start":
            continue
        mix.play(float(e["t"]), groups.get(name, name), g, pitch=1.0 if name.startswith("vo_") or name == "win" else None,
                 gap=0.0 if name.startswith("vo_") else 0.06)
    title, track = GAMES[game]
    mix.music(track)
    if info.get("music_gate"):
        mix.gate = [tuple(w) for w in info["music_gate"]]
    mix.buf = mix.buf[: int((secs + 0.3) * SR)]
    mix.write(out / "audio.wav")
    subprocess.run([FF, "-y", "-v", "error", "-i", str(out / "video.noaudio.mp4"), "-i", str(out / "audio.wav"),
                    "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", str(out / "video.mp4")], check=True)
    (out / "video.noaudio.mp4").unlink(missing_ok=True)
    if info.get("best"):  # best moment -> thumbnail + cover
        import io

        import numpy as np
        from PIL import Image
        im = Image.open(io.BytesIO(base64.b64decode(info["best"].split(",")[1]))).convert("RGB")
        if im.size != (1080, 1920):  # the newer games draw 3D at a lower resolution
            im = im.resize((1080, 1920), Image.LANCZOS)
        arr = np.asarray(im)[:, :, ::-1]
        hl = Highlight()
        hl.best, hl.label = 1, info.get("label") or "WHO WINS?"
        hl.img = np.dstack([arr, np.full(arr.shape[:2], 255, np.uint8)])
        hl.focus, hl.zoom = tuple(info.get("focus") or (540, 960)), info.get("zoom") or ZOOM.get(game, 1.7)  # zoom in on the leaders: big characters
        thumb = hl.save(out / "thumb.jpg")
        if thumb:
            add_cover(out / "video.mp4", thumb)
    return {"mode": info.get("mode"), "music": track.removesuffix(".mp3").replace("_", " "), "game": title, "won": True, "level": level, "hook": HOOKS.get(game, ""), "winner": info.get("winner"),
            "racers": 8, "seconds": round(secs, 1)}
