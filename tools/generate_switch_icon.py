"""
Generates both:
1. 960x640 wide cover poster (cover.png) for detail view
2. 512x512 crisp 1:1 Nintendo Switch-style square tile icon (icon.png) for the Switch Home rail
"""

from __future__ import annotations

import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

GAME_DIR = Path(__file__).resolve().parent.parent / "site" / "games" / "hex-pipe-puzzle"
ICON_SRC = Path(__file__).resolve().parents[2] / "hex-pipe-puzzle" / "public" / "assets" / "icon_faucet.png"
GAME_DIR.mkdir(parents=True, exist_ok=True)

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


def generate_switch_square_icon() -> None:
    """512x512 Switch cartridge square tile art (2x supersampled)."""
    out_sz = 512
    ss = 2
    s = out_sz * ss

    img = Image.new("RGBA", (s, s), (238, 246, 254, 255))
    px = img.load()
    for y in range(s):
        t = y / float(s - 1)
        r = int(246 - 24 * t)
        g = int(250 - 18 * t)
        b = int(255 - 10 * t)
        for x in range(s):
            px[x, y] = (r, g, b, 255)

    # Rich vibrant radial aura behind board
    glow = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-80, -80, 620, 620), fill=(21, 152, 245, 58))
    gd.ellipse((460, -60, 1120, 640), fill=(255, 166, 35, 62))
    gd.ellipse((140, 480, 920, 1140), fill=(31, 196, 108, 48))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=70))
    img.alpha_composite(glow)

    # Subtle background hexes
    wm = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    wd = ImageDraw.Draw(wm)
    wd.polygon(hex_pts(150, 160, 210), fill=(118, 148, 178, 28))
    wd.polygon(hex_pts(880, 210, 220), fill=(118, 148, 178, 26))
    wd.polygon(hex_pts(820, 880, 210), fill=(118, 148, 178, 24))
    img.alpha_composite(wm)

    # Iconic compact hex-pipe network filling the lower two-thirds cleanly
    R = 114.0
    ox, oy = s * 0.5, s * 0.67

    RED = (240, 68, 78, 255)
    YELLOW = (247, 198, 22, 255)
    ORANGE = (255, 138, 24, 255)
    BLUE = (21, 152, 245, 255)
    GREEN = (31, 196, 108, 255)
    WALL = (82, 99, 117, 255)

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
    ]

    sh = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    for q, r, _, _, _ in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        sd.polygon(hex_pts(cx + 6, cy + 12, R * 0.94), fill=(20, 38, 60, 56))
    sh = sh.filter(ImageFilter.GaussianBlur(radius=14))
    img.alpha_composite(sh)

    board = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    bd = ImageDraw.Draw(board)
    for q, r, ports, col, kind in tiles:
        cx, cy = axial_to_px(q, r, R, ox, oy)
        pts = hex_pts(cx, cy, R * 0.94)
        fill_tile = (242, 247, 252, 255) if kind in ("valve", "basin") else (255, 255, 255, 255)
        bd.polygon(pts, fill=fill_tile, outline=(196, 211, 226, 255), width=4)

        if ports and col:
            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.96)
                bd.line((cx, cy, mx, my), fill=WALL, width=44)
            bd.ellipse((cx - 22, cy - 22, cx + 22, cy + 22), fill=WALL)

            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.97)
                bd.line((cx, cy, mx, my), fill=col, width=30)
            bd.ellipse((cx - 15, cy - 15, cx + 15, cy + 15), fill=col)

            for p in ports:
                mx, my = edge_mid(cx, cy, p, R * 0.94)
                bd.line((cx - 3, cy - 3, mx - 3, my - 3), fill=(255, 255, 255, 115), width=8)

        if kind == "valve" and col:
            vr = 48
            bd.ellipse((cx - vr, cy - vr, cx + vr, cy + vr), fill=(255, 255, 255, 255), outline=col, width=12)
            for i in range(5):
                ang = math.radians(-90 + i * 72)
                bd.line((cx, cy, cx + (vr - 6) * math.cos(ang), cy + (vr - 6) * math.sin(ang)), fill=col, width=8)
            bd.ellipse((cx - 15, cy - 15, cx + 15, cy + 15), fill=col)

        if kind == "basin" and col:
            br = 42
            bd.ellipse((cx - br - 10, cy - br - 10, cx + br + 10, cy + br + 10), fill=(col[0], col[1], col[2], 70))
            bd.ellipse((cx - br, cy - br, cx + br, cy + br), fill=col, outline=(70, 86, 102, 255), width=6)
            bd.ellipse((cx - 20, cy - 20, cx - 2, cy - 2), fill=(255, 255, 255, 160))

    img.alpha_composite(board)

    # Hero centered golden faucet medallion floating prominently in top-center!
    if ICON_SRC.is_file():
        icon = Image.open(ICON_SRC).convert("RGBA").resize((330, 330), Image.Resampling.LANCZOS)
        ix = (s - 330) // 2
        iy = 46
        halo = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        hd = ImageDraw.Draw(halo)
        hd.ellipse((ix - 20, iy - 20, ix + 350, iy + 350), fill=(255, 255, 255, 210))
        halo = halo.filter(ImageFilter.GaussianBlur(radius=30))
        img.alpha_composite(halo)
        img.alpha_composite(icon, (ix, iy))

    out_path = GAME_DIR / "icon.png"
    final = img.resize((out_sz, out_sz), Image.Resampling.LANCZOS)
    final.save(out_path, format="PNG", optimize=True)
    print(f"Generated Switch square icon: {out_path} ({out_path.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    generate_switch_square_icon()
