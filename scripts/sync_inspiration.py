"""Sync the inspiration feed from the public developer-portfolios directory.

Fetches the current list (https://github.com/emmabostian/developer-portfolios),
screenshots a spread of real portfolios, extracts each site's dominant palette
and maps it to the closest generated theme. Output: server/inspiration.json plus
thumbnails in server/static/inspiration/. Re-run any time to pick up new sites.

Usage: python3 scripts/sync_inspiration.py [--count 36]
"""
import argparse
import json
import os
import re
import sys
import time
import urllib.request

from PIL import Image, ImageStat
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_IMG = os.path.join(ROOT, "server", "static", "inspiration")
OUT_JSON = os.path.join(ROOT, "server", "inspiration.json")
README = "https://raw.githubusercontent.com/emmabostian/developer-portfolios/master/README.md"

PALETTES = [
    ("abyss", "dark", "#0b0b0c", "#ece8df", "#e9a93f"), ("obsidian", "dark", "#0e1013", "#e8eaf0", "#c9a24a"),
    ("ember", "dark", "#120d0b", "#f4e9de", "#ff7a45"), ("forest", "dark", "#0b120f", "#e4ece5", "#7fc79a"),
    ("midnight", "dark", "#0a0f1c", "#e6ebf7", "#7aa7ff"), ("plum", "dark", "#120b14", "#f0e6f1", "#c98fe0"),
    ("mono", "dark", "#111111", "#f2f2f2", "#d7d7d7"), ("sandstone", "dark", "#17130e", "#f3e9d9", "#d9b26a"),
    ("mint-noir", "dark", "#08090c", "#eef2ff", "#4ff0c0"), ("crimson", "dark", "#150a0c", "#f7e7e9", "#ff5d73"),
    ("ocean", "dark", "#07131a", "#e2f0f4", "#54c8e0"), ("slate", "dark", "#16161a", "#ece9e4", "#e0b04c"),
    ("terminal", "dark", "#0a0f0a", "#d8f0d8", "#5ef08a"), ("royal", "dark", "#0d0b1f", "#e9e7f7", "#9d8bff"),
    ("paper", "light", "#faf7f0", "#23221f", "#b4552d"), ("snow", "light", "#ffffff", "#1a1a1c", "#2563eb"),
    ("cream", "light", "#fbf6ec", "#2a241c", "#c26a2a"), ("mint", "light", "#f4faf6", "#16301f", "#1f8a5b"),
    ("blush", "light", "#fdf5f4", "#2c1d1d", "#c2483f"), ("sky", "light", "#f4f8fd", "#14243a", "#2f6fd0"),
    ("dune", "light", "#f7f2e6", "#262219", "#8a6a2f"), ("graphite", "light", "#f5f5f4", "#1c1c1b", "#d04a2a"),
    ("lilac", "light", "#f8f5fc", "#241b33", "#7048c8"), ("corporate", "light", "#ffffff", "#1f2a3d", "#b8863b"),
]
FONTS = ["grotesk", "serif", "sans", "mono", "display", "manrope"]
RADII = ["sharp", "soft", "round"]
ENGINE = {"dark": ["md", "cd", "mg"], "light": ["pl", "cp"]}
SKIP = re.compile(r"(twitter\.com|x\.com|linkedin\.com|github\.com|youtube\.com|instagram\.com|medium\.com|dev\.to|t\.me|behance\.net|dribbble\.com|developer-portfolios|hatchboxapp|emmabostian)", re.I)


def rgb(hexv):
    h = hexv.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def dist(a, b):
    return sum((x - y) ** 2 for x, y in zip(a, b)) ** 0.5


def fetch_links():
    req = urllib.request.Request(README, headers={"User-Agent": "Mozilla/5.0"})
    text = urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "ignore")
    links, seen = [], set()
    for name, url in re.findall(r"\[([^\]]+)\]\((https?://[^)\s]+)\)", text):
        url = url.rstrip("/")
        if url in seen or SKIP.search(url) or len(name) > 60 or name.lower().startswith("developer portfolio"):
            continue
        seen.add(url)
        links.append((name.strip(), url))
    return links


