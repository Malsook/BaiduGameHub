"""
Generates a crisp 960x640 (2x supersampled) promotional cover poster for
Hex Pipe Puzzle (六边形接水管) to showcase in the Game Hub carousel.
Pure visual art (zero baked text) matching the game's porcelain-hex & colorful water aesthetic.
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

OUT_PATH = Path(__file__).resolve().parent.parent / "site" / "games" / "hex-pipe-puzzle" / "cover.png"
ICON_PATH = Path(__file__).resolve().parents[2] / "hex-pipe-puzzle" / "public" / "assets" / "icon_faucet.png"
OUT_PATH.parent.mkdir(parents=True, exist_ok=True)

W_OUT, H_OUT = 960, 640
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
    img = Image.new("RGBA", (W, H), (240, 246, 252, 255))

    # Soft sky-porcelain vertical gradient
    px = img.load()
    for y in range(H):
        t = y / float(H - 1)
        r = int(244 - 16 * t)
        g = int(249 - 14 * t)
        b = int(254 - 10 * t)
        for x in range(W):
            px[x, y] = (r, g, b, 255)

    # Soft colored radial ambient washes
    glow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-120, -100, 920, 860), fill=(21, 152, 245, 36))
    gd.ellipse((1060, -80, 2060, 880), fill=(255, 166, 35, 42))
    gd.ellipse((460, 560, 1480, 1420), fill=(31, 196, 108, 30))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=90))
    img.alpha_composite(glow)

    # Subtle oversized background hex watermarks
    wm = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wm)
    wd.polygon(hex_pts(220, 210, 290), fill=(130, 158, 186, 24))
    wd.polygon(hex_pts(1720, 240, 320), fill=(130, 158, 186, 22))
    wd.polygon(hex_pts(1560, 1080, 300), fill=(130, 158, 186, 20))
    wd.polygon(hex_pts(340, 1060, 270), fill=(130, 158, 186, 20))
    img.alpha_composite(wm)

    # Hero hex-pipe composition centered on poster
    R = 148.0
    ox, oy = W * 0.5, H * 0.54

    # Colors
    RED = (240, 68, 78, 255)
    YELLOW = (247, 198, 22, 255)
    ORANGE = (255, 138, 24, 255)
    BLUE = (21, 152, 245, 255)
    GREEN = (31, 196, 108, 255)
    WALL = (88, 105, 123, 255)

    # Decorative rich board tiles: (q, r, ports, color, kind)
    tiles = [
        (-2, 0, [0], RED, "valve"),
        (-1, 0, [3, 0, 4], RED, "pipe"),
        (-1, -1, [1], RED, "basin"),
        (0, 0, [3, 0, 4], ORANGE, "pipe"),
        (0, -1, [1], ORANGE, "basin"),
        (1, 0, [3, 0, 4], YELLOW, "pipe"),
        (1, -1, [1], YELLOW, "basin"),
        (2, 0, [3], YELLOW, "valve"),
        (-2, 1, [0], BLUE, "valve"),
        (-1, 1, [3, 0], BLUE, "pipe"),
        (0, 1, [3, 0], GREEN, "pipe"),
        (1, 1, [3], GREEN, "basin"),
        (2, -1, [], None, "blank"),
        (-2, -1, [], None, "blank"),
    ]

    # Soft tile drop shadows
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for q, r, _, _, _ in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        sd.polygon(hex_pts(cx + 8, cy + 16, R * 0.94), fill=(24, 44, 68, 46))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=16))
    img.alpha_composite(sh)

    # Draw tiles + pipes
    board = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(board)
    for q, r, ports, col, kind in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        pts = hex_pts(cx, cy, R * 0.94)
        fill_tile = (242, 246, 251, 255) if kind in ("valve", "basin") else (255, 255, 255, 255)
        bd.polygon(pts, fill=fill_tile, outline=(200, 214, 228, 255), width=5)

        if ports and col:
            # Draw pipe outer wall
            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.96)
                bd.line((cx, cy, mx, my), fill=WALL, width=56)
            bd.ellipse((cx - 28, cy - 28, cx + 28, cy + 28), fill=WALL)

            # Draw active colored liquid
            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.97)
                bd.line((cx, cy, mx, my), fill=col, width=38)
            bd.ellipse((cx - 19, cy - 19, cx + 19, cy + 19), fill=col)

            # Specular gloss center line
            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.94)
                bd.line((cx - 4, cy - 4, mx - 4, my - 4), fill=(255, 255, 255, 110), width=10)

        # Rivet dots on valve/basin corners
        if kind in ("valve", "basin"):
            for rx, ry in hex_pts(cx, cy, R * 0.77):
                bd.ellipse((rx - 7, ry - 7, rx + 7, ry + 7), fill=(140, 156, 174, 255), outline=(92, 108, 124, 255), width=2)

        # Valve wheel
        if kind == "valve" and col:
            vr = 64
            bd.ellipse((cx - vr, cy - vr, cx + vr, cy + vr), fill=(255, 255, 255, 255), outline=col, width=16)
            for i in range(5):
                ang = math.radians(-90 + i * 72)
                bd.line((cx, cy, cx + (vr - 8) * math.cos(ang), cy + (vr - 8) * math.sin(ang)), fill=col, width=11)
            bd.ellipse((cx - 20, cy - 20, cx + 20, cy + 20), fill=col)

        # Target basin
        if kind == "basin" and col:
            br = 54
            bd.ellipse((cx - br - 12, cy - br - 12, cx + br + 12, cy + br + 12), fill=(col[0], col[1], col[2], 65))
            bd.ellipse((cx - br, cy - br, cx + br, cy + br), fill=col, outline=(72, 88, 104, 255), width=7)
            bd.ellipse((cx - 26, cy - 26, cx - 2, cy - 2), fill=(255, 255, 255, 150))

    img.alpha_composite(board)

    # Composite crisp golden-hex faucet emblem cleanly at top-left focal spot with subtle glow
    if ICON_PATH.is_file():
        icon = Image.open(ICON_PATH).convert("RGBA").resize((240, 240), Image.Resampling.LANCZOS)
        ix, iy = 92, 74
        halo = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        hd = ImageDraw.Draw(halo)
        hd.ellipse((ix - 24, iy - 24, ix + 264, iy + 264), fill=(255, 255, 255, 180))
        halo = halo.filter(ImageFilter.GaussianBlur(radius=28))
        img.alpha_composite(halo)
        img.alpha_composite(icon, (ix, iy))

    final = img.resize((W_OUT, H_OUT), Image.Resampling.LANCZOS)
    final.save(OUT_PATH, format="PNG", optimize=True)
    print(f"Generated cover poster: {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
