"""Tumblora Marathon: one long 16:9 video (about 1 hour) of ONE game, every round a fresh seed (never repeated).

The workflow (.github/workflows/marathon.yml) runs three steps:
  python -m arena.marathon plan                      -> picks the game + seeds, writes the render matrix
  python -m arena.marathon render --part P --game G  -> renders that part's rounds as landscape segments
  python -m arena.marathon assemble [--dry]          -> joins the segments, chapters, thumbnail, SEO, upload

Each vertical round (1080x1920) is placed in the middle of a 1920x1080 frame, over a blurred copy of itself, with
"ROUND k of N" on the left and "PICK YOUR WINNER" (then the winner) on the right. History: data/marathon.json."""
import argparse
import datetime as dt
import json
import logging
import os
import shutil
import subprocess
import time
from pathlib import Path

from . import channel as C

log = logging.getLogger("marathon")
ROOT = Path(__file__).resolve().parent.parent
HIST = ROOT / "data" / "marathon.json"
SEG = ROOT / "out" / "marathon"
FONT = ROOT / "arena3d" / "assets" / "LuckiestGuy-Regular.ttf"
FF = shutil.which("ffmpeg") or "ffmpeg"
PARTS, PER_PART = 12, 9           # 108 rounds, about 1 hour (rounds are 25-45 s)
PUBLISH_UTC = (13, 30)            # 7:00 PM IST
# the best games by the channel's own auto-tune weights (data/tumblora_weights.json), one game per marathon
GAMES = {"race": ("Race", "Races", "🏁"), "colorwar": ("Colour War", "Colour Wars", "🎨"),
         "hexagon": ("Hexagon Escape", "Hexagon Escapes", "⬡"), "tower": ("Tower Battle", "Tower Battles", "🏗️"),
         "battle": ("Battle", "Battles", "⚔️"), "spintop": ("Spin Top Battle", "Spin Top Battles", "🌀"),
         "plinko": ("Plinko Drop", "Plinko Drops", "🎯"), "3d_chairs": ("Musical Chairs", "Musical Chairs Rounds", "🪑"),
         "3d_penalty": ("Penalty vs T-Rex", "Penalty Shootouts", "⚽"), "3d_eat": ("Donut Eating Contest", "Eating Contests", "🍩"),
         "3d_tugwar": ("Animal Tug of War", "Tug of War Battles", "🪢"), "3d_tilefall": ("Tile Fall", "Tile Fall Rounds", "🟪")}


def load() -> dict:
    if HIST.exists():
        return json.loads(HIST.read_text(encoding="utf-8"))
    return {"next_no": 1, "videos": [], "playlist": ""}


