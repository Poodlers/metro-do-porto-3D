"""The Sé of Porto and its square: the cathedral, the house of its chapter, the bishop's palace, the pillory and the tower
of the Casa da Câmara.

  blender --background --factory-startup --python models/se.py -- [--preview DIR [view ...]]

Our own model. Outlines come from OpenStreetMap, heights from photographs. Metres east and north of 41.14285, -8.61115. The
square lies level, on ground that models/hill.py makes level too; its walls reach down to what is below.
"""
import math
import os
import sys

from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import DARK, LIME, PALE, PANE, Side, arch, balusters, band, hipped, lay, model, prism, rod, sides, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402

GRANITE, OLD, PAVING, TILE, TILES, BRONZE = "#a89b84", "#978b77", "#c3bbab", "#b9603f", "#7c94b4", "#4f6a5c"
DEEP = -14
box = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
SQUARE = [(-84.7, -23.6), (-81.3, -37), (-70.3, -80.3), (-68, -80), (-11, -65), (6, -60), (22, -40), (29.5, -14), (29.5, 5), (15.5, 18), (3.5, 28), (-19, 29), (-34, 23), (-36, 11.3), (-62, 11.5), (-60.8, -17.4)]


def courses(s, ring, low, high, hue=GRANITE, step=1.5, long=3.0):
    """Blocks of granite along a ring."""
    n = max(1, round((high - low) / step))
    s.hue = hue
    for a, b in zip(ring, ring[1:] + ring[:1]):
        m = max(1, round(math.dist(a, b) / long))
        at = lambda k: (a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m)
        for r in range(n):
            z, y = low + (high - low) * r / n, low + (high - low) * (r + 1) / n
            for k in range(m):
                s.face([(*at(k), z), (*at(k + 1), z), (*at(k + 1), y), (*at(k), y)], 1 + rng.uniform(-0.07, 0.07))


def crenels(s, ring, z, every=1.9, high=1.5, hue=GRANITE):
    """Battlements with pointed tops."""
    for side, long in sides(s, ring):
        n = max(1, round(long / every))
        side.box(0, z, long, 0.5, -0.45, 0.06, hue)
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            w = long / n * 0.3
            side.slab([(u - w, z + 0.4), (u + w, z + 0.4), (u + w, z + high * 0.7), (u, z + high), (u - w, z + high * 0.7)], -0.4, 0.06, hue)


def buttress(s, x, y, wide, deep, low, high, hue=GRANITE):
    s.hue = hue
    s.box((x, y, low), (wide, deep, (high - low) * 0.62), 0, 1.03)
    s.box((x, y, low + (high - low) * 0.62), (wide * 0.8, deep * 0.8, (high - low) * 0.38), 0, 1.0)


def tower(s, x0, y0, x1, y1):
    ring = box(x0, y0, x1, y1)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    courses(s, ring, 0, 23.5)
    band(s, ring, 0, 1.3, 0.35, GRANITE)
    for x in (x0 + 0.5, x1 - 0.5):
        for y in (y0 + 0.4, y1 - 0.4):
            buttress(s, x, y, 2.5, 2.3, 0, 22.5)
    band(s, ring, 23.3, 0.55, 0.5, PALE)
    upper = wider(ring, -0.25)
    courses(s, upper, 23.8, 31.6)
    for side, long in sides(s, upper):
        side.opening(0, 25.6, 1.9, 4.4, True, 0.4, 0.25, PALE)
        for e in (-1, 1):
            side.box(e * (long / 2 - 0.6), 23.8, 1.2, 7.8, 0, 0.25, GRANITE, 1.06)
    out, _ = sides(s, ring)[3]
    out.opening(0, 15, 0.9, 2.6, True, 0.3, 0.2)
    out.opening(0, 7.5, 0.5, 2, False, 0.25, 0.15)
    band(s, upper, 31.5, 0.5, 0.4, PALE)
    band(s, upper, 32.0, 0.4, 0.8, PALE)
    edge = wider(upper, 0.45)
    balusters(s, edge, 32.4, 1.25, 0.8, PALE)
    for x, y in edge:
        s.hue = PALE
        s.box((x, y, 32.4), (1, 1, 1.6))
        urn(s, (x, y), 34, 3.1, 0.9, PALE)
    # A dome with a small lantern.
    r = min(x1 - x0, y1 - y0) / 2 - 1.2
    s.hue = GRANITE
    s.round([(r, 32.4), (r, 33.8), (r + 0.3, 33.9), (r + 0.3, 34.2)], 24, (cx, cy))
    s.round([(r * math.cos(t * math.pi / 16), 34.2 + r * 0.95 * math.sin(t * math.pi / 16)) for t in range(8)], 24, (cx, cy), 3)
    top = 34.2 + r * 0.93
    s.round([(0.75, top), (0.75, top + 1.3), (0.95, top + 1.4), (0.5, top + 1.9), (0.08, top + 2.4)], 10, (cx, cy), 2)
    rod(s, (cx, cy, top + 2.3), (cx, cy, top + 4.2), 0.06, DARK, 4)
    rod(s, (cx, cy - 0.5, top + 3.6), (cx, cy + 0.5, top + 3.6), 0.06, DARK, 4)


