"""The church and tower of the Clérigos, by Nicolau Nasoni.

  blender --background --factory-startup --python models/clerigos.py -- [--preview DIR [view ...]]

Our own model. Outlines come from OpenStreetMap, heights from photographs taken from afar, measured against the width of
the tower and of the church front. The ground really falls about 5 m from the tower to the church; here all stands level
with the church door, and the shaft of the tower is that much longer. That makes it 61.6 m, which is then enlarged to
the 75 m it is known for. Metres; +X runs from the tower to the church front,
19.6 degrees north of east, and +Y to its left. The middle of the axis is 41.14575, -8.61440, moved 3.3 m to its right.
"""
import math
import os
import sys

import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Stone, export, paint, preview, rng  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRANITE, PALE, LIME, TILE, DARK, PANE, BRONZE, DIAL = "#aca08a", "#c2b7a2", "#f3efe6", "#bf6440", "#3a3a3c", "#59646c", "#4b4a47", "#f0ece0"
UP = Vector((0, 0, 1))

TOWER = (-21.6, -0.15)
# As tall as people say it is. All of it grows, so that its proportions stay right.
LARGER = 75 / 61.6
HOUSE = [(13.6, -7.7), (13.6, 7.4), (-2.6, 7.5), (-7.4, 7.5), (-17.8, 5.0), (-17.8, -5.5), (-7.2, -7.8)]
NAVE = [(13.6, -7.6), (20.9, -7.6), (23.2, -7.7), (24.4, -8.7), (27.1, -9.6), (28.2, -10.0), (35.0, -10.0), (36.5, -9.6), (38.9, -8.7), (41.0, -7.2),
        (42.0, -7.2), (42.0, 7.3), (40.7, 7.5), (38.9, 8.7), (36.4, 9.6), (35.0, 10.0), (28.2, 10.0), (26.7, 9.6), (24.4, 8.8), (22.8, 7.6), (20.9, 7.5), (13.6, 7.4)]
DRUM = [(22.3, -4.9), (25.8, -7.1), (28.3, -7.8), (36.4, -7.8), (39.3, -6.9), (41.9, -5.0), (41.9, 5.1), (38.8, 7.1), (36.2, 7.8), (27.9, 7.8), (25.8, 7.1), (22.4, 4.9)]
EAVE, WALL = 16.9, 17.0


