"""The monastery of Serra do Pilar on its terrace, the white buildings on the slope below it, and the trees of Jardim do Morro.

blender --background --factory-startup --python models/serra_do_pilar.py [-- --preview DIR [views]]

From photographs on Wikimedia Commons and outlines in OpenStreetMap. Run models/hill.py first: everything stands on that ground.
Metres east (+X), north (+Y) and up from the middle of the Ponte Luís I at the level of its lower deck."""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

from sculpt import Stone, export, paint, preview, rng

with open(os.path.join(ROOT, "src", "client", "hill.json"), encoding="utf8") as f:
    HILL = json.load(f)
FLOOR = 55.0
GRANITE, WHITE, TILES, GLASS, PAVING, DOOR, LEAF, LEAF2, BARK, SHADE = "#b9a98d", "#f4f2ec", "#cf7044", "#4c5a63", "#cfc8ba", "#23503e", "#7d9a5c", "#94ab69", "#8a7660", "#6f675a"
# The middle of the church, and the way its axis runs from the door to the cloister.
CHURCH, AXIS = Vector((109, -188)), math.radians(18.6)
ALONG, ASIDE = Vector((math.cos(AXIS), math.sin(AXIS))), Vector((-math.sin(AXIS), math.cos(AXIS)))
WALL = [(277, -99), (110, -152), (59, -172), (70, -223), (81, -231), (90, -265), (103, -330)]


def ground(x, y):
    w, h = HILL["size"]
    a, b = (x - HILL["from"][0]) / HILL["step"], (y - HILL["from"][1]) / HILL["step"]
    i, j = max(0, min(w - 2, int(a))), max(0, min(h - 2, int(b)))
    a, b = a - i, b - j
    g = lambda i, j: HILL["high"][j * w + i] / 10
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b


def spot(u, v, z):
    """`u` along the axis of the church and `v` to its left."""
    p = CHURCH + ALONG * u + ASIDE * v
    return Vector((p.x, p.y, FLOOR + z))


def panel(s, a, b, low, high, hue, out=0.06, tone=1.0):
    """Something flat on a wall that runs from `a` to `b`, seen with `a` on the left."""
    a, b = Vector((*a[:2], 0)), Vector((*b[:2], 0))
    n = (b - a).normalized().cross(Vector((0, 0, 1))) * out
    s.hue = hue
    s.face([a + n + Vector((0, 0, low)), b + n + Vector((0, 0, low)), b + n + Vector((0, 0, high)), a + n + Vector((0, 0, high))], tone)


def house(s, ring, base, eaves, roof, rows, every=4.2, tall=1.5, wide=1.1, feet=0.0):
    """White walls with granite at the corners and below the roof, windows, and a hipped roof of tiles.
    `ring` has four corners, anticlockwise, the first two along a long side."""
    ring = [Vector(p) for p in ring]
    for i in range(4):
        a, b = ring[i], ring[(i + 1) % 4]
        long = (b - a).length
        s.hue = WHITE
        s.face([(*a, base), (*b, base), (*b, eaves), (*a, eaves)])
        if feet:
            panel(s, a, b, base, base + feet, GRANITE, 0.12)
        panel(s, a, b, eaves - 0.7, eaves, GRANITE, 0.14)
        d = (b - a).normalized()
        for p, q in ((a, a + d * 0.9), (b - d * 0.9, b)):
            panel(s, p, q, base, eaves, GRANITE, 0.10)
        n = max(1, int((long - 2) / every))
        for z in rows:
            for k in range(n):
                m = a + d * (long / 2 + (k - (n - 1) / 2) * (long - 2) / n)
                panel(s, m - d * (wide / 2 + 0.22), m + d * (wide / 2 + 0.22), z - 0.2, z + tall + 0.2, GRANITE, 0.07)
                panel(s, m - d * wide / 2, m + d * wide / 2, z, z + tall, GLASS, 0.12)
    half = (ring[2] - ring[1]).length / 2
    d, over = (ring[1] - ring[0]).normalized(), 0.6
    side = (ring[1] - ring[2]).normalized()
    out = [ring[0] + (side - d) * over, ring[1] + (side + d) * over, ring[2] + (d - side) * over, ring[3] - (side + d) * over]
    a, b = (ring[0] + ring[3]) / 2 + d * half, (ring[1] + ring[2]) / 2 - d * half
    s.hue = TILES
    lift = lambda p, z: (*p, z)
    top, low = eaves + roof, eaves
    for f in ([lift(out[0], low), lift(out[1], low), lift(b, top), lift(a, top)], [lift(out[2], low), lift(out[3], low), lift(a, top), lift(b, top)],
              [lift(out[1], low), lift(out[2], low), lift(b, top)], [lift(out[3], low), lift(out[0], low), lift(a, top)]):
        s.face(f, 1 + rng.uniform(-0.05, 0.05))


