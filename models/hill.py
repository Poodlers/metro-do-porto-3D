"""Bakes the hill of Gaia at the end of the Ponte Luís I into src/client/hill.json. The rest of the map stays flat.

python models/hill.py   (needs numpy and Pillow)

Heights come from the open Terrain Tiles (Mapzen, on AWS), drawn a third lower so that the hill meets the bridge as we have it.
Away from the river it sinks into the flat map again. Metres east and north of the middle of the bridge."""
import io
import json
import math
import os
import urllib.request

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with open(os.path.join(ROOT, "src", "client", "bridge.json"), encoding="utf8") as f:
    BRIDGE = json.load(f)
AT, HIGH, LAND = BRIDGE["at"], BRIDGE["high"], BRIDGE["ends"][1]
KX, KY = 111320 * math.cos(math.radians(AT[1])), 111200
STEP, WEST, SOUTH, WIDE, TALL = 10.0, -350, -850, 106, 92
ZOOM = 15
# How high the church stands, on a terrace held up by walls (ways 699946095 and 332760379).
TERRACE = 55.0
WALLS = [(110, -152), (59, -172), (70, -223), (81, -231), (90, -265), (103, -358), (118, -385), (181, -350), (218, -330), (300, -290), (288, -98)]


def smooth(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def measured(lon, lat):
    n = 2 ** ZOOM * 256
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    a, b = int(x.min() // 256), int(y.min() // 256)
    c, d = int(x.max() // 256), int(y.max() // 256)
    all_ = np.zeros(((d - b + 1) * 256, (c - a + 1) * 256))
    for i in range(a, c + 1):
        for j in range(b, d + 1):
            with urllib.request.urlopen(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{i}/{j}.png", timeout=30) as r:
                t = np.asarray(Image.open(io.BytesIO(r.read())).convert("RGB")).astype(float)
            all_[(j - b) * 256:(j - b + 1) * 256, (i - a) * 256:(i - a + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    # The mean of what is around, as the grid is coarser.
    x, y = (x - a * 256).astype(int), (y - b * 256).astype(int)
    h, w = all_.shape
    return sum(all_[np.clip(y + p, 0, h - 1), np.clip(x + q, 0, w - 1)] for p in (-1, 0, 1) for q in (-1, 0, 1)) / 9


def inside(x, y, ring):
    """Metres from the edge of a ring, and 0 outside."""
    within, near = np.zeros(x.shape, bool), np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        within ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
        f = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        near = np.minimum(near, np.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay)))
    return np.where(within, near, 0)


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    turn = math.radians(BRIDGE["turned"])
    along, across = x * math.cos(turn) + y * math.sin(turn), -x * math.sin(turn) + y * math.cos(turn)
    # 5 m is the level of the quays, and 68 m that of the station.
    high = np.clip(measured(AT[0] + x / KX, AT[1] + y / KY) - 5, 0, None) * HIGH / 63
    down = 1 - smooth((along - 300) / 390)
    fade = down * (1 - smooth((x - 300) / 360)) * (1 - smooth((-150 - x) / 170))
    high *= fade
    # Its walls are in the model. The ground drops inside of them, where the terrace covers it.
    terrace = smooth(inside(x, y, WALLS) / 16) * (1 - smooth((along - 290) / 80))
    high = high * (1 - terrace) + TERRACE * terrace
    # Level with the rails.
    # Up to the foot of the terrace on its side.
    rail = (1 - smooth((-across - 9) / 14)) * (1 - smooth((across - 17) / 10)) * smooth((along - LAND + 16) / 16)
    high = high * (1 - rail) + HIGH * down * rail
    high[(y > -60) & (x < 230)] = 0
    high *= smooth(np.minimum.reduce([x - x.min(), x.max() - x, y - y.min(), y.max() - y]) / 60)
    grid = np.round(high * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


main()