class Side:
    """A flat side of a building: `u` runs to the right as seen from outside, `z` up, and `d` out of the wall."""

    def __init__(self, stone, at, out):
        self.stone, self.at, self.out = stone, Vector((at[0], at[1], 0)), Vector((out[0], out[1], 0)).normalized()
        self.along = Vector((-self.out.y, self.out.x, 0))

    def __call__(self, u, z, d=0.0):
        return self.at + self.along * u + UP * z + self.out * d

    def slab(self, shape, low, high, hue, tone=1.0):
        """A shape, counter-clockwise from outside, standing out of the wall."""
        s = self.stone
        s.hue = hue
        s.face([self(u, z, high) for u, z in shape], tone)
        if high - low > 0.03:
            for (a, b), (c, d) in zip(shape, shape[1:] + shape[:1]):
                s.face([self(a, b, low), self(c, d, low), self(c, d, high), self(a, b, high)], tone * 0.95)

    def box(self, u, z, w, h, low, high, hue, tone=1.0):
        self.slab([(u - w / 2, z), (u + w / 2, z), (u + w / 2, z + h), (u - w / 2, z + h)], low, high, hue, tone)

    def frame(self, inner, outer, low, high, hue):
        """A raised band between two shapes of equally many corners."""
        s = self.stone
        s.hue = hue
        n = len(inner)
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = inner[i], inner[j], outer[j], outer[i]
            s.face([self(*d, high), self(*c, high), self(*b, high), self(*a, high)])
            s.face([self(*d, low), self(*c, low), self(*c, high), self(*d, high)])
            s.face([self(*b, low), self(*a, low), self(*a, high), self(*b, high)], 0.8)

    def opening(self, u, z, w, h, arched=True, edge=0.25, proud=0.16, hue=GRANITE, fill=DARK, bars=0, base=0.0):
        """A window or door in a frame of stone. `z` is its sill."""
        inner, outer = (arch(u, z - e * 0.8, w + 2 * e, h + 1.8 * e, arched) for e in (0, edge))
        self.slab(inner, base, base + 0.03, fill)
        self.frame(inner, outer, base, base + proud, hue)
        for k in range(1, bars):
            self.box(u - w / 2 + w * k / bars, z, 0.06, h * (0.86 if arched else 1), base, base + 0.07, LIME)
        for k in range(1, round(h / (w / max(bars, 1)) / 1.4) if bars else 0):
            self.box(u, z + h * k / round(h / (w / bars) / 1.4), w, 0.06, base, base + 0.07, LIME)

    def disc(self, u, z, r, low, high, hue, n=20, dome=0.0, tall=1.0):
        s = self.stone
        ring = [(u + r * math.cos(2 * math.pi * i / n), z + r * tall * math.sin(2 * math.pi * i / n)) for i in range(n)]
        if not dome:
            return self.slab(ring, low, high, hue)
        s.hue = hue
        half = [(u + (a - u) * 0.7, z + (b - z) * 0.7) for a, b in ring]
        for i in range(n):
            j = (i + 1) % n
            s.face([self(*ring[i], low), self(*ring[j], low), self(*ring[j], high), self(*ring[i], high)])
            s.face([self(*ring[i], high), self(*ring[j], high), self(*half[j], high + dome * 0.7), self(*half[i], high + dome * 0.7)])
        s.face([self(*p, high + dome * 0.7) for p in half])

    def crest(self, u, z, r, low, tall=1.25):
        """A coat of arms, with leaves around it."""
        for k in range(11):
            a = 2 * math.pi * (k + 0.5) / 11
            self.disc(u + r * 0.84 * math.cos(a), z + r * tall * 0.88 * math.sin(a), r * (0.34 if k % 3 else 0.42), low, low + 0.2, GRANITE, 7, 0.14)
        self.disc(u, z, r * 0.82, low, low + 0.3, PALE, 16, 0.22, tall)

    def bow(self, u, z, r, thick, low, high, hue, start=0.0, end=math.pi, flat=1.0, n=12):
        """An arched moulding."""
        turn = [start + (end - start) * k / n for k in range(n + 1)]
        ring = lambda q: [(u + q * math.cos(a), z + q * flat * math.sin(a)) for a in turn]
        a, b = ring(r), ring(r + thick)
        for k in range(n):
            self.slab([a[k], b[k], b[k + 1], a[k + 1]], low, high, hue)


def arch(u, z, w, h, arched=True):
    if not arched:
        return [(u - w / 2, z), (u + w / 2, z), (u + w / 2, z + h), (u - w / 2, z + h)]
    r = w / 2
    return [(u - r, z), (u + r, z)] + [(u + r * math.cos(math.pi * k / 8), z + h - r + r * math.sin(math.pi * k / 8)) for k in range(9)]


def urn(s, at, z, high, wide=1.0, hue=GRANITE):
    s.hue = hue
    r = high * 0.19 * wide
    s.round([(r * a, z + high * b) for a, b in ((1.05, 0), (1.05, 0.1), (0.55, 0.13), (0.45, 0.22), (1.0, 0.36), (1.1, 0.46), (0.7, 0.58), (0.4, 0.66), (0.62, 0.74), (0.5, 0.88), (0.05, 1))], 9, at, 3)


def figure(side, u, z, high, d):
    """A saint, standing out of a niche."""
    at = side(u, 0, d)
    side.stone.hue = PALE
    side.stone.round([(high * a, z + high * b) for a, b in ((0.17, 0), (0.2, 0.05), (0.17, 0.35), (0.19, 0.6), (0.17, 0.74), (0.07, 0.8), (0.085, 0.86), (0.08, 0.95), (0.02, 1))], 9, at, 3)