def rim(s, r0, r1, z0, z1, hue, at=(0, 0), n=60, tone=1.0):
    """A band around an upright axis, from one radius and height to another."""
    s.hue = hue
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        p = lambda r, w, z: spot(at[0] + r * math.cos(w), at[1] + r * math.sin(w), z)
        s.face([p(r0, a, z0), p(r0, b, z0), p(r1, b, z1), p(r1, a, z1)], tone)


def cube(s, u, v, z, long, wide, high, turn=0.0, hue=GRANITE, tone=1.0, lean=1.0):
    """A block in the frame of the church, narrower by `lean` at its top."""
    s.hue = hue
    c, d = math.cos(turn), math.sin(turn)
    ring = lambda k, h: [spot(u + a * k * long / 2 * c - b * k * wide / 2 * d, v + a * k * long / 2 * d + b * k * wide / 2 * c, h) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    p, q = ring(1, z), ring(lean, z + high)
    for i in range(4):
        j = (i + 1) % 4
        s.face([p[i], p[j], q[j], q[i]], tone)
    s.face(q, tone)


def church(s):
    r = 15.4
    rim(s, r + 0.6, r + 0.6, -0.5, 1.6, GRANITE)
    rim(s, r + 0.6, r, 1.6, 1.8, GRANITE)
    rim(s, r, r, 1.8, 11.4, WHITE)
    rim(s, r, r + 0.7, 11.4, 11.7, GRANITE)
    rim(s, r + 0.7, r + 0.7, 11.7, 12.5, GRANITE)
    rim(s, r + 0.7, r - 0.3, 12.5, 12.7, GRANITE)
    rim(s, r - 0.3, r - 0.3, 12.7, 21.4, WHITE)
    rim(s, r - 0.3, r + 0.1, 21.4, 21.7, GRANITE)
    rim(s, r + 0.1, r + 0.1, 21.7, 22.8, GRANITE)
    rim(s, r + 0.1, r + 1.2, 22.8, 23.2, GRANITE)
    rim(s, r + 1.2, r + 1.2, 23.2, 23.8, GRANITE)
    rim(s, r + 1.2, r - 2.5, 23.8, 23.8, GRANITE)
    # The balustrade.
    rim(s, r + 0.6, r + 0.6, 25.1, 25.4, GRANITE)
    rim(s, r + 0.6, r + 0.2, 25.4, 25.4, GRANITE)
    rim(s, r + 0.2, r + 0.2, 25.4, 25.1, GRANITE)
    for i in range(80):
        w = 2 * math.pi * i / 80
        cube(s, (r + 0.4) * math.cos(w), (r + 0.4) * math.sin(w), 23.8, 0.28, 0.28, 1.3, w)
    for i in range(10):
        # The door is between two of the ten pilasters, on the side away from the cloister.
        w = math.pi + 2 * math.pi * (i + 0.5) / 10
        c, d = math.cos(w), math.sin(w)
        cube(s, (r + 0.35) * c, (r + 0.35) * d, 0, 1.6, 2.3, 11.8, w)
        cube(s, (r + 0.78) * c, (r + 0.78) * d, 1.9, 0.8, 1.3, 9.4, w, WHITE)
        cube(s, (r + 0.35) * c, (r + 0.35) * d, 12.6, 1.5, 1.9, 4.0, w)
        cube(s, (r + 0.35) * c, (r + 0.35) * d, 16.6, 1.8, 2.3, 0.5, w)
        cube(s, (r + 0.5) * c, (r + 0.5) * d, 17.1, 1.0, 1.0, 3.6, w, lean=0.1)
        cube(s, r * c, r * d, 16.6, 0.9, 1.7, 6.6, w)
        cube(s, (r + 0.5) * c, (r + 0.5) * d, 23.8, 1.0, 1.0, 1.9, w)
        cube(s, (r + 0.5) * c, (r + 0.5) * d, 25.7, 0.8, 0.8, 2.6, w, lean=0.1)
        # A tall window in between, and a small one below.
        v = math.pi + 2 * math.pi * i / 10
        c, d = math.cos(v), math.sin(v)
        if abs(v - 2 * math.pi) > 0.7:
            cube(s, (r - 0.42) * c, (r - 0.42) * d, 13.4, 0.8, 3.6, 6.2, v)
            cube(s, (r - 0.36) * c, (r - 0.36) * d, 13.9, 0.8, 2.3, 5.2, v, SHADE)
            if i:
                cube(s, (r - 0.2) * c, (r - 0.2) * d, 7.6, 0.8, 1.9, 2.0, v)
                cube(s, (r - 0.14) * c, (r - 0.14) * d, 8.0, 0.8, 1.1, 1.2, v, GLASS)
    # The dome: low, tiled, with ribs and a lantern.
    curve = [(r - 2.5, 23.8), (r - 2.5, 24.8), (11.6, 26.6), (9.4, 28.3), (6.6, 29.8), (3.2, 30.9)]
    for k, ((a, z), (b, y)) in enumerate(zip(curve, curve[1:])):
        rim(s, a, b, z, y, GRANITE if k == 0 else TILES, tone=1 + 0.03 * (k % 2))
    rim(s, 2.4, 2.4, 30.6, 34.2, GRANITE, n=16)
    for i in range(8):
        w = 2 * math.pi * i / 8
        cube(s, 2.36 * math.cos(w), 2.36 * math.sin(w), 31.3, 0.2, 0.8, 2.1, w, SHADE)
    rim(s, 2.4, 3.0, 34.2, 34.4, GRANITE, n=16)
    rim(s, 3.0, 2.2, 34.4, 34.8, GRANITE, n=16)
    rim(s, 2.2, 1.4, 34.8, 36.0, GRANITE, n=16)
    rim(s, 1.4, 0.1, 36.0, 36.9, GRANITE, n=16)
    cube(s, 0, 0, 36.8, 0.16, 0.16, 2.4, hue=SHADE)
    # The portal.
    f = -r - 0.7
    cube(s, f + 0.3, 0, -0.2, 2.0, 9.6, 1.6)
    cube(s, f + 0.4, 0, 0, 1.6, 8.6, 8.4)
    cube(s, f + 0.3, 0, 8.4, 2.0, 9.6, 0.7)
    cube(s, f + 0.5, 0, 9.1, 1.3, 5.2, 4.3)
    cube(s, f + 0.5, 0, 13.4, 1.5, 6.4, 0.5)
    cube(s, f + 0.5, 0, 13.9, 0.9, 3.4, 1.6, lean=0.2)
    cube(s, f + 0.5, 0, 15.2, 0.3, 0.3, 2.0)
    cube(s, f + 0.5, 0, 16.2, 0.3, 1.3, 0.3)
    cube(s, f - 0.42, 0, 0, 0.1, 2.9, 6.4, hue=DOOR)
    cube(s, f - 0.16, 0, 9.9, 0.1, 1.1, 2.4, hue=SHADE)
    for v in (-3.8, -2.4, 2.4, 3.8):
        cube(s, f - 0.6, v, 1.4, 0.65, 0.65, 7.0)


def around(s):
    # The choir behind the church, higher than the wings.
    ring = lambda u0, u1, v0, v1: [spot(u, v, 0).to_2d() for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))]
    house(s, ring(12, 36, -10, 10), FLOOR - 1, FLOOR + 16.5, 4.5, (FLOOR + 10,), 7, 2.6, 1.6)
    # The round cloister: a ring of columns under a roof.
    at = (55, 0)
    house(s, ring(36, 40, -17, 17)[1:] + ring(36, 40, -17, 17)[:1], FLOOR - 1, FLOOR + 9, 1.4, (FLOOR + 4,))
    rim(s, 18, 18, -0.5, 6.4, WHITE, at)
    rim(s, 17.8, 17.8, 6.4, -0.5, WHITE, at)
    rim(s, 17.8, 0.1, 0.15, 0.15, PAVING, at)
    rim(s, 18.4, 14.2, 6.4, 7.0, GRANITE, at)
    rim(s, 14.2, 14.2, 7.0, 5.6, GRANITE, at)
    for i in range(36):
        w = 2 * math.pi * i / 36
        cube(s, at[0] + 14.3 * math.cos(w), 14.3 * math.sin(w), 0, 0.5, 0.5, 5.7, w)
        cube(s, at[0] + 14.3 * math.cos(w), 14.3 * math.sin(w), 7.0, 0.4, 0.4, 1.3, w, lean=0.2)
    cube(s, at[0], 0, 0, 3.2, 3.2, 0.9)
    rows = (FLOOR + 3.4, FLOOR + 8.2)
    house(s, [(128, -217), (190, -196), (186, -183), (124, -204)], FLOOR - 1, FLOOR + 12, 3.6, rows, tall=2.0, wide=1.3, feet=3.6)
    house(s, [(121, -171), (175, -153), (170, -138), (116, -156)], FLOOR - 1, FLOOR + 10.5, 3.6, rows[:1] + (FLOOR + 7.4,), feet=1.6)
    # The long barracks, with small gables on the side of the river.
    house(s, [(175, -153), (282, -118), (277, -102), (170, -138)], FLOOR - 1, FLOOR + 6.2, 3.4, (FLOOR + 2.6,), feet=1.2)
    a, b = Vector((170, -138)), Vector((277, -102))
    d = (b - a).normalized()
    n = Vector((-d.y, d.x))
    for k in range(5):
        m = a + d * (12 + 22 * k)
        s.hue = WHITE
        p, q = m + d * 2 + n * 0.5, m - d * 2 + n * 0.5
        low, high = FLOOR - 1, FLOOR + 7.4
        s.face([(*p, low), (*q, low), (*q, high), (*m + n * 0.5, high + 1.4), (*p, high)])
        for e in (p, q):
            s.face([(*e, low), (*(e - n * 3), low), (*(e - n * 3), high), (*e, high)] if e is q else [(*(e - n * 3), low), (*e, low), (*e, high), (*(e - n * 3), high)])
        s.hue = TILES
        s.face([(*p, high), (*(m + n * 0.5), high + 1.4), (*(m - n * 3), high + 1.4), (*(p - n * 3), high)])
        s.face([(*(m + n * 0.5), high + 1.4), (*q, high), (*(q - n * 3), high), (*(m - n * 3), high + 1.4)])
        panel(s, p - d * 1.4, q + d * 1.4, FLOOR + 2.4, FLOOR + 5, GLASS, 0.1)
    # The old chapel beside the church, and the bell tower at its end.
    u0, v0 = -3.5, 27.5
    chapel = ring(u0 + 3, u0 + 12, 15.5, v0 + 3)
    s.hue = WHITE
    for i in range(4):
        p, q = chapel[i], chapel[(i + 1) % 4]
        s.face([(*p, FLOOR - 1), (*q, FLOOR - 1), (*q, FLOOR + 10.5), (*p, FLOOR + 10.5)])
    p, q, t, w = chapel
    e, g = (p + w) / 2, (q + t) / 2
    s.face([(*w, FLOOR + 10.5), (*p, FLOOR + 10.5), (*e, FLOOR + 15)])
    s.face([(*q, FLOOR + 10.5), (*t, FLOOR + 10.5), (*g, FLOOR + 15)])
    s.hue = TILES
    s.face([(*p, FLOOR + 10.5), (*q, FLOOR + 10.5), (*g, FLOOR + 15), (*e, FLOOR + 15)])
    s.face([(*t, FLOOR + 10.5), (*w, FLOOR + 10.5), (*e, FLOOR + 15), (*g, FLOOR + 15)])
    panel(s, w, p, FLOOR + 9.4, FLOOR + 10.5, GRANITE, 0.15)
    m, d = (w + p) / 2, (p - w).normalized()
    panel(s, m - d * 1.5, m + d * 1.5, FLOOR, FLOOR + 5, GRANITE, 0.12)
    panel(s, m - d * 1.0, m + d * 1.0, FLOOR, FLOOR + 4, DOOR, 0.2)
    panel(s, m - d * 1.3, m + d * 1.3, FLOOR + 11, FLOOR + 12.8, SHADE, 0.1)
    cube(s, u0, v0, -1, 7, 7, 14)
    cube(s, u0, v0, 13, 7.6, 7.6, 0.6)
    cube(s, u0, v0, 13.6, 6.8, 6.8, 5.2)
    cube(s, u0, v0, 18.8, 7.8, 7.8, 0.7)
    for k in range(4):
        w = math.pi / 2 * k
        c, d = math.cos(w), math.sin(w)
        for v in (-1.35, 1.35):
            cube(s, u0 + 3.42 * c - v * d, v0 + 3.42 * d + v * c, 14.4, 0.12, 1.6, 3.4, w, SHADE)
        cube(s, u0 + 3.3 * c - 3.3 * d, v0 + 3.3 * d + 3.3 * c, 19.5, 0.8, 0.8, 1.9, 0, lean=0.2)
    rim(s, 2.8, 2.5, 19.5, 21.0, WHITE, (u0, v0), 16)
    rim(s, 2.5, 1.4, 21.0, 22.2, WHITE, (u0, v0), 16)
    rim(s, 1.4, 0.1, 22.2, 22.6, WHITE, (u0, v0), 16)
    cube(s, u0, v0, 22.5, 0.5, 0.5, 1.4)


