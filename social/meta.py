"""Facebook Reels + Instagram Reels upload through Meta's official Graph API (no hosting needed: both use the
resumable rupload.facebook.com endpoint, the file goes straight from the runner).

Secrets per brand (set once by tools/meta_connect.py, never typed by hand):
  META_<BRAND>_PAGE_ID, META_<BRAND>_PAGE_TOKEN (long-lived Page token, does not expire), META_<BRAND>_IG_ID
Brands: TUMBLORA, KYUNKII.

  from social import meta
  meta.post("TUMBLORA", Path("video.mp4"), caption, fb_publish_at=epoch_or_None)  -> {"fb": id, "ig": id, "errors": [...]}
Every failure is caught and returned in "errors": social posting must never break the YouTube upload.
"""
import logging
import os
import time
from pathlib import Path

import requests

GRAPH = "https://graph.facebook.com/v24.0"
RUPLOAD = "https://rupload.facebook.com"
log = logging.getLogger("meta")


def creds(brand: str) -> dict | None:
    g = lambda k: "".join((os.environ.get(f"META_{brand}_{k}") or "").split())  # noqa: E731
    c = {"page": g("PAGE_ID"), "token": g("PAGE_TOKEN"), "ig": g("IG_ID")}
    return c if c["page"] and c["token"] else None


def _ok(r: requests.Response) -> dict:
    try:
        d = r.json()
    except ValueError:
        d = {"raw": r.text[:300]}
    if r.status_code >= 400 or "error" in d:
        raise RuntimeError(f"{r.status_code} {d.get('error', d)}")
    return d


def fb_reel(page_id: str, token: str, video: Path, description: str, publish_at: float | None = None) -> str:
    """Page Reel. publish_at (epoch, 10 min .. 29 days ahead) schedules it, otherwise it goes live now."""
    start = _ok(requests.post(f"{GRAPH}/{page_id}/video_reels", timeout=60,
                              data={"upload_phase": "start", "access_token": token}))
    vid = start["video_id"]
    data = video.read_bytes()
    _ok(requests.post(start.get("upload_url") or f"{RUPLOAD}/video-upload/v24.0/{vid}", data=data, timeout=600,
                      headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(len(data))}))
    fin = {"upload_phase": "finish", "video_id": vid, "access_token": token, "description": description[:2200]}
    if publish_at and publish_at > time.time() + 15 * 60:
        fin.update(video_state="SCHEDULED", scheduled_publish_time=str(int(publish_at)))
    else:
        fin["video_state"] = "PUBLISHED"
    _ok(requests.post(f"{GRAPH}/{page_id}/video_reels", data=fin, timeout=120))
    return vid


def ig_reel(ig_id: str, token: str, video: Path, caption: str, thumb_ms: int | None = None) -> str:
    """Instagram Reel, published right away (the API cannot schedule)."""
    params = {"media_type": "REELS", "upload_type": "resumable", "caption": caption[:2200], "share_to_feed": "true",
              "access_token": token}
    if thumb_ms is not None:
        params["thumb_offset"] = str(int(thumb_ms))
    c = _ok(requests.post(f"{GRAPH}/{ig_id}/media", data=params, timeout=60))
    cid = c["id"]
    data = video.read_bytes()
    _ok(requests.post(c.get("uri") or f"{RUPLOAD}/ig-api-upload/v24.0/{cid}", data=data, timeout=600,
                      headers={"Authorization": f"OAuth {token}", "offset": "0", "file_size": str(len(data))}))
    for _ in range(60):                      # Instagram processes the video first (usually 20-90 s)
        st = _ok(requests.get(f"{GRAPH}/{cid}", params={"fields": "status_code,status", "access_token": token}, timeout=30))
        if st.get("status_code") == "FINISHED":
            break
        if st.get("status_code") in ("ERROR", "EXPIRED"):
            raise RuntimeError(f"instagram processing failed: {st}")
        time.sleep(6)
    else:
        raise RuntimeError("instagram processing took too long")
    pub = _ok(requests.post(f"{GRAPH}/{ig_id}/media_publish", data={"creation_id": cid, "access_token": token}, timeout=60))
    return pub["id"]


def post(brand: str, video: Path, caption: str, fb_publish_at: float | None = None, thumb_ms: int | None = None) -> dict:
    out = {"fb": None, "ig": None, "errors": []}
    c = creds(brand)
    if not c:
        out["errors"].append("no Meta secrets yet")
        return out
    try:
        out["fb"] = fb_reel(c["page"], c["token"], video, caption, fb_publish_at)
        log.info("Facebook Reel %s (%s)", out["fb"], "scheduled" if fb_publish_at else "live")
    except Exception as exc:  # noqa: BLE001
        out["errors"].append(f"facebook: {exc}")
        log.warning("Facebook Reel failed: %s", exc)
    if c["ig"]:
        try:
            out["ig"] = ig_reel(c["ig"], c["token"], video, caption, thumb_ms)
            log.info("Instagram Reel %s", out["ig"])
        except Exception as exc:  # noqa: BLE001
            out["errors"].append(f"instagram: {exc}")
            log.warning("Instagram Reel failed: %s", exc)
    return out
