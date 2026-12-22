"""
Generates a crisp 720x1080 (2:3 vertical Switch Box-Art proportion, 2x supersampled)
promotional poster (poster.png) for Hex Pipe Puzzle (六边形接水管).
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

GAME_DIR = Path(__file__).resolve().parent.parent / "site" / "games" / "hex-pipe-puzzle"
ASSETS_DIR = Path(__file__).resolve().parents[2] / "hex-pipe-puzzle" / "public" / "assets"
OUT_PATH = GAME_DIR / "poster.png"

W_OUT, H_OUT = 720, 1080
SS = 2
W, H = W_OUT * SS, H_OUT * SS
SQRT3 = math.sqrt(3)


def hex_pts(cx: float, cy: float, r: float) -> list[tuple[float, float]]:
    return [
        (cx + r * math.cos(math.radians(-90 + i * 60)), cy + r * math.sin(math.radians(-90 + i * 60)))
        for i in range(6)
    ]


def axial_to_px(q: int, r: int, radius: float, ox: float, oy: float) -> tuple[float, float]:
    return (
        ox + radius * SQRT3 * (q + r * 0.5),
        oy + radius * 1.5 * r,
    )


def edge_mid(cx: float, cy: float, d: int, radius: float) -> tuple[float, float]:
    ap = radius * SQRT3 * 0.5
    ang = math.radians(d * 60)
    return (cx + ap * math.cos(ang), cy + ap * math.sin(ang))


def main() -> None:
    img = Image.new("RGBA", (W, H), (242, 247, 253, 255))
    px = img.load()
    for y in range(H):
        t = y / float(H - 1)
        r = int(248 - 26 * t)
        g = int(251 - 22 * t)
        b = int(255 - 14 * t)
        for x in range(W):
            px[x, y] = (r, g, b, 255)

    # Luminous atmospheric color washes
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-180, -140, 1020, 1020), fill=(21, 152, 245, 58))
    gd.ellipse((520, -100, 1680, 1060), fill=(255, 166, 35, 64))
    gd.ellipse((140, 1140, 1340, 2240), fill=(31, 196, 108, 52))
    gd.ellipse((-140, 1320, 860, 2260), fill=(150, 76, 232, 42))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=95))
    img.alpha_composite(glow)

    # Architectural oversized hex watermarks
    wm = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wm)
    wd.polygon(hex_pts(200, 260, 320), fill=(120, 150, 180, 26))
    wd.polygon(hex_pts(1260, 420, 350), fill=(120, 150, 180, 24))
    wd.polygon(hex_pts(240, 1860, 340), fill=(120, 150, 180, 24))
    wd.polygon(hex_pts(1200, 1780, 310), fill=(120, 150, 180, 22))
    img.alpha_composite(wm)

    # Rich tall vertical hex-pipe showcase filling the middle & lower 65%
    R = 148.0
    ox, oy = W * 0.5, H * 0.625

    RED = (240, 68, 78, 255)
    YELLOW = (247, 198, 22, 255)
    ORANGE = (255, 138, 24, 255)
    BLUE = (21, 152, 245, 255)
    GREEN = (31, 196, 108, 255)
    PURPLE = (150, 76, 232, 255)
    WALL = (82, 99, 117, 255)

    # 3-tier vibrant hydraulic mandala showcasing all 5 chapters' iconic visuals!
    tiles = [
        # Upper Red + Yellow -> Orange tier
        (-2, 0, [0], RED, "valve", None),
        (-1, 0, [3, 0, 4], RED, "pipe", None),
        (-1, -1, [1], RED, "basin", None),
        (0, 0, [3, 0, 4], ORANGE, "pipe", None),
        (0, -1, [1], ORANGE, "basin", None),
        (1, 0, [3, 0, 4], YELLOW, "pipe", None),
        (1, -1, [1], YELLOW, "basin", None),
        (2, 0, [3], YELLOW, "valve", None),
        # Middle Blue -> Green & Filter Gate tier
        (-2, 1, [0], BLUE, "valve", None),
        (-1, 1, [3, 0, 1], BLUE, "pipe", BLUE),
        (0, 1, [3, 0], GREEN, "pipe", GREEN),
        (1, 1, [3], GREEN, "basin", None),
        # Lower Purple Key/Lock showcase tier
        (-1, 2, [4, 0], PURPLE, "pipe", None),
        (0, 2, [3, 0], PURPLE, "lock", None),
        (1, 2, [3], PURPLE, "key", None),
        (-2, 2, [], None, "blank", None),
        (2, -1, [], None, "blank", None),
        (-2, -1, [], None, "blank", None),
    ]

    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for q, r, _, _, _, _ in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        sd.polygon(hex_pts(cx + 8, cy + 16, R * 0.94), fill=(22, 42, 66, 56))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=18))
    img.alpha_composite(sh)

    board = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(board)

    key_img = Image.open(ASSETS_DIR / "prop_key_gold.png").convert("RGBA").resize((130, 130), Image.Resampling.LANCZOS)
    lock_img = Image.open(ASSETS_DIR / "prop_lock_open.png").convert("RGBA").resize((126, 126), Image.Resampling.LANCZOS)

    for q, r, ports, col, kind, filter_col in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        pts = hex_pts(cx, cy, R * 0.94)
        is_fixed = kind in ("valve", "basin", "lock", "key") or filter_col is not None
        fill_tile = (241, 246, 252, 255) if is_fixed else (255, 255, 255, 255)
        bd.polygon(pts, fill=fill_tile, outline=(196, 211, 226, 255), width=5)

        if ports and col:
            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.96)
                bd.line((cx, cy, mx, my), fill=WALL, width=56)
            bd.ellipse((cx - 28, cy - 28, cx + 28, cy + 28), fill=WALL)

            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.97)
                bd.line((cx, cy, mx, my), fill=col, width=38)
            bd.ellipse((cx - 19, cy - 19, cx + 19, cy + 19), fill=col)

            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.94)
                bd.line((cx - 4, cy - 4, mx - 4, my - 4), fill=(255, 255, 255, 118), width=10)

        # 3-stripe filter collar
        if filter_col:
            bd.rounded_rectangle((cx - 38, cy - 36, cx + 38, cy + 36), radius=10, fill=(255, 255, 255, 255), outline=(52, 68, 86, 255), width=5)
            for dx in (-20, 0, 20):
                bd.rectangle((cx + dx - 6, cy - 28, cx + dx + 6, cy + 28), fill=filter_col)

        if is_fixed:
            for rx, ry in hex_pts(cx, cy, R * 0.77):
                bd.ellipse((rx - 7, ry - 7, rx + 7, ry + 7), fill=(138, 154, 172, 255), outline=(88, 104, 120, 255), width=2)

        if kind == "valve" and col:
            vr = 62
            bd.ellipse((cx - vr, cy - vr, cx + vr, cy + vr), fill=(255, 255, 255, 255), outline=col, width=16)
            for i in range(5):
                ang = math.radians(-90 + i * 72)
                bd.line((cx, cy, cx + (vr - 8) * math.cos(ang), cy + (vr - 8) * math.sin(ang)), fill=col, width=10)
            bd.ellipse((cx - 19, cy - 19, cx + 19, cy + 19), fill=col)

        elif kind == "basin" and col:
            br = 54
            bd.ellipse((cx - br - 12, cy - br - 12, cx + br + 12, cy + br + 12), fill=(col[0], col[1], col[2], 70))
            bd.ellipse((cx - br, cy - br, cx + br, cy + br), fill=col, outline=(70, 86, 102, 255), width=7)
            bd.ellipse((cx - 25, cy - 25, cx - 2, cy - 2), fill=(255, 255, 255, 165))

        elif kind == "key":
            board.alpha_composite(key_img, (int(cx - 65), int(cy - 65)))

        elif kind == "lock":
            board.alpha_composite(lock_img, (int(cx - 63), int(cy - 63)))

    img.alpha_composite(board)

    # Hero golden-hex faucet emblem centered prominently in upper showcase sky!
    faucet_path = ASSETS_DIR / "icon_faucet.png"
    if faucet_path.is_file():
        icon = Image.open(faucet_path).convert("RGBA").resize((460, 460), Image.Resampling.LANCZOS)
        ix = (W - 460) // 2
        iy = 155
        halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        hd = ImageDraw.Draw(halo)
        hd.ellipse((ix - 30, iy - 30, ix + 490, iy + 490), fill=(255, 255, 255, 215))
        halo = halo.filter(ImageFilter.GaussianBlur(radius=42))
        img.alpha_composite(halo)
        img.alpha_composite(icon, (ix, iy))

    final = img.resize((W_OUT, H_OUT), Image.Resampling.LANCZOS)
    final.save(OUT_PATH, format="PNG", optimize=True)
    print(f"Generated 720x1080 Switch box-art poster: {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
