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
from mathutils.geometry import tessellate_polygon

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
# Platform 1, and the one between 2 and 3, which is one floor with the hall by the square and goes round the end of the siding.
ONE = [(-228.5, 504.6), (-219.5, 506.2), (-220.5, 512.3), (-214.4, 513.2), (-216.5, 527.7), (-222.8, 526.8), (-230, 574), (-234, 574), (-237.5, 597), (-240.6, 597)]
ISLAND = [(-254.5, 501.2), (-234.3, 504), (-247.3, 595), (-256.6, 595), (-250.7, 558), (-245.8, 525), (-248.5, 524.5), (-260, 594), (-281.8, 590.6)]
# How high they are.
FLAT = LEVEL + 0.45


def plan(x, y):
    """From the plan in src/shared/trindade.ts, which counts from the middle of the station."""
    return x - 242.9, y + 522.6


# The stairs down to the hall below, as that plan has them: foot, top, half their width, and what lies side by side in them, each so far
# left of the middle on the way up and so wide.
STEPS, UPWARD, DOWNWARD = "steps", "up", "down"
MAIN = (plan(-17.5, 9), plan(-14.4, -2.1), 2.95, [(STEPS, 1.65, 2.4), (DOWNWARD, -0.4, 1.0), (UPWARD, -2.1, 1.0)])
MIDDLE = (plan(-1.7, 19.6), plan(-0.5, 10.1), 1.5, [(STEPS, 0, 2.7)])
MIDDLE_NORTH = (plan(-1.5, 24.5), plan(-2.9, 34), 1.5, [(STEPS, 0, 2.7)])
FIRST = (plan(13.5, 19.1), plan(14.9, 9.5), 1.7, [(DOWNWARD, 0.8, 1.0), (UPWARD, -0.8, 1.0)])
FLIGHTS = [MAIN, MIDDLE, MIDDLE_NORTH, FIRST]
DEEP = 5.4


def on(flight, f, left=0.0):
    """A place on a flight: `f` of the way up, and so far left of its middle."""
    a, b = Vector(flight[0]), Vector(flight[1])
    d = (b - a).normalized()
    return a.lerp(b, f) + Vector((-d.y, d.x)) * left


