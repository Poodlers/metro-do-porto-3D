"""Bakes the hills at both ends of the Ponte Luís I into src/client/hill.json. The rest of the map stays flat.

python models/hill.py   (needs numpy and Pillow)

Heights come from the open Terrain Tiles (Mapzen, on AWS), drawn a third lower so that the hills meet the bridge as we have it.
Away from the river they sink into the flat map again. Metres east and north of the middle of the bridge."""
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
AT, HIGH, (PORTO, LAND) = BRIDGE["at"], BRIDGE["high"], BRIDGE["ends"]
KX, KY = 111320 * math.cos(math.radians(AT[1])), 111200
STEP, WEST, SOUTH, WIDE, TALL = 10.0, -480, -850, 119, 178
ZOOM = 15
# How high the church stands, on a terrace held up by walls (ways 699946095 and 332760379).
TERRACE = 55.0
WALLS = [(110, -152), (59, -172), (70, -223), (81, -231), (90, -265), (103, -358), (118, -385), (181, -350), (218, -330), (300, -290), (288, -98)]

# The road at the foot of the cliff in Porto: metres to the left of the bridge, and along it.
FOOT = [(-300, -262), (-238, -250), (-130, -199), (-79, -175), (-59, -165), (-48, -154), (-28, -127), (-16, -117), (10, -104), (105, -106), (185, -111), (335, -122), (400, -125)]

# What stands level: the place its model starts from, how far that is turned, a ring around it in metres from there, how high it
# is and within how many metres the ground comes back to what it was.
LEVEL = [
    # São Bento station.
    ((-8.6102, 41.1457), -5.55, [(-40, -59), (154, -59), (154, 23), (-40, 23)], 17.5, 24),
    # The square of the Sé. Towards the river the ground drops sooner, so that its walls show.
    ((-8.61115, 41.14285), 0, [(-76, -25), (-64, -74), (-48, -118), (-14, -112), (14, -66), (32, -46), (40, -14), (40, 10), (24, 26), (8, 36), (-22, 37), (-40, 26), (-52, 8), (-54, -12)], 40, 16),
]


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


def edge(x, y, ring):
    """Is it in a ring, and how many metres from its edge?"""
    within, near = np.zeros(x.shape, bool), np.full(x.shape, 1e9)
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        within ^= ((ay > y) != (by > y)) & (x < (bx - ax) * (y - ay) / (by - ay + 1e-12) + ax)
        f = np.clip(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
        near = np.minimum(near, np.hypot(x - ax - f * (bx - ax), y - ay - f * (by - ay)))
    return within, near


def inside(x, y, ring):
    """Metres from the edge of a ring, and 0 outside."""
    within, near = edge(x, y, ring)
    return np.where(within, near, 0)


def porto(high, along, across):
    """The cliff where the bridge lands and the Sé behind it. Line D rides down its back to Aliados."""
    # An even slope for the trains, with gentle ends.
    t, soft = np.clip((PORTO - 18 - along) / 640, 0, 1), 0.2
    even = lambda t: np.where(t < soft, t * t / (2 * soft * (1 - soft)), (t - soft / 2) / (1 - soft))
    down = 1 - np.where(t > 0.5, 1 - even(1 - t), even(t))
    middle = np.interp(along, *zip(*BRIDGE["middle"]))
    high = high * down * (1 - smooth((across - 130) / 260)) * (1 - smooth((-90 - across) / 170))
    # Below the cliff the road stays at the level of the quay.
    foot = np.interp(across, *zip(*FOOT))
    high *= smooth((foot - 9 - along) / 27)
    rail = (1 - smooth((np.abs(across - middle) - 7) / 16)) * smooth((PORTO + 14 - along) / 14)
    high = high * (1 - rail) + HIGH * down * rail
    return np.where(along < -90, high, 0)


def levelled(high, x, y):
    for (lon, lat), turn, ring, level, soft in LEVEL:
        turn, e, n = math.radians(turn), (lon - AT[0]) * KX, (lat - AT[1]) * KY
        ring = [(e + u * math.cos(turn) - v * math.sin(turn), n + u * math.sin(turn) + v * math.cos(turn)) for u, v in ring]
        within, near = edge(x, y, ring)
        near = np.where(within, 1, 1 - smooth(near / soft))
        high = high * (1 - near) + level * near
    return high


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    turn = math.radians(BRIDGE["turned"])
    along, across = x * math.cos(turn) + y * math.sin(turn), -x * math.sin(turn) + y * math.cos(turn)
    # 5 m is the level of the quays, and 68 m that of the station.
    measured_ = np.clip(measured(AT[0] + x / KX, AT[1] + y / KY) - 5, 0, None) * HIGH / 63
    high = measured_.copy()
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
    high[along < 0] = 0
    high[(y > -60) & (x < 230)] = 0
    high = levelled(np.maximum(high, porto(measured_, along, across)), x, y)
    high *= smooth(np.minimum.reduce([x - x.min(), x.max() - x, y - y.min(), y.max() - y]) / 60)
    grid = np.round(high * 10).astype(int)
    assert grid.max() < 1000
    with open(os.path.join(ROOT, "src", "client", "hill.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
