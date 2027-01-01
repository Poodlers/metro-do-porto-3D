"""The Castelo do Queijo, properly Forte de São Francisco Xavier, on its rock by the sea.

  blender --background --factory-startup --python models/castelo_do_queijo.py -- [--preview DIR [view ...]]

Our own model. The outline comes from OpenStreetMap (way 160503628), the rest from photographs. Metres, +X east and +Y
north of 41.1686, -8.6900.
"""
import math
import os
import sys

from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import DARK, LIME, Side, arch, band, hipped, lay, model, prism, rod, sides, wider  # noqa: E402
from sculpt import rng  # noqa: E402

WALL, WARM, PAVING, TILE, ROCK, GRASS = "#a99d86", "#b9a778", "#c0b6a2", "#b85c3c", "#8d7f6c", "#93b272"
# Counter-clockwise, from the corner in the north-west. The gate is in the recess towards the land.
RING = [(-9.2, 12), (-15.3, -12.6), (7.3, -32), (10.4, -15), (5.7, -12.8), (9.8, -4.4), (14, 3.9), (18.7, 1.7), (31.5, 15.9), (6.5, 22.2)]
TURRETS = [(-9.2, 12), (-15.3, -12.6), (7.3, -32), (31.5, 15.9)]
FLOOR, TOP = 6.4, 7.7
HOUSE = [(-5.5, 9.2), (-10.3, -9.6), (-2.8, -11.5), (2, 7.3)]


def walls(s):
    foot = wider(RING, 1.3)
    steps = [(foot, 0), (wider(RING, 0.65), 3.2), (wider(RING, 0.1), FLOOR - 0.25)]
    for (a, za), (b, zb) in zip(steps, steps[1:]):
        for i in range(len(RING)):
            j = (i + 1) % len(RING)
            n = max(2, round(math.dist(a[i], a[j]) / 2.4))
            rows = 3
            at = lambda u, v: [(a[i][k] + (a[j][k] - a[i][k]) * u) * (1 - v) + (b[i][k] + (b[j][k] - b[i][k]) * u) * v for k in (0, 1)] + [za + (zb - za) * v]
            for r in range(rows):
                for k in range(n):
                    s.hue = WARM if noise.noise(Vector((k * 0.7, i * 3.1, r))) > 0.3 else WALL
                    s.face([at(k / n, r / rows), at((k + 1) / n, r / rows), at((k + 1) / n, (r + 1) / rows), at(k / n, (r + 1) / rows)], 1 + rng.uniform(-0.09, 0.09))
    band(s, RING, FLOOR - 0.25, 0.35, 0.35, WALL, 1.1)
    # The parapet, yellow with lichen.
    inner = wider(RING, -0.8)
    prism(s, wider(RING, 0.02), FLOOR, TOP, WARM, 1.04, lid=False)
    for a, b, c, d in zip(RING, RING[1:] + RING[:1], inner[1:] + inner[:1], inner):
        s.hue = WARM
        s.face([(*a, TOP), (*b, TOP), (*c, TOP - 0.15), (*d, TOP - 0.15)], 1.1)
        s.face([(*c, FLOOR), (*d, FLOOR), (*d, TOP - 0.15), (*c, TOP - 0.15)], 0.95)
    lay(s, inner, FLOOR + 0.02, PAVING)


def turret(s, x, y):
    out = Vector((x - 3, y + 2, 0)).normalized()
    x, y = x + out.x * 0.5, y + out.y * 0.5
    s.hue = WALL
    s.round([(0.25, 2.9), (0.6, 3.7), (0.8, 3.9), (1.05, 4.7), (1.3, 4.9), (1.4, 5.6)], 16, (x, y), 3)
    s.round([(1.25, 5.6), (1.25, 9), (1.55, 9.1), (1.55, 9.4)], 16, (x, y), 2, tones=0.1)
    s.hue = WARM
    s.round([(1.4, 9.4), (1.32, 9.9), (1.02, 10.5), (0.55, 10.9), (0.2, 11.05), (0.13, 11.3), (0.25, 11.5), (0.2, 11.75), (0.02, 11.9)], 16, (x, y), 3)
    for turn in (-60, 0, 60):
        a = math.atan2(out.y, out.x) + math.radians(turn)
        Side(s, (x, y), (math.cos(a), math.sin(a))).box(0, 7.2, 0.28, 0.9, 1.1, 1.29, DARK)


def house(s):
    a, b, c, d = HOUSE
    prism(s, HOUSE, FLOOR, FLOOR + 3.3, LIME)
    band(s, HOUSE, FLOOR + 3.2, 0.25, 0.25, WALL)
    lerp = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
    z = FLOOR + 3.45
    # Tiles at both ends and glass in the middle.
    hipped(s, d, a, lerp(a, b, 0.34), lerp(d, c, 0.34), z, 1.7, TILE, 0.3)
    hipped(s, c, lerp(c, d, 0.34), lerp(b, a, 0.34), b, z, 1.7, TILE, 0.3)
    hipped(s, lerp(a, b, 0.36), lerp(b, a, 0.36), lerp(c, d, 0.36), lerp(d, c, 0.36), z, 0.9, "#9fb9bd", 0, (True, True))
    for k, (side, long) in enumerate(sides(s, HOUSE)):
        n = 6 if long > 12 else 2
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            door = k == 2 and i in (1, 4)
            side.opening(u, FLOOR + (0.05 if door else 1.1), 1.0, 2.3 if door else 1.4, False, 0.18, 0.1, WALL, "#4d5a5e")