def balusters(s, ring, z, high, every, hue=GRANITE, posts=0.0):
    """A railing of stone along a ring of places."""
    for a, b in zip(ring, ring[1:] + ring[:1]):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        long = (b - a).length
        if long < 0.05:
            continue
        way = (b - a) / long
        turn = math.atan2(way.y, way.x)
        s.hue = hue
        mid = (a + b) / 2
        s.box((mid.x, mid.y, z + high - 0.24), (long + 0.1, 0.42, 0.24), turn)
        s.box((mid.x, mid.y, z), (long + 0.1, 0.42, 0.2), turn)
        n = max(1, round(long / every))
        for k in range(n):
            p = a + way * long * (k + 0.5) / n
            s.box((p.x, p.y, z + 0.2), (every * 0.5, 0.22, high - 0.44), turn, 0.92)
        if posts:
            s.box((a.x, a.y, z), (posts, posts, high + 0.05), turn)


# ---------------------------------------------------------------- tower

def plan(h, cut, half, deep):
    """The outline of a storey: cut corners, and on every side a panel lying `deep` between pilasters."""
    out = []
    for turn in range(4):
        c, s = [(1, 0), (0, 1), (-1, 0), (0, -1)][turn]
        for x, y in ((h, -h + cut), (h, -half), (h - deep, -half), (h - deep, half), (h, half), (h, h - cut)):
            out.append((TOWER[0] + x * c - y * s, TOWER[1] + x * s + y * c))
    return out


def laid(outline):
    """Splits the long sides of a storey into blocks of stone."""
    out = []
    for i, p in enumerate(outline):
        q = outline[(i + 1) % len(outline)]
        n = {0: 2, 2: 3, 4: 2}.get(i % 6, 1)
        out += [(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n) for k in range(n)]
    return out