def terrace(s):
    """The walls, with blind arches one above the other, and the paving in front of the church."""
    for k, (a, b) in enumerate(zip(WALL, WALL[1:])):
        a, b = Vector(a), Vector(b)
        # Seen from outside, `a` is on the left.
        d, long = (b - a).normalized(), (b - a).length
        n = Vector((d.y, -d.x))
        bays = max(1, round(long / 5.6))
        for i in range(bays):
            p, q = a + d * long * i / bays, a + d * long * (i + 1) / bays
            low = min(ground(*(p + n * 5)), ground(*(q + n * 5)), FLOOR - 2) - 3
            s.hue = GRANITE
            s.face([(*p, low), (*q, low), (*q, FLOOR + 1.1), (*p, FLOOR + 1.1)], 1 + rng.uniform(-0.05, 0.05))
            s.face([(*p, FLOOR + 1.1), (*q, FLOOR + 1.1), (*(q - n * 0.7), FLOOR + 1.1), (*(p - n * 0.7), FLOOR + 1.1)])
            s.face([(*q, FLOOR), (*p, FLOOR), (*p, FLOOR + 1.1), (*q, FLOOR + 1.1)])
            if k == 0 and i < bays * 0.8:
                continue
            for f in range(3):
                top = FLOOR - 1.0 - 5.0 * f
                if top - 3.8 < low + 3.5:
                    break
                m, w = (p + q) / 2, 1.85
                arch = [(-w, -3.8), (w, -3.8)] + [(w * math.cos(t), -w + w * math.sin(t)) for t in (math.pi * j / 6 for j in range(7))]
                s.hue = SHADE
                s.face([(*(m + d * x + n * 0.08), top + z) for x, z in arch], 0.8)
            s.hue = GRANITE
            for x0, x1 in ((p - d * 0.6, p + d * 0.6),):
                s.face([(*(x0 + n * 0.5), low), (*(x1 + n * 0.5), low), (*(x1 + n * 0.5), FLOOR - 0.4), (*(x0 + n * 0.5), FLOOR - 0.4)], 1.06)
                s.face([(*(x1 + n * 0.5), low), (*x1, low), (*x1, FLOOR - 0.4), (*(x1 + n * 0.5), FLOOR - 0.4)], 0.9)
                s.face([(*x0, low), (*(x0 + n * 0.5), low), (*(x0 + n * 0.5), FLOOR - 0.4), (*x0, FLOOR - 0.4)], 0.9)
    s.hue = PAVING
    z = FLOOR + 0.12
    s.face([(*p, z) for p in ((110, -152), (59, -172), (70, -223), (81, -231), (128, -217), (124, -165))])
    # What the ground leaves open behind the other walls.
    s.hue = "#dfe3d0"
    s.face([(*p, z - 0.05) for p in ((81, -231), (90, -265), (103, -330), (125, -330), (110, -265), (103, -224))])
    s.hue = PAVING
    s.face([(*p, z - 0.05) for p in ((110, -152), (116, -156), (170, -138), (277, -102), (277, -99))])