def front(s):
    """Between the towers: the baroque door, and the rose window under a deep arch."""
    side = Side(s, (-37.4, -4.9), (-1, 0))
    courses(s, [(-29, -8.5), (-29, -1.2), (-37.4, -1.2), (-37.4, -8.5)], 0, 23.2)
    prism(s, box(-37.4, -8.5, -29, -1.2), 23.1, 23.2, GRANITE)
    crenels(s, box(-37.4, -8.4, -30, -1.3), 23.2, 1.3, 1.5)
    for k in range(4):
        side.bow(0, 15.2, 2.75 + 0.22 * k, 0.24, 0, 0.2 + 0.28 * k, PALE if k % 2 else GRANITE, n=16)
        for e in (-1, 1):
            side.box(e * (2.87 + 0.22 * k), 10.6, 0.24, 4.6, 0, 0.2 + 0.28 * k, PALE if k % 2 else GRANITE)
    side.disc(0, 14.9, 2.45, 0, 0.08, "#4b5a66", 28)
    for i in range(14):
        a = 2 * math.pi * i / 14
        side.slab([(0.1 * math.cos(a + 1.57), 14.9 + 0.1 * math.sin(a + 1.57)), (0.1 * math.cos(a - 1.57), 14.9 + 0.1 * math.sin(a - 1.57)), (2.4 * math.cos(a - 0.05), 14.9 + 2.4 * math.sin(a - 0.05)), (2.4 * math.cos(a + 0.05), 14.9 + 2.4 * math.sin(a + 0.05))], 0.08, 0.2, PALE)
        b = a + math.pi / 14
        side.disc(1.95 * math.cos(b), 14.9 + 1.95 * math.sin(b), 0.24, 0.08, 0.16, PALE, 8)
    side.disc(0, 14.9, 0.5, 0.08, 0.28, PALE, 12)
    side.bow(0, 14.9, 2.3, 0.3, 0.05, 0.25, PALE, 0, 2 * math.pi, n=28)
    side.opening(0, 0.5, 2.5, 5.2, False, 0.5, 0.35, PALE, "#4b3a2c")
    for e in (-1, 1):
        for u in (2.1, 2.9):
            p = side(e * u, 0, 0.7)
            s.hue = PALE
            s.round([(0.36, 0.3), (0.36, 1.4), (0.26, 1.5), (0.23, 6.0), (0.4, 6.4)], 10, (p.x, p.y), 2)
    side.box(0, 6.4, 7.0, 0.8, 0, 1.15, PALE)
    side.box(0, 7.2, 2.4, 2.9, 0, 0.6, PALE)
    side.opening(0, 7.5, 1.3, 2.1, True, 0.2, 0.75, PALE)
    side.bow(0, 9.9, 1.2, 0.4, 0, 0.95, PALE)
    for e in (-1, 1):
        side.bow(e * 2.4, 7.2, 0.9, 0.3, 0, 0.8, PALE)
    for k in range(3):
        prism(s, box(-41.2 + 0.5 * k, -9 + 0.3 * k, -37.4, -0.8 - 0.3 * k), 0.2 * k, 0.2 * k + 0.2, PALE)