def tower(s):
    def storey(levels, cut=0.75, half=1.4, deep=0.3, lid=False, tones=0.1):
        """`levels` lists (z, half the width). Tall stretches are laid in courses."""
        rows = []
        for (z, h), (z2, h2) in zip(levels, levels[1:]):
            n = max(1, round((z2 - z) / 0.85)) if z2 > z else 1
            rows += [(z + (z2 - z) * k / n, h + (h2 - h) * k / n) for k in range(n)]
        rows.append(levels[-1])
        s.hue = GRANITE
        s.loft([[(*p, z) for p in laid(plan(h, cut, half, deep))] for z, h in rows], 1, tones, lid)

    storey([(0, 4.15), (1.5, 4.15), (1.7, 3.95), (3.4, 3.95), (3.6, 3.75), (16.7, 3.68), (16.9, 3.85), (17.3, 4.1), (17.6, 4.1), (17.7, 3.65)])
    storey([(17.7, 3.65), (21.3, 3.6), (21.5, 3.75), (21.9, 4.1), (22.2, 4.1), (22.3, 3.75), (23.8, 3.75), (24.0, 3.5)])
    storey([(24.0, 3.5), (29.4, 3.45), (29.6, 3.6), (30.3, 3.7), (30.5, 3.55), (31.7, 3.6), (32.0, 3.95), (32.5, 4.25), (32.7, 4.55), (33.1, 4.6)], lid=True)
    storey([(33.1, 3.5), (33.9, 3.5), (34.0, 3.3), (38.5, 3.25), (38.7, 3.4), (39.1, 3.65), (39.4, 3.65), (39.5, 3.3), (41.0, 3.25), (41.2, 3.35)], cut=1.05, half=1.25, lid=True)
    storey([(41.2, 2.55), (43.6, 2.5), (43.8, 2.65), (44.1, 2.65), (44.6, 2.55), (45.2, 2.8), (45.7, 3.0), (46.0, 3.1), (46.5, 3.1)], cut=1.3, half=0.9, deep=0.12, lid=True)
    storey([(46.5, 2.2), (48.3, 2.2), (48.5, 2.1), (51.2, 2.05), (51.4, 2.2), (51.9, 2.45), (52.2, 2.45), (52.4, 2.0), (53.0, 1.7), (53.6, 1.05), (54.0, 0.85)], cut=0.8, half=0.8, deep=0.18, lid=True)
    s.hue = PALE
    s.round([(0.95, 54.0), (0.95, 54.3), (0.5, 54.6), (0.5, 55.6), (0.75, 55.8), (0.75, 56.0)], 8, TOWER, 8)
    s.hue = BRONZE
    s.round([(0.62 * math.sin(math.pi * k / 8) + 0.001, 56.6 - 0.62 * math.cos(math.pi * k / 8)) for k in range(9)], 14, TOWER, 14, tones=0)
    s.round([(0.07, 57.1), (0.05, 61.6)], 5, TOWER, 5, tones=0)
    for out in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        side = Side(s, TOWER, out)
        west = out == (-1, 0)
        # Bells.
        side.opening(0, 24.7, 1.55, 4.1, edge=0.3, proud=0.3, base=3.2)
        side.stone.hue = BRONZE
        for z in (25.0, 26.6):
            at = side(0, 0, 3.15)
            s.round([(r, z + h) for r, h in ((0.55, 0), (0.45, 0.2), (0.34, 0.7), (0.28, 0.9), (0.05, 1.0))], 10, at, 10, tones=0)
            side.box(0, z + 1.0, 1.5, 0.16, 3.2, 3.36, "#8a7c66")
        side.slab([(-1.35, 29.1), (-1.2, 29.0), (0, 29.75), (1.2, 29.0), (1.35, 29.1), (0, 30.1)], 3.2, 3.6, PALE)
        # A gable of stone breaks through the great cornice, with the arms of the brotherhood in the west.
        if west:
            side.bow(0, 32.3, 1.75, 0.4, 3.3, 4.6, GRANITE)
            side.slab([(-1.75, 31.4), (1.75, 31.4), (1.75, 32.4), (1.2, 33.6), (0, 34.1), (-1.2, 33.6), (-1.75, 32.4)], 3.2, 3.8, GRANITE, 0.85)
            side.crest(0, 32.5, 1.15, 3.8)
            side.opening(0, 19.0, 1.0, 1.6, edge=0.25, base=3.32)
            side.box(0, 18.2, 0.9, 0.45, 3.3, 3.36, DARK)
            side.opening(0, 10.6, 1.3, 3.6, edge=0.35, proud=0.35, fill="#80776a", base=3.45)
            figure(side, 0, 10.8, 2.5, 3.6)
            side.slab([(-1.3, 14.6), (1.3, 14.6), (0, 15.5)], 3.4, 3.85, PALE)
            side.crest(0, 8.1, 1.0, 3.45)
            side.opening(0, 1.7, 1.5, 3.7, False, edge=0.35, proud=0.35, base=3.65)
            for k in range(4):
                side.box(0, 0, 3.0 + 0.7 * k, 1.7 - 0.42 * k, 3.6, 4.7 + 0.35 * k, PALE, 1 - 0.03 * k)
        else:
            side.opening(0, 35.6, 1.05, 2.0, edge=0.22, proud=0.25, base=3.0)
            side.slab([(-0.95, 38.0), (0.95, 38.0), (0, 38.5)], 3.0, 3.35, PALE)
            if out != (1, 0):
                for z in (5.5, 9.5, 13.5):
                    side.box(0.4, z, 0.22, 1.0, 3.4, 3.47, DARK)
                side.opening(0, 18.6, 0.7, 1.3, False, edge=0.2, base=3.32)
        # The clock.
        side.bow(0, 41.6, 1.02, 0.25, 2.5, 3.35, GRANITE, 0, 2 * math.pi, n=20)
        side.disc(0, 41.6, 1.05, 2.5, 3.22, DIAL)
        for k in range(12):
            a = math.pi * k / 6
            side.disc(0.84 * math.sin(a), 41.6 + 0.84 * math.cos(a), 0.075, 3.22, 3.24, BRONZE, 5)
        side.slab([(-0.05, 41.55), (0.05, 41.55), (0.05, 42.3), (-0.05, 42.3)], 3.22, 3.26, BRONZE)
        side.slab([(0, 41.55), (0.52, 41.8), (0.48, 41.9), (-0.04, 41.65)], 3.22, 3.27, BRONZE)
        side.disc(0, 43.0, 0.34, 2.5, 3.0, PALE, 8, 0.2)
        # Under the balcony, and the lantern above.
        side.crest(0, 45.0, 0.42, 2.6, 0.9)
        side.opening(0, 48.4, 0.95, 2.8, edge=0.18, proud=0.2, base=1.95)
        side.bow(0, 51.7, 0.75, 0.25, 1.9, 2.55, PALE)
        side.disc(0, 52.7, 0.42, 1.6, 2.2, PALE, 8, 0.2)
    ring = plan(3.0, 1.3, 0.9, 0.0)
    balusters(s, [p for i, p in enumerate(ring) if i % 6 in (0, 5)], 46.5, 1.35, 0.42, posts=0.55)
    for x, y in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        at = lambda h: (TOWER[0] + x * h, TOWER[1] + y * h)
        urn(s, at(3.75), 33.1, 2.7)
        urn(s, at(2.85), 41.2, 3.0, 0.9)
        for p, q in ((3.05, 1.75), (1.75, 3.05)):
            urn(s, (TOWER[0] + x * p, TOWER[1] + y * q), 41.2, 1.4)
        urn(s, at(2.35), 47.8, 2.0)
        urn(s, at(1.95), 52.2, 2.7, 0.85)
    Side(s, TOWER, (1, 0)).box(0, 60.4, 1.9, 0.12, -0.06, 0.06, BRONZE)
    foot = Vector((*TOWER, 0))
    s.verts = [foot + (v - foot) * LARGER for v in s.verts]


