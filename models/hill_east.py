"""Bakes the heights at the ends of the four bridges up the river into src/client/hill-east.json.

python models/hill_east.py   (needs numpy and Pillow)

Heights come from the open Terrain Tiles (Mapzen, on AWS). Next to the Ponte Luís I they are drawn lower, as in models/hill.py, and
farther up the river nearly as they are. 5 m, the level of the quays, is the level of our map, and inland the land sinks into the flat
map again, along an even slope where there are rails. Metres east and north of the middle of the Ponte Luís I."""
import json
import math
import os

import numpy as np

from hill import AT, KX, KY, ROOT, measured, smooth
from hill_arrabida import blur, even

with open(os.path.join(ROOT, "src", "client", "spans.json"), encoding="utf8") as f:
    SPANS = json.load(f)
STEP, WEST, SOUTH, WIDE, TALL = 12.0, -520, -1500, 290, 232
# The road along the river in Porto. The land starts to rise behind it.
QUAY = [(200, 185), (265, 192), (340, 212), (412, 214), (486, 212), (647, 241), (719, 240), (784, 230), (846, 210), (910, 177), (1011, 115), (1116, 51), (1179, 14), (1215, 5), (1318, 12), (1507, 32), (1563, 38), (1618, 52), (1684, 97), (1756, 165), (1821, 238), (1874, 321), (1909, 361), (1960, 395), (2030, 415), (2189, 423), (2420, 426), (2479, 447), (2566, 501), (2650, 520), (3000, 640)]
RIVER = [(200, 110), (600, 130), (900, 30), (1100, -70), (1400, -80), (1700, -20), (2000, 150), (2300, 190), (3000, 300)]
# The main line from the Ponte de São João to Gaia and to Campanhã, and the one to São Bento, which leaves it there.
GAIA = [(672, -545), (628, -575), (586, -599), (541, -622), (488, -645), (375, -677), (74, -743), (-125, -779), (-188, -789), (-352, -819), (-452, -848)]
CAMPANHA = [(1530, 217), (1591, 268), (1830, 490), (1868, 520), (1907, 563), (1934, 598), (1956, 638), (1976, 684), (2014, 760), (2057, 862), (2080, 983), (2090, 1100)]
BENTO = [(1991, 770), (1969, 698), (1944, 642), (1917, 599), (1885, 561), (1822, 507), (1777, 463), (1652, 349), (1608, 313), (1569, 284), (1489, 238), (1446, 218), (1341, 176), (1270, 153), (1191, 137), (1121, 141), (1052, 162), (730, 303), (694, 321), (600, 372)]
# The platforms of Campanhã lie level.
STATION = [(2012, 760), (2057, 862), (2080, 983), (2085, 1100), (2073, 1260)]
# And so does the square before it, with the metro.
SQUARE = [(1961, 926), (2027, 1320)]
# Line D in Gaia, which crosses it.
LINE_D = [(80, -330), (129, -534), (176, -725), (292, -1210), (317, -1318)]
# The avenue from the Ponte do Infante into Gaia, and the motorway over the Ponte do Freixo.
INFANTE = [(680, -70), (698, -154), (688, -231), (640, -340), (596, -451), (582, -500), (588, -580), (640, -655), (800, -752), (981, -855)]
FREIXO = [[(2381, 600), (2380, 700), (2405, 800), (2470, 900), (2535, 1010), (2560, 1110)], [(2403, -147), (2406, -210), (2430, -290), (2475, -370), (2525, -417), (2640, -512), (2710, -600), (2760, -740)]]
# Where buses climb. Land measured from space is too rough for a road.
ROADS = [
    [(617, 360), (605, 385), (560, 510), (516, 625), (490, 720), (530, 765), (640, 790)],
    [(66, 366), (183, 284), (249, 273), (298, 293), (322, 319), (376, 462)],
    [(175, 444), (192, 426), (313, 402), (351, 391), (376, 462), (424, 602), (516, 625)],
    [(580, 371), (480, 412), (376, 462), (203, 541), (167, 624), (193, 701), (219, 795)],
    [(688, -290), (602, -264), (491, -259), (453, -230), (430, -211), (379, -248), (240, -323), (110, -394)],
    [(435, -220), (424, -276), (413, -397), (421, -565), (435, -614), (546, -590), (599, -557), (766, -377), (820, -484), (869, -649), (927, -693), (885, -796), (981, -852)],
    [(2475, 604), (2312, 547), (2221, 574), (2090, 734), (1874, 823), (1791, 940)], [(2361, 840), (2402, 783), (2514, 688), (2475, 604)], [(2424, 809), (2340, 905), (2394, 1036), (2581, 1115)],
]