def nave(s):
    aisles, middle = box(-29.5, -15.2, -2, 3.8), box(-29.5, -10.6, 0, -1)
    courses(s, aisles, 0, 15)
    lay(s, aisles, 15, TILE, 0.9)
    crenels(s, aisles, 15)
    courses(s, middle, 15, 20)
    hipped(s, *middle, 20, 2.2, TILE, 0.1, (True, True))
    crenels(s, middle, 20, 2.0, 1.3)
    for side, long in (sides(s, aisles)[0], sides(s, aisles)[2]):
        for i in range(5):
            u = (i - 2) * long / 5
            side.opening(u, 10.3, 1.1, 3.3, True, 0.3, 0.15)
            side.box(u + long / 10, 0, 1.1, 14, 0, 0.9, GRANITE, 1.05)
    across = box(-2.4, -22.3, 8.2, 11.6)
    courses(s, across, 0, 20)
    hipped(s, (8.2, -22.3), (8.2, 11.6), (-2.4, 11.6), (-2.4, -22.3), 20, 2.4, TILE, 0, (True, True))
    crenels(s, across, 20)
    for x in (-2.2, 8):
        for y in (-22, 11.3):
            buttress(s, x, y, 2.2, 2.2, 0, 21.5)
    north, _ = sides(s, across)[2]
    north.opening(0, 11.5, 1.8, 5.5, True, 0.45, 0.2)
    north.opening(0, 4.5, 1.0, 3.0, True, 0.3, 0.15)
    # The round chapel beside it.
    s.hue = GRANITE
    s.round([(3.3, 0), (3.3, 9), (3.6, 9.1), (3.6, 9.5)], 20, (9.8, 7), 3)
    s.hue = TILE
    s.round([(3.7, 9.5), (0.1, 11.3)], 20, (9.8, 7), 1)
    lantern = box(-1.2, -10.4, 7.6, -1.2)
    courses(s, lantern, 20, 26)
    crenels(s, lantern, 26)
    hipped(s, *lantern, 26, 1.6, TILE, -0.4)
    for side, _ in sides(s, lantern):
        side.opening(0, 22.9, 1.2, 2.4, True, 0.3, 0.15)
    choir = box(8.2, -13, 28.6, 3.5)
    courses(s, choir, 0, 17.5)
    band(s, choir, 17.4, 0.5, 0.4, PALE)
    hipped(s, *choir, 17.9, 3.6, TILE, 0.5)
    for k in (0, 1, 2):
        side, long = sides(s, choir)[k]
        for i in range(3):
            side.opening((i - 1) * long / 3.4, 9.5, 1.5, 4.2, k != 1, 0.4, 0.2, PALE)
    sacristy = box(-1.6, -39.7, 8.4, -22.3)
    prism(s, sacristy, 0, 11, LIME)
    band(s, sacristy, 10.7, 0.4, 0.3, GRANITE)
    hipped(s, sacristy[1], sacristy[2], sacristy[3], sacristy[0], 11.1, 2.4, TILE, 0.4)
    for side, long in sides(s, sacristy):
        for i in range(max(1, round(long / 4))):
            side.opening((i + 0.5 - max(1, round(long / 4)) / 2) * 4, 5.6, 1.2, 2.4, False, 0.25, 0.1, GRANITE, PANE)


def porch(s):
    """Nasoni's loggia on the north side."""
    ring = box(-29.3, 3.8, -3.4, 10)
    prism(s, ring, 0, 1.2, GRANITE)
    side, long = sides(s, ring)[2]
    back = Side(s, (side.at.x, 3.9), (0, 1))
    back.box(0, 1.2, long, 6.4, 0, 0.1, TILES)
    bay = long / 5
    for i in range(5):
        u = (i - 2) * bay
        r = bay / 2 - 0.75
        # What is above each arch.
        turn = [math.pi * k / 10 for k in range(11)]
        for a, b in zip(turn, turn[1:]):
            p, q = (u + r * math.cos(a), 5.0 + r * math.sin(a)), (u + r * math.cos(b), 5.0 + r * math.sin(b))
            side.slab([(q[0], q[1]), (p[0], p[1]), (p[0], 7.9), (q[0], 7.9)], -0.8, 0, GRANITE)
        side.bow(u, 5.0, r, 0.3, -0.1, 0.2, PALE)
        side.box(u, 7.1, 0.7, 0.9, 0, 0.4, PALE)
    for i in range(6):
        u = (i - 2.5) * bay
        u = max(-long / 2 + 0.75, min(long / 2 - 0.75, u))
        side.box(u, 1.2, 1.5, 6.7, -0.9, 0, GRANITE, 1.05)
        side.box(u, 1.2, 0.7, 6.7, 0, 0.45, PALE)
        p = side(u, 0, 0)
        urn(s, (p.x, p.y - 0.2), 10, 1.9, 1, PALE)
    prism(s, ring, 7.9, 8.6, PALE)
    band(s, ring, 8.3, 0.4, 0.5, PALE)
    balusters(s, [(-3.6, 9.9), (-29.2, 9.9), (-29.2, 9.5), (-3.6, 9.5)], 8.7, 1.1, 0.8, PALE)
    for k in range(5):
        prism(s, box(-20.5 - 0.2 * k, 10, -12.5 + 0.2 * k, 14 - 0.7 * k), 0.24 * k, 0.24 * k + 0.24, PALE)
    for x in (-27, -6):
        balusters(s, box(x - 1.8, 10, x + 1.8, 10.4), 1.2, 0.9, 0.6, PALE)