# ---------------------------------------------------------------- church and house

def grown(ring, by):
    """A ring moved outwards."""
    out = []
    n = len(ring)
    for i in range(n):
        a, b, c = (Vector(ring[k % n]) for k in (i - 1, i, i + 1))
        p, q = (b - a).normalized(), (c - b).normalized()
        n1, n2 = Vector((p.y, -p.x)), Vector((q.y, -q.x))
        m = n1 + n2
        out.append(tuple(b + m * (by / max(0.6, m.dot(n1)))))
    return out


def walls(s, ring, levels, hue, lid=False, tones=0.02):
    s.hue = hue
    s.loft([[(*p, z) for p in grown(ring, by)] for z, by in levels], 1, tones, lid)


def roof(s, ring, z, top, start, end, over=0.5):
    """A hipped roof down to a ring, from a ridge between two places on the axis. It is laid in strips of tiles."""
    s.hue = TILE
    low = grown(ring, over)
    for a, b in zip(low, low[1:] + low[:1]):
        n = max(1, round(math.dist(a, b) / 1.1))
        for k in range(n):
            p, q = (tuple(a[i] + (b[i] - a[i]) * t / n for i in (0, 1)) for t in (k, k + 1))
            u, v = ((min(max(x[0], start), end), 0, top) for x in (p, q))
            tone = (1.05 if k % 2 else 0.95) * (1 + rng.uniform(-0.05, 0.05))
            pts = [(*p, z), (*q, z), v, u]
            s.face(pts if math.dist(u, v) > 0.01 else pts[:3], tone)


def on(ring, x, left):
    """The wall of a ring at `x`: a Side with its middle there."""
    best = None
    for a, b in zip(ring, ring[1:] + ring[:1]):
        if min(a[0], b[0]) - 1e-6 <= x <= max(a[0], b[0]) + 1e-6 and abs(a[0] - b[0]) > 0.01:
            y = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
            if (y > 0) == left:
                best = ((x, y), (b[1] - a[1], a[0] - b[0]))
    return best


