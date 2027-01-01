"""The Cais de Gaia: the quay with its signs and boats, the lodges of the port houses with their names on the roofs, and the cable car.

  blender --background --factory-startup --python models/gaia.py -- [--preview DIR [view ...]]

Our own model. The outlines come from OpenStreetMap, by way of src/client/gaia.json. Sandeman, Ramos Pinto, Cálem and the stations of the
cable car follow photographs; the rest is a likeness, and the names of some houses stand nearer to the river than they do. The land
climbs in the east, as models/hill.py makes it. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from batalha import facing_up  # noqa: E402
from boats import barrel, cruiser, rabelo  # noqa: E402
from catarina import IRON, TILE, WHITE, pane, parasol, rail, roofed, side_of, table  # noqa: E402
from masonry import DARK, GRANITE, PALE, PANE, Side, letters, model, prism, rod, sides, urn, wider  # noqa: E402
import ribeira  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "gaia.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
BY = {h.get("id", h.get("name")): h for h in HOUSES}
EDGE = [tuple(p) for p in DATA["edge"]]
ROPE = DATA["rope"]
# How far each rope is from the middle between them, as in src/client/gondolas.ts, and how much larger than life the cabins are.
ASIDE, CABIN = 4.2, 1.65
HERE = DATA["start"]
SANDEMAN, PINTO, CRUZ = 30398, 89839, 30875
ROOFS = ("#a3583c", "#96503a", "#b0623f", "#8d5440", "#a86548")
LIMES = ("#efeae0", "#e9e1d0", "#f2efe8", "#e0d6c2", "#dccfae", "#d9d5cc")


def edge(x):
    for a, b in zip(EDGE, EDGE[1:]):
        if a[0] <= x <= b[0]:
            return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
    return EDGE[0][1] if x < EDGE[0][0] else EDGE[-1][1]


def slope(x):
    return math.atan2(edge(x + 8) - edge(x - 8), 16)


def along(x, off):
    """A place beside the river: so far east, and so far inland."""
    t = slope(x)
    return x + off * math.sin(t), edge(x) - off * math.cos(t)


def feet(ring):
    return [ground(*p) for p in ring]


def box_of(ring):
    """The four corners around a ring that lie closest, counter-clockwise, the first side along its length."""
    best = None
    for a, b in zip(ring, ring[1:] + ring[:1]):
        long = math.dist(a, b)
        if long < 3:
            continue
        u = ((b[0] - a[0]) / long, (b[1] - a[1]) / long)
        v = (-u[1], u[0])
        p = [x * u[0] + y * u[1] for x, y in ring]
        q = [x * v[0] + y * v[1] for x, y in ring]
        size = (max(p) - min(p)) * (max(q) - min(q))
        if best is None or size < best[0]:
            best = (size, u, v, min(p), max(p), min(q), max(q))
    _, u, v, p0, p1, q0, q1 = best
    at = lambda p, q: (p * u[0] + q * v[0], p * u[1] + q * v[1])
    box = [at(p0, q0), at(p1, q0), at(p1, q1), at(p0, q1)]
    return box if p1 - p0 >= q1 - q0 else box[1:] + box[:1]


def area(ring):
    return abs(sum(a * d - c * b for (a, b), (c, d) in zip(ring, ring[1:] + ring[:1]))) / 2


def lodge(s, h):
    """Where the wine ages: low, long and cool, with few windows under a wide roof of old tiles."""
    ring = h["ring"]
    floor, high = min(feet(ring)), rng.uniform(5.2, 7.4) if h["floors"] < 4 else 9.0
    top = max(feet(ring)) * 0.5 + floor * 0.5 + high
    hue, roof = rng.choice(LIMES), rng.choice(ROOFS)
    prism(s, ring, floor - 1.5, top, hue, lid=False)
    for k, (side, long) in enumerate(sides(s, ring)):
        if k in h["front"] and long > 4:
            side.box(0, top - 0.4, long, 0.4, 0, 0.3, PALE)
            n = max(1, round(long / 3.4))
            z = ground(*side(0, 0).xy)
            for i in range(n):
                u = (i + 0.5 - n / 2) * long / n
                side.opening(u, z + 0.05, 1.7, 2.9, i % 2 == 0, 0.25, 0.12, PALE, rng.choice(("#3c2c24", "#4b5a5e", "#5b2f2a")))
                if top - z > 6:
                    pane(side, u, z + 4.0, 1.1, 1.6, PALE)
        elif k in h["side"] and long > 6:
            z = ground(*side(0, 0).xy)
            for i in range(int(long / 9)):
                u = (i + 0.5 - int(long / 9) / 2) * long / int(long / 9)
                if i % 4 == 1:
                    side.opening(u, z, 2.4, 3.0, True, 0.25, 0.12, PALE, "#4b2f26")
                else:
                    pane(side, u, z + 2.6, 0.9, 1.0, PALE, bars=False)
    box = box_of(ring)
    wide = math.dist(box[1], box[2])
    if area(ring) < 0.8 * area(box) or wide < 3.5:
        roofed(s, ring, top, roof, min(2.4, 0.9 + wide * 0.06))
        return top
    # A gable roof, or two or three side by side over a wide one.
    a, b, c, d = (Vector((*p, top)) for p in wider(box, 0.3))
    n = max(1, round(wide / 13))
    for i in range(n):
        p, q = a.lerp(d, i / n), b.lerp(c, i / n)
        r, t = a.lerp(d, (i + 1) / n), b.lerp(c, (i + 1) / n)
        up = Vector((0, 0, wide / n * 0.24))
        m, o = (p + r) / 2 + up, (q + t) / 2 + up
        s.hue = roof
        k = max(1, round((q - p).length / 9))
        for j in range(k):
            s.face([p.lerp(q, j / k), p.lerp(q, (j + 1) / k), m.lerp(o, (j + 1) / k), m.lerp(o, j / k)], rng.uniform(0.94, 1.06))
            s.face([t.lerp(r, j / k), t.lerp(r, (j + 1) / k), o.lerp(m, (j + 1) / k), o.lerp(m, j / k)], rng.uniform(0.9, 1.0))
        s.hue = hue
        s.face([r, p, m])
        s.face([q, t, o])
    return top


def front_of(s, h):
    return max(((w, long) for k, (w, long) in enumerate(sides(s, h["ring"])) if k in h["front"]), key=lambda w: w[1])


def sandeman(s, h):
    """White plaster over an arcade of granite, and the Don with his cape and hat among the letters on the roof."""
    ring, z, top = h["ring"], 0.0, 10.4
    prism(s, ring, -0.5, top, WHITE, lid=False)
    w, long = front_of(s, h)
    for k, (side, l) in enumerate(sides(s, ring)):
        side.box(0, top - 0.5, l, 0.5, 0, 0.4, PALE)
        if side is not w and l > 8:
            for i in range(int(l / 5)):
                pane(side, (i + 0.5 - int(l / 5) / 2) * l / int(l / 5), 6.4, 1.2, 2.2, PALE)
    w.box(0, 0, long, 5.2, 0, 0.18, GRANITE, 1.06)
    w.box(0, 5.2, long, 0.35, 0, 0.4, PALE)
    for i in range(7):
        u = (i - 3) * long / 7.4
        w.opening(u, 0, long / 7.4 - 1.1, 4.7, True, 0.4, 0.25, PALE, "#4a3a2e" if i % 2 else "#2c2622", base=0.18)
    for i in range(5):
        u = (i - 2) * long / 5.5
        pane(w, u, 6.4, 1.4, 2.5, GRANITE)
        if i == 2:
            rail(w, u, 6.1, 4.0, 0.8)
    for e in (-1, 1):
        w.box(e * (long / 2 - 0.5), 5.2, 1.0, top - 5.5, 0, 0.16, GRANITE, 1.06)
        w.box(e * long * 0.17, 5.2, 0.7, top - 5.5, 0, 0.16, GRANITE, 1.06)
    w.slab([(-4.2, top), (4.2, top), (0, top + 1.9)], -0.5, 0.3, PALE)
    w.slab([(-3.2, top + 0.15), (3.2, top + 0.15), (0, top + 1.45)], 0.3, 0.34, WHITE)
    roofed(s, ring, top, TILE, 2.2)
    # The letters, which stand on a frame, and him behind the N.
    base, tall, pace = top + 2.9, 2.5, long * 0.105
    for i, c in enumerate("SANDEMAN"):
        u = (i - 3.1) * pace
        letters(s, c, tall, lambda x, y, u=u: w(u + x, base + y, -1.15), "#fbfaf4", bold=0.11)
        rod(s, w(u, top + 1.4, -1.2), w(u, base, -1.2), 0.06, IRON, 4)
    w.box(-0.1 * pace + 0.3, base - 0.15, pace * 8.1, 0.12, -1.25, -1.15, IRON)
    u = -1.1 * pace
    don = [(-1.9, -1.3), (-1.2, -1.5), (-0.9, -1.15), (0.9, -1.15), (1.2, -1.5), (1.9, -1.3), (1.5, 1.6), (1.0, 3.9), (0.62, 4.55), (1.5, 4.75), (1.45, 5.05), (0.75, 5.1), (0.6, 6.0), (-0.6, 6.0), (-0.75, 5.1), (-1.45, 5.05), (-1.5, 4.75), (-0.62, 4.55), (-1.0, 3.9), (-1.5, 1.6)]
    wider_don = [(x * 1.1, (z - 2.2) * 1.05 + 2.2) for x, z in don]
    for shape, low, high, hue in ((wider_don, -1.55, -1.5, "#f4f2ea"), (don, -1.5, -1.3, "#17171a")):
        # In convex parts: cape, head and hat.
        for part in ([0, 1, 2, 3, 4, 5, 6, 7, 18, 19], [7, 8, 17, 18], [8, 9, 10, 11, 14, 15, 16, 17], [11, 12, 13, 14]):
            w.slab([(u + shape[i][0], base + shape[i][1]) for i in part], low, high, hue)


def pinto(s, h):
    """Ramos Pinto, the yellow palace from 1708, with its stairs, its pediment and vases on the roof."""
    ring, top = h["ring"], 14.6
    yellow = "#dfae45"
    prism(s, ring, -0.5, top, yellow, lid=False)
    w, long = front_of(s, h)
    for side, l in sides(s, ring):
        side.box(0, 0, l, 2.5, 0, 0.15, PALE)
        side.box(0, top - 0.5, l, 0.5, 0, 0.5, WHITE)
        if side is not w and l > 9:
            for f in range(3):
                for i in range(int(l / 5)):
                    pane(side, (i + 0.5 - int(l / 5) / 2) * l / int(l / 5), 3.6 + f * 3.6, 1.2, 1.9, WHITE)
    for u in (-long / 2 + 0.5, -long * 0.17, long * 0.17, long / 2 - 0.5):
        w.box(u, 2.5, 0.9, top - 3, 0, 0.22, WHITE)
        p = w(u, 0, -0.3)
        urn(s, (p.x, p.y), top, 2.2, 1.2, WHITE)
    for f in range(3):
        for i in range(7):
            u = (i - 3) * long / 7.3
            if i == 3 and f == 0:
                continue
            pane(w, u, 3.5 + f * 3.7, 1.35, 2.1, WHITE)
            if f == 1 and i % 2 == 0:
                w.box(u, 3.3 + f * 3.7, 2.2, 0.9, 0.1, 0.7, WHITE, 0.97)
    w.opening(0, 2.6, 1.9, 3.4, True, 0.45, 0.4, WHITE, "#5b2b22")
    for e in (-1, 1):
        w.disc(e * 2.6, 4.9, 0.65, 0.05, 0.2, WHITE, 14)
        w.disc(e * 2.6, 4.9, 0.45, 0.2, 0.23, PANE, 14)
        for k in range(8):
            w.box(e * (1.6 + k * 0.72), 0, 0.72, 2.5 - k * 0.3, 0.2, 2.6, PALE, rng.uniform(0.95, 1.03))
    w.box(0, 0, 2.6, 2.5, 0.2, 2.8, PALE)
    w.slab([(-5.5, top), (5.5, top), (0, top + 2.5)], -0.5, 0.45, WHITE)
    w.slab([(-4.2, top + 0.2), (4.2, top + 0.2), (0, top + 2.0)], 0.45, 0.5, yellow)
    w.crest(0, top + 0.95, 0.5, 0.5, 1.1)
    text = lambda x, y: w(x, top + 2.7 + y, -0.4)
    letters(s, "RAMOS PINTO", 1.6, text, "#fbfaf4", bold=0.03)
    w.box(0, top + 2.55, 15, 0.1, -0.48, -0.38, IRON)
    roofed(s, ring, top, TILE, 2.4)


def cruz(s, h):
    """The Espaço Porto Cruz, in relief of blue and white, over three arches."""
    ring, top = h["ring"], 15.2
    prism(s, ring, -0.5, top, "#dfe3ea", lid=False)
    for k, (w, long) in enumerate(sides(s, ring)):
        if k not in h["front"] + h["side"] or long < 5:
            continue
        w.box(0, 0, long, 4.9, 0, 0.15, GRANITE, 1.08)
        n = max(2, round(long / 4.4))
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            w.opening(u, 0.1, 2.3, 4.0, True, 0.35, 0.14, PALE, "#28313a", base=0.15)
            w.box(u, 2.6, 2.3, 0.14, 0.18, 0.24, IRON)
        cells = round(long / 1.15)
        for j in range(8):
            for i in range(cells):
                u, z = (i + 0.5 - cells / 2) * long / cells, 5.1 + j * 1.18
                r, t = long / cells / 2, 0.59
                s.hue = "#31456f"
                s.face([w(u - r, z, 0.02), w(u + r, z, 0.02), w(u, z + t, 0.3)])
                s.hue = "#8ea0c0"
                s.face([w(u + r, z, 0.02), w(u + r, z + 2 * t, 0.02), w(u, z + t, 0.3)])
                s.hue = "#f2f3f4"
                s.face([w(u + r, z + 2 * t, 0.02), w(u - r, z + 2 * t, 0.02), w(u, z + t, 0.3)])
                s.hue = "#c3ccda"
                s.face([w(u - r, z + 2 * t, 0.02), w(u - r, z, 0.02), w(u, z + t, 0.3)])
        for f in range(3):
            for i in range(n):
                pane(w, (i + 0.5 - n / 2) * long / n, 5.9 + f * 3.1, 1.2, 1.9, WHITE, out=0.3)
        w.box(0, top - 0.4, long, 0.5, 0, 0.4, PALE)
        if k in h["front"]:
            letters(s, "PORTO CRUZ", 0.75, lambda x, y: w(x, 4.15 + y, 0.5), "#1d1d1f", bold=0.02)
            w.box(0, 4.0, 7.2, 1.05, 0.3, 0.48, "#f4f3ee")
    roofed(s, ring, top, "#55585c", 0.6)


def name(s, text, at, turn, z, tall, hue="#fbfaf4", board=None, spread=1.0):
    """Letters on a roof, to be read from across the river."""
    side = Side(s, at, (math.sin(turn), math.cos(turn)))
    long = tall * 0.86 * len(text) * spread
    if board:
        side.box(0, z - 0.5, long + 1.2, tall + 1.0, -0.2, 0, board)
    n = len(text)
    for i, c in enumerate(text):
        u = (i - (n - 1) / 2) * long / n
        letters(s, c, tall, lambda x, y, u=u: side(u + x, z + y, 0.05), hue, bold=0.1)
        if not board:
            rod(s, side(u, z - 4.2, -0.05), side(u, z + 0.2, -0.05), 0.07, IRON, 4)
    if not board:
        side.box(0, z - 0.14, long, 0.14, -0.12, 0.02, IRON)


def houses(s):
    last = None
    special = {SANDEMAN: sandeman, PINTO: pinto, CRUZ: cruz}
    for h in HOUSES:
        if h.get("name"):
            continue
        if h["id"] in special:
            special[h["id"]](s, h)
        elif h.get("lodge"):
            lodge(s, h)
        else:
            hue = rng.choice([w for w in ribeira.WALLS + LIMES if w != last])
            last = hue
            h["base"] = min(feet(h["ring"]))
            h["floors"] = min(5, max(3, h["floors"] + rng.choice((0, 1))))
            ribeira.house(s, h, hue)
    name(s, "CÁLEM", (-395, -1052), -0.5, 18.2, 3.6, spread=1.15)
    name(s, "FERREIRA", (-812, -1212), 0.05, 13.2, 2.8)
    name(s, "TAYLOR'S", (-598, -1206), -0.2, 13.0, 2.9)
    name(s, "OFFLEY", (-655, -1180), -0.25, 12.5, 2.4, "#1d1d1f", "#f4f3ee", 0.95)
    name(s, "GRAHAM'S", (-706, -1246), -0.1, 14.5, 2.3)
    name(s, "COCKBURN'S", (-470, -1134), -0.3, 16.5, 2.1)


def market(s):
    """The Mercado Beira-Rio, the chapel, and the café of glass on the quay."""
    h = BY["mercado"]
    prism(s, h["ring"], -0.5, 6.2, "#e6c98b", lid=False)
    for w, long in sides(s, h["ring"]):
        w.box(0, 5.7, long, 0.5, 0, 0.3, PALE)
        if long > 8:
            n = round(long / 4.4)
            for i in range(n):
                w.opening((i + 0.5 - n / 2) * long / n, 0.05, 2.9, 4.4, True, 0.35, 0.15, PALE, "#35474a")
    box = wider(box_of(h["ring"]), 0.2)
    a, b, c, d = (Vector((*p, 6.2)) for p in box)
    m, o = (a + d) / 2 + Vector((0, 0, 3.6)), (b + c) / 2 + Vector((0, 0, 3.6))
    s.hue = TILE
    for f in ([a, b, o, m], [c, d, m, o]):
        s.face(f)
    s.hue = "#e6c98b"
    s.face([d, a, m])
    s.face([b, c, o])
    h = BY["capela"]
    z = min(feet(h["ring"]))
    top = z + 8.2
    prism(s, h["ring"], z - 1, top, WHITE, lid=False)
    for w, long in sides(s, h["ring"]):
        w.box(0, top - 0.4, long, 0.4, 0, 0.3, GRANITE)
        if w.out.y > 0.6:
            w.opening(0, z, 1.7, 3.2, True, 0.35, 0.2, GRANITE, "#4b2f26")
            w.opening(0, z + 4.6, 1.2, 1.6, True, 0.3, 0.2, GRANITE, PANE)
            w.slab([(-long / 2, top), (long / 2, top), (0, top + 2.2)], -0.4, 0.3, WHITE)
            p = w(0, top + 2.2, 0)
            rod(s, p, p + Vector((0, 0, 1.3)), 0.07, GRANITE, 4)
            rod(s, p + Vector((-0.35, 0, 0.9)), p + Vector((0.35, 0, 0.9)), 0.07, GRANITE, 4)
    roofed(s, h["ring"], top, TILE, 1.8)
    # The restaurants on the quay: glass under flat roofs.
    for h in HOUSES:
        if h.get("name") != "pavilion":
            continue
        ring, z = h["ring"], min(feet(h["ring"]))
        prism(s, ring, z - 0.3, z + 0.45, GRANITE)
        prism(s, wider(ring, -0.35), z + 0.45, z + 3.4, "#6f8891", lid=False)
        prism(s, wider(ring, 0.7), z + 3.4, z + 3.75, "#ece8de")
        for w, long in sides(s, ring):
            n = max(2, round(long / 2))
            for i in range(n + 1):
                w.box((i - n / 2) * (long - 0.3) / n, z + 0.45, 0.14, 2.95, -0.35, -0.2, "#3a3d40")
    h = BY["rio"]
    ring = h["ring"]
    prism(s, ring, 0, 0.5, "#8f8d88")
    prism(s, wider(ring, -1.2), 0.5, 3.8, "#6f8891", lid=False)
    prism(s, ring, 3.8, 5.0, "#26282b")
    for w, long in sides(s, ring):
        n = max(2, round(long / 2.2))
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            for e in (-1, 1):
                rod(s, w(u, 0.5, 0), w(u + e * long / n / 2, 3.8, 0), 0.1, "#26282b", 4)


def taken(x, y):
    """Whether one of the pavilions stands here."""
    return any(h.get("name") in ("pavilion", "rio") and min(math.dist((x, y), ((a[0] * (12 - k) + b[0] * k) / 12, (a[1] * (12 - k) + b[1] * k) / 12)) for a, b in zip(h["ring"], h["ring"][1:] + h["ring"][:1]) for k in range(12)) < 5.5 for h in HOUSES)


def quay(s):
    """The walk along the river under its poplars, with the signs of the port houses and their boats."""
    since = len(s.faces)
    xs = [-838 + k * 10.3 for k in range(49)]
    for a, b in zip(xs, xs[1:]):
        for lo, hi, hue in ((0, 3, "#93ac67"), (3, 8, "#bfb9ab"), (8, 10.5, "#d8d3c8"), (10.5, 15.5, "#b6b0a2"), (15.5, 18, "#d8d3c8")):
            if a < -700 and lo == 0:
                hue = "#bfb9ab"
            f = [(*along(x, o), 0) for x, o in ((a, hi), (b, hi), (b, lo), (a, lo))]
            s.hue = hue
            s.face([(x, y, ground(x, y) + 0.1) for x, y, _ in f], rng.uniform(0.97, 1.03))
    facing_up(s, since)
    for a, b in zip(xs, xs[1:]):
        p, q = Vector((*along(a, 0), 0)), Vector((*along(b, 0), 0))
        mid = (p + q) / 2
        s.hue = GRANITE
        s.box((mid.x, mid.y, -0.3), ((q - p).length + 0.2, 1.0, 0.75), math.atan2(q.y - p.y, q.x - p.x), 1.02)
    signs = (("COCKBURN'S", "#1d1d1f", "#f4f2ea"), ("CÁLEM", "#22406e", "#f4f2ea"), ("OFFLEY", "#1d1d1f", "#f4f2ea"), ("ROZÈS", "#1d1d1f", "#f4f2ea"), ("FERREIRA", "#f4f2ea", "#1d1d1f"), ("GRAHAM'S", "#7c1f2c", "#f4f2ea"), ("CROFT", "#c9a33c", "#1d1d1f"), ("TAYLOR'S", "#f4f2ea", "#1d1d1f"), ("KOPKE", "#b5303a", "#f4f2ea"), ("BURMESTER", "#1f4b3c", "#f4f2ea"), ("FONSECA", "#1d1d1f", "#e0b23c"), ("DOW'S", "#f4f2ea", "#7c1f2c"))
    for i, (text, board, ink) in enumerate(signs * 2):
        x = -690 + i * 14.5
        if x > -352:
            break
        px, py = along(x, 4.2)
        z = ground(px, py)
        t = slope(x)
        rod(s, (px, py, z), (px, py, z + 6.2), 0.1, "#8d959a", 6)
        side = Side(s, (px + 1.25 * math.cos(t + 1.2), py + 1.25 * math.sin(t + 1.2)), (math.cos(t - 0.37), math.sin(t - 0.37)))
        for e in (1, -1):
            w = side if e > 0 else Side(s, tuple(side.at)[:2], tuple(-side.out)[:2])
            w.box(0, z + 4.9, 2.5, 1.35, 0.0, 0.07, board)
            letters(s, text, min(0.5, 2.8 / len(text)), lambda a, b: w(a, z + 5.35 + b, 0.09), ink)
    for k in range(44):
        x = -840 + k * 11.2
        if x < -700 and k % 2 or -735 < x < -702 or -818 < x < -796 or -690 < x < -674:
            continue
        px, py = along(x, 20.2)
        poplar(s, px, py)
    for k in range(20):
        x = -690 + k * 17.5
        px, py = along(x, 14.6)
        if taken(px, py):
            continue
        z = ground(px, py)
        if k % 3 == 1:
            s.hue = "#b5694a"
            s.round([(0.55, z), (0.8, z + 0.95), (0.86, z + 1.05), (0.7, z + 1.05)], 10, (px, py), 2)
            s.hue = "#5f7f45"
            s.round([(0.6, z + 1.0), (1.0, z + 1.5), (1.05, z + 2.1), (0.6, z + 2.7), (0.05, z + 2.85)], 9, (px, py), 2)
        else:
            s.hue = PALE
            s.box((px, py, z), (2.6, 0.7, 0.5), slope(x))
    for k in range(13):
        x = -830 + k * 39
        px, py = along(x, 16.6)
        if taken(px, py):
            continue
        z = ground(px, py)
        rod(s, (px, py, z), (px, py, z + 8), 0.11, "#8d959a", 6)
        rod(s, (px, py, z + 7.9), (px + 1.6 * math.sin(slope(x)), py - 1.6, z + 8.2), 0.07, "#8d959a", 4)
    # Tables before the taverns of the avenue.
    for h in HOUSES:
        if h.get("name") or not h["front"] or h.get("lodge") and h["id"] not in (SANDEMAN, CRUZ) or rng.random() < 0.3:
            continue
        w, long = front_of(s, h)
        for i in range(max(1, int(long / 3.6))):
            u = (i + 0.5 - max(1, int(long / 3.6)) / 2) * 3.6
            p = w(u, 0, 3.4)
            p.z = ground(p.x, p.y) + 0.05
            table(s, p)
            if i % 2 == 0:
                parasol(s, p + Vector((0.8, 0.5, 0)), rng.choice(("#f6f3ea", "#f6f3ea", "#7c1f2c", "#1f4b3c")), 1.7)


def poplar(s, x, y):
    z = ground(x, y)
    tall = rng.uniform(10, 13)
    rod(s, (x, y, z - 0.3), (x, y, z + 3), 0.2, "#8a7660", 6)
    s.hue = rng.choice(("#7d9a5c", "#88a561", "#6f8f52"))
    s.round([(0.5, z + 2.0), (1.45, z + 3.6), (1.7, z + tall * 0.5), (1.2, z + tall * 0.75), (0.5, z + tall * 0.93), (0.05, z + tall)], 8, (x, y), 2)


def boats(s):
    for x, text, hue, sail in ((-395, "CÁLEM", "#22406e", True), (-425, "", "", False), (-455, "SANDEMAN", "#1d1d1f", True), (-487, "GRAHAM'S", "#7c1f2c", True), (-520, "", "", False), (-552, "FERREIRA", "#1d1d1f", True), (-585, "TAYLOR'S", "#1d1d1f", True), (-650, "", "", False), (-682, "KOPKE", "#b5303a", True)):
        px, py = along(x, -7.5)
        rabelo(s, px, py, slope(x), text, hue, sail)
    for x, l in ((-618, 34.0), (-745, 46.0), (-800, 40.0)):
        px, py = along(x, -9.5)
        cruiser(s, px, py, slope(x), l, 2 if l > 35 else 1, "#1f5b8c" if l > 42 else "#b5303a")
    # Casks on the quay, as the houses put them there.
    for x in (-470, -560, -640):
        for k in range(3):
            barrel(s, Vector((*along(x + k * 1.0, 6.5), 0.55)), slope(x) + 1.57, 0.45, 1.2)
        for k in range(2):
            barrel(s, Vector((*along(x + 0.5 + k * 1.0, 6.5), 1.35)), slope(x) + 1.57, 0.45, 1.2)


def rope_at(t, side):
    """The rope between its first and last support, `t` counting those, on one side."""
    i = min(len(ROPE) - 2, int(t))
    (x0, y0, z0, sag), (x1, y1, z1, _) = ROPE[i], ROPE[i + 1]
    f = t - i
    way = Vector((ROPE[-1][0] - ROPE[0][0], ROPE[-1][1] - ROPE[0][1], 0)).normalized()
    return Vector((x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z0 + (z1 - z0) * f - sag * 4 * f * (1 - f))) + Vector((-way.y, way.x, 0)) * ASIDE * side


def cable(s):
    """The ropes, the white pylons and both stations."""
    for side in (-1, 1):
        for i in range(len(ROPE) - 1):
            n = 20 if ROPE[i][3] > 5 else 6
            for k in range(n):
                rod(s, rope_at(i + k / n, side), rope_at(min(len(ROPE) - 1.0001, i + (k + 1) / n), side), 0.1, "#2b2d2f", 5)
    turn = math.atan2(ROPE[-1][1] - ROPE[0][1], ROPE[-1][0] - ROPE[0][0])
    for x, y, z, _ in ROPE[1:-1]:
        foot = ground(x, y)
        rod(s, (x, y, foot - 0.5), (x, y, z + 1.8), 1.15 if z > 20 else 0.8, "#eef0f0", 12, tip=0.6)
        across = Vector((-math.sin(turn), math.cos(turn), 0))
        for ahead in (-1.3, 1.3):
            p = Vector((x + math.cos(turn) * ahead, y + math.sin(turn) * ahead, z + 1.5))
            rod(s, p - across * (ASIDE + 0.3), p + across * (ASIDE + 0.3), 0.3, "#eef0f0", 6)
        # The wheels carry the rope from below and hang from the beams on the inner side: the arms of the cabins pass outside.
        for e in (-1, 1):
            p = Vector((x, y, z)) + across * ASIDE * e
            s.hue = "#dfe2e2"
            s.box((*(p - across * 0.42 * e).xy, z - 0.75), (5.6, 0.22, 0.5), turn)
            for ahead in (-1.3, 1.3):
                q = p + Vector((math.cos(turn), math.sin(turn), 0)) * ahead - across * 0.42 * e
                rod(s, (q.x, q.y, z - 0.5), (q.x, q.y, z + 1.5), 0.15, "#eef0f0", 6)
            for k in range(6):
                q = p + Vector((math.cos(turn), math.sin(turn), 0)) * (k - 2.5) * 0.9
                s.hue = "#2b2d2f"
                rod(s, q - across * 0.24 * e + Vector((0, 0, -0.5)), q + across * 0.14 * e + Vector((0, 0, -0.5)), 0.38, "#2b2d2f", 8)
        if z > 20:
            for k in range(round((z - foot) / 1.2)):
                p = Vector((x, y, foot + k * 1.2)) + across * 1.1
                s.hue = "#c9cccd"
                s.box(tuple(p), (0.5, 0.06, 0.08), turn)
    # Below: a glass box on a base of concrete, under a thin roof.
    ring = BY["baixa"]["ring"]
    prism(s, ring, 0, 4.9, "#b9b6ae")
    for w, long in sides(s, ring):
        if long > 12:
            for k in range(5):
                w.box((k - 2) * long / 5.3, 0.2, long / 6.6, 3.4, 0, 0.05, "#39424a")
            letters(s, "TELEFÉRICO DE GAIA", 0.7, lambda a, b: w(a, 4.05 + b, 0.06), WHITE)
        open_ = w.out.x > 0.8
        for k in range(7):
            p = w((k - 3) * (long - 0.8) / 6, 0, -0.4)
            if not open_ or k in (0, 6):
                rod(s, (p.x, p.y, 4.9), (p.x, p.y, 13.6), 0.14, "#dfe2e2", 5)
        if not open_:
            w.box(0, 4.9, long - 1, 1.1, -0.45, -0.4, "#a9bcc4")
    prism(s, wider(ring, 1.4), 13.6, 14.0, "#3a3d40")
    # Above: rough concrete in the slope, open towards the river.
    ring = BY["alta"]["ring"]
    low = min(feet(ring))
    grey = "#a7a49c"
    prism(s, ring, low - 2, 34.9, grey)
    for w, long in sides(s, ring):
        west = w.out.x < -0.5
        if west:
            w.box(-long / 2 + 0.7, 34.9, 1.4, 8.4, -1.2, 0.3, grey, 0.95)
            w.box(long / 2 - 0.7, 34.9, 1.4, 8.4, -1.2, 0.3, grey, 0.95)
            w.box(0, 42.2, long, 1.4, -1.2, 0.3, grey)
            for k in range(3):
                pane(w, (k - 1) * long / 3.4, 30.3, 2.2, 2.2, grey, bars=False)
        else:
            w.box(0, 34.9, long, 8.4, -0.5, 0, grey, rng.uniform(0.93, 1.02))
            if long > 9:
                w.box(0, 38.5, long * 0.6, 2.2, 0, 0.06, "#4d5a60")
    prism(s, wider(ring, 0.2), 43.3, 43.9, "#b4b1a9")
    for p in (ROPE[0], ROPE[-1]):
        z = p[2]
        rod(s, (p[0], p[1], z + 0.2), (p[0], p[1], z + 0.5), ASIDE, "#eef0f0", 24)
        rod(s, (p[0], p[1], z + 0.3), (p[0], p[1], z + 2.3), 0.5, "#dfe2e2", 8)


def cabin(s):
    """One cabin for eight, hanging from the rope at 0, which its grip holds from both sides. The arm goes down on the outer side, clear of
    the wheels. Larger than life, like people on the map. The map puts more of them on the rope, and moves them."""
    steel, k = "#dfe2e2", CABIN
    for z, h in ((-0.3, 0.2), (0.1, 0.2)):
        s.hue = "#2b2d2f"
        s.box((0, 0, z), (1.5, 0.5, h))
    for e in (-1, 1):
        s.hue = "#d8433a"
        s.box((e * 0.55, 0, -0.34), (0.3, 0.62, 0.68))
    rod(s, (0, 0, 0), (0, -0.75, -0.1), 0.16, steel, 6)
    rod(s, (0, -0.75, 0.02), (0, -0.75, -1.25), 0.14, steel, 6)
    rod(s, (0, -0.75, -1.2), (0, 0, -1.6), 0.14, steel, 6)
    for e in (-1, 1):
        rod(s, (0, 0, -1.55), (e * 1.05, 0, -2.0), 0.11, steel, 5)
    top = -1.9
    n = 12
    shape = [(top + z * k, r * k) for z, r in ((-2.3, 0.82), (-1.95, 1.04), (-1.1, 1.16), (-0.35, 1.0), (0, 0.72))]
    ring = lambda z, r: [Vector((r * 1.06 * math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)), r * math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a)), z)) for a in (2 * math.pi * (i + 0.5) / n for i in range(n))]
    rings = [ring(z, r) for z, r in shape]
    for (p, q), hue in zip(zip(rings, rings[1:]), ("#1b1d20", "#2f4a5a", "#4d7488", "#eef0f0")):
        for i in range(n):
            s.hue = hue if i % 3 or hue == "#eef0f0" else "#1b1d20"
            s.face([p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]])
    s.hue = "#eef0f0"
    s.face(rings[-1])
    s.hue = "#1b1d20"
    s.face(rings[0][::-1])
    for e in (-1, 1):
        s.hue = "#d9a23c"
        s.box((0, e * 1.1 * k, top - 1.85 * k), (1.5 * k, 0.07, 0.16 * k))


if __name__ == "__main__":
    put = lambda *builds: settled(lambda s: [b(s) for b in builds], *HERE)
    model("gaia", {"lodges": put(houses, market), "quay": put(quay), "boats": put(boats), "cable": put(cable), "cabin": cabin}, seen({
        "river": ((-560, -930, 32), (-570, -1110, 6), 72, (1500, 850)), "sandeman": ((-512, -1066, 3), (-506, -1100, 9), 76, (1100, 900)), "pinto": ((-712, -1106, 4), (-704, -1138, 8), 76, (1100, 900)), "walk": ((-612, -1078, 3.5), (-500, -1044, 5), 70, (1200, 850)),
        "air": ((-760, -940, 110), (-580, -1120, 0), 66, (1400, 950)), "low": ((-770, -1108, 8), (-822, -1131, 6), 62, (1100, 800)), "high": ((-360, -1040, 34), (-270, -1066, 36), 62, (1100, 800)), "calem": ((-430, -985, 16), (-390, -1060, 8), 66, (1200, 800)),
    }, *HERE), soft=0.42)
