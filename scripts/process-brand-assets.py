"""Process tututool brand PNGs into project originals + UI icon sizes.

- original/: untouched source copies
- brand/icon*.png: transparent icon + resized variants for UI / favicon
- README title art is served from original/title-*.png (no duplicate copies)
"""

from __future__ import annotations

import shutil
from collections import deque
from pathlib import Path

from PIL import Image

SRC = Path(r"F:\temp")
ROOT = Path(r"F:\tututool")
ORIG = ROOT / "src" / "assets" / "brand" / "original"
UI = ROOT / "src" / "assets" / "brand"
PUBLIC = ROOT / "public"


def near_white(r: int, g: int, b: int, threshold: int = 245) -> bool:
    return r >= threshold and g >= threshold and b >= threshold


def make_bg_transparent(im: Image.Image, threshold: int = 245) -> Image.Image:
    """Only clear near-white pixels connected to the image edge (true background)."""
    rgba = im.convert("RGBA")
    w, h = rgba.size
    px = rgba.load()
    visited = bytearray(w * h)
    q: deque[tuple[int, int]] = deque()

    def idx(x: int, y: int) -> int:
        return y * w + x

    def try_enqueue(x: int, y: int) -> None:
        if x < 0 or y < 0 or x >= w or y >= h:
            return
        i = idx(x, y)
        if visited[i]:
            return
        r, g, b, a = px[x, y]
        if a < 8 or near_white(r, g, b, threshold):
            visited[i] = 1
            q.append((x, y))

    for x in range(w):
        try_enqueue(x, 0)
        try_enqueue(x, h - 1)
    for y in range(h):
        try_enqueue(0, y)
        try_enqueue(w - 1, y)

    while q:
        x, y = q.popleft()
        r, g, b, a = px[x, y]
        if a >= 8 and near_white(r, g, b, threshold):
            px[x, y] = (255, 255, 255, 0)
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            try_enqueue(nx, ny)

    return rgba


def content_bbox(im: Image.Image, alpha_min: int = 8) -> tuple[int, int, int, int]:
    rgba = im.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y][3] < alpha_min:
                continue
            if x < min_x:
                min_x = x
            if y < min_y:
                min_y = y
            if x > max_x:
                max_x = x
            if y > max_y:
                max_y = y
    if max_x < 0:
        return (0, 0, w, h)
    pad = 2
    return (
        max(0, min_x - pad),
        max(0, min_y - pad),
        min(w, max_x + 1 + pad),
        min(h, max_y + 1 + pad),
    )


def crop_content(im: Image.Image) -> Image.Image:
    return im.crop(content_bbox(im))


def resize_max(im: Image.Image, size: int) -> Image.Image:
    w, h = im.size
    scale = size / max(w, h)
    nw = max(1, round(w * scale))
    nh = max(1, round(h * scale))
    return im.resize((nw, nh), Image.Resampling.LANCZOS)


def save_png(im: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path, format="PNG", optimize=True)
    print(f"wrote {path.relative_to(ROOT)} ({im.size[0]}x{im.size[1]})")


def main() -> None:
    ORIG.mkdir(parents=True, exist_ok=True)
    UI.mkdir(parents=True, exist_ok=True)

    mapping = {
        "tututool-icon.png": "icon.png",
        "tututool-title-en.png": "title-en.png",
        "tututool-title-zh.png": "title-zh.png",
    }

    for src_name, dst_name in mapping.items():
        src = SRC / src_name
        if not src.exists():
            raise SystemExit(f"missing source: {src}")
        shutil.copy2(src, ORIG / dst_name)
        print(f"copied original -> {ORIG.relative_to(ROOT) / dst_name}")

    icon = crop_content(make_bg_transparent(Image.open(ORIG / "icon.png")))
    save_png(icon, UI / "icon.png")
    save_png(resize_max(icon, 128), UI / "icon-128.png")
    save_png(resize_max(icon, 64), UI / "icon-64.png")
    save_png(resize_max(icon, 32), UI / "icon-32.png")

    save_png(resize_max(icon, 32), PUBLIC / "favicon-32.png")
    save_png(resize_max(icon, 180), PUBLIC / "apple-touch-icon.png")
    save_png(resize_max(icon, 48), PUBLIC / "favicon.png")

    print("done")


if __name__ == "__main__":
    main()