def below(s):
    """The long white buildings on the slope, now a hotel, in steps. The highest is beside the bridge."""
    d = Vector((math.cos(math.radians(33)), math.sin(math.radians(33))))
    n = Vector((-d.y, d.x))
    o = Vector((66, -156))
    for u0, u1, v0, v1, base, eaves in ((22, 100, 0, 11, 12, 33), (18, 92, 11, 22, 6, 27.5), (14, 66, 22, 32, 3, 22)):
        ring = [o + d * u0 + n * v0, o + d * u1 + n * v0, o + d * u1 + n * v1, o + d * u0 + n * v1]
        house(s, ring, base, eaves, 2.4, [eaves - 2.9 - 3.6 * k for k in range(4) if eaves - 3.5 - 3.6 * k > base], 4.6, 1.5, 1.1)
    house(s, [(49, -160), (62, -158), (74, -149), (52, -141)], 10, 38.5, 1.8, (34.5, 30, 26), 3.4, 2.2, 1.3)


def tree(s, x, y, size, palm=False, floor=0.0):
    z = max(floor, ground(x, y)) - 0.3
    s.hue = BARK
    high = size * (1.9 if palm else 0.75)
    ring = lambda r, h: [(x + r * math.cos(w), y + r * math.sin(w), z + h) for w in (math.pi / 2.5 * i for i in range(5))]
    s.loft([ring(0.28, 0), ring(0.2, high)], 1, lid=False)
    if palm:
        s.hue = LEAF
        for i in range(9):
            w = 2 * math.pi * i / 9 + rng.uniform(-0.2, 0.2)
            c, d = Vector((math.cos(w), math.sin(w), 0)), Vector((-math.sin(w), math.cos(w), 0))
            o = Vector((x, y, z + high))
            m, e = o + c * size * 0.45 + Vector((0, 0, 0.7)), o + c * size * 0.85 - Vector((0, 0, 0.9))
            for f in ([o, m - d * 0.5, e, m + d * 0.5], [o, m + d * 0.5, e, m - d * 0.5]):
                s.face(f, 1 + rng.uniform(-0.1, 0.1))
        return
    s.hue = rng.choice((LEAF, LEAF2))
    turn = rng.uniform(0, 1)
    rings = []
    for k in range(5):
        t = math.pi * (k + 0.35) / 4.7
        r = size * 0.52 * math.sin(t)
        rings.append([(x + r * rng.uniform(0.86, 1.14) * math.cos(w + turn), y + r * rng.uniform(0.86, 1.14) * math.sin(w + turn), z + high + size * 0.42 * (1 - math.cos(t))) for w in (2 * math.pi * i / 8 for i in range(8))])
    s.loft(rings, 1, tones=0.06)
    s.face(rings[0][::-1], 0.8)


