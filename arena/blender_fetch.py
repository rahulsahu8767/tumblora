"""20 Dec 2026: Blender physics Shorts (HD Cycles renders) for Tumblora.
They are rendered by the public repo rahulsahu8767/blender-sims (20 machines per video, free minutes there) and
published as releases "blend-*" (short.mp4 + short.json). Here we only take one finished video that Tumblora has not
used yet (the wanted concept first, else any), make a thumbnail, and hand it over like any other game."""
import json
import logging
import subprocess
import urllib.request
from pathlib import Path

log = logging.getLogger(__name__)
REPO = "rahulsahu8767/blender-sims"
HOOKS = {"soft": "Watch how it changes at every level 😮", "press": "So satisfying... wait for it 😌",
         "marbles": "Will the jar get full? 🫙", "drape": "Can you guess the shapes under the silk? 👀"}


def _get(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "tumblora-bot", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def used_tags(history: Path) -> set:
    try:
        return {v.get("release") for v in json.loads(history.read_text(encoding="utf-8"))["videos"] if v.get("release")}
    except Exception:  # noqa: BLE001
        return set()


def ready_count(history: Path) -> int:
    rels = json.loads(_get(f"https://api.github.com/repos/{REPO}/releases?per_page=50"))
    used = used_tags(history)
    return sum(1 for r in rels if r["tag_name"].startswith("blend-") and r["tag_name"] not in used
               and any(a["name"] == "short.mp4" for a in r.get("assets", [])))


def make(concept: str, out: Path, history: Path) -> dict:
    rels = json.loads(_get(f"https://api.github.com/repos/{REPO}/releases?per_page=50"))
    used = used_tags(history)
    ready = []
    for r in rels:
        names = {a["name"]: a["browser_download_url"] for a in r.get("assets", [])}
        if r["tag_name"].startswith("blend-") and "short.mp4" in names and r["tag_name"] not in used:
            ready.append((r, names))
    if not ready:
        raise RuntimeError("no unused Blender video ready in blender-sims releases")
    ready.sort(key=lambda x: x[0]["created_at"])  # oldest first
    meta = {}
    pick = None
    for r, names in ready:
        m = json.loads(_get(names["short.json"])) if "short.json" in names else {}
        if m.get("concept") == concept:
            pick, meta = (r, names), m
            break
    if not pick:
        pick = ready[0]
        meta = json.loads(_get(pick[1]["short.json"])) if "short.json" in pick[1] else {}
    r, names = pick
    (out / "video.mp4").write_bytes(_get(names["short.mp4"]))
    secs = float(meta.get("seconds") or 15)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-ss", f"{secs * 0.55:.2f}", "-i", str(out / "video.mp4"),
                    "-frames:v", "1", "-q:v", "2", str(out / "thumb.jpg")], check=False)
    c = meta.get("concept", concept)
    log.info("Blender video %s (%s, %.1fs)", r["tag_name"], c, secs)
    return {"game": meta.get("title", "Satisfying physics").title(), "concept": c, "release": r["tag_name"],
            "hook": HOOKS.get(c, "So satisfying 😌"), "level": 1, "seconds": secs, "won": True}