def gate(s):
    a, b = Vector((9.8, -4.4, 0)), Vector((5.7, -12.8, 0))
    mid, way = (a + b) / 2, (b - a).normalized()
    out = Vector((-way.y, way.x, 0))
    side = Side(s, (mid.x, mid.y), (out.x, out.y))
    side.box(0, 1.6, 4.2, 6.6, 0, 0.9, WALL, 1.08)
    side.opening(0, 2.3, 2.1, 3.3, True, 0.45, 0.25, WARM, "#4a3526", base=0.9)
    side.slab([(-2.5, 8.2), (2.5, 8.2), (0, 9.7)], 0, 1, WALL)
    side.box(0, 6.1, 1.3, 1.5, 0.9, 1.1, LIME)
    # The walk across the ditch.
    start, end = mid + out * 0.8, Vector((36, -19, 0))
    along = (end - start).normalized()
    left = Vector((-along.y, along.x, 0)) * 1.7
    up = lambda p, z: (p.x, p.y, z)
    n = 9
    for i in range(n):
        p, q = start.lerp(end, i / n), start.lerp(end, (i + 1) / n)
        zp, zq = 2.3 * (1 - i / n) + 0.1, 2.3 * (1 - (i + 1) / n) + 0.1
        s.hue = PAVING
        s.face([up(p - left, zp), up(q - left, zq), up(q + left, zq), up(p + left, zp)])
        for e in (left, -left):
            s.hue = WALL
            f = e * 1.2
            s.face([up(p + f, 0), up(q + f, 0), up(q + f, zq + 0.9), up(p + f, zp + 0.9)], 1 + rng.uniform(-0.06, 0.06))
            s.face([up(p + e, zp), up(q + e, zq), up(q + e, zq + 0.9), up(p + e, zp + 0.9)])
            s.face([up(p + f, zp + 0.9), up(q + f, zq + 0.9), up(q + e, zq + 0.9), up(p + e, zp + 0.9)], 1.1)


def cannon(s, x, y, a):
    way = Vector((math.cos(a), math.sin(a), 0))
    at = Vector((x, y, FLOOR))
    s.hue = "#6b4a33"
    s.box(at - way * 0.3, (1.7, 0.75, 0.5), a)
    rod(s, at - way * 1.1 + Vector((0, 0, 0.75)), at + way * 1.5 + Vector((0, 0, 0.98)), 0.24, "#2f3132", 9, tip=0.16)
    for k in (-0.8, 0.3):
        for e in (-0.42, 0.42):
            m = at + way * k + Vector((-way.y, way.x, 0)) * e + Vector((0, 0, 0.25))
            rod(s, m, m + Vector((-way.y, way.x, 0)) * 0.1 * (1 if e > 0 else -1), 0.27, "#4a3526", 9)


def boulder(s, x, y, size, high):
    n, rings = 9, [(1, 0), (0.95, 0.4), (0.7, 0.8), (0.3, 1)]
    seed = rng.uniform(0, 99)
    turn = rng.uniform(0, 6)
    pts = []
    for r, z in rings:
        row = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = 1 + 0.38 * noise.noise(Vector((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, z)))
            row.append((x + r * k * size * math.cos(a + turn), y + r * k * size * 0.75 * math.sin(a + turn), z * high * (0.85 + 0.3 * noise.noise(Vector((seed, a, 0))))))
        pts.append(row)
    s.hue = rng.choice([ROCK, "#9b8c75", "#7b6e60", "#a3957e"])
    s.loft(pts, 2, 0.12)


def around(s):
    # Rocks on the side of the sea.
    for a, b, n, reach in (((-9, 15), (-16, -12), 24, 16), ((-16, -13), (8, -34), 30, 17), ((8, -34), (14, -22), 7, 9), ((-8, 15), (8, 24), 10, 9)):
        way = Vector((b[0] - a[0], b[1] - a[1], 0))
        out = Vector((way.y, -way.x, 0)).normalized() if way.y < 0 and way.x < 20 and a[0] < 5 and b[1] < 15 else Vector((-way.y, way.x, 0)).normalized()
        if b[1] < a[1]:
            out = Vector((way.y, -way.x, 0)).normalized()
        if a == (8, -34):
            out = Vector((way.y, -way.x, 0)).normalized()
        for _ in range(n):
            t, d = rng.random(), rng.random() ** 1.4 * reach + 1.5
            size = rng.uniform(1.4, 3.6) * (1.1 - d / reach * 0.4)
            boulder(s, a[0] + way.x * t + out.x * d, a[1] + way.y * t + out.y * d, size, size * rng.uniform(0.45, 0.85))


def fort(s):
    walls(s)
    for x, y in TURRETS:
        turret(s, x, y)
    house(s)
    gate(s)
    for x, y, a in ((-12.2, -8.5, 195), (-11, -11.5, 230), (-3, -19, 232), (2, -23.2, 232), (6, -21, -10), (8, 18.5, 105), (18, 15.8, 103)):
        cannon(s, x, y, math.radians(a))
    for x, y, hue in ((3, -24.5, "#1f6b3c"), (4.5, -22.8, "#f4f4f2"), (1.5, -26.0, "#2d5fa8")):
        rod(s, (x, y, FLOOR), (x, y, FLOOR + 9), 0.07, "#e4e4e0", 5)
        s.hue = hue
        s.face([(x, y, FLOOR + 8.9), (x + 1.9, y + 0.7, FLOOR + 8.7), (x + 1.9, y + 0.7, FLOOR + 7.5), (x, y, FLOOR + 7.7)])


model("castelo-do-queijo", {"fort": fort, "rocks": around}, {
    "land": ((70, -35, 14), (4, -3, 5), 34, (1100, 650)), "sea": ((-65, -45, 18), (0, -4, 4), 38, (1100, 650)), "air": ((35, -60, 55), (4, -4, 4), 36, (1000, 800)),
})