def house(s):
    walls(s, HOUSE, [(0, 0.1), (1.0, 0.1), (1.0, 0)], GRANITE)
    walls(s, HOUSE, [(1.0, 0), (EAVE - 0.7, 0)], LIME)
    walls(s, HOUSE, [(EAVE - 0.7, 0.08), (EAVE - 0.5, 0.2), (EAVE - 0.2, 0.5), (EAVE, 0.55)], GRANITE, True)
    # It runs on over the chancel.
    roof(s, [(21.5, -7.7), (21.5, 7.5), *HOUSE[2:]], EAVE, 20.6, -13.5, 21.5)
    for left in (True, False):
        side = lambda x: Side(s, *on(HOUSE, x, left))
        for x in (11.9, 9.4, 6.6, 1.6, -3.6, -6.4, -9.4, -12.6, -15.6):
            w = side(x)
            w.opening(0, 15.2, 0.95, 0.75, False, edge=0.2, proud=0.1, fill=PANE, bars=2)
            w.opening(0, 11.0, 1.15, 2.2, False, edge=0.22, proud=0.12, fill=PANE, bars=3)
            w.opening(0, 6.4, 1.15, 2.2, False, edge=0.22, proud=0.12, fill=PANE, bars=3)
            w.opening(0, 2.6, 1.1, 1.5, False, edge=0.22, proud=0.12, fill=PANE, bars=3)
        for x in (13.2, 7.9, 5.4, 2.8, 0.1, -17.3):
            side(x).box(0, 0, 0.55, EAVE - 0.6, 0, 0.14, GRANITE)
        # The way in, under two balconies.
        w = side(4.1)
        w.opening(0, 0.2, 1.5, 3.1, False, edge=0.35, proud=0.3)
        w.crest(0, 4.4, 0.6, 0.05)
        for z in (5.6, 10.3):
            w.opening(0, z, 1.35, 3.2, edge=0.3, proud=0.25, fill=PANE, bars=3)
            w.box(0, z - 0.35, 2.6, 0.3, 0, 1.0, GRANITE)
            w.box(0, z - 0.05, 2.5, 0.95, 0.88, 0.95, DARK)
        w.crest(0, 15.0, 0.7, 0.05)


def nave(s):
    walls(s, NAVE, [(0, 0.15), (1.2, 0.15), (1.2, 0)], GRANITE)
    walls(s, NAVE, [(1.2, 0), (WALL - 0.8, 0)], LIME)
    walls(s, NAVE, [(WALL - 0.8, 0.1), (WALL - 0.5, 0.2), (WALL - 0.2, 0.55), (WALL + 0.1, 0.6), (WALL + 0.2, 0.2)], GRANITE, True)
    walls(s, DRUM, [(WALL, 0), (19.9, 0)], LIME)
    walls(s, DRUM, [(19.9, 0.1), (20.2, 0.35), (20.3, 0.35)], GRANITE, True)
    roof(s, DRUM, 20.3, 23.4, 29, 36, 0.45)
    inner = grown(NAVE, -0.15)
    rail = [p for p in inner if p[0] > 20]
    balusters(s, rail[:10], WALL + 0.2, 1.35, 0.75)
    balusters(s, rail[10:], WALL + 0.2, 1.35, 0.75)
    for left in (True, False):
        side = lambda x: Side(s, *on(NAVE, x, left))
        for x in (21.6, 24.8, 27.6, 35.6, 37.4, 39.8):
            side(x).box(0, 0, 0.6, WALL - 0.6, 0, 0.16, GRANITE)
        w = side(31.6)
        w.opening(0, 11.0, 2.6, 3.4, False, edge=0.55, proud=0.3, fill=PANE, bars=5)
        w.crest(0, 15.2, 0.55, 0.1)
        w.opening(0, 4.0, 1.3, 2.6, False, edge=0.25, fill=PANE, bars=3)
        for x in (17.0, 38.6):
            side(x).opening(0, 11.6, 1.4, 2.8, edge=0.3, fill=PANE, bars=3)
            side(x).opening(0, 4.4, 1.3, 2.6, False, edge=0.25, fill=PANE, bars=3)
        for x in (21.6, 27.9, 35.3, 40.2):
            (px, py), _ = on(NAVE, x, left)
            urn(s, (px, py * 0.98), WALL + 1.5, 2.6)


