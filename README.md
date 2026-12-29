# Tumblora

Physics game Shorts for the Tumblora YouTube channel, made and uploaded automatically by GitHub Actions
(`.github/workflows/tumblora.yml`): 3 Shorts a day (11 AM, 5 PM, 8 PM IST). Games are rendered with
Skia + pymunk (2D, `arena/`) and three.js (3D, `arena3d/`), then uploaded as scheduled Shorts.

- `python -m arena.channel --dry` makes one Short into `out/tumblora/` without uploading.
- `tune.py` refreshes `data/yt_stats/tumblora.json` and `data/tumblora_weights.json` (stronger games come back more often).
- History of every upload: `data/tumblora.json`.

Secrets: `TUMBLORA_CLIENT_ID`, `TUMBLORA_CLIENT_SECRET`, `TUMBLORA_REFRESH_TOKEN`
(optional: `META_TUMBLORA_PAGE_ID`, `META_TUMBLORA_PAGE_TOKEN`, `META_TUMBLORA_IG_ID` for Facebook/Instagram).
