"""The Estádio do Dragão, by Manuel Salgado.

  blender --background --factory-startup --python models/dragao.py -- [--preview DIR [view ...]]

Our own model, after photographs; where the pitch lies, the circle of the roof and the piers of its arches come from OpenStreetMap. The ground really falls to the south
and the pitch lies lower than the square; here all stands on the flat map. Metres, +X east and +Y north of the middle of the pitch.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import letters, model, rod  # noqa: E402

WHITE, CREAM, CONCRETE, GLASS, BLUE, SKY, GRASS, DARK = "#f5f5f2", "#ebe8dc", "#bdb9b0", "#4a6273", "#1f4f9e", "#6f9ad2", "#5f9a45", "#3b4148"
A, B = 120.5, 120.5
# The piers that the arches rest on: half of what they measure, and how high.
PIER = (3, 8.5, 26.5)
OPEN = (39.5, 58.5)
N = 240


def roofed(x, y):
    """The roof sweeps up over both long sides."""
    return 18 + 9 * (x / A) ** 2 - 1.5 * (y / B) ** 2


def spot(i, t):
    """From the edge of the pitch at 0 to that of the roof at 1, in direction `i`."""
    a = 2 * math.pi * i / N
    c, d = math.cos(a), math.sin(a)
    near = 1 / (abs(c / OPEN[0]) ** 9 + abs(d / OPEN[1]) ** 9) ** (1 / 9)
    far = 1 / math.hypot(c / A, d / B)
    r = near + (far - near) * t
    return r * c, r * d


def side(i):
    """Is this direction on one of the long sides, which have two tiers and a front?"""
    a = (i % N) * 360 / N
    return min(abs(a - 0), abs(a - 180), abs(a - 360)) < 52


def roof(s):
    #      across, up, colour of the band that starts here
    line = [(0.02, -1.1, WHITE), (0.97, -1.3, WHITE), (0.995, -0.7, WHITE), (1, 0.1, WHITE), (0.992, 0.8, WHITE), (0.965, 1.25, CREAM), (0.75, 0.95, CREAM), (0.5, 0.75, CREAM), (0.25, 0.6, "#dfe6e6"), (0, 0.5, WHITE), (0.02, -1.1, WHITE)]
    for (t0, d0, hue), (t1, d1, _) in zip(line, line[1:]):
        for i in range(N):
            at = lambda j, t, d: (*spot(j, t), roofed(*spot(j, t)) + d)
            s.hue = hue
            s.face([at(i, t0, d0), at(i + 1, t0, d0), at(i + 1, t1, d1), at(i, t1, d1)], 0.94 if hue == CREAM and i % 6 == 0 else 1)
    # An arched girder along each long side of the opening carries it.
    for x in (-41.5, 41.5):
        n = 24
        low = [Vector((x, -90 + 180 * k / n, 0)) for k in range(n + 1)]
        low = [Vector((p.x, p.y, roofed(p.x, p.y) + 0.9)) for p in low]
        high = [p + Vector((0, 0, 0.6 + 12.5 * (1 - (p.y / 90) ** 2))) for p in low]
        for k in range(n):
            for e in (-1.5, 1.5):
                rod(s, high[k] + Vector((e, 0, 0)), high[k + 1] + Vector((e, 0, 0)), 0.42, WHITE, 6)
            rod(s, low[k], low[k + 1], 0.42, WHITE, 6)
            rod(s, high[k] + Vector((-1.5, 0, 0)), high[k] + Vector((1.5, 0, 0)), 0.22, WHITE, 4)
            a, b = (low[k], high[k + 1]) if k % 2 else (high[k], low[k + 1])
            for e in (-1.5, 1.5):
                rod(s, a + Vector((e if a is high[k] else 0, 0, 0)), b + Vector((e if b is high[k + 1] else 0, 0, 0)), 0.2, WHITE, 4)


def stands(s):
    def tier(i, t0, z0, t1, z1, rows):
        for k in range(rows):
            p, q = k / rows, (k + 1) / rows
            at = lambda j, f: (*spot(j, t0 + (t1 - t0) * f), z0 + (z1 - z0) * f)
            s.hue = SKY if (k + i // 10) % 7 == 3 else BLUE
            if i % 10 == 0:
                s.hue = CONCRETE
            s.face([at(i, p), at(i, q), at(i + 1, q), at(i + 1, p)], 1.06 if k % 2 else 0.94)

    def wall(i, t, z0, z1, hue, tone=1.0):
        s.hue = hue
        (a, b), (c, d) = spot(i, t), spot(i + 1, t)
        s.face([(a, b, z0), (c, d, z0), (c, d, z1), (a, b, z1)], tone)

    for i in range(N):
        wall(i, 0.03, 0, 1.6, WHITE if i % 20 else SKY)
        if side(i):
            tier(i, 0.05, 1.6, 0.42, 9, 8)
            wall(i, 0.42, 9, 11.5, GLASS if i % 4 else CONCRETE)
            tier(i, 0.40, 11.5, 0.88, 21.8 if abs(spot(i, 1)[0]) > 95 else 19.3, 8)
        else:
            tier(i, 0.05, 1.6, 0.55, 10.5, 10)
            s.hue = CONCRETE
            s.face([(*spot(i, 0.55), 10.5), (*spot(i + 1, 0.55), 10.5), (*spot(i + 1, 0.72), 10.5), (*spot(i, 0.72), 10.5)])
            wall(i, 0.72, 0, 10.5, CONCRETE, 0.9)
            wall(i, 0.72, 10.5, 11.6, WHITE)


def front(s):
    top = lambda i, t: roofed(*spot(i, t)) - 1.1
    for i in range(N):
        if not side(i):
            continue
        for z0, z1, t0, t1, hue in ((0, 4.6, 0.91, 0.91, DARK if i % 5 in (1, 2, 3) else CONCRETE), (4.6, 5.4, 0.93, 0.93, WHITE), (5.4, 9.4, 0.93, 0.935, CONCRETE), (9.4, 11.6, 0.92, 0.92, GLASS if i % 3 else WHITE),
                                   (11.6, 13.4, 0.94, 0.94, WHITE), (13.4, 15.6, 0.925, 0.93, GLASS if i % 3 else WHITE), (15.6, None, 0.94, 0.965, WHITE)):
            a, b, c, d = spot(i, t0), spot(i + 1, t0), spot(i + 1, t1), spot(i, t1)
            s.hue = hue
            s.face([(*a, z0), (*b, z0), (*c, z1 or top(i + 1, t1)), (*d, z1 or top(i, t1))], 0.97 + 0.05 * (i % 2))
        for z, t0, t1 in ((4.6, 0.9, 0.93), (5.4, 0.9, 0.93), (9.4, 0.915, 0.94), (11.6, 0.915, 0.94), (13.4, 0.92, 0.94), (15.6, 0.92, 0.94)):
            s.hue = WHITE
            s.face([(*spot(i, t0), z), (*spot(i, t1), z), (*spot(i + 1, t1), z), (*spot(i + 1, t0), z)])
    # Where the front ends, the wall turns in under the roof.
    for i in range(N):
        if side(i) != side(i + 1):
            p, q = spot(i + 1, 0.4), spot(i + 1, 0.94)
            s.hue = WHITE
            s.face([(*p, 0), (*q, 0), (*q, top(i + 1, 0.94)), (*p, top(i + 1, 0.4))], 0.97)
    # Both ends are open, on great slabs of concrete.
    for i in (54, 66, 174, 186):
        for t, wide, deep in ((0.72, 4.5, 7),):
            x, y = spot(i, t)
            a = math.atan2(y, x)
            way, left = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
            ring = [Vector((x, y, 0)) + way * f * deep / 2 + left * e * wide / 2 for e, f in ((-1, -1), (-1, 1), (1, 1), (1, -1))]
            s.hue = CONCRETE
            for p, q in zip(ring, ring[1:] + ring[:1]):
                s.face([p, q, q + Vector((0, 0, roofed(q.x, q.y) - 0.5)), p + Vector((0, 0, roofed(p.x, p.y) - 0.5))], 1.05)
    for x in (-40.5, 40.5):
        for y in (-97.5, 97.5):
            s.hue = CONCRETE
            s.box((x, y, 0), (2 * PIER[0], 2 * PIER[1], PIER[2]), 0, 1.05)
    for i in range(N):
        # The wall of the terrace it stands on, where the ground falls away.
        if 185 < i * 360 / N < 355:
            a, b = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N
            s.hue = WHITE
            ring = lambda r, z: [(r * math.cos(a), r * math.sin(a), z), (r * math.cos(b), r * math.sin(b), z)]
            (p, q), (u, v), (c, d), (e, f) = ring(141, 0), ring(141, 3.6), ring(140.2, 3.6), ring(140.2, 0)
            tone = 0.95 if i % 2 else 1
            s.face([p, q, v, u], tone)
            s.face([u, v, d, c], tone)
            s.face([c, d, f, e], tone)
        if not side(i):
            s.hue = WHITE
            s.face([(*spot(i, 1), 0), (*spot(i + 1, 1), 0), (*spot(i + 1, 1), 2.4), (*spot(i, 1), 2.4)], 1 if i % 2 else 0.86)
    for turn in (0, 180):
        def place(u, z):
            i = (turn + math.degrees(u / (A * 0.95))) * N / 360
            return (*spot(i, 0.942), 6.1 + z)
        letters(s, "ESTÁDIO DO DRAGÃO", 2.5, place, DARK)
    # Blue stripes on the square.
    for i in range(0, N, 5):
        p, q = spot(i, 1.03), spot(i, 1.1 if i % 2 else 1.2)
        way = Vector((q[0] - p[0], q[1] - p[1], 0)).normalized()
        e = Vector((-way.y, way.x, 0)) * 0.7
        s.hue = "#45aee0"
        s.face([(p[0] - e.x, p[1] - e.y, 0.2), (q[0] - e.x, q[1] - e.y, 0.2), (q[0] + e.x, q[1] + e.y, 0.2), (p[0] + e.x, p[1] + e.y, 0.2)])


def pitch(s):
    flat = lambda x0, y0, x1, y1, z, hue, tone=1.0: (setattr(s, "hue", hue), s.face([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], tone))
    flat(-44, -62, 44, 62, 0.2, GRASS, 0.85)
    for k in range(18):
        flat(-34, -52.5 + k * 105 / 18, 34, -52.5 + (k + 1) * 105 / 18, 0.3, GRASS, 1.12 if k % 2 else 0.94)
    line = lambda x0, y0, x1, y1: flat(min(x0, x1) - 0.12, min(y0, y1) - 0.12, max(x0, x1) + 0.12, max(y0, y1) + 0.12, 0.42, WHITE)
    for e in (-1, 1):
        line(e * 34, -52.5, e * 34, 52.5)
        line(-34, e * 52.5, 34, e * 52.5)
        for w, d in ((20.15, 16.5), (9.15, 5.5)):
            line(-w, e * (52.5 - d), w, e * (52.5 - d))
            for f in (-1, 1):
                line(f * w, e * (52.5 - d), f * w, e * 52.5)
        for x in (-3.66, 3.66):
            rod(s, (x, e * 52.5, 0.3), (x, e * 52.5, 2.8), 0.1, WHITE, 5)
        rod(s, (-3.66, e * 52.5, 2.8), (3.66, e * 52.5, 2.8), 0.1, WHITE, 5)
    line(-34, 0, 34, 0)
    ring = [(9.15 * math.cos(math.pi * k / 20), 9.15 * math.sin(math.pi * k / 20)) for k in range(41)]
    for p, q in zip(ring, ring[1:]):
        s.hue = WHITE
        s.face([(p[0] * 0.987, p[1] * 0.987, 0.42), (p[0] * 1.013, p[1] * 1.013, 0.42), (q[0] * 1.013, q[1] * 1.013, 0.42), (q[0] * 0.987, q[1] * 0.987, 0.42)])


model("dragao", {"roof": roof, "stands": stands, "front": front, "pitch": pitch}, {
    "air": ((250, -290, 210), (0, 0, 5), 42, (1100, 800)), "east": ((270, 10, 14), (0, 0, 14), 52, (1100, 520)), "in": ((0, -50, 9), (0, 40, 11), 78, (1100, 700)), "north": ((70, 250, 14), (0, 30, 12), 50, (1100, 520)),
}, soft=0.35)