def facade(s):
    low, wide, deep = 42.0, 7.15, 47.7
    ring = [(low, -wide), (deep, -wide), (deep, wide), (low, wide)]

    def tier(levels):
        s.hue = GRANITE
        for (z, a), (z2, b) in zip(levels, levels[1:]):
            n = max(1, round((z2 - z) / 0.9)) if z2 > z else 1
            for k in range(n):
                lo, hi = (grown(ring, a + (b - a) * t / n) for t in (k, k + 1))
                za, zb = (z + (z2 - z) * t / n for t in (k, k + 1))
                for i in range(4):
                    j = (i + 1) % 4
                    m = 6 if i == 1 else 3
                    for q in range(m):
                        mix = lambda r, t: tuple(r[i][c] + (r[j][c] - r[i][c]) * t / m for c in (0, 1))
                        s.face([(*mix(lo, q), za), (*mix(lo, q + 1), za), (*mix(hi, q + 1), zb), (*mix(hi, q), zb)], 1 + rng.uniform(-0.09, 0.09))
    tier([(0, 0.35), (1.9, 0.35), (2.0, 0.15), (2.0, 0), (9.6, 0), (9.7, 0.2), (10.2, 0.2), (10.4, 0.6), (10.8, 0.9), (11.1, 0.9), (11.1, 0.2), (12.6, 0.2), (12.7, 0)])
    tier([(12.7, 0), (17.2, 0), (17.3, 0.2), (17.7, 0.25), (18.0, 0.75), (18.4, 0.85), (18.4, 0)])
    s.hue = GRANITE
    s.face([(low - 0.8, -8.0, 18.4), (deep + 0.8, -8.0, 18.4), (deep + 0.8, 8.0, 18.4), (low - 0.8, 8.0, 18.4)])
    front = Side(s, (deep, 0), (1, 0))
    gable = [(-7.6, 18.4), (7.6, 18.4), (7.2, 18.9), (5.6, 19.3), (4.0, 20.4), (2.6, 21.6), (1.2, 22.2), (0, 22.5), (-1.2, 22.2), (-2.6, 21.6), (-4.0, 20.4), (-5.6, 19.3), (-7.2, 18.9)]
    front.slab(gable, -5.0, 0.1, GRANITE)
    # The moulding along its top.
    for (a, b), (c, d) in zip(gable[2:-1], gable[3:]):
        front.slab([(a, b - 0.35), (a, b + 0.12), (c, d + 0.12), (c, d - 0.35)], 0.1, 0.75, PALE)
    front.crest(0, 20.2, 1.15, 0.1, 1.05)
    for u in (-3.4, 3.4):
        front.disc(u, 19.3, 0.5, 0.1, 0.25, PALE, 9, 0.2)
    # Pilasters and what is between them, below and above.
    for u in (2.75, 5.35, 6.7):
        for x in (-u, u):
            front.box(x, 2.0, 0.85, 7.7, 0, 0.4, GRANITE, 1.05)
            front.box(x, 9.3, 1.05, 0.4, 0, 0.6, PALE)
            front.box(x, 12.7, 0.75, 4.6, 0, 0.35, GRANITE, 1.05)
            front.disc(x, 16.7, 0.4, 0, 0.45, PALE, 7, 0.2)
            front.box(x, 0, 1.1, 2.0, 0.3, 0.75, GRANITE)
    front.opening(0, 3.7, 3.5, 5.0, edge=0.4, proud=0.4, fill=DARK)
    for k in range(-3, 4):
        front.box(k * 0.5, 3.7, 0.06, 4.6 - abs(k) * 0.35, 0.03, 0.1, "#6b6a66")
    for k in range(1, 7):
        front.box(0, 3.7 + k * 0.6, 3.4 - max(0, k - 5) * 0.5, 0.06, 0.03, 0.1, "#6b6a66")
    front.crest(0, 9.3, 0.5, 0.4, 0.8)
    front.opening(0, 0.35, 1.9, 2.1, False, edge=0.35, proud=0.75, fill="#4d3a2c", base=0.35)
    front.bow(0, 2.6, 0.8, 0.3, 0.35, 1.0, PALE, flat=0.8)
    front.disc(0, 2.95, 0.5, 0.35, 0.8, PALE, 12, 0.2)
    front.bow(0, 11.1, 2.6, 0.4, 0.1, 1.0, GRANITE, 0.15, 1.05, 0.6, 6)
    front.bow(0, 11.1, 2.6, 0.4, 0.1, 1.0, GRANITE, math.pi - 1.05, math.pi - 0.15, 0.6, 6)
    front.opening(0, 13.2, 2.0, 4.0, False, edge=0.35, proud=0.35, fill=PANE)
    for k in range(1, 7):
        front.box(0, 13.2 + k * 0.57, 2.0, 0.06, 0.03, 0.08, "#8a8a86")
    figure(front, 0, 13.3, 1.9, 0.35)
    front.box(0, 12.7, 1.9, 0.6, 0, 0.9, PALE)
    for x in (-1.55, 1.55):
        for k in range(4):
            front.disc(x * (1 + 0.05 * k), 17.0 - 0.55 * k, 0.36, 0.1, 0.4, PALE, 7, 0.2)
    for u in (-4.05, 4.05):
        front.opening(u, 3.6, 1.05, 3.0, edge=0.25, proud=0.25, fill=DARK)
        front.crest(u, 8.0, 0.55, 0.05, 1.3)
        front.opening(u, 13.2, 1.3, 3.5, edge=0.28, proud=0.3, fill="#7b7265")
        figure(front, u, 13.5, 2.5, 0.2)
        front.box(u, 12.9, 1.6, 0.4, 0, 0.7, PALE)
    for left in (True, False):
        w = Side(s, (44.9, wide if left else -wide), (0, 1 if left else -1))
        for u in (-2.3, 2.3):
            w.box(u, 2.0, 0.85, 7.7, 0, 0.35, GRANITE, 1.05)
            w.box(u, 12.7, 0.75, 4.6, 0, 0.3, GRANITE, 1.05)
        w.opening(0, 0.2, 1.7, 4.2, edge=0.4, proud=0.4)
        w.crest(0, 6.8, 0.9, 0.05)
        w.opening(0, 13.3, 1.8, 3.6, edge=0.35, proud=0.3, fill=PANE, bars=4)
    for u, z, high in ((7.1, 18.9, 4.6), (2.9, 21.4, 3.9)):
        for x in (-u, u):
            urn(s, (deep - 0.1, x), z, high, 0.75)
    for x in (-7.1, 7.1):
        urn(s, (43.2, x), 18.4, 3.4, 0.75)
    # The cross with three bars, of the popes.
    front.slab([(-0.9, 22.3), (0.9, 22.3), (0.35, 23.3), (-0.35, 23.3)], -0.6, 0.4, PALE)
    front.box(0, 23.2, 0.32, 3.9, -0.26, 0.06, GRANITE)
    for z, w in ((24.5, 1.9), (25.4, 1.5), (26.2, 1.1)):
        front.box(0, z, w, 0.3, -0.25, 0.05, GRANITE)
        for x in (-w / 2, w / 2):
            front.disc(x, z + 0.15, 0.24, -0.3, 0.1, GRANITE, 7)
    front.disc(0, 27.1, 0.26, -0.3, 0.1, GRANITE, 7)
    for k in range(3):
        front.box(0, 0, 5.0 + 1.2 * k, 0.36 - 0.12 * k, 0.3, 1.9 + 0.5 * k, PALE)