def cloister(s):
    x0, y0, x1, y1 = -28.2, -42.8, -2, -15.4
    a, b = box(x0, y0, x1, y1), box(x0 + 5, y0 + 5, x1 - 5, y1 - 5)
    courses(s, a, 0, 9.4, OLD)
    for (p, q), (u, v) in zip(zip(a, a[1:] + a[:1]), zip(b, b[1:] + b[:1])):
        s.hue = PAVING
        s.face([(*p, 9.4), (*q, 9.4), (*v, 9.4), (*u, 9.4)], 0.95)
    crenels(s, a, 9.4, 1.8, 1.3, OLD)
    for side, long in sides(s, b[::-1]):
        side.box(0, 0, long, 9.4, -0.02, 0, GRANITE)
        n = 4
        for i in range(n):
            side.opening((i + 0.5 - n / 2) * long / n, 0.5, long / n - 1.2, 5.6, True, 0.3, 0.2, PALE, TILES)
    crenels(s, b[::-1], 9.4, 1.8, 1.2)
    lay(s, b, 0.35, "#9db37c")
    # Its cross.
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    s.hue = PALE
    s.round([(1.3, 0.35), (1.3, 0.8), (0.3, 0.9), (0.2, 3.6)], 8, (cx, cy), 2)
    rod(s, (cx - 0.7, cy, 3.9), (cx + 0.7, cy, 3.9), 0.15, PALE, 5)


def white(s, ring, high, rows, every, roof, low=0.0, skip=(), dados=1.2, shape=None):
    """A lime-washed house with granite at its corners and around its windows. `rows` lists sill, height, width and heads."""
    prism(s, ring, low, high, LIME)
    if low < 0:
        courses(s, wider(ring, 0.12), low, 0.3, OLD, 1.4)
    band(s, ring, 0, dados, 0.18, GRANITE)
    band(s, ring, high - 0.5, 0.35, 0.25, GRANITE)
    band(s, ring, high - 0.15, 0.3, 0.7, PALE)
    for k, (side, long) in enumerate(sides(s, ring)):
        if k in skip or long < 3:
            continue
        for e in (-1, 1):
            side.box(e * (long / 2 - 0.5), 0, 1.0, high - 0.4, -0.01, 0.16, GRANITE)
        n = max(1, round((long - 2) / every))
        for i in range(n):
            u = (i + 0.5 - n / 2) * (long - 2) / n
            for z, h, w, head in rows:
                side.opening(u, z, w, h, False, 0.28, 0.14, GRANITE, PANE, bars=2)
                if head:
                    side.slab([(u - w * 0.85, z + h + 0.35), (u + w * 0.85, z + h + 0.35), (u, z + h + 1.05)], 0, 0.3, GRANITE)
                    side.box(u, z - 0.25, w * 1.9, 0.2, 0, 0.6, GRANITE)
                    for bar in range(5):
                        side.box(u + (bar - 2) * w * 0.44, z - 0.05, 0.06, 0.95, 0.5, 0.56, DARK)
    if roof:
        hipped(s, *ring, high + 0.15, roof, TILE, 0.8)