def sample(links, count):
    if len(links) <= count:
        return links
    step = len(links) // count
    return [links[i * step] for i in range(count)]


def palette_of(img_path):
    im = Image.open(img_path).convert("RGB")
    im.thumbnail((240, 240))
    px = list(im.getdata())
    avg = tuple(sum(c[i] for c in px) / len(px) for i in range(3))
    dark = sum(avg) / 3 < 128
    q = im.quantize(colors=10, method=Image.MEDIANCUT).convert("RGB")
    counts = {}
    for p in q.getdata():
        counts[p] = counts.get(p, 0) + 1
    top = sorted(counts.items(), key=lambda kv: -kv[1])[:8]
    bg = top[0][0]
    # accent: most saturated reasonably common colour
    best, score = None, -1
    for c, n in top[1:]:
        sat = max(c) - min(c)
        s = sat * (n ** 0.5)
        if s > score:
            best, score = c, s
    accent = best or ((233, 169, 63) if dark else (180, 85, 45))
    ink = (244, 240, 232) if dark else (30, 30, 28)
    return dark, bg, accent, ink, [c for c, _ in top[:4]]


def nearest_theme(dark, bg, accent, idx):
    mode = "dark" if dark else "light"
    pool = [p for p in PALETTES if p[1] == mode]
    pal = min(pool, key=lambda p: dist(bg, rgb(p[2])) * 0.6 + dist(accent, rgb(p[4])) * 0.4)
    engine = ENGINE[mode][idx % len(ENGINE[mode])]
    font = FONTS[idx % len(FONTS)]
    rad = RADII[(idx // 2) % len(RADII)]
    return f"v-{engine}-{pal[0]}-{font}-{rad}", pal[0]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--count", type=int, default=36)
    args = ap.parse_args()
    os.makedirs(OUT_IMG, exist_ok=True)
    links = sample(fetch_links(), args.count)
    print(f"{len(links)} candidates", flush=True)
    entries = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox"])
        for i, (name, url) in enumerate(links):
            sid = f"ins-{len(entries) + 1:02d}"
            path = os.path.join(OUT_IMG, f"{sid}.jpg")  # intermediate JPEG
            ctx = browser.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1,
                                      user_agent="Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36")
            page = ctx.new_page()
            try:
                page.goto(url, wait_until="domcontentloaded", timeout=25000)
                page.wait_for_timeout(3500)
                page.screenshot(path=path, type="jpeg", quality=72)
                try:  # store a lighter WebP copy and drop the JPEG
                    from PIL import Image as _Img
                    _im = _Img.open(path).convert("RGB")
                    _im.save(path[:-4] + ".webp", "WEBP", quality=78, method=6)
                    os.remove(path)
                except Exception:
                    pass
                if ImageStat.Stat(Image.open(path).convert("L")).stddev[0] < 6:
                    raise RuntimeError("blank screenshot")
                dark, bg, accent, ink, top = palette_of(path)
                theme, pal = nearest_theme(dark, bg, accent, i)
                entries.append({
                    "id": sid, "name": name, "url": url,
                    "image": f"/inspiration/{sid}.webp",
                    "mode": "dark" if dark else "light",
                    "accent": "#%02x%02x%02x" % accent,
                    "swatches": ["#%02x%02x%02x" % c for c in top],
                    "palette": pal, "theme": theme,
                })
                print(f"ok {sid} {name[:30]} -> {theme}", flush=True)
            except Exception as exc:
                print(f"skip {sid} {url} {type(exc).__name__}", flush=True)
                if os.path.exists(path):
                    os.remove(path)
            finally:
                ctx.close()
    data = {"source": "developer-portfolios (public directory, emmabostian/developer-portfolios)",
            "sourceUrl": "https://github.com/emmabostian/developer-portfolios",
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "items": entries}
    with open(OUT_JSON, "w") as f:
        json.dump(data, f, indent=1)
    print("saved", len(entries), "items")


if __name__ == "__main__":
    main()
