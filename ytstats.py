"""Channel stats snapshot for the growth routine (runs in GitHub Actions with the channel's own upload token).

python ytstats.py NAME:CLIENT_ID_ENV:CLIENT_SECRET_ENV:REFRESH_TOKEN_ENV [...]

For each channel: subscribers, total views, the latest 60 uploads (title, published/scheduled time, duration,
views, likes, comments) and, when the token allows it, YouTube Analytics for the last 28 days per video (average
% viewed, average view seconds, Shorts feed share). Writes data/yt_stats/<name>.json (latest) and appends one line
per channel to data/yt_stats/history.jsonl. Never fails the workflow: problems are written into the file."""
import json
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

OUT = Path(__file__).resolve().parent / "data" / "yt_stats"


def env(k):
    return "".join((os.environ.get(k) or "").split())


def creds(cid, sec, ref):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    c = Credentials(None, refresh_token=env(ref), client_id=env(cid), client_secret=env(sec), token_uri="https://oauth2.googleapis.com/token", scopes=None)
    c.refresh(Request())
    return c


def seconds(iso):
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso or "")
    return sum(int(x or 0) * k for x, k in zip(m.groups(), (3600, 60, 1))) if m else 0


def snapshot(name, cid, sec, ref):
    from googleapiclient.discovery import build
    snap = {"name": name, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "videos": [], "problems": []}
    try:
        c = creds(cid, sec, ref)
    except Exception as e:  # noqa: BLE001
        snap["problems"].append(f"auth: {e}"[:300]); return snap
    yt = build("youtube", "v3", credentials=c, cache_discovery=False)
    ch = yt.channels().list(part="snippet,statistics,contentDetails", mine=True).execute()["items"][0]
    snap.update(channel_id=ch["id"], title=ch["snippet"]["title"], subs=int(ch["statistics"].get("subscriberCount", 0)),
                total_views=int(ch["statistics"].get("viewCount", 0)), uploads=int(ch["statistics"].get("videoCount", 0)))
    ids, tok = [], None
    pl = ch["contentDetails"]["relatedPlaylists"]["uploads"]
    while len(ids) < 60:
        r = yt.playlistItems().list(part="contentDetails", playlistId=pl, maxResults=50, pageToken=tok).execute()
        ids += [i["contentDetails"]["videoId"] for i in r["items"]]
        tok = r.get("nextPageToken")
        if not tok:
            break
    for k in range(0, len(ids[:60]), 50):
        r = yt.videos().list(part="snippet,statistics,contentDetails,status", id=",".join(ids[k:k + 50])).execute()
        for v in r["items"]:
            st, sn = v.get("statistics", {}), v["snippet"]
            snap["videos"].append({"id": v["id"], "title": sn["title"], "published": sn.get("publishedAt"),
                                   "publish_at": v["status"].get("publishAt"), "privacy": v["status"].get("privacyStatus"),
                                   "seconds": seconds(v["contentDetails"].get("duration")), "views": int(st.get("viewCount", 0)),
                                   "likes": int(st.get("likeCount", 0)), "comments": int(st.get("commentCount", 0))})
    try:  # retention needs the yt-analytics.readonly scope; most of our tokens only have upload/force-ssl
        ya = build("youtubeAnalytics", "v2", credentials=c, cache_discovery=False)
        end, start = date.today(), date.today() - timedelta(days=28)
        r = ya.reports().query(ids="channel==MINE", startDate=start.isoformat(), endDate=end.isoformat(), dimensions="video",
                               metrics="views,averageViewDuration,averageViewPercentage,likes,subscribersGained", sort="-views", maxResults=60).execute()
        cols = [h["name"] for h in r.get("columnHeaders", [])]
        rows = {row[0]: dict(zip(cols, row)) for row in r.get("rows", [])}
        for v in snap["videos"]:
            if v["id"] in rows:
                a = rows[v["id"]]; v.update(avg_view_pct=a.get("averageViewPercentage"), avg_view_s=a.get("averageViewDuration"), subs_gained=a.get("subscribersGained"))
        snap["analytics"] = True
    except Exception as e:  # noqa: BLE001
        snap["analytics"] = False; snap["problems"].append(f"analytics not available: {str(e)[:160]}")
    return snap


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for arg in sys.argv[1:]:
        name, cid, sec, ref = arg.split(":")
        try:
            s = snapshot(name, cid, sec, ref)
        except Exception as e:  # noqa: BLE001
            s = {"name": name, "at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "problems": [f"failed: {str(e)[:300]}"], "videos": []}
        (OUT / f"{name}.json").write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")
        line = {"name": name, "at": s["at"], "subs": s.get("subs"), "total_views": s.get("total_views"),
                "views": {v["id"]: v["views"] for v in s.get("videos", [])}}
        with open(OUT / "history.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(line, ensure_ascii=False) + "\n")
        print(name, s.get("subs"), "subs,", len(s.get("videos", [])), "videos, problems:", s.get("problems"))
        time.sleep(1)


if __name__ == "__main__":
    main()