def opening(flight):
    return [tuple(on(flight, f, left)) for f, left in ((0, flight[2]), (0, -flight[2]), (1, -flight[2]), (1, flight[2]))]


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
        w.box(-8.5, LEVEL + 3.5, long - 23, 3.9, 0, 0.12, "#5d4438")
        for k in range(36):
            w.box(-long / 2 + 3.9 + k * 2.0, LEVEL + 3.52, 0.05, 3.86, 0.12, 0.14, "#4b362c")
        letters(s, "TRINDADE", 1.7, lambda x, y: w(x - 10, LEVEL + 4.6 + y, 0.17), "#f4efe4")
        emblem(s, w, long / 2 - 10.5, LEVEL + 5.45, 2.08)
        n = 24
        for k in range(n):
            x = -long / 2 + long * (k + 0.5) / n
            if k in (19, 20, 21):  # the way in
                continue
            w.box(x, LEVEL + 0.1, long / n - 0.12, 3.1, -0.65, -0.6, PANE, rng.uniform(0.85, 1.05))
            w.box(x - long / n / 2, LEVEL, 0.12, 3.3, -0.65, -0.55, DARK)
        for k in range(9):
            p = w(-long / 2 + 3 + k * (long - 6) / 8, 0, -0.26)
            rod(s, (p.x, p.y, LEVEL), (p.x, p.y, LEVEL + 3.4), 0.26, "#dcdad4", 10)
    # The ways of the roof, over which its glass lies.
    for t in range(1, 16):
        a = Vector((-282.9, 591.4)).lerp(Vector((-255, 500.3)), t / 16)
        b = Vector((-237.5, 598.6)).lerp(Vector((-219.3, 505.9)), t / 16)
        mid = (a + b) / 2
        s.hue = "#d9d6ce"
        s.box((mid.x, mid.y, ROOF - 0.55), ((b - a).length - 0.6, 0.35, 0.5), math.atan2(b.y - a.y, b.x - a.x))
    for ring, flights in ((ONE, [FIRST]), (ISLAND, [MAIN, MIDDLE, MIDDLE_NORTH])):
        s.hue = "#c3c3c0"
        for a, b in zip(ring, ring[1:] + ring[:1]):
            s.face([(*a, LEVEL - 0.2), (*b, LEVEL - 0.2), (*b, FLAT), (*a, FLAT)], 0.85)
        since = len(s.faces)
        rings = [ring] + [opening(f) for f in flights]
        flat = [p for one in rings for p in one]
        for tri in tessellate_polygon([[Vector((*p, 0)) for p in one] for one in rings]):
            s.face([(*flat[k], FLAT) for k in tri])
        facing_up(s, since)
    # The map draws no rails where the tunnel to the south begins, which is in here.
    since = len(s.faces)
    for line in (OUT, BACK):
        a, b = (Vector(line[k]) for k in (-3, -2))
        d = (b - a).normalized()
        a, b = b - d * 47, b - d * 14
        o = Vector((-d.y, d.x))
        for lo, hi, z, hue in ((-1.75, 1.75, 0.14, "#85868a"), (-0.8, -0.66, 0.24, "#b4b8bd"), (0.66, 0.8, 0.24, "#b4b8bd")):
            s.hue = hue
            s.face([(*p, LEVEL + z + (0.01 if line is OUT and hi > 1 else 0)) for p in (a + o * lo, b + o * lo, b + o * hi, a + o * hi)])
    s.hue = PAVING
    s.face([(x, y, LEVEL + 0.1) for x, y in ((-283.2, 590), (-255.2, 499.6), (-254, 501), (-281.4, 591))])
    facing_up(s, since)
    # A yellow line along each edge.
    for a, b, way in (((-240.2, 596), (-228.7, 506), 1), ((-247.1, 594), (-234.6, 506), -1), ((-256.3, 594), (-250.5, 558), 1), ((-250.5, 558), (-245.6, 526), 1), ((-259.9, 593), (-249.1, 526), -1)):
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        inward = Vector((-d.y, d.x)) * 0.45 * way
        since = len(s.faces)
        s.hue = "#f0c419"
        s.face([(*p, FLAT + 0.03) for p in (a + inward, b + inward, b + inward * 1.5, a + inward * 1.5)])
        facing_up(s, since)
    # Round columns with screens on them, and rows of lamps over the platforms.
    for x, y in ((-250.9, 591), (-248.8, 580.6), (-246.3, 564.6), (-242.8, 544.4), (-240.5, 514.6)):
        rod(s, (x, y, FLAT - 0.05), (x, y, ROOF - 0.3), 0.42, "#e4e2dc", 14)
        for e in (-1, 1):
            s.hue = "#20262c"
            s.box((x + 0.1 * e, y + 0.5 * e, LEVEL + 3.1), (1.5, 0.12, 0.85), 0.15)
            s.hue = "#8fd0e8"
            s.box((x + 0.1 * e, y + 0.57 * e, LEVEL + 3.17), (1.35, 0.03, 0.7), 0.15)
    for a, b in (((-253.6, 591), (-242.6, 522)), ((-249.0, 591), (-237.6, 512)), ((-238.9, 591), (-228.2, 512))):
        a, b = Vector(a), Vector(b)
        for k in range(14):
            p = a.lerp(b, (k + 0.5) / 14)
            s.hue = "#fffdf4"
            s.box((p.x, p.y, ROOF - 0.95), (0.22, 4.2, 0.1), math.atan2(b.x - a.x, a.y - b.y))
    indoors(s)
    for flight in FLIGHTS:
        rails(s, flight)


def railing(flight):
    """The sides of an opening that have a railing of glass: all but the one where its top is."""
    a, b, c, d = opening(flight)
    return [(b, a), (c, b), (a, d)]


