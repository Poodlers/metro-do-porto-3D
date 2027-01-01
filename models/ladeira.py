"""The Rua dos Clérigos down to the Avenida dos Aliados, the Livraria Lello and the garden of olive trees between it and the tower.

  blender --background --factory-startup --python models/ladeira.py -- [--preview DIR [view ...]]

Our own model. The outlines come from OpenStreetMap, by way of src/client/ladeira.json, and the slope from models/hill_clerigos.py. The
bookshop and the garden on the Passeio dos Clérigos follow photographs; the other fronts are a likeness. The church and its tower are in
models/clerigos.py. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catarina import IRON, LEAD, SHOP, WHITE, house, level, rail, roofed, table, parasol, side_of  # noqa: E402
from masonry import DARK, GRANITE, PALE, arch, figure, lay, letters, model, prism, rod, sides, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "ladeira.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
HERE = DATA["start"]
CONCRETE, GRASS, OLIVE = "#c9c6be", "#7d8f4e", "#8b9a78"
# The middle of the street, from the avenue up.
LINE = [(-489, -168), (-510, -170), (-585, -180), (-612, -180)]


def lello(s, h):
    """The Livraria Lello, by Xavier Esteves, of 1906."""
    ring, z0 = h["ring"], level(h)
    a, b = ring[2], ring[3]
    w, long = side_of(s, a, b)
    prism(s, ring, z0 - 3, z0 + 11.5, "#d8cfc0", lid=False)
    roofed(s, ring, z0 + 11.5)
    at = lambda u, z, d=0.0: w(u, z0 + z, d)
    box = lambda u, z, wide, high, lo, hi, hue, tone=1.0: w.box(u, z0 + z, wide, high, lo, hi, hue, tone)
    ivory, red, sand, green = "#efe9da", "#a8452f", "#dcc9a0", "#3e5a4c"
    half = long / 2
    box(0, 0, long - 0.1, 11.6, -0.5, 0.2, ivory)
    # The wide flat arch over the door, with its name in it.
    flat = [(half * 0.86 * math.cos(math.pi * i / 12), z0 + 2.9 + 1.9 * math.sin(math.pi * i / 12)) for i in range(13)]
    w.slab([(-half * 0.86, z0 + 0.1), (half * 0.86, z0 + 0.1), *flat], 0.2, 0.24, "#2c2a28")
    w.bow(0, z0 + 2.9, half * 0.86, 0.35, 0.2, 0.5, red, flat=1.9 / (half * 0.86), n=12)
    box(0, 2.85, half * 1.66, 0.2, 0.24, 0.4, ivory)
    letters(s, "LIVRARIA", 0.36, lambda x, y: at(x, 3.95 + y, 0.3), "#d9b65a")
    letters(s, "CHARDRON", 0.36, lambda x, y: at(x, 3.4 + y, 0.3), "#d9b65a")
    for u in (-half * 0.28, half * 0.28):
        box(u, 0.1, 0.16, 2.8, 0.24, 0.4, ivory)
    for e in (-1, 1):
        box(e * half * 0.57, 0.6, half * 0.5, 2.0, 0.24, 0.3, "#7c6142")
    # Its name on a band of tiles.
    box(0, 5.35, long - 1.3, 0.85, 0.2, 0.34, "#7c95a0")
    box(0, 5.45, long * 0.56, 0.65, 0.34, 0.38, ivory)
    letters(s, "LELLO & IRMÃO", 0.33, lambda x, y: at(x, 5.57 + y, 0.41), red)
    # Three windows, and Art and Science painted beside them.
    box(0, 6.4, long * 0.56, 3.1, 0.2, 0.3, "#33444b")
    for i in range(10):
        box((i / 9 - 0.5) * long * 0.56, 6.4, 0.16 if i % 3 == 0 else 0.07, 3.1, 0.3, 0.42, ivory)
    for z in (7.2, 8.4):
        box(0, z, long * 0.56, 0.08, 0.3, 0.38, ivory)
    for e in (-1, 1):
        u = e * long * 0.37
        box(u, 6.3, long * 0.15, 3.3, 0.2, 0.25, sand)
        w.slab([(u - 0.28, z0 + 6.5), (u + 0.28, z0 + 6.5), (u + 0.16, z0 + 8.4), (u - 0.16, z0 + 8.4)], 0.25, 0.27, "#7f9aa0" if e < 0 else "#b06a55")
        w.disc(u, z0 + 8.65, 0.19, 0.25, 0.28, "#d9a47c", 8)
    box(0, 9.7, long - 1.3, 0.8, 0.2, 0.34, "#cf9f74")
    for i in range(7):
        w.disc((i - 3) * long * 0.11, z0 + 10.1, 0.26, 0.34, 0.38, green if i % 2 else ivory, 8)
    # Towers at the sides, and battlements of stone like lace.
    for e in (-1, 1):
        box(e * (half - 0.35), 0, 0.62, 12.4, 0.15, 0.6, ivory, 1.02)
        for i in range(9):
            box(e * (half - 0.35), 0.8 + i * 1.3, 0.4, 0.5, 0.6, 0.66, red if i % 2 else green)
        p = at(e * (half - 0.35), 0, 0.3)
        s.hue = ivory
        s.round([(0.38, z0 + 12.4), (0.3, z0 + 13.0), (0.04, z0 + 14.6)], 8, tuple(p.xy), 2)
    n = 6
    for i in range(n):
        u = (i - (n - 1) / 2) * long * 0.64 / (n - 1)
        box(u, 10.5, 0.24, 3.6, -0.1, 0.24, ivory)
        p = at(u, 0, 0.07)
        s.hue = ivory
        s.round([(0.2, z0 + 14.1), (0.16, z0 + 14.4), (0.02, z0 + 15.3)], 6, tuple(p.xy), 2)
        if i < n - 1:
            m, r = u + long * 0.32 / (n - 1), long * 0.3 / (n - 1)
            w.bow(m, z0 + 12.0, r - 0.12, 0.16, -0.05, 0.2, ivory, n=8)
            w.bow(m, z0 + 13.0, r - 0.12, 0.16, -0.05, 0.2, ivory, 0, 2 * math.pi, n=10)
    for z in (10.5, 11.9, 13.5):
        box(0, z, long * 0.66, 0.2, -0.1, 0.28, ivory)


def olive(s, x, y, z):
    s.hue = "#8a7a63"
    lean = rng.uniform(-0.3, 0.3)
    rod(s, (x, y, z - 0.3), (x + lean, y, z + 1.5), 0.3, "#8a7a63", 6, tip=0.18)
    for _ in range(4):
        a, r = rng.uniform(0, 6.3), rng.uniform(0.4, 1.0)
        c, q, h = (x + lean + r * math.cos(a), y + r * math.sin(a)), rng.uniform(0.9, 1.3), z + rng.uniform(1.7, 2.5)
        s.hue = OLIVE
        s.round([(q * 0.3, h - q * 0.6), (q, h - q * 0.1), (q * 0.8, h + q * 0.5), (q * 0.1, h + q * 0.8)], 6, c, 1, tones=0.05)


def garden(s):
    """The Passeio dos Clérigos, by Balonas & Menano, of 2013: shops under a lawn with olive trees."""
    ring = [tuple(p) for p in DATA["garden"]]
    z0 = max(ground(*p) for p in ring)
    top = z0 + 4.2
    prism(s, wider(ring, -0.9), z0 - 6, top, SHOP, lid=False)
    prism(s, ring, top - 0.9, top + 0.15, CONCRETE, lid=False)
    s.hue = CONCRETE
    lay(s, ring, top + 0.1, CONCRETE)
    lay(s, wider(ring, -0.8), top + 0.35, GRASS)
    prism(s, wider(ring, -0.8), top, top + 0.35, GRASS, 0.85, lid=False)
    s.hue = CONCRETE
    s.face([(*p, top - 0.9) for p in ring][::-1], 0.7)
    for k, (w, long) in enumerate(sides(s, ring)):
        n = int(long / 4.2)
        for i in range(n + 1):
            u = (i / max(1, n) - 0.5) * (long - 0.5)
            p = w(u, 0, -0.4)
            w.slab([(u - 0.18, z0 - 4), (u + 0.18, z0 - 4), (u + 0.18 + 0.9 * (i % 3 == 1), top - 0.9), (u - 0.18 + 0.9 * (i % 3 == 1), top - 0.9)], -0.85, -0.25, CONCRETE)
            if i < n and long > 12 and i % 2 == 0:
                w.box(u + long / n / 2, top - 1.6, 2.4, 0.5, -0.85, -0.7, rng.choice(("#b5303a", "#f2efe8", "#2f6b4c", "#e0b23c")))
    for x, y in DATA["olives"]:
        olive(s, x, y, top + 0.35)
    # The café on the lawn.
    for x, y in ((-684, -142), (-689, -148), (-680, -149)):
        if all(math.dist((x, y), q) > 2 for q in DATA["olives"]):
            parasol(s, Vector((x, y, top + 0.35)), "#f6f2e8", 1.7)
            table(s, Vector((x + 0.9, y + 0.6, top + 0.35)))


def street(s):
    """What stands on the pavements."""
    for x, y in DATA["trees"]:
        # None hides the bookshop.
        if math.dist((x, y), (-713, -79)) > 8:
            tree(s, x, y, 4.0, ground=ground)
    m = 8
    for (ax, ay), (bx, by) in zip(LINE, LINE[1:]):
        long = math.dist((ax, ay), (bx, by))
        cx, cy = (bx - ax) / long, (by - ay) / long
        while m < long:
            for e in (-8.2, 4.6):
                x, y = ax + cx * m - cy * e, ay + cy * m + cx * e
                z = ground(x, y)
                rod(s, (x, y, z - 0.3), (x, y, z + 5.6), 0.07, IRON, 5)
                s.hue = "#f6edcf"
                s.round([(0.14, z + 5.6), (0.27, z + 6.15), (0.1, z + 6.3)], 6, (x, y), 2)
                s.hue = IRON
                s.round([(0.3, z + 6.15), (0.04, z + 6.5)], 6, (x, y), 1)
            m += 19
        m -= long
    # Cars of those who do not take the tram, along the north.
    for k in range(9):
        t = (k + 0.6) / 9.6
        x, y = -512 - 74 * t, -170.3 - 9.8 * t
        cx, cy = -0.991, -0.132
        x, y = x + cy * 5.3 * -1 * -1, y - cx * 5.3
        z = ground(x, y)
        if k in (3, 6):
            continue
        a, slope = math.atan2(cy, cx), ground(x + cx * 2, y + cy * 2) - ground(x - cx * 2, y - cy * 2)
        hue = rng.choice(("#d8dadb", "#3b4046", "#8f2f2f", "#c9ccce", "#41566b"))
        at = lambda u, v, h: Vector((x + cx * u - cy * v, y + cy * u + cx * v, z + h + slope * u / 4))
        body = lambda u0, u1, v, h0, h1, inn: [[at(u0 + inn * i, -v, h), at(u1 - inn * i, -v, h), at(u1 - inn * i, v, h), at(u0 + inn * i, v, h)] for i, h in enumerate((h0, h1))]
        for shape, tint in ((body(-2, 2, 0.85, 0.3, 0.85, 0.08), hue), (body(-1.3, 1.3, 0.75, 0.85, 1.4, 0.4), "#39444c")):
            s.hue = tint
            low, top = shape
            for i in range(4):
                j = (i + 1) % 4
                s.face([low[i], low[j], top[j], top[i]])
            s.hue = hue
            s.face(top)
        for u in (-1.3, 1.3):
            for v in (-0.8, 0.8):
                rod(s, at(u, v - 0.1, 0.32), at(u, v + 0.1, 0.32), 0.32, "#23262a", 8)


def houses(s):
    for h in HOUSES:
        if not h.get("name"):
            house(s, h)


def landmarks(s):
    for h in HOUSES:
        if h.get("name") == "lello":
            lello(s, h)
    garden(s)


if __name__ == "__main__":
    put = lambda build: settled(build, *HERE)
    model("ladeira", {"houses": put(houses), "landmarks": put(landmarks), "street": put(street)}, seen({
        "up": ((-478, -165, 6), (-600, -182, 4), 60, (1000, 850)), "down": ((-606, -178, 4), (-490, -168, 4), 62, (1000, 850)), "lello": ((-721, -90, 3), (-711.5, -77.5, 7.0), 66, (850, 1000)),
        "garden": ((-770, -170, 24), (-700, -140, 2), 62, (1200, 850)), "air": ((-470, -260, 110), (-600, -150, 0), 62, (1300, 950)),
    }, *HERE), soft=0.42)