# The edge of the high ground over the railway at Fontainhas: round the terrace of the Alameda, over the mouth of the tunnel, and along
# Rua de Gomes Freire to the next tunnel. Below it the tracks lie on a ledge in the cliff, level all the way.
FONTAINHAS = [(625, 302), (638, 301), (674, 300), (718, 297.5), (731.5, 294.5), (737.5, 308), (776, 291), (860, 255), (881, 246), (1000, 194), (1052, 171), (1122, 150)]
LEDGE = 47


def along(line, every=6.0):
    """Places along a line, and how many metres along it they are."""
    line = np.array(line, float)
    long = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(line, axis=0).T))])
    m = np.arange(0, long[-1], every)
    return m, np.interp(m, long, line[:, 0]), np.interp(m, long, line[:, 1])


def onto(high, x, y, line, level, half, soft):
    """Brings the land beside a line to its level, which `level` gives for the metres along it."""
    m, px, py = along(line)
    d2, k = np.full(x.shape, 1e12), np.zeros(x.shape, int)
    for i, (a, b) in enumerate(zip(px, py)):
        q = (x - a) ** 2 + (y - b) ** 2
        k = np.where(q < d2, i, k)
        d2 = np.minimum(d2, q)
    by = 1 - smooth((np.sqrt(d2) - half) / soft)
    return high * (1 - by) + level(m, px, py)[k] * by


def down(start, long):
    return lambda m, *_: start * (1 - even(m / long, 0.25))


def smoothed(high, x, y, line):
    def level(m, px, py):
        z = np.array([high.ravel()[np.argmin((x - a) ** 2 + (y - b) ** 2)] for a, b in zip(px, py)])
        wide = np.exp(-0.5 * (np.arange(-40, 41) / 15.0) ** 2)
        soft = np.convolve(np.pad(z, 40, mode="edge"), wide / wide.sum(), "valid")
        # Where it starts and ends it is the land as it was.
        return z + (soft - z) * smooth(np.minimum(m, m[-1] - m) / 15)
    return onto(high, x, y, line, level, 12, 30)