def rails(s, flight):
    for a, b in railing(flight):
        if flight is FIRST and a == opening(flight)[2]:
            # Here it is a wall with tiles.
            a, b = Vector(a), Vector(b)
            mid = (a + b) / 2
            s.hue = "#cfe3db"
            s.box((mid.x, mid.y, FLAT), ((b - a).length + 1.2, 0.18, 1.15), math.atan2(b.y - a.y, b.x - a.x))
            continue
        rod(s, (*a, FLAT + 1.08), (*b, FLAT + 1.08), 0.04, STEEL, 5)
        for p in (a, b):
            rod(s, (*p, FLAT), (*p, FLAT + 1.08), 0.045, STEEL, 5)
    d = (Vector(flight[1]) - Vector(flight[0])).normalized()
    turn = math.atan2(d.y, d.x)
    for kind, left, wide in flight[3]:
        top = on(flight, 1, left) + d * 0.12
        if kind == STEPS:
            s.hue = "#f0c419"
            s.box((top.x, top.y, FLAT), (0.14, wide, 0.03), turn)
            continue
        # The plate one steps onto, and the black handrails that come round to it.
        plate = top + d * 0.5
        s.hue = "#8b9094"
        s.box((plate.x, plate.y, FLAT), (1.1, wide, 0.03), turn)
        for e in (-1, 1):
            at = on(flight, 1, left + e * (wide / 2 + 0.07))
            line = [at - d * 0.1 + d * x for x in (0, 0.95, 1.12, 0.95)]
            tube(s, [(*p, FLAT + z) for p, z in zip(line, (0.93, 0.93, 0.6, 0.25))], 0.06, "#1b1d20", 5)
            foot = at + d * 0.45
            s.hue = "#9aa0a5"
            s.box((foot.x, foot.y, FLAT), (1.0, 0.13, 0.26), turn)