def pick(hist: dict) -> str:
    """Highest current weight among the games NOT used in the last few marathons (so it changes every day)."""
    try:
        w = json.loads((ROOT / "data" / "tumblora_weights.json").read_text(encoding="utf-8"))
    except Exception:  # noqa: BLE001
        w = {}
    recent = [v["game"] for v in hist["videos"][-(len(GAMES) // 2):]]
    pool = [g for g in GAMES if g not in recent] or list(GAMES)
    return max(pool, key=lambda g: (w.get(g, 1.0), -list(GAMES).index(g)))


def cmd_plan(a) -> None:
    hist = load()
    game = a.game or pick(hist)
    no = hist["next_no"]
    plan = {"game": game, "no": no, "seed_base": 7_000_000 + no * 1000, "parts": list(range(PARTS)), "per_part": PER_PART}
    print(json.dumps(plan))
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"plan={json.dumps(plan)}\nparts={json.dumps(plan['parts'])}\n")


def _probe(p: Path) -> float:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                       capture_output=True, text=True)
    return float(r.stdout.strip() or 0)


def landscape(src: Path, dst: Path, k: int, n: int, winner: str, work: Path) -> float:
    """Vertical round -> 1920x1080 30 fps segment (identical codec settings, so the concat needs no re-encode)."""
    dur = _probe(src)
    texts = {"l1": f"ROUND {k}", "l2": f"of {n}", "r1": "PICK YOUR", "r2": "WINNER!", "w1": "WINNER:", "w2": winner[:14] or "?"}
    for key, t in texts.items():
        (work / f"{key}.txt").write_text(t, encoding="utf-8")
    font = str(FONT).replace("\\", "/").replace(":", "\\:")
    def dt_(key, x, y, size, extra=""):
        tf = str(work / f"{key}.txt").replace("\\", "/").replace(":", "\\:")
        return (f"drawtext=fontfile='{font}':textfile='{tf}':x={x}-text_w/2:y={y}:fontsize={size}:fontcolor=white:"
                f"borderw=7:bordercolor=black{extra}")
    lx, rx = "(W-608)/4", "W-(W-608)/4"
    end = f":enable='gte(t,{max(0.0, dur - 4):.2f})'"
    before = f":enable='lt(t,{max(0.0, dur - 4):.2f})'"
    vf = ("[0:v]fps=30,split[a][b];[a]scale=1920:-2,crop=1920:1080,boxblur=28:2,eq=brightness=-0.22[bg];"
          "[b]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:0," +
          ",".join([dt_("l1", lx, 400, 104), dt_("l2", lx, 540, 64),
                    dt_("r1", rx, 400, 80, before), dt_("r2", rx, 510, 80, before),
                    dt_("w1", rx, 400, 80, end), dt_("w2", rx, 510, 92, end)]) + "[v]")
    cmd = [FF, "-y", "-v", "error", "-i", str(src), "-filter_complex", vf, "-map", "[v]", "-map", "0:a?",
           "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-r", "30", "-g", "60",
           "-c:a", "aac", "-b:a", "160k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", str(dst)]
    subprocess.run(cmd, check=True)
    return _probe(dst)


def cmd_render(a) -> None:
    plan = json.loads(a.plan)
    out = SEG / f"part{a.part:02d}"
    out.mkdir(parents=True, exist_ok=True)
    n = plan["per_part"] * len(plan["parts"])
    for i in range(plan["per_part"]):
        idx = a.part * plan["per_part"] + i            # 0-based round index in the whole marathon
        seed = plan["seed_base"] + idx
        t = time.time()
        try:
            info = C.make_game(plan["game"], seed, 1 + idx % 5)
            work = out / "txt"
            work.mkdir(exist_ok=True)
            secs = landscape(C.OUT / "video.mp4", out / f"r{idx:03d}.mp4", idx + 1, n, str(info.get("winner", "")), work)
            if (C.OUT / "thumb.jpg").exists():
                shutil.copy(C.OUT / "thumb.jpg", out / f"t{idx:03d}.jpg")
            (out / f"r{idx:03d}.json").write_text(json.dumps({"idx": idx, "seed": seed, "seconds": secs,
                                                              "winner": info.get("winner"), "music": info.get("music")}),
                                                  encoding="utf-8")
            log.info("round %d: %.1f s video in %.0f s", idx + 1, secs, time.time() - t)
        except Exception as exc:  # noqa: BLE001  one bad round never kills the marathon
            log.warning("round %d skipped: %s", idx + 1, exc)
    shutil.rmtree(out / "txt", ignore_errors=True)


def thumbnail(rounds: list, title_big: str, title_small: str, out: Path) -> Path | None:
    from PIL import Image, ImageDraw, ImageFilter, ImageFont
    thumbs = [r["thumb"] for r in rounds if r.get("thumb")]
    if not thumbs:
        return None
    src = Image.open(thumbs[len(thumbs) // 3]).convert("RGB")
    bg = src.resize((1280, int(1280 * src.height / src.width))).crop((0, 300, 1280, 1020)).filter(ImageFilter.GaussianBlur(18))
    bg = Image.eval(bg, lambda v: int(v * 0.6))
    fg = src.resize((int(720 * src.width / src.height), 720))
    bg.paste(fg, (1280 - fg.width - 60, 0))
    d = ImageDraw.Draw(bg)
    f1, f2 = ImageFont.truetype(str(FONT), 150), ImageFont.truetype(str(FONT), 72)
    d.text((60, 170), title_big, font=f1, fill="#ffd400", stroke_width=10, stroke_fill="black")
    d.text((64, 360), title_small, font=f2, fill="white", stroke_width=7, stroke_fill="black")
    d.text((64, 460), "PICK YOUR WINNER!", font=f2, fill="#7cf7ff", stroke_width=7, stroke_fill="black")
    p = out / "thumb.jpg"
    bg.save(p, quality=90)
    return p


def stamp(s: float) -> str:
    s = int(s)
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60:02d}:{s % 60:02d}"


def seo(plan: dict, rounds: list, total: float) -> dict:
    one, many, emoji = GAMES[plan["game"]]
    mins = round(total / 60)
    length = "1 Hour" if 55 <= mins <= 70 else f"{mins} Minute{'' if mins == 1 else 's'}"
    title = f"{len(rounds)} {many} Non-Stop {emoji} {length} Pick Your Winner Marathon | Tumblora #{plan['no']}"
    chapters, t = [], 0.0
    for r in rounds:
        chapters.append(f"{stamp(t)} Round {r['round']}")
        t += r["seconds"]
    music = sorted({r["music"] for r in rounds if r.get("music")})
    desc = (f"{length} of non-stop {many.lower()}: {len(rounds)} rounds, every one a brand-new physics simulation. "
            f"Pick your winner at the start of each round and keep score in the comments! 👇\n\n"
            f"Relaxing, satisfying {one.lower()} physics for kids, families and anyone who loves a close finish. "
            "New marathon every day on Tumblora.\n\n" + "\n".join(chapters) + "\n\n"
            + "".join(f'Music: "{m}" by Kevin MacLeod (incompetech.com), CC BY 4.0\n' for m in music)
            + "\n#tumblora #marathon #physicsgame #satisfying #pickyourwinner")
    tags = ["tumblora", f"{one.lower()} marathon", f"{many.lower()}", "1 hour", "physics simulation", "satisfying video",
            "pick your winner", "marble race", "relaxing", "who will win", "simulation game", "long video", "compilation"]
    return {"title": C.yt_safe(title)[:100], "description": desc[:4900], "tags": tags, "length": length, "many": many}


def upload(video: Path, thumb: Path | None, meta: dict, hist: dict) -> str:
    from googleapiclient.http import MediaFileUpload
    yt = C.youtube()
    now = dt.datetime.now(dt.timezone.utc)
    pub = now.replace(hour=PUBLISH_UTC[0], minute=PUBLISH_UTC[1], second=0, microsecond=0)
    if pub < now + dt.timedelta(minutes=30):
        pub += dt.timedelta(days=1)
    body = {"snippet": {"title": meta["title"], "description": meta["description"], "tags": meta["tags"],
                        "categoryId": "20", "defaultLanguage": "en", "defaultAudioLanguage": "en"},
            "status": {"privacyStatus": "private", "publishAt": pub.strftime("%Y-%m-%dT%H:%M:%SZ"),
                       "selfDeclaredMadeForKids": False, "containsSyntheticMedia": False}}
    req = yt.videos().insert(part="snippet,status", body=body,
                             media_body=MediaFileUpload(str(video), mimetype="video/mp4", resumable=True, chunksize=64 << 20))
    resp = None
    while resp is None:
        _, resp = req.next_chunk(num_retries=5)
    vid = resp["id"]
    if thumb:
        try:
            yt.thumbnails().set(videoId=vid, media_body=MediaFileUpload(str(thumb), mimetype="image/jpeg")).execute()
        except Exception as exc:  # noqa: BLE001
            log.warning("thumbnail not set: %s", exc)
    try:
        if not hist.get("playlist"):
            pl = yt.playlists().insert(part="snippet,status", body={
                "snippet": {"title": "Tumblora Marathons: 1 Hour Physics Races & Battles",
                            "description": "A new 1-hour pick-your-winner marathon every day."},
                "status": {"privacyStatus": "public"}}).execute()
            hist["playlist"] = pl["id"]
        yt.playlistItems().insert(part="snippet", body={"snippet": {"playlistId": hist["playlist"],
                                  "resourceId": {"kind": "youtube#video", "videoId": vid}}}).execute()
    except Exception as exc:  # noqa: BLE001
        log.warning("playlist step failed: %s", exc)
    log.info("uploaded https://youtu.be/%s, public at %s UTC", vid, pub)
    return f"https://youtu.be/{vid}"


def cmd_assemble(a) -> None:
    plan = json.loads(a.plan)
    rounds = []
    for meta in sorted(SEG.glob("part*/r*.json")):
        r = json.loads(meta.read_text(encoding="utf-8"))
        r["file"] = str(meta.with_suffix(".mp4"))
        t = meta.with_name(f"t{r['idx']:03d}.jpg")
        r["thumb"] = str(t) if t.exists() else ""
        if Path(r["file"]).exists():
            rounds.append(r)
    rounds.sort(key=lambda r: r["idx"])
    if len(rounds) < a.min:
        raise SystemExit(f"only {len(rounds)} rounds rendered, not uploading")
    for k, r in enumerate(rounds, 1):
        r["round"] = k   # numbers stay continuous even if a round was skipped
    out = ROOT / "out" / "marathon_final"
    out.mkdir(parents=True, exist_ok=True)
    lst = out / "list.txt"
    lst.write_text("".join(f"file '{Path(r['file']).resolve().as_posix()}'\n" for r in rounds), encoding="utf-8")
    video = out / "marathon.mp4"
    subprocess.run([FF, "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy",
                    "-movflags", "+faststart", str(video)], check=True)
    total = _probe(video)
    meta = seo(plan, rounds, total)
    thumb = thumbnail(rounds, meta["length"].upper(), f"{len(rounds)} {meta['many'].upper()}", out)
    (out / "seo.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    log.info("marathon: %d rounds, %.1f min, %s", len(rounds), total / 60, meta["title"])
    if a.dry:
        return
    hist = load()
    url = upload(video, thumb, meta, hist)
    hist["videos"].append({"no": plan["no"], "game": plan["game"], "url": url, "rounds": len(rounds),
                           "seconds": round(total), "seed_base": plan["seed_base"],
                           "at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"), "title": meta["title"]})
    hist["next_no"] = plan["no"] + 1
    HIST.write_text(json.dumps(hist, ensure_ascii=False, indent=1), encoding="utf-8")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser()
    ap.add_argument("step", choices=["plan", "render", "assemble"])
    ap.add_argument("--game", default="")
    ap.add_argument("--plan", default="")
    ap.add_argument("--part", type=int, default=0)
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--min", type=int, default=20)
    a = ap.parse_args()
    {"plan": cmd_plan, "render": cmd_render, "assemble": cmd_assemble}[a.step](a)


if __name__ == "__main__":
    main()
