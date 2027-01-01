"""The Ribeira of Porto: the houses on the old city wall with its arches, the square with its fountain and its cube, and the quay.

  blender --background --factory-startup --python models/ribeira.py -- [--preview DIR [view ...]]

Our own model, after photographs. The outlines come from OpenStreetMap, by way of src/client/ribeira.json; which house has which colour is
a likeness. All of it is level with the river, as on the map. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from batalha import facing_up  # noqa: E402
from boats import cruiser, rabelo  # noqa: E402
from catarina import IRON, TILE, WHITE, awning, pane, parasol, rail, roofed, side_of, table  # noqa: E402
from masonry import DARK, GRANITE, PALE, figure, lay, model, prism, rod, sides, wider  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "ribeira.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
WALL = [tuple(p) for p in DATA["wall"]]
TERRACE = [tuple(p) for p in DATA["terrace"]]
EDGE = [tuple(p) for p in DATA["edge"]]
HERE = DATA["start"]
# How high the walk on the city wall is, and the raised street in the west.
ON = {"wall": 5.3, "street": 3.6, None: 0.0}
# Limewash, and glazed tiles.
WALLS = ("#dfa53a", "#efe8d8", "#8e2f2b", "#7fa6c6", "#e3bd6a", "#d9d0bd", "#5f9a8a", "#c8553d", "#f1ecdf", "#c9a07e", "#a33a34", "#9db8cc", "#e8cf95", "#b7ab97", "#d98d6a")
BARE = ("#8c8a86", "#77797b", "#a39a8c", "#9a5a4c", "#b3aa9b", "#6f7376")
SAND = "#b3a58d"
CLOTHES = ("#f4f2ec", "#d5453c", "#3f6fb0", "#f0cf4a", "#f4f2ec", "#7cb0cf", "#e6a5b4")


def house(s, h, hue):
    """Tall and narrow, with a balcony to every window, and washing on some."""
    ring, floors, base = h["ring"], max(3, h["floors"]), h.get("base", ON[h.get("on")])
    low = 0.3 if h.get("on") else 3.5
    floor = 2.95
    above = max(3, floors - 1) if h.get("on") else floors - 1
    top = base + low + above * floor
    bare = rng.choice(BARE)
    trim = rng.choice((PALE, PALE, WHITE, GRANITE))
    for k, (side, long) in enumerate(sides(s, ring)):
        mine = hue if k in h["front"] or not h["front"] and k in h["side"] else bare
        side.box(0, 0, long, top, -0.02, 0, mine, 1 if k in h["front"] else rng.uniform(0.92, 1.03))
        if long < 1.9:
            continue
        if k in h["side"] or k in h["front"] and long < 2.2:
            n = max(1, int(long / 3.0))
            for f in range(floors):
                for i in range(n):
                    if rng.random() < 0.85:
                        pane(side, (i + 0.5 - n / 2) * long / n, base + 1.0 + f * floor, 1.0, 1.6, trim, bars=False)
        if k not in h["front"] or long < 2.2:
            continue
        side.box(0, top - 0.3, long + 0.1, 0.3, 0, 0.5, trim)
        for e in (-1, 1):
            side.box(e * (long / 2 - 0.16), base, 0.32, top - base, 0, 0.09, GRANITE, 1.05)
        n = max(1, round(long / 2.05))
        step = long / n
        if low > 1:
            side.box(0, base, long - 0.3, low - 0.2, 0, 0.05, GRANITE, rng.uniform(0.95, 1.08))
            for i in range(n):
                u = (i + 0.5 - n / 2) * step
                side.box(u, base + 0.05, step * 0.66, 2.6, 0.06, 0.08, rng.choice(("#39424a", "#4b2f26", "#2f4a42", "#54606a")))
            side.box(0, base + low - 0.25, long, 0.18, 0, 0.25, trim)
            if rng.random() < 0.6:
                awning(side, 0, base + 3.2, long - 0.5, rng.choice(("#f3efe4", "#f3efe4", "#b5303a", "#2f5d8c", "#d9a23c")), 1.7)
        whole = {f for f in range(above) if rng.random() < 0.4}
        for f in range(above):
            z = base + low + f * floor + 0.15
            attic = f == above - 1 and rng.random() < 0.5
            for i in range(n):
                u = (i + 0.5 - n / 2) * step
                if attic:
                    pane(side, u, z + 0.8, step * 0.5, 1.25, trim)
                    continue
                pane(side, u, z, min(1.15, step * 0.58), 2.2, trim, fill=rng.choice(("#5d6d76", "#5d6d76", "#6b5a4a", "#3f5f58")))
                if f not in whole:
                    rail(side, u, z, step * 0.78, 0.4)
            if f in whole and not attic:
                rail(side, 0, z, long - 0.4, 0.6)
            if not attic and rng.random() < 0.2:
                u = -long / 2 + 0.6
                while u < long / 2 - 0.9:
                    w, t = rng.uniform(0.4, 0.8), rng.uniform(0.5, 1.0)
                    side.box(u + w / 2, z + 0.95 - t, w, t, 0.78, 0.8, rng.choice(CLOTHES))
                    u += w + rng.uniform(0.05, 0.3)
    roofed(s, ring, top, rng.choice((TILE, "#c46a45", "#ad5636")), 1.5)
    # A lantern over the stairs, as many of them have.
    if rng.random() < 0.4 and len(ring) < 8:
        x, y = (sum(v) / len(ring) for v in zip(*ring))
        a, b = Vector(ring[0]), Vector(ring[1])
        turn = math.atan2(b.y - a.y, b.x - a.x)
        s.hue = rng.choice((hue, WHITE, bare))
        s.box((x, y, top + 0.6), (2.6, 2.4, 2.2), turn)
        s.hue = TILE
        s.box((x, y, top + 2.8), (3.1, 2.9, 0.3), turn)
    return top


def houses(s):
    last = None
    for h in sorted((h for h in HOUSES if not h.get("name")), key=lambda h: h["ring"][0][0]):
        hue = rng.choice([w for w in WALLS if w != last])
        last = hue
        house(s, h, hue)


def chafariz(s):
    """The fountain of São João: a house of granite with the arms of Portugal and a niche over its basin."""
    h = next(h for h in HOUSES if h.get("name") == "chafariz")
    ring, top = h["ring"], 17.0
    prism(s, ring, 0, top, SAND, lid=False)
    front = max((w for k, w in enumerate(sides(s, ring)) if k in h["front"]), key=lambda w: -w[0].out.y * 10 + w[1] * 0.01)
    for k, (side, long) in enumerate(sides(s, ring)):
        if k not in h["front"] + h["side"] or long < 2.5:
            continue
        for z in (4.3, 12.6, 16.6):
            side.box(0, z, long + 0.3, 0.4, 0, 0.35, PALE)
        for e in (-1, 1):
            side.box(e * (long / 2 - 0.3), 0, 0.6, top, 0, 0.2, PALE, 0.95)
        n = max(1, round(long / 2.8))
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            pane(side, u, 13.1, 1.2, 2.6, WHITE)
            rail(side, u, 13.1, 1.9, 0.5)
            if side is not front[0]:
                for z in (5.2, 9.0):
                    pane(side, u, z, 1.2, 2.3, PALE)
                side.box(u, 0.1, 1.6, 3.0, 0, 0.06, "#3b3530")
    side, long = front
    side.crest(0, 9.7, 1.5, 0.1, 1.2)
    for e in (-1, 1):
        side.crest(e * long * 0.33, 10.0, 0.75, 0.1, 1.2)
        side.opening(e * long * 0.33, 5.4, 1.1, 2.0, False, 0.25, 0.2, PALE, "#8f8674")
    side.opening(0, 5.0, 1.6, 2.9, True, 0.3, 0.3, PALE, "#5d5548")
    figure(side, 0, 5.2, 2.1, 0.35)
    # The tank, where people once drew their water.
    side.box(0, 0, min(long, 5.6), 3.9, 0, 0.3, PALE, 0.94)
    side.box(0, 0, 4.4, 1.0, 0.3, 1.8, PALE)
    side.box(0, 1.0, 3.9, 0.02, 0.5, 1.6, "#8fb6bd")
    for e in (-1, 0, 1):
        side.disc(e * 1.3, 2.2, 0.28, 0.3, 0.45, GRANITE, 8, 0.1)
    roofed(s, ring, top, TILE, 1.8)
    x, y = (sum(v) / len(ring) for v in zip(*ring))
    s.hue = WHITE
    s.box((x, y, top + 1.5), (3.0, 2.6, 2.2), 0.4)
    s.hue = TILE
    s.box((x, y, top + 3.7), (3.6, 3.2, 0.35), 0.4)


def stones(s, side, long, low, high, hue=SAND):
    """Rows of stones on a wall."""
    m = max(1, round((high - low) / 0.85))
    for k in range(m):
        n = max(1, round(long / 4.5))
        for i in range(n):
            u = -long / 2 + long * (i + 0.5) / n
            side.box(u, low + (high - low) * k / m, long / n, (high - low) / m, 0, 0.01, hue, rng.uniform(0.9, 1.06))


def muro(s):
    """What is left of the wall of King Fernando, with shops and taverns in its arches and a walk on top."""
    top = ON["wall"]
    prism(s, WALL, 0, top, SAND, lid=False)
    since = len(s.faces)
    lay(s, WALL, top + 0.02, "#b9b2a4")
    facing_up(s, since)
    for side, long in sides(s, WALL):
        if long < 3:
            continue
        south = side.out.y < -0.5
        stones(s, side, long, 0, top)
        side.box(0, top, long, 0.95, -0.3, 0.1, GRANITE, 1.02)
        side.box(0, top + 0.95, long, 0.15, -0.35, 0.2, PALE)
        side.box(0, top - 0.35, long, 0.25, 0, 0.3, PALE)
        if not south:
            continue
        n = max(1, int(long / 5.6))
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            kind = (i * 7 + round(long)) % 5
            side.opening(u, 0.02, 3.5, 4.3, True, 0.5, 0.18, PALE, ("#2c2622", "#3d5a56", "#4a3a2e", "#2c2622", "#35506e")[kind])
            if kind in (1, 2, 4):
                side.box(u, 0.1, 3.1, 2.3, 0.04, 0.06, ("#587a74", "#6b4c38", "#2f4a68", "#7b6a52", "#4d7390")[kind])
                side.box(u, 2.45, 3.4, 0.3, 0.05, 0.16, ("#f1ead8", "#d8c9a0", "#f1ead8", "#b5303a", "#f4f4f0")[kind])
            if kind != 3:
                awning(side, u, 3.3, 4.4, "#f5f2e9" if kind != 2 else "#b5303a", 2.3)
    for h in HOUSES:
        if h.get("name") == "kiosk":
            prism(s, h["ring"], 0, 3.1, "#e9e3d4", lid=False)
            for k, (side, long) in enumerate(sides(s, h["ring"])):
                if side.out.y < -0.5:
                    side.box(0, 0.2, long - 0.5, 2.4, 0, 0.06, "#3d4c52")
            roofed(s, h["ring"], 3.1, TILE, 1.0)
    # The raised street in the west.
    top = ON["street"]
    line = [Vector((*p, 0)) for p in TERRACE]
    fronts = sorted({p for h in HOUSES if h.get("on") == "street" for k in h["front"] for p in (h["ring"][k], h["ring"][(k + 1) % len(h["ring"])]) if p[1] < -780}, key=lambda p: -p[0])
    back = [Vector((*p, 0)) for p in fronts]
    since = len(s.faces)
    at = lambda pts, x: next((a.lerp(b, (a.x - x) / (a.x - b.x)) for a, b in zip(pts, pts[1:]) if b.x <= x <= a.x and a.x - b.x > 0.01), None)
    x0, x1 = min(line[0].x, back[0].x), max(line[-1].x, back[-1].x)
    n = 26
    for i in range(n):
        a, b = x0 + (x1 - x0) * i / n, x0 + (x1 - x0) * (i + 1) / n
        q = [at(line, a), at(line, b), at(back, b), at(back, a)]
        if None in q:
            continue
        s.hue = "#b9b2a4"
        s.face([(p.x, p.y + (0.6 if k > 1 else 0), top + 0.02) for k, p in enumerate(q)], rng.uniform(0.97, 1.03))
    facing_up(s, since)
    for a, b in zip(line, line[1:]):
        side, long = side_of(s, b.xy, a.xy)
        if long < 1.2:
            continue
        side.box(0, 0, long, top, -0.3, 0, SAND)
        stones(s, side, long, 0, top)
        side.box(0, top, long, 0.9, -0.35, 0.06, GRANITE)
        side.box(0, top + 0.9, long, 0.14, -0.4, 0.14, PALE)
        for i in range(int(long / 6.4)):
            u = (i + 0.5 - int(long / 6.4) / 2) * long / int(long / 6.4)
            side.opening(u, 0.02, 2.6, 2.9, True, 0.4, 0.15, PALE, rng.choice(("#2c2622", "#3d5a56", "#4a3a2e")))
    # Steps down to the quay at both ends.
    for p, way in ((line[0], 1), (line[-1], -1)):
        for k in range(12):
            s.hue = PALE
            s.box((p.x + way * (0.25 + k * 0.42), p.y + 1.8, 0), (0.44, 3.2, top - 0.3 * (k + 0.5)), 0.12, rng.uniform(0.96, 1.04))


def near_wall(x):
    """Where the walls on the quay stand at a place along it."""
    best = -740.0
    for ring in (WALL, [*TERRACE]):
        for a, b in zip(ring, ring[1:]):
            lo, hi = sorted((a, b))
            if lo[0] <= x <= hi[0] and hi[0] - lo[0] > 0.5:
                best = min(best, lo[1] + (hi[1] - lo[1]) * (x - lo[0]) / (hi[0] - lo[0]))
    return best


def edge(x):
    for a, b in zip(EDGE, EDGE[1:]):
        if a[0] <= x <= b[0] and b[0] - a[0] > 0.3:
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    return EDGE[0][1] if x < EDGE[0][0] else EDGE[-1][1]


def quay(s):
    """Slabs of granite down to the river, the tables of the taverns under their parasols, and the boats."""
    since = len(s.faces)
    xs = [-599 + k * 4.2 for k in range(68)]
    for a, b in zip(xs, xs[1:]):
        for j in range(5):
            y = lambda x, t: (near_wall(x) if near_wall(x) < -741 else edge(x) + 27.5) * (1 - t) + edge(x) * t
            s.hue = "#c6bfb1" if j % 2 else "#cec8bb"
            s.face([(a, y(a, j / 5), 0.08), (b, y(b, j / 5), 0.08), (b, y(b, (j + 1) / 5), 0.08), (a, y(a, (j + 1) / 5), 0.08)], rng.uniform(0.96, 1.03))
    # The square.
    a, b, c, d = (Vector(p) for p in ((-566, -793), (-533, -782), (-551.5, -731), (-569, -742)))
    for i in range(14):
        for j in range(7):
            p = [(a.lerp(b, v / 7)).lerp(d.lerp(c, v / 7), u / 14) for u, v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            s.hue = "#c4beb2" if (i + j) % 2 else "#d0cabe"
            s.face([(*q, 0.1) for q in p], rng.uniform(0.97, 1.03))
    facing_up(s, since)
    for p, q in zip(EDGE, EDGE[1:]):
        p, q = Vector((*p, 0)), Vector((*q, 0))
        if (q - p).length < 0.6:
            continue
        mid = (p + q) / 2
        s.hue = GRANITE
        s.box((mid.x, mid.y, -0.3), ((q - p).length + 0.2, 0.9, 0.65), math.atan2(q.y - p.y, q.x - p.x), 1.02)
    for k in range(24):
        x = -590 + k * 11.5
        rod(s, (x, edge(x) + 1.5, 0), (x, edge(x) + 1.5, 0.75), 0.24, "#5b5750", 8)
    for k in range(13):
        x = -588 + k * 20
        y = edge(x) + 4.2
        rod(s, (x, y, 0), (x, y, 5.6), 0.09, IRON, 6)
        s.hue = "#f3e6bd"
        s.round([(0.1, 5.5), (0.3, 5.7), (0.34, 6.1), (0.05, 6.35)], 7, (x, y), 1)
    for group in ((-520, -503), (-489, -470), (-456, -437), (-421, -403), (-590, -576)):
        x = group[0]
        while x < group[1]:
            for j in range(2):
                y = near_wall(x) - 5.0 - j * 3.1
                p = Vector((x + 0.7 * j, y, 0.08))
                table(s, p)
                if j == 0 or rng.random() < 0.7:
                    parasol(s, p + Vector((0.8, 0.5, 0)), "#f6f3ea" if group[0] % 2 == 0 else "#b5303a", 1.75)
            x += 3.7
    for i in range(3):
        for j in range(4):
            p = Vector((-551.5 - 0.25 * j + i * 3.4, -776 + j * 3.6, 0.1))
            table(s, p)
            parasol(s, p + Vector((0.8, 0.5, 0)), "#f6f3ea", 1.75)
    for x, y, t, *rest in ((-497, -806.5, 0.17, "SANDEMAN", "#1d1d1f"), (-470, -797, 0.17, "", ""), (-404, -781, 0.16, "", "")):
        rabelo(s, x, y, t, *rest, sail=bool(rest[0]))
    cruiser(s, -556, -817, 0.13)
    # The umbrella pine.
    x, y = DATA["pine"]
    rod(s, (x, y, 0), (x + 0.5, y, 5.2), 0.34, "#7d6552", 7, tip=0.22)
    for dx, dy, r, z in ((0.5, 0, 3.6, 5.4), (-1.4, 1.0, 2.2, 5.0), (2.2, -0.9, 2.3, 5.1)):
        s.hue = "#5f7d48"
        s.round([(r * 0.55, z - 0.5), (r, z + 0.1), (r * 0.85, z + 0.9), (r * 0.35, z + 1.5), (0.05, z + 1.6)], 9, (x + dx, y + dy), 2)


def cube(s):
    """The fountain of José Rodrigues on the square, of 1983: a cube on one of its corners, over an old tank."""
    x, y = DATA["cube"]
    for r, z, hue in ((3.6, 0.35, PALE), (2.9, 1.0, GRANITE)):
        s.hue = hue
        s.box((x, y, 0), (2 * r, 2 * r, z), 0.2)
    s.hue = "#9ec3c8"
    s.box((x, y, 1.0), (4.8, 4.8, 0.04), 0.2)
    size, c = 2.7, Vector((x, y, 3.25))
    u, v, w = Vector((0.82, 0.1, 0.56)), Vector((-0.42, 0.78, 0.47)), None
    u.normalize()
    v = (v - u * v.dot(u)).normalized()
    w = u.cross(v)
    s.hue = "#4f6157"
    for a, b, n in ((u, v, w), (v, w, u), (w, u, v)):
        for e in (1, -1):
            f = [c + (a * i * e + b * j + n * e) * size / 2 for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            s.face(f, rng.uniform(0.9, 1.08))
    for k in range(7):
        p = c + (u * rng.uniform(-0.8, 0.8) + v * rng.uniform(-0.8, 0.8) + w) * size / 2 if k % 2 else c + (u + v * rng.uniform(-0.8, 0.8) + w * rng.uniform(-0.8, 0.8)) * size / 2
        s.round([(0.05, p.z), (0.16, p.z + 0.15), (0.12, p.z + 0.3), (0.02, p.z + 0.4)], 5, (p.x, p.y), 1)


def trees(s):
    for x, y in DATA["trees"]:
        if y > -712:
            tree(s, x, y, 5.5)


if __name__ == "__main__":
    put = lambda *builds: settled(lambda s: [b(s) for b in builds], *HERE)
    model("ribeira", {"houses": put(houses), "landmarks": put(chafariz, cube, muro), "quay": put(quay, trees)}, seen({
        "river": ((-470, -890, 22), (-480, -765, 8), 66, (1500, 750)), "quay": ((-540, -796, 4), (-470, -772, 7), 72, (1200, 850)), "square": ((-561, -790, 5), (-556, -740, 8), 74, (1100, 900)),
        "air": ((-560, -900, 85), (-520, -760, 0), 60, (1300, 900)), "west": ((-610, -860, 18), (-620, -790, 7), 70, (1300, 700)), "boat": ((-478, -822, 7), (-497, -806, 3), 62, (900, 700)),
    }, *HERE), soft=0.42)