VIEWS = {
    "tower": ((-150, 25, 1.7), (-21, 0, 37), 32, (500, 1100)), "west": ((-75, -6, 1.7), (-21, 0, 31), 58, (600, 1100)),
    "front": ((190, -8, -4), (30, 0, 27), 24, (700, 1100)), "corner": ((72, 26, 1.7), (36, 0, 15), 62, (700, 1100)),
    "north": ((8, 62, 6), (10, 0, 11), 72, (1200, 700)), "air": ((100, 110, 80), (12, 0, 18), 34, (1200, 900)),
    "top": ((-70, 30, 25), (-21.6, 0, 46), 26, (700, 1000)),
}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = []
    for name, build in (("tower", tower), ("house", house), ("nave", nave), ("facade", facade)):
        s = Stone()
        build(s)
        parts.append(s.finish(name))

    def weathered(p, n, sky):
        return Vector((1, 1, 1)) * (0.42 + 0.58 * sky) * (1 + 0.09 * noise.noise(Vector((p.x * 0.9, p.y * 0.9, p.z * 0.25))))

    paint([(o, weathered) for o in parts])
    export(parts, os.path.join(ROOT, "public", "models", "clerigos.glb"))
    if "--preview" in args:
        i = args.index("--preview")
        preview(args[i + 1], VIEWS, args[i + 2:])


main()