def garden(s):
    """Trees in Jardim do Morro (way 98836111), on the terrace and along the avenue. Where exactly is made up."""
    park = [(23, -208), (-30, -263), (-43, -283), (-46, -307), (-41, -330), (-25, -351), (-10, -360), (65, -400), (74, -385), (52, -298), (34, -212)]
    def within(x, y, by):
        odd = False
        for (ax, ay), (bx, by_) in zip(park, park[1:] + park[:1]):
            f = min(1, max(0, ((x - ax) * (bx - ax) + (y - ay) * (by_ - ay)) / ((bx - ax) ** 2 + (by_ - ay) ** 2)))
            if math.hypot(x - ax - f * (bx - ax), y - ay - f * (by_ - ay)) < by:
                return False
            if (ay > y) != (by_ > y) and x < (bx - ax) * (y - ay) / (by_ - ay) + ax:
                odd = not odd
        return odd
    placed = []
    for _ in range(4000):
        if len(placed) == 46:
            break
        x, y = rng.uniform(-46, 74), rng.uniform(-400, -208)
        # The lawn in the middle is where people sit and watch the sun go down.
        if within(x, y, 5) and math.hypot(x - 0, y + 285) > 21 and all(math.hypot(x - a, y - b) > 8.5 for a, b in placed):
            placed.append((x, y))
            tree(s, x, y, rng.uniform(6, 10), palm=len(placed) % 6 == 0)
    # In front of the church, where bare plane trees stand in the photographs.
    for x, y in ((66, -178), (69, -192), (72, -206), (76, -219), (88, -224), (101, -221)):
        tree(s, x, y, 7, floor=FLOOR)
    for k in range(9):
        tree(s, 99 + 1.9 * k, -240 - 11 * k, rng.uniform(6.5, 9), floor=FLOOR)


