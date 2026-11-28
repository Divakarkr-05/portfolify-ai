from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
OUT = Path("frontend/static")
AMBER = (233, 169, 63, 255)
INK = (10, 10, 11, 255)

def mark(size: int, radius_ratio=0.27) -> Image.Image:
    s = size * 4  # supersample for clean edges
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(s * radius_ratio)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=AMBER)
    # black "P" with a stroke-like weight, matching the site's mark
    font = ImageFont.truetype("server/assets/fonts/Manrope.ttf", int(s * 0.58))
    bbox = d.textbbox((0, 0), "P", font=font)
    w, h = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((s - w) / 2 - bbox[0], (s - h) / 2 - bbox[1] - s * 0.02), "P", font=font, fill=INK, stroke_width=int(s * 0.028), stroke_fill=INK)
    return img.resize((size, size), Image.LANCZOS)

mark(64).save(OUT / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
mark(32).save(OUT / "favicon.png")
mark(180).save(OUT / "apple-touch-icon.png")
mark(192).save(OUT / "icon-192.png")
mark(512).save(OUT / "icon-512.png")
print("icons written")