def chapter(s):
    white(s, [(-28.2, -42.6), (-28.4, -20.4), (-38.4, -20.0), (-37.9, -42.6)], 13.6, [(1.8, 2.0, 1.2, False), (5.3, 1.4, 1.2, False), (8.3, 3.0, 1.4, True)], 3.6, 2.6, skip=(0, 1))
    west = Side(s, (-38.15, -31.3), (-1, 0))
    west.opening(0, 0.3, 1.8, 3.4, False, 0.45, 0.4, PALE, "#2e5d78")
    west.slab([(-1.9, 4.1), (1.9, 4.1), (1.2, 5.2), (-1.2, 5.2)], 0, 0.5, PALE)
    end = [(-28.6, -47.2), (-28.4, -42.4), (-38.4, -42.4), (-37.0, -47.4)]
    courses(s, end, 0, 14.2)
    band(s, end, 14.1, 0.35, 0.6, PALE)
    hipped(s, *end, 14.4, 2.2, TILE, 0.7)
    side, _ = sides(s, end)[2]
    side.opening(0, 8.6, 1.3, 2.7, False, 0.3, 0.15, PALE, PANE, bars=2)
    white(s, [(-12, -51.3), (-11.9, -42.8), (-28.5, -42.8), (-29.2, -51.8)], 11, [(1.8, 2, 1.1, False), (6.6, 2.2, 1.1, False)], 3.8, 2.3, skip=(1, 2))


def palace(s):
    a, b, c, d = (-68, -80), (-64.4, -94.6), (-7.2, -79), (-11, -65)
    e, f, g = (-56, -126), (-21, -118), (-28, -84.8)
    # Around the outside, so that no wall stands between its two wings.
    ring = [a, b, e, f, g, c, d]
    rows = [(1.9, 2.5, 1.3, False), (6.0, 1.3, 1.3, False), (9.0, 3.4, 1.5, True), (14.6, 1.5, 1.3, False)]
    white(s, ring, 18, rows, 4.3, 0, DEEP, dados=1.4)
    hipped(s, a, b, c, d, 18.15, 4.2, TILE, 0.8)
    hipped(s, b, e, f, g, 18.15, 4.6, TILE, 0.8)
    for k, (side, long) in enumerate(sides(s, ring)):
        # The storeys below the square, on the side of the river.
        if k in (1, 2, 3):
            n = max(1, round((long - 2) / 4.3))
            for i in range(n):
                side.opening((i + 0.5 - n / 2) * (long - 2) / n, -5, 1.3, 2.2, False, 0.28, 0.26, GRANITE, PANE, base=0.14)
        if k == 6:
            side.box(0, 0, 6.5, 18.2, 0, 0.5, GRANITE)
            side.opening(0, 0.4, 2.8, 5.0, True, 0.6, 0.4, PALE, "#4a5a4c", base=0.5)
            side.box(0, 6.6, 6.2, 0.35, 0.5, 1.7, PALE)
            side.opening(0, 7.4, 2.0, 4.8, True, 0.5, 0.4, PALE, PANE, bars=3, base=0.5)
            side.slab([(-3.6, 17.8), (3.6, 17.8), (2.4, 20.4), (0, 21.6), (-2.4, 20.4)], -0.6, 0.6, GRANITE)
            side.crest(0, 19.4, 1.1, 0.5)
    # The dome over its stairs.
    x, y = -33, -92
    s.hue = LIME
    s.round([(4.2, 20), (4.2, 24)], 16, (x, y), 2)
    s.hue = TILE
    s.round([(4.6, 24), (3.9, 25.6), (2.4, 26.8), (0.9, 27.3)], 16, (x, y), 2)
    s.hue = PALE
    s.round([(0.9, 27.2), (0.9, 28.8), (1.2, 29), (0.1, 30.2)], 10, (x, y), 2)


