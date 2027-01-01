"""The metro station of Trindade: its hall with the three platforms, the square before it, the tunnel under the Rua de Gonçalo
Cristóvão out of which lines A, B, C, E and F come, and the cutting where they go down again towards Bolhão.

  blender --background --factory-startup --python models/trindade.py -- [--preview DIR [view ...]]

Our own model, after photographs. The outline of the station comes from OpenStreetMap, by way of src/client/trindade.json. The ground is
that of models/hill_trindade.py; what is too steep for it is here. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from batalha import facing_up  # noqa: E402
from catarina import IRON, WHITE, side_of  # noqa: E402
from masonry import DARK, PANE, Side, lay, letters, model, prism, rod, tube  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "trindade.json"), encoding="utf8") as f:
    DATA = json.load(f)
RING = [tuple(p) for p in DATA["station"]]
HERE = DATA["start"]
# As models/hill_trindade.py has them: how high the station is, and the streets around it by how far north they are.
LEVEL, STREETS = DATA["level"], DATA["streets"]
STONE, CONCRETE, PAVING, GRASS, STEEL, BLUE = "#a3927a", "#bdbab2", "#cfccc4", "#93ac67", "#8d959a", "#1f5f9e"
ROOF = LEVEL + 7.6


def street(x, y):
    """How high the streets are, which models/hill_trindade.py lets fall towards the station."""
    for (a, low), (b, high) in zip(STREETS, STREETS[1:]):
        if a <= y <= b:
            return low + (high - low) * (y - a) / (b - a)
    return 0.0


# The tracks, from the tunnel in the north to the one in the south, and the siding between the platforms.
OUT = [(-283, 655), (-275, 649), (-265, 641), (-259, 634), (-252, 623), (-247, 602), (-245, 591), (-236, 531), (-230, 487), (-223, 446)]
BACK = [(-277, 655), (-272, 651), (-262, 643), (-256, 636), (-249, 625), (-243, 598), (-234, 532), (-227, 487), (-220, 446)]
SIDING = [(-275, 649), (-267, 639), (-265, 633), (-262, 622), (-258, 595), (-252, 558), (-247, 525)]
PLATFORMS = [
    [(-228, 505), (-219, 506), (-222, 526), (-230, 574), (-234, 574), (-237.5, 597), (-240, 597)],
    [(-242, 525), (-239, 503), (-235.3, 503), (-248.6, 595), (-252.6, 595)],
    [(-249.5, 524), (-254, 524), (-264.5, 594), (-260, 594)],
]
# The wall under the Rua de Gonçalo Cristóvão, and the mouth in it: its middle, half its width, how high its sides stand and its arch rises.
NORTH, WEST, EAST = 655.6, -289.0, -219.5
MID, HALF, STAND, RISE = -280.2, 5.7, 1.5, 4.9


def courses(s, p, q, low, high, hue=STONE, every=0.85, long=3.0):
    """A wall of stone from p to q, seen from the right of that way. `high` takes how far along it is."""
    p, q = Vector((*p, 0)), Vector((*q, 0))
    n = max(1, round((q - p).length / long))
    for i in range(n):
        a, b = p.lerp(q, i / n), p.lerp(q, (i + 1) / n)
        ha, hb = high(a), high(b)
        m = max(1, round((ha - low) / every))
        for k in range(m):
            s.hue = hue
            s.face([(a.x, a.y, low + (ha - low) * k / m), (b.x, b.y, low + (hb - low) * k / m), (b.x, b.y, low + (hb - low) * (k + 1) / m), (a.x, a.y, low + (ha - low) * (k + 1) / m)], rng.uniform(0.9, 1.06))


def capped(s, p, q, high, thick=0.6, tall=1.0, hue=STONE):
    """A parapet on top of a wall, that follows the street."""
    p, q = Vector((*p, 0)), Vector((*q, 0))
    n = max(1, round((q - p).length / 4))
    aside = (q - p).normalized().cross(Vector((0, 0, 1))) * thick / 2
    for i in range(n):
        a, b = p.lerp(q, i / n), p.lerp(q, (i + 1) / n)
        za, zb = high(a), high(b)
        up = lambda v, z: Vector((v.x, v.y, z))
        s.hue = hue
        for o in (aside, -aside):
            f = [up(a + o, za - 0.2), up(b + o, zb - 0.2), up(b + o, zb + tall), up(a + o, za + tall)]
            s.face(f if o is aside else f[::-1], rng.uniform(0.94, 1.03))
        s.face([up(a + aside, za + tall), up(b + aside, zb + tall), up(b - aside, zb + tall), up(a - aside, za + tall)], 1.1)


def strip(s, a, b, hue, up=0.1, n=12):
    """Ground at the height of the street between two lines, over where the hill falls to the station."""
    since = len(s.faces)
    a, b = [Vector((*p, 0)) for p in a], [Vector((*p, 0)) for p in b]
    on = lambda p: (p.x, p.y, street(p.x, p.y) + up)
    for i in range(n):
        p, q = a[0].lerp(a[1], i / n), a[0].lerp(a[1], (i + 1) / n)
        u, v = b[0].lerp(b[1], i / n), b[0].lerp(b[1], (i + 1) / n)
        s.hue = hue
        s.face([on(p), on(q), on(v), on(u)], rng.uniform(0.97, 1.03))
    facing_up(s, since)


def mouth(s):
    """The stone wall with the old tunnel of 1938, which the trains of the metro took over."""
    wall = Side(s, (0, NORTH), (0, -1))
    top = lambda x: street(x, NORTH) + 0.1
    n = 20
    curve = [(MID + HALF * math.cos(math.pi * i / n), LEVEL + STAND + RISE * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for (x0, z0), (x1, z1) in zip(curve, curve[1:]):
        for k in range(4):
            s.hue = STONE
            s.face([(x, NORTH, z + (top(x) - z) * t) for x, z, t in ((x1, z1, k / 4), (x0, z0, k / 4), (x0, z0, (k + 1) / 4), (x1, z1, (k + 1) / 4))], rng.uniform(0.92, 1.05))
    courses(s, (WEST, NORTH), (MID - HALF, NORTH), LEVEL - 0.3, lambda p: top(p.x))
    courses(s, (MID + HALF, NORTH), (EAST, NORTH), LEVEL - 0.3, lambda p: top(p.x))
    # The ring of long stones.
    m = 27
    for i in range(m):
        t0, t1 = math.pi * (i + 0.05) / m, math.pi * (i + 0.95) / m
        far = 0.95
        p = [(r * math.cos(t), q * math.sin(t)) for r, q, t in ((HALF, RISE, t0), (HALF + far, RISE + far, t0), (HALF + far, RISE + far, t1), (HALF, RISE, t1))]
        wall.slab([(MID + x, LEVEL + STAND + z) for x, z in p], 0, 0.22, "#c9bfae", rng.uniform(0.92, 1.05))
    for e in (-1, 1):
        for k in range(2):
            wall.box(MID + e * (HALF + 0.48), LEVEL - 0.2 + k * 0.85, 0.95, 0.8, 0, 0.22, "#c9bfae", rng.uniform(0.92, 1.03))
    # Inside it bends away to the left and grows dark.
    line = [(MID + HALF, LEVEL - 0.3)] + curve + [(MID - HALF, LEVEL - 0.3)]
    for k in range(5):
        y0, y1, a0, a1 = NORTH + 0.6 * k, NORTH + 0.6 * (k + 1), -0.35 * k, -0.35 * (k + 1)
        for (x0, z0), (x1, z1) in zip(line, line[1:]):
            s.hue = "#857c70"
            s.face([(x0 + a0, y0, z0), (x1 + a0, y0, z1), (x1 + a1, y1, z1), (x0 + a1, y1, z0)], (0.8, 0.5, 0.3, 0.17, 0.09)[k])
    s.hue = "#0d0c0b"
    s.face([(x - 1.7, NORTH + 2.9, z) for x, z in line][::-1])
    capped(s, (WEST - 0.3, NORTH + 0.2), (EAST, NORTH + 0.2), lambda p: top(p.x))
    # Towards the Rua de Camões and the newspaper.
    side = lambda p: street(p.x, p.y) + 0.1
    courses(s, (WEST, 583), (WEST, NORTH), LEVEL - 0.3, side)
    capped(s, (WEST - 0.1, 583), (WEST - 0.1, NORTH), side)
    for p, q in (((EAST, NORTH), (EAST, 627)), ((EAST, 627), (-231, 584))):
        courses(s, p, q, LEVEL - 0.3, side, "#8f8674")
        capped(s, p, q, side, 0.5, 0.9, "#8f8674")
    strip(s, [(-302, NORTH + 0.2), (-207, NORTH + 0.2)], [(-302, 666), (-207, 666)], PAVING)
    strip(s, [(WEST - 0.1, 500), (WEST - 0.1, NORTH)], [(-300, 500), (-300, NORTH)], PAVING, n=30)
    strip(s, [(EAST, NORTH), (EAST, 627)], [(-207, NORTH), (-207, 627)], PAVING, 0.05)
    strip(s, [(EAST, 627), (-231, 584)], [(-207, 627), (-217, 578)], PAVING, 0.05)
    # Ivy and bushes on the walls.
    for _ in range(46):
        x = rng.uniform(-262, EAST - 1)
        bush(s, (x, NORTH - 0.8, LEVEL + rng.uniform(0, 1) * (1.5 + (x + 262) / 8)), rng.uniform(0.7, 1.5))
    for _ in range(40):
        y = rng.uniform(600, NORTH - 2)
        bush(s, (EAST - 1.0 - max(0, (627 - y) * 0.27), y, LEVEL + rng.uniform(0, 5.5)), rng.uniform(0.7, 1.5))


def bush(s, p, r):
    s.hue = rng.choice(("#6f8a4d", "#7f9a58", "#5f7c45"))
    s.round([(r * 0.55, p[2] - r * 0.6), (r, p[2]), (r * 0.7, p[2] + r * 0.6), (r * 0.1, p[2] + r * 0.85)], 7, Vector((p[0], p[1], 0)), 3)


def near(line, p):
    best = 1e9
    for a, b in zip(line, line[1:]):
        a, b = Vector(a), Vector(b)
        t = max(0, min(1, (Vector(p) - a).dot(b - a) / (b - a).length_squared))
        best = min(best, (a.lerp(b, t) - Vector(p)).length)
    return best


def clear(p, room=2.3):
    """The same place, but moved off the tracks."""
    p = Vector(p)
    for _ in range(3):
        for line in (OUT, BACK, SIDING):
            for a, b in zip(line, line[1:]):
                a, b = Vector(a), Vector(b)
                q = a.lerp(b, max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared)))
                if 0.01 < (p - q).length < room:
                    p = q + (p - q).normalized() * room
    return p


def lawn(s):
    """Grass between the tracks, and the poles that carry their wire."""
    since = len(s.faces)
    k = 1.25
    for i in range(56):
        for j in range(54):
            x, y = WEST + 0.6 + i * k, 588 + j * k
            c = (x + k / 2, y + k / 2)
            east = EAST - max(0, (627 - y) * 0.27)
            if x + k > east or y + k > NORTH or y < 599 and x > -284 or min(near(l, c) for l in (OUT, BACK, SIDING)) < 1.9:
                continue
            s.hue = GRASS
            z = lambda x, y: LEVEL + 0.1 + max(0, (-272 - x) * 0.06) * max(0, min(1, (640 - y) / 12))
            s.face([(a, b, z(a, b)) for a, b in (clear(p) for p in ((x, y), (x + k, y), (x + k, y + k), (x, y + k)))], rng.uniform(0.96, 1.04))
    # The siding, which the map does not draw.
    for a, b in zip(SIDING[1:], SIDING[2:]):
        a, b = Vector(a), Vector(b)
        o = Vector((a.y - b.y, b.x - a.x)).normalized()
        for lo, hi, z, hue in ((-1.7, 1.7, 0.08, "#6d675f"), (-0.8, -0.66, 0.2, "#a9adb3"), (0.66, 0.8, 0.2, "#a9adb3")):
            s.hue = hue
            s.face([(*p, LEVEL + z) for p in (a + o * lo, b + o * lo, b + o * hi, a + o * hi)])
    facing_up(s, since)
    for x, y, a in ((-271.5, 641.5, 0.9), (-264.5, 648.5, 0.9), (-260.5, 627, 0.3), (-250.5, 638, 0.7), (-255.3, 614, 0.15), (-242, 614, 0.15), (-252.6, 603, 0.1), (-238.8, 603, 0.1), (-271, 627, 0.4), (-268, 608, 0.2)):
        rod(s, (x, y, LEVEL), (x, y, LEVEL + 7.2), 0.16, STEEL, 8)
        for e in (-1, 1):
            tip = Vector((x + e * 3.0 * math.cos(a), y + e * 3.0 * math.sin(a), LEVEL + 5.8))
            rod(s, (x, y, LEVEL + 6.3), tip, 0.05, STEEL, 5)
            rod(s, (x, y, LEVEL + 5.3), tip, 0.05, STEEL, 5)
    for x, y in DATA["trees"]:
        if y > 600 and -288 < x < -222 and min(near(l, (x, y)) for l in (OUT, BACK, SIDING)) > 5:
            tree(s, x, y, 4.2, floor=LEVEL, ground=lambda *_: LEVEL)


def emblem(s, w, u, z, r):
    """The M of the metro in its ring."""
    n = 28
    ring = lambda q: [(u + q * math.cos(2 * math.pi * i / n), z + q * math.sin(2 * math.pi * i / n)) for i in range(n)]
    w.frame(ring(r * 0.84), ring(r), 0.02, 0.14, BLUE)
    line = [(-0.46, -0.34), (-0.46, 0.12), (-0.38, 0.3), (-0.23, 0.36), (-0.08, 0.3), (0, 0.12), (0, -0.2), (0, 0.12), (0.08, 0.3), (0.23, 0.36), (0.38, 0.3), (0.46, 0.12), (0.46, -0.34)]
    for a, b in zip(line, line[1:]):
        d = Vector((b[0] - a[0], b[1] - a[1])).normalized() * 0.09
        o = Vector((-d.y, d.x))
        a, b = Vector(a) - d * 0.5, Vector(b) + d * 0.5
        quad = [a - o, b - o, b + o, a + o]
        w.slab([(u + r * p.x, z + r * (p.y - 0.02)) for p in quad], 0.02, 0.13, BLUE)


def hall(s):
    """White above, dark glass below. Open to the north and south, where the trains go in."""
    for i, (a, b) in enumerate(zip(RING, RING[1:] + RING[:1])):
        w, long = side_of(s, a, b)
        dx, dy = b[0] - a[0], b[1] - a[1]
        end = abs(dx) > abs(dy) and long > 20
        front = dy < 0 and long > 60
        if end and dy > 0 and a[1] < 520:  # the south end: a wall, with the tracks in a wide gap
            u = lambda x: (x - (a[0] + b[0]) / 2) / (dx / long)
            gap = (u(-238.2), u(-226.6))
            w.box((-long / 2 + gap[0]) / 2, LEVEL - 0.3, gap[0] + long / 2, 7.9, -0.3, 0, WHITE)
            w.box((long / 2 + gap[1]) / 2, LEVEL - 0.3, long / 2 - gap[1], 7.9, -0.3, 0, CONCRETE)
            w.box(sum(gap) / 2, LEVEL + 4.6, gap[1] - gap[0], 3.0, -0.3, 0, CONCRETE, 0.96)
            emblem(s, w, -long / 2 + 5.2, LEVEL + 4.9, 2.1)
            continue
        if end:  # the north end, all open below
            w.box(0, LEVEL + 4.9, long, 2.7, -0.3, 0, CONCRETE)
            w.box(-long / 2 + 1.2, LEVEL - 0.3, 2.4, 5.2, -0.3, 0, CONCRETE)
            w.box(long / 2 - 8.5, LEVEL - 0.3, 17, 5.2, -0.3, 0, CONCRETE)
            continue
        if not front:
            w.box(0, LEVEL - 0.3, long, 7.9, -0.3, 0, CONCRETE)
            continue
        # The long front on the square. It runs from the north to the south.
        w.box(0, LEVEL + 3.3, long, 4.3, -0.3, 0, WHITE)
        w.box(-8, LEVEL + 3.75, long - 22, 3.3, 0, 0.12, "#3f8fc4")
        for k in range(7):
            w.box(-long / 2 + 9 + k * 10.6, LEVEL + 3.75, 4 + 3 * (k % 2), 1.0 + 0.5 * (k % 3), 0.12, 0.14, ("#7db45a", "#94c46c", "#64a04c")[k % 3])
        letters(s, "TRINDADE", 1.7, lambda x, y: w(x - 10, LEVEL + 4.7 + y, 0.16), WHITE)
        emblem(s, w, long / 2 - 5.2, LEVEL + 5.4, 1.9)
        n = 24
        for k in range(n):
            x = -long / 2 + long * (k + 0.5) / n
            if k in (19, 20, 21):  # the way in
                continue
            w.box(x, LEVEL + 0.1, long / n - 0.12, 3.1, -1.9, -1.85, PANE, rng.uniform(0.85, 1.05))
            w.box(x - long / n / 2, LEVEL, 0.12, 3.3, -1.9, -1.78, DARK)
        for k in range(9):
            p = w(-long / 2 + 3 + k * (long - 6) / 8, 0, -0.9)
            rod(s, (p.x, p.y, LEVEL), (p.x, p.y, LEVEL + 3.4), 0.28, "#dcdad4", 10)
    # The ways of the roof, over which its glass lies.
    for t in range(1, 16):
        a = Vector((-282.9, 591.4)).lerp(Vector((-255, 500.3)), t / 16)
        b = Vector((-237.5, 598.6)).lerp(Vector((-219.3, 505.9)), t / 16)
        mid = (a + b) / 2
        s.hue = "#d9d6ce"
        s.box((mid.x, mid.y, ROOF - 0.55), ((b - a).length - 0.6, 0.35, 0.5), math.atan2(b.y - a.y, b.x - a.x))
    for r in PLATFORMS:
        prism(s, r, LEVEL - 0.2, LEVEL + 0.45, "#c3c3c0")
        # A yellow line along the edge.
    for a, b in (((-240.4, 596), (-228.4, 506)), ((-248.3, 594), (-235.8, 505)), ((-252.3, 594), (-242.4, 527)), ((-259.9, 593), (-249.9, 526))):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        inward = Vector((-d.y, d.x)) * (0.7 if a.x in (-240.4, -252.3) else -0.7)
        since = len(s.faces)
        s.hue = "#f0c419"
        s.face([(*p, LEVEL + 0.48) for p in (a + inward, b + inward, b + inward * 1.5, a + inward * 1.5)])
        facing_up(s, since)
    for k in range(6):
        p = Vector((-250.3, 590)).lerp(Vector((-240.2, 515)), k / 5)
        rod(s, (*p, LEVEL + 0.4), (*p, ROOF - 0.3), 0.42, "#e4e2dc", 12)
        p = Vector((-262.2, 590)).lerp(Vector((-252, 527)), k / 5)
        s.hue = DARK
        s.box((p.x - 0.6, p.y, LEVEL + 0.45), (0.5, 2.2, 0.5), 0.15)
        s.hue = BLUE
        s.box((p.x, p.y + 3, LEVEL + 3.2), (0.14, 2.6, 0.5), 0.15)
        rod(s, (p.x, p.y + 3, LEVEL + 3.6), (p.x, p.y + 3, ROOF - 0.3), 0.04, STEEL, 4)
    # The floor between the square and the platforms, with the stairs down to line D.
    lay(s, [(-281, 590), (-264.6, 592.6), (-254.2, 524.5), (-238.5, 503.2), (-254.5, 501)][::-1], LEVEL + 0.12, "#a9a9a6")
    for y in (575, 552, 529):
        x = -271.5 + (575 - y) * 0.31
        s.hue = "#22272b"
        s.box((x, y, LEVEL + 0.1), (3.0, 9, 0.06), 0.15)
        for k in range(8):
            s.hue = "#8f9296"
            s.box((x, y - 3.9 + k * 1.1, LEVEL + 0.17), (2.8, 0.35, 0.03), 0.15, 1 - k * 0.07)
        for e in (-1, 1):
            s.hue = STEEL
            s.box((x + e * 1.6, y, LEVEL + 0.12), (0.12, 9, 1.0), 0.15)


def glass(s):
    """The roof, to be looked through: the map shows the trains under it."""
    prism(s, RING, ROOF - 0.05, ROOF + 0.2, "#e9ecec")


def cutting(s):
    """The ramp down to the south, between walls of concrete, with the street over its end."""
    west = ((-236.4, 503), (-227.0, 445.5))
    east = ((-226.9, 503), (-216.0, 445.5))
    low = lambda p: min(LEVEL, max(0, (p.y - 446) / 58 * LEVEL)) - 0.5
    for (p, q), turned in ((west, False), (east, True)):
        a, b = Vector((*p, 0)), Vector((*q, 0))
        for i in range(10):
            u, v = a.lerp(b, i / 10), a.lerp(b, (i + 1) / 10)
            f = [(u.x, u.y, low(u)), (v.x, v.y, low(v)), (v.x, v.y, LEVEL + 0.25), (u.x, u.y, LEVEL + 0.25)]
            s.hue = CONCRETE
            s.face(f[::-1] if not turned else f, rng.uniform(0.95, 1.03))
        capped(s, p, q, lambda p: LEVEL + 0.2, 0.5, 0.9, CONCRETE)
    wall = Side(s, (0, 445.5), (0, 1))
    # Seen from the north, so to the right is west.
    x0, x1 = -227.0, -216.0
    wall.box(-(x0 + x1) / 2, 4.1, x1 - x0, 1.0, 0, 0.3, CONCRETE, 1.04)
    for k in range(5):
        y0, y1 = 445.5 - 0.8 * k, 445.5 - 0.8 * (k + 1)
        for (ax, az), (bx, bz) in (((x0, -0.5), (x0, 4.1)), ((x0, 4.1), (x1, 4.1)), ((x1, 4.1), (x1, -0.5))):
            s.hue = "#77736b"
            s.face([(ax, y0, az), (ax, y1, az), (bx, y1, bz), (bx, y0, bz)], (0.7, 0.42, 0.24, 0.12, 0.07)[k])
    s.hue = "#0d0c0b"
    s.face([(x1, 441.6, -0.5), (x0, 441.6, -0.5), (x0, 441.6, 4.1), (x1, 441.6, 4.1)])
    capped(s, (x0, 445.3), (x1, 445.3), lambda p: 5.0, 0.4, 0.9, CONCRETE)
    # The ground beside and over it.
    strip(s, [(x0 - 11, 445.5), (x1 + 11, 445.5)], [(x0 - 10, 430), (x1 + 12, 430)], GRASS, 0.12)
    strip(s, [west[0], west[1]], [(-249, 500), (-239, 445.5)], GRASS, 0.12)
    strip(s, [east[0], east[1]], [(-216, 505), (-204, 445.5)], "#c9c5ba", 0.12)
    for y, x in ((492, -231.7), (474, -228.8), (456, -225.9)):
        for e in (-1, 1):
            p = (x + e * 5.0, y)
            rod(s, (*p, LEVEL), (*p, LEVEL + 5.6), 0.14, STEEL, 6)
        rod(s, (x - 5.0, y, LEVEL + 5.2), (x + 5.0, y, LEVEL + 5.2), 0.08, STEEL, 5)


def square(s):
    """Slabs of pale granite, trees, and the round grating over line D."""
    since = len(s.faces)
    far = [(-289, 590), (-289, 492), (-262, 471)]
    front = [(-283.2, 590), (-255.2, 499.6), (-246, 470)]
    for a, b, c, d, n in ((far[0], far[1], front[1], front[0], 20), (far[1], far[2], front[2], front[1], 9)):
        a, b, c, d = (Vector(p) for p in (a, b, c, d))
        for i in range(n):
            for j in range(6):
                q = [(a.lerp(b, u / n)).lerp(d.lerp(c, u / n), v / 6) for u, v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
                s.hue = PAVING if (i + j) % 2 else "#c6c3ba"
                s.face([(*p, max(ground(*p), LEVEL if p.y > 495 else 0) + 0.1) for p in q], rng.uniform(0.98, 1.02))
    facing_up(s, since)
    c = Vector((-277.5, 517, LEVEL + 0.13))
    since = len(s.faces)
    s.hue = "#6a4a3c"
    s.face([c + Vector((4.6 * math.cos(2 * math.pi * i / 28), 4.6 * math.sin(2 * math.pi * i / 28), 0)) for i in range(28)])
    facing_up(s, since)
    for k in range(-8, 9):
        half = math.sqrt(4.5 ** 2 - (k * 0.52) ** 2)
        s.hue = "#8a6450"
        s.box((c.x + k * 0.52, c.y, LEVEL + 0.13), (0.1, 2 * half, 0.05), 0)
    for x, y in DATA["trees"]:
        if y < 600 and (x < -290 or y < 505):
            if near(OUT, (x, y)) > 6 or x > -215:
                tree(s, x, y, 5.6 if x < -290 else 4.6, ground=lambda a, b: max(ground(a, b), street(a, b) - 0.2 if y < 505 else 0))
    for x, y in ((-286, 575), (-285, 540), (-283, 503)):
        rod(s, (x, y, LEVEL), (x, y, LEVEL + 9), 0.12, STEEL, 6)
        rod(s, (x, y, LEVEL + 8.9), (x + 1.8, y, LEVEL + 9.2), 0.07, STEEL, 5)
    for x, y in ((-270, 505), (-274, 532), (-280, 553)):
        s.hue = "#dedad0"
        s.box((x, y, LEVEL + 0.05), (3.4, 0.7, 0.5), 0.3)


def viaduct(s):
    """The white road over the crossing with the Rua de Camões."""
    a, b = Vector((-398, 677, 0)), Vector((-186, 673, 0))
    n = 26
    rise = lambda t: 6.2 * min(1, t / 0.3, (1 - t) / 0.3)
    at = lambda t: (lambda p: Vector((p.x, p.y, ground(p.x, p.y) + 0.2 + rise(t))))(a.lerp(b, t))
    for i in range(n):
        p, q = at(i / n), at((i + 1) / n)
        side = Vector((0, 4.3, 0))
        s.hue = "#7e8288"
        s.face([p - side, q - side, q + side, p + side])
        for e in (-1, 1):
            o, up, down = side * e, Vector((0, 0, 0.75)), Vector((0, 0, -0.9))
            f = [p + o + down, q + o + down, q + o + up, p + o + up]
            s.hue = "#ecebe6"
            s.face(f if e < 0 else f[::-1], rng.uniform(0.98, 1.02))
            f = [p + o * 0.95 + up, q + o * 0.95 + up, q + o * 0.95, p + o * 0.95]
            s.face(f if e < 0 else f[::-1], 0.95)
            f = [p + o + up, q + o + up, q + o * 0.95 + up, p + o * 0.95 + up]
            s.face(f if e < 0 else f[::-1])
        s.hue = "#c9c7c0"
        s.face([p + side - Vector((0, 0, 0.9)), q + side - Vector((0, 0, 0.9)), q - side - Vector((0, 0, 0.9)), p - side - Vector((0, 0, 0.9))], 0.85)
        if i % 3 == 0 and 0.2 < i / n < 0.82:
            for y in (-2.2, 2.2):
                rod(s, (p.x, p.y + y, ground(p.x, p.y) - 0.5), (p.x, p.y + y, p.z - 0.8), 0.4, "#dddbd4", 10)


if __name__ == "__main__":
    put = lambda *builds: settled(lambda s: [b(s) for b in builds], *HERE)
    model("trindade", {"walls": put(mouth, cutting), "hall": put(hall), "square": put(square, lawn), "viaduct": put(viaduct), "glass": put(glass)}, seen({
        "mouth": ((-246, 606, 7), (-277, 655, 4), 66, (1200, 800)), "front": ((-287, 484, 4), (-262, 530, 4), 74, (1200, 750)), "cutting": ((-229.5, 496, 4), (-222, 446, 2), 62, (1000, 800)),
        "air": ((-330, 470, 75), (-255, 575, 0), 62, (1200, 950)), "north": ((-225, 575, 45), (-272, 655, 0), 60, (1200, 800)), "south": ((-205, 415, 30), (-240, 510, 0), 62, (1200, 800)),
    }, *HERE), soft=0.42)
