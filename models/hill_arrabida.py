"""Bakes the heights at both ends of the Ponte da Arrábida into src/client/hill-arrabida.json.

python models/hill_arrabida.py   (needs numpy and Pillow)

Heights come from the open Terrain Tiles (Mapzen, on AWS), as they are: 5 m, the level of the quays, is the level of our map. Inland
they sink into the flat map again. Metres east and north of the middle of the bridge."""
import json
import math
import os

import numpy as np

from hill import KY, ROOT, measured, smooth

with open(os.path.join(ROOT, "src", "client", "arrabida.json"), encoding="utf8") as f:
    BRIDGE = json.load(f)
AT, HIGH, END = BRIDGE["at"], BRIDGE["high"], BRIDGE["ends"][1]
KX = 111320 * math.cos(math.radians(AT[1]))
STEP, WEST, SOUTH, WIDE, TALL = 10.0, -760, -1230, 191, 236
# The roads along the river, as metres along the bridge and to the left of it. The land starts to rise behind them.
PORTO = [(-221, -700), (-235, -577), (-214, -480), (-115, -215), (-112, -171), (-118, 0), (-120, 45), (-55, 302), (-34, 347), (57, 492), (97, 544), (162, 605), (260, 697), (330, 780), (700, 1200)]
GAIA = [(255, -700), (229, -577), (158, -284), (120, -16), (126, 71), (154, 158), (175, 191), (225, 219), (259, 264), (385, 356), (436, 401), (492, 470), (588, 621), (700, 760), (1000, 1200)]


def even(t, soft=0.2):
    """From 0 to 1 at an even slope, with gentle ends."""
    t = np.clip(t, 0, 1)
    low = lambda t: np.where(t < soft, t * t / (2 * soft * (1 - soft)), (t - soft / 2) / (1 - soft))
    return np.where(t > 0.5, 1 - low(1 - t), low(t))


def blur(a, n):
    for _ in range(n):
        b = np.pad(a, 1, mode="edge")
        a = (b[1:-1, 1:-1] * 2 + b[:-2, 1:-1] + b[2:, 1:-1] + b[1:-1, :-2] + b[1:-1, 2:]) / 6
    return a


# Where buses climb, as metres along the bridge and to the left of it. Hills measured from space are too rough for a road.
ROADS = [
    # The loops at both ends, each under the deck and up to it.
    [(-332, 456), (-313, 388), (-252, 190), (-234, 125), (-224, 70), (-221, 31), (-220, -34), (-238, -110), (-264, -163), (-300, -208), (-346, -245), (-399, -270), (-456, -281), (-502, -269), (-536, -233), (-547, -187), (-531, -137), (-507, -106), (-434, -51), (-365, -21)],
    [(587, -234), (572, -206), (543, -191), (511, -195), (455, -197), (391, -206), (330, -213), (294, -203), (259, -176), (239, -139), (233, -107), (233, -40), (236, 17), (245, 65), (261, 91), (284, 108), (380, 154), (432, 139), (448, 54), (412, 20), (344, 7)],
    [(-266, 6), (-319, 19), (-349, 37), (-384, 85), (-396, 131), (-390, 179), (-312, 469), (-301, 625), (-329, 697)],
    # Up from the quay to Campo Alegre.
    [(-700, -584), (-631, -439), (-549, -416), (-479, -340), (-375, -315), (-291, -256), (-187, -198), (-181, -181), (-193, -99), (-194, 58), (-154, 225), (-158, 259), (-201, 290), (-325, 264), (-424, 304), (-552, 341), (-487, 464), (-464, 555)],
]


def roads(high, along, across):
    """Takes the bumps out of the land under those roads, and a little to both sides."""
    for line in ROADS:
        line = np.array(line, float)
        long = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
        m = np.arange(0, long[-1], 5.0)
        px, py = np.interp(m, long, line[:, 0]), np.interp(m, long, line[:, 1])
        near = [np.argmin((along - a) ** 2 + (across - b) ** 2) for a, b in zip(px, py)]
        z = high.ravel()[near]
        wide = np.exp(-0.5 * (np.arange(-24, 25) / 10.0) ** 2)
        smoothed = np.convolve(np.pad(z, 24, mode="edge"), wide / wide.sum(), "valid")
        # Where it starts and ends it is the land as it was.
        keep = smooth(np.minimum(m, m[-1] - m) / 60)
        smoothed = z + (smoothed - z) * keep
        d = np.hypot(along[..., None] - px, across[..., None] - py)
        k = d.argmin(axis=-1)
        by = 1 - smooth((d.min(axis=-1) - 12) / 24)
        # Not up on the motorway and the deck.
        by = np.where((np.abs(along) > END - 12) & (np.abs(across) < 24), 0, by)
        high = high * (1 - by) + smoothed[k] * by
    return high


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    turn = math.radians(BRIDGE["turned"])
    # Towards Gaia, and to the left of that: up the river.
    along, across = x * math.cos(turn) + y * math.sin(turn), -x * math.sin(turn) + y * math.cos(turn)
    real = np.clip(measured(AT[0] + x / KX, AT[1] + y / KY) - 5, 0, None)
    # The cliffs keep their edges, and the land behind them loses the houses that were measured with it.
    back = smooth((np.abs(along) - 230) / 120)
    high = real * (1 - back) + blur(real, 12) * back
    down = np.where(along > 0, 1 - even((along - 330) / 850), 1 - even((-along - 330) / 820))
    high *= down * (1 - even((across - 260) / 800)) * (1 - smooth((-across - 260) / 420))
    porto, gaia = np.interp(across, *zip(*[p[::-1] for p in PORTO])), np.interp(across, *zip(*[p[::-1] for p in GAIA]))
    high *= np.where(along < (porto + gaia) / 2, smooth((porto - 12 - along) / 26), smooth((along - gaia - 12) / 26))
    # The motorway, level with the deck where that ends.
    off = np.abs(across)
    road = 1 - smooth((off - 20) / 60)
    road = np.where(np.abs(along) > END - 6, road, 0)
    high = high * (1 - road) + HIGH * down * road
    # Under the deck there is room for the roads below, and a wall where it ends.
    room = (off < 34) & (np.abs(along) < END - 10)
    high = np.where(room, np.minimum(high, HIGH - 12), high)
    high = roads(high, along, across)
    high *= smooth(np.minimum.reduce([x - x.min(), x.max() - x, y - y.min(), y.max() - y]) / 60)
    grid = np.round(high * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill-arrabida.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