def square(s):
    courses(s, SQUARE, DEEP, 0, OLD, 1.6, 3.6)
    s.hue = PAVING
    # Large slabs, with paler lines between them.
    lay(s, SQUARE, 0.02, PAVING)
    edge = [p for p in SQUARE if p not in ((-68, -80), (-11, -65))]
    for i, (a, b) in enumerate(zip(SQUARE, SQUARE[1:])):
        if i in (3, 4, 5, 6, 7, 12):
            continue
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        long = math.dist(a, b)
        way = math.atan2(b[1] - a[1], b[0] - a[0])
        s.hue = GRANITE
        s.box((*mid, 0), (long, 0.5, 0.95), way)
        s.hue = PALE
        s.box((*mid, 0.95), (long + 0.2, 0.7, 0.18), way)
    for k in range(9):
        x = -80 + k * 5
        lines = [(x, -28), (x + 0.3, -28), (x + 0.3 + 6, -52), (x + 6, -52)]
        if k:
            lay(s, lines, 0.07, PALE)
    # The pillory.
    at = (-66.9, -34.3)
    s.hue = PALE
    for k in range(5):
        s.round([(3.9 - 0.55 * k, 0.28 * k), (3.9 - 0.55 * k, 0.28 * k + 0.28)], 8, at, 2)
    s.round([(1.1, 1.4), (1.1, 1.7), (0.85, 1.8), (0.85, 3.2), (1.1, 3.3), (1.1, 3.6), (0.6, 3.7)], 8, at, 2)
    rings = []
    for k in range(33):
        z, a = 3.7 + k * 0.19, k * 0.62
        rings.append([(at[0] + 0.16 * math.cos(a) + 0.38 * math.cos(q * math.pi / 5), at[1] + 0.16 * math.sin(a) + 0.38 * math.sin(q * math.pi / 5), z) for q in range(10)])
    s.hue = GRANITE
    s.loft(rings, 5, 0.04)
    s.hue = PALE
    s.round([(0.55, 9.8), (0.85, 10.3), (0.5, 10.6), (0.7, 11.2), (0.95, 11.9), (0.4, 12.1), (0.25, 12.5)], 10, at, 2)
    for k in range(4):
        a = k * math.pi / 2 + 0.4
        rod(s, (*at, 10.9), (at[0] + 1.3 * math.cos(a), at[1] + 1.3 * math.sin(a), 11.2), 0.06, DARK, 4)
    for k in range(6):
        a = k * math.pi / 3
        rod(s, (at[0] + 0.25 * math.cos(a), at[1] + 0.25 * math.sin(a), 12.4), (at[0] + 0.55 * math.cos(a), at[1] + 0.55 * math.sin(a), 13.1), 0.07, DARK, 4)
    # The tower of the Casa da Câmara, rebuilt by Fernando Távora as a bare shell.
    ring = [(-47.2, 17.6), (-38, 14.2), (-34.8, 22.4), (-44.4, 25.9)]
    for k, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if k == 3:
            continue
        t = lambda p: (p[0] + (-41.1 - p[0]) * 0.1, p[1] + (20 - p[1]) * 0.1)
        wall = [a, b, t(b), t(a)]
        courses(s, wall, DEEP if k else -6, 15, "#8f897c", 1.1, 2.2)
        lay(s, wall, 15, "#8f897c")
    side, long = sides(s, ring)[3]
    side.box(0, -6, long - 1.2, 19.5, -0.9, -0.8, "#5d7078")
    for k in range(4):
        side.box(0, -2 + 4.2 * k, long - 1, 0.25, -0.8, -0.6, DARK)
    for k in range(1, 4):
        side.box(-long / 2 + long * k / 4, -6, 0.2, 19.5, -0.8, -0.6, DARK)


def trees(s):
    for x, y in ((-57, 7), (-52, 8.5), (-57, 1), (-46, 8), (10, 22), (16, 13)):
        rod(s, (x, y, -1), (x, y, 2.6), 0.2, "#7a6650", 6)
        for dx, dy, z, r in ((0, 0, 4.2, 2.1), (0.8, 0.5, 3.4, 1.5), (-0.7, -0.5, 3.6, 1.6)):
            s.hue = rng.choice(["#7fa055", "#8aab5e", "#749650"])
            seed = rng.uniform(0, 50)
            s.loft([[(x + dx + r * w * (1 + 0.25 * noise.noise(Vector((q + seed, h, 0)))) * math.cos(q * math.pi / 4), y + dy + r * w * (1 + 0.25 * noise.noise(Vector((q, h + seed, 0)))) * math.sin(q * math.pi / 4), z + r * h) for q in range(8)] for w, h in ((0.35, -0.85), (0.95, -0.3), (0.95, 0.3), (0.35, 0.85))], 2, 0.06)


def cathedral(s):
    tower(s, -38.8, -1.4, -29.3, 6.0)
    tower(s, -38.8, -15.5, -29.3, -8.2)
    front(s)
    nave(s)
    porch(s)
    cloister(s)


def houses(s):
    chapter(s)
    palace(s)


model("se", {"cathedral": cathedral, "houses": houses, "square": lambda s: (square(s), trees(s))}, {
    "front": ((-125, -35, 12), (-30, -25, 12), 48, (1200, 700)), "near": ((-82, -22, 3), (-33, -8, 17), 62, (900, 900)), "air": ((-140, 60, 95), (-25, -40, 0), 46, (1200, 800)), "north": ((-45, 75, 22), (-12, 0, 12), 50, (1100, 700)),
}, soft=0.45)