def build():
    s = Stone()
    s.hue = GRANITE
    church(s)
    around(s)
    terrace(s)
    below(s)
    garden(s)
    return s.finish("serra")


VIEWS = {
    "door": ((80, -199, FLOOR + 1.7), (106, -189, FLOOR + 12), 80, (1280, 720)), "river": ((-130, 190, 58), (130, -165, 46), 40, (1280, 720)),
    "garden": ((5, -300, 48), (75, -200, 56), 70, (1100, 720)), "air": ((-60, -330, 150), (130, -190, 50), 50, (1100, 800)),
}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    serra = build()
    white = Vector((1, 1, 1))
    paint([(serra, lambda p, n, sky: white * (0.6 + 0.4 * sky))])
    export([serra], os.path.join(ROOT, "public", "models", "serra-do-pilar.glb"))
    if "--preview" in args:
        # Only for the pictures.
        w, h = HILL["size"]
        mesh = bpy.data.meshes.new("hill")
        mesh.from_pydata([(HILL["from"][0] + HILL["step"] * i, HILL["from"][1] + HILL["step"] * j, HILL["high"][j * w + i] / 10) for j in range(h) for i in range(w)], [],
                         [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i) for j in range(h - 1) for i in range(w - 1)])
        color = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        color.data.foreach_set("color", [0.5, 0.55, 0.42, 1] * len(mesh.loops))
        bpy.context.scene.collection.objects.link(bpy.data.objects.new("hill", mesh))
        i = args.index("--preview")
        preview(args[i + 1], VIEWS, args[i + 2:])


main()