def ledge(high, x, y):
    """Cuts the ledge at Fontainhas into the bank. It is so wide that no corner of the grid beside the tracks is higher or lower than
    they are; models/fontainhas.py covers what is too low behind its walls."""
    _, px, py = along(FONTAINHAS, 2.0)
    way = np.stack([np.gradient(px), np.gradient(py)])
    d2, k = np.full(x.shape, 1e12), np.zeros(x.shape, int)
    for i, (a, b) in enumerate(zip(px, py)):
        q = (x - a) ** 2 + (y - b) ** 2
        k, d2 = np.where(q < d2, i, k), np.minimum(d2, q)
    far = np.sqrt(d2)
    north = way[0][k] * (y - py[k]) - way[1][k] * (x - px[k]) > 0
    low = np.interp(px[k], [634, 668], [56, LEDGE])
    # Under the terrace of the Alameda there is only the cliff.
    wide = np.where(north, 15, np.interp(px[k], [726, 744], [4, 24]))
    return np.where(k > 0, low + (high - low) * smooth((far - wide) / 11), high)


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    real = np.clip(measured(AT[0] + x / KX, AT[1] + y / KY) - 5.5, 0, None) * (0.75 + 0.2 * smooth((x - 700) / 350))
    places, near = {}, np.full(x.shape, 1e9)
    for name, b in SPANS.items():
        turn, e, n = math.radians(b["turned"]), (b["at"][0] - AT[0]) * KX, (b["at"][1] - AT[1]) * KY
        u, v = (x - e) * math.cos(turn) + (y - n) * math.sin(turn), (y - n) * math.cos(turn) - (x - e) * math.sin(turn)
        mid = np.interp(u, *zip(*b["middle"])) if "middle" in b else 0
        places[name] = (u, v - mid)
        near = np.minimum(near, np.hypot(u - np.clip(u, *b["ends"]), v))
    # The cliffs keep their edges, and the land behind them loses the houses that were measured with it.
    shore = np.where(y > np.interp(x, *zip(*RIVER)), y - np.interp(x, *zip(*QUAY)), 1e3)
    back = smooth((near - 60) / 200) * smooth((shore - 60) / 120)
    high = real * (1 - back) + blur(real, 30) * back
    high = np.minimum(high, 70) * (1 - even((near - 130) / 720))
    # Towards the Ponte Luís I its own hills take over.
    high *= np.where(y > 60, smooth((x - 230) / 220), np.maximum(smooth((x - 300) / 180), 0))
    # Level at General Torres (627 m along), up to where the trains come out of the tunnel there.
    slope = down(56, 1000)
    stop = float(slope(np.array(627.0)))
    high = onto(high, x, y, GAIA, lambda m, *_: np.where(m < 627, slope(m), stop * (1 - even((m - 685) / 330, 0.25))), 14, 120)
    # Level at General Torres (340 m) and at Câmara de Gaia (830 m), as platforms are.
    bent = lambda m, *_: np.interp(m, [0, 60, 180, 275, 288, 404, 420, 560, 700, 760, 776, 2000], [44, 42.5, 33.9, 26.6, 25.9, 25.7, 24.9, 15, 4.6, 0.6, 0, 0])
    high = onto(high, x, y, LINE_D, bent, 14, 90)
    high = onto(high, x, y, INFANTE, lambda m, *_: np.interp(m, [0, 250, 480, 620, 1060], [58, 57, 54, 50, 20]), 16, 70)
    for line in FREIXO:
        high = onto(high, x, y, line, down(24, 620), 20, 60)
    main_line = down(56, 850)
    m, px, py = along(CAMPANHA)
    beside = main_line(m)
    high = onto(high, x, y, CAMPANHA, main_line, 14, 90)
    level = lambda _, a, b: np.array([beside[np.argmin((px - i) ** 2 + (py - j) ** 2)] for i, j in zip(a, b)])
    # Blurred, so that the grid does not show as teeth along the road.
    shores = blur(np.where(shore < 1e3, smooth((shore - 9) / 26), 1), 2) * np.where(shore < 1e3, shore > 5, 1)
    for _ in range(2):
        high = onto(high, x, y, STATION, level, 60, 110)
        high = onto(high, x, y, SQUARE, lambda m, *_: 0 * m, 42, 90)
        high = onto(high, x, y, BENTO, level, 10, 50) * shores
        for line in ROADS:
            high = smoothed(high, x, y, line)
    # Rails keep their slope where roads cross them.
    for line, soft in ((CAMPANHA, 45), (STATION, 70), (BENTO, 45)):
        high = onto(high, x, y, line, level, 12, soft) * shores
    for name, b in SPANS.items():
        u, v = places[name]
        (a, c), level, half = b["ends"], b["high"], b["half"]
        # Level with the deck where that ends, and room below it.
        end = np.where(u > 0, u - c, a - u)
        flat = (1 - smooth((np.abs(v) - half - 6) / 30)) * smooth((end + 20) / 6) * (1 - smooth((end - 12) / 40))
        high = high * (1 - flat) + level * flat
        high = np.where(end < -20, np.minimum(high, level - 9 + np.maximum(0, np.abs(v) - half - 4) * 0.6), high)
    high = ledge(high, x, y)
    high *= smooth(np.minimum.reduce([x - x.min(), x.max() - x, y - y.min(), y.max() - y]) / 60)
    grid = np.round(high * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill-east.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