def indoors(s):
    """What stands in the hall: the shop for tickets over the stairs, the wall behind platform 3, posts to hold one's card to, machines, and the end of the siding."""
    shop = [plan(-21.3, 9.6), plan(-10.9, 9.6), plan(-10.9, 21), plan(-23.3, 21)]
    prism(s, shop, FLAT, FLAT + 3.5, "#dfe2e2")
    w, long = side_of(s, shop[0], shop[1])
    w.box(0, FLAT + 0.8, long - 0.3, 2.5, 0, 0.06, "#1d4f93")
    w.box(0, FLAT + 0.9, long - 0.8, 1.3, 0.06, 0.1, "#9cc3d6")
    letters(s, "andante", 0.62, lambda x, y: w(x, FLAT + 2.42 + y, 0.12), WHITE)
    w, long = side_of(s, shop[1], shop[2])
    w.box(0, FLAT + 0.7, long - 1.5, 2.1, 0, 0.06, "#9cc3d6")
    # Rooms between platform 3 and the square. Their wall has benches, and the name of the station.
    rooms = [shop[2], plan(-13.6, 36), plan(-20, 69.2), (-280.6, 589.8), shop[3]]
    prism(s, rooms, FLAT, FLAT + 3.4, "#d3d4d0")
    for a, b in zip(rooms, rooms[1:3]):
        w, long = side_of(s, a, b)
        n = round(long / 8)
        for k in range(n):
            u = long * ((k + 0.5) / n - 0.5)
            if k % 2:
                w.box(u, FLAT + 2.1, 2.9, 0.55, 0, 0.08, "#17305e")
                letters(s, "Trindade", 0.27, lambda x, y: w(x + u, FLAT + 2.24 + y, 0.1), WHITE)
            else:
                w.box(u, FLAT + 0.9, 3.4, 1.9, 0, 0.06, ("#b9c95a", "#d8743a", "#4f93b8")[k // 2 % 3])
            s.hue = DARK
            p = w(u, 0, 0.45)
            s.box((p.x, p.y, FLAT), (2.4, 0.5, 0.48), math.atan2(w.along.y, w.along.x))
    for k in range(5):
        x = -9.2 + 2.8 * k
        x, y = plan(x, -5.2 + (x + 9.2) * 0.12)
        s.hue = "#8d9398"
        s.box((x, y, FLAT), (0.18, 0.14, 1.1))
        s.hue = "#f5c518"
        s.box((x, y, FLAT + 0.95), (0.3, 0.26, 0.42))
    for x in (-7.7, -5.5, -3.2, 0.2):
        x, y = plan(x, -17.2 + (x + 7.7) * 0.15)
        s.hue = "#1c2a6b"
        s.box((x, y, FLAT), (0.95, 0.6, 1.9), 0.15)
        s.hue = "#9fd8ff"
        s.box((x - 0.05, y + 0.31, FLAT + 1.1), (0.5, 0.04, 0.4), 0.15)
    x, y = plan(-4.1, 3.9)
    s.hue = "#e8661b"
    s.box((x, y, LEVEL), (2.0, 0.6, 1.25), 0.1)
    # The sign over the stairs.
    a, b = plan(-17.4, -4.2), plan(-10.8, -3.2)
    w, long = side_of(s, a, b)
    w.box(0, FLAT + 3.1, long, 0.68, -0.05, 0.05, "#eceeed")
    for k, hue in enumerate(("#199fda", "#c63920", "#a3be31", "#ee731c")):
        w.disc(-long / 2 + 0.5 + k * 1.5, FLAT + 3.61, 0.13, 0.05, 0.07, hue, 10)
    for k, hue in enumerate(("#ebbc14", "#ebbc14", "#736eb0")):
        w.disc(-long / 2 + 0.5 + k * 2.2, FLAT + 3.27, 0.13, 0.05, 0.07, hue, 10)


def holes(s):
    """Where one looks down the stairs. The map lets one see through its hill there: see src/client/landmarks.ts."""
    since = len(s.faces)
    for flight in FLIGHTS:
        lay(s, opening(flight), FLAT + 0.005, WHITE)
    facing_up(s, since)


def pits(s):
    """The stairs themselves, below the ground."""
    low = FLAT - DEEP
    n = 24
    for flight in FLIGHTS:
        half = flight[2]
        a, b, c, d = opening(flight)
        for p, q, hue in ((a, d, "#dcdfdc"), (c, b, "#d2d6d4"), (b, a, "#c9cdcb")):
            for k in range(6):
                s.hue = hue if k > 2 or p != b else "#5c6062"
                s.face([(*p, low + DEEP * k / 6), (*q, low + DEEP * k / 6), (*q, low + DEEP * (k + 1) / 6), (*p, low + DEEP * (k + 1) / 6)], 0.62 + 0.4 * k / 6)
        bar = lambda f, left, z: (*on(flight, f, left), low + DEEP * f + z)
        s.hue = "#5d6164"
        s.face([bar(0, half, -0.25), bar(0, -half, -0.25), bar(1, -half, -0.25), bar(1, half, -0.25)], 0.7)
        for kind, left, wide in flight[3]:
            l, r = left + wide / 2, left - wide / 2
            for k in range(n):
                f, g = k / n, (k + 1) / n
                z = low + DEEP * g - (0 if k < n - 1 else 0.02)
                light = 0.6 + 0.45 * g
                s.hue = "#8a8e91" if kind == STEPS else "#50555a"
                s.face([(*on(flight, f, l), z), (*on(flight, f, r), z), (*on(flight, g, r), z), (*on(flight, g, l), z)], light)
                s.hue = "#6b6f72" if kind == STEPS else "#33373b"
                s.face([(*on(flight, f, l), z - DEEP / n), (*on(flight, f, r), z - DEEP / n), (*on(flight, f, r), z), (*on(flight, f, l), z)], light)
            for e in (-1, 1):
                at = left + e * (wide / 2 + (0.07 if kind != STEPS else -0.06))
                rod(s, bar(0, at, 0.93), bar(0.99, at, 0.93), 0.06 if kind != STEPS else 0.035, "#1b1d20" if kind != STEPS else STEEL, 5)
                if kind != STEPS:
                    s.hue = "#9aa0a5"
                    s.face([bar(0, at, 0), bar(1, at, 0), bar(1, at, 0.35), bar(0, at, 0.35)])


def glass(s):
    """The roof, to be looked through: the map shows the trains under it."""
    prism(s, RING, ROOF - 0.05, ROOF + 0.2, "#e9ecec")
    # Around the stairs, too.
    for flight in FLIGHTS:
        for a, b in railing(flight):
            if flight is not FIRST or a != opening(flight)[2]:
                s.hue = "#a9d6d0"
                s.face([(*a, FLAT + 0.05), (*b, FLAT + 0.05), (*b, FLAT + 1.05), (*a, FLAT + 1.05)])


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
    model("trindade", {"walls": put(mouth, cutting), "hall": put(hall), "square": put(square, lawn), "viaduct": put(viaduct), "opening": put(holes), "pit": put(pits), "glass": put(glass)}, seen({
        "mouth": ((-246, 606, 7), (-277, 655, 4), 66, (1200, 800)), "front": ((-287, 484, 4), (-262, 530, 4), 74, (1200, 750)), "cutting": ((-229.5, 496, 4), (-222, 446, 2), 62, (1000, 800)),
        "stairs": ((-252, 503, 14), (-253, 532, 3), 66, (1200, 900)), "island": ((-236, 520, 15), (-243, 546, 3), 62, (1200, 900)),
        "air": ((-330, 470, 75), (-255, 575, 0), 62, (1200, 950)), "north": ((-225, 575, 45), (-272, 655, 0), 60, (1200, 800)), "south": ((-205, 415, 30), (-240, 510, 0), 62, (1200, 800)),
    }, *HERE), soft=0.42)
