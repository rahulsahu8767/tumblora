"""Tumblora stats + auto-tune (moved from smartbuy-intel 29 Dec 2026).

Writes data/yt_stats/tumblora.json (latest uploads + views, via ytstats.snapshot) and
data/tumblora_weights.json: weight per game = median views of its last 3 public Shorts
(older than a day) / median of all games, clamped to 0.4-2.0. arena/channel.py reads the
weights to show strong games more often. Never fails the workflow."""
import json
import statistics as st
from datetime import datetime, timedelta, timezone
from pathlib import Path

import ytstats

ROOT = Path(__file__).resolve().parent


def tune(videos):
    hist = json.loads((ROOT / "data" / "tumblora.json").read_text(encoding="utf-8"))
    views = {v["id"]: v["views"] for v in videos}
    cutoff = (datetime.now(timezone.utc) - timedelta(days=1)).timestamp()
    per = {}
    for v in reversed(hist.get("videos", [])):
        vid = (v.get("url") or "").rsplit("/", 1)[-1]
        if vid in views and v.get("slot", 0) < cutoff and len(per.setdefault(v["game"], [])) < 3:
            per[v["game"]].append(views[vid])
    med = {g: st.median(x) for g, x in per.items() if x}
    if len(med) < 4:
        return {}
    base = st.median(med.values()) or 1
    w = {g: round(max(0.4, min(2.0, m / base)), 2) for g, m in med.items()}
    (ROOT / "data" / "tumblora_weights.json").write_text(json.dumps(w, indent=1, sort_keys=True), encoding="utf-8")
    return w


def main():
    ytstats.OUT.mkdir(parents=True, exist_ok=True)
    try:
        s = ytstats.snapshot("tumblora", "TUMBLORA_CLIENT_ID", "TUMBLORA_CLIENT_SECRET", "TUMBLORA_REFRESH_TOKEN")
    except Exception as e:  # noqa: BLE001
        print("stats failed:", str(e)[:300])
        return
    (ytstats.OUT / "tumblora.json").write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")
    try:
        print("weights:", tune(s.get("videos", [])))
    except Exception as e:  # noqa: BLE001
        print("tune failed:", str(e)[:300])


if __name__ == "__main__":
    main()
