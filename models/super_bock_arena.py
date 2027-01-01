"""The Super Bock Arena, or Pavilhão Rosa Mota, by José Carlos Loureiro, in the gardens of the Palácio de Cristal.

  blender --background --factory-startup --python models/super_bock_arena.py -- [--preview DIR [view ...]]

Our own model. Its size comes from OpenStreetMap (way 35341148), the rest from photographs. Metres from its middle, +X east and +Y north.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import letters, model  # noqa: E402

COPPER, PATCH, WHITE, GLASS, DARK, BROWN, STEP = "#7fae9c", "#74a392", "#f4f3ee", "#39505a", "#2c383d", "#8a6a4f", "#cfcac0"
FOOT, REACH, RISE = 7.4, 42.0, 20.8
RIBS = 72
# Where its name stands, in degrees.
NAMED = (110, 290)


def shell(f, out=0.0):
    """Up the dome: 0 at its foot, 1 straight above. Radius and height."""
    return (REACH + out) * math.cos(f * math.pi / 2), FOOT + (RISE + out) * math.sin(f * math.pi / 2)


def on(a, r, z):
    return Vector((r * math.cos(a), r * math.sin(a), z))


def dome(s):
    rows = [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.785, 0.86]
    for k, (f, g) in enumerate(zip(rows, rows[1:])):
        n = RIBS if k < 6 else RIBS // 2
        for i in range(n):
            a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            (r0, z0), (r1, z1) = shell(f), shell(g)
            s.hue = COPPER if (i * 7 + k * 3) % 5 else PATCH
            s.face([on(a, r0, z0), on(b, r0, z0), on(b, r1, z1), on(a, r1, z1)], 1 + 0.05 * ((i + k) % 2))
            # A round window in each panel, except behind the name.
            m = (a + b) / 2
            if not k and any(abs(m - math.radians(turn)) * REACH < 15.5 for turn in NAMED):
                continue
            r, z = shell((f + g) / 2)
            mid = on(m, r, z)
            t = (f + g) / 2 * math.pi / 2
            up = Vector((-math.sin(t) * REACH * math.cos(m), -math.sin(t) * REACH * math.sin(m), RISE * math.cos(t))).normalized()
            left = Vector((-math.sin(m), math.cos(m), 0))
            out = left.cross(up)
            size = min(0.95, 0.32 * (b - a) * r)
            ring = lambda q, d: [mid + (left * math.cos(2 * math.pi * j / 10) + up * math.sin(2 * math.pi * j / 10)) * q + out * d for j in range(10)]
            low, edge, hole = ring(size * 1.25, 0), ring(size * 1.1, 0.26), ring(size * 0.78, 0.26)
            for j in range(10):
                h = (j + 1) % 10
                s.hue = WHITE
                s.face([low[j], low[h], edge[h], edge[j]])
                s.face([edge[j], edge[h], hole[h], hole[j]])
            s.hue = DARK
            s.face(hole)
    # Ribs between them.
    for i in range(RIBS):
        a = 2 * math.pi * i / RIBS
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.14
        top = 6 if i % 2 else 9
        for f, g in zip(rows[:top], rows[1:top + 1]):
            (r0, z0), (r1, z1), (p0, y0), (p1, y1) = shell(f), shell(g), shell(f, 0.3), shell(g, 0.3)
            s.hue = COPPER
            s.face([on(a, p0, y0) - side, on(a, p0, y0) + side, on(a, p1, y1) + side, on(a, p1, y1) - side], 1.15)
            for e, tone in ((side, 1.0), (-side, 0.9)):
                s.face([on(a, r0, z0) + e, on(a, r1, z1) + e, on(a, p1, y1) + e, on(a, p0, y0) + e], tone)
    # The lantern.
    r, z = shell(0.86)
    for hue, line in ((BROWN, [(r + 0.5, z - 0.3), (r + 0.4, z + 0.9), (r - 1, z + 1.1)]), (GLASS, [(r - 1.2, z + 1), (r - 1.2, z + 2.3)]), (WHITE, [(r - 0.6, z + 2.3), (r - 0.6, z + 3), (r - 1.6, z + 3.2)]), ("#54605f", [(r - 1.6, z + 3.2), (r * 0.4, z + 4), (0.2, z + 4.3)])):
        s.hue = hue
        s.round(line, 48, tones=0.03)
    for i in range(24):
        s.hue = WHITE
        a = 2 * math.pi * i / 24
        s.box(on(a, r - 1.1, z + 1), (0.3, 0.3, 1.4), a)


def base(s):
    s.hue = STEP
    s.round([(50, 0), (50, 0.25), (49, 0.25), (49, 0.5), (48, 0.5), (48, 0.75)], 72, tones=0.02)
    for i in range(108):
        a, b = 2 * math.pi * i / 108, 2 * math.pi * (i + 1) / 108
        s.hue = GLASS if i % 3 else WHITE
        s.face([on(a, 36, 0.75), on(b, 36, 0.75), on(b, 36, 6.2), on(a, 36, 6.2)], 1 if i % 2 else 1.1)
    # The gallery it stands on.
    s.hue = WHITE
    s.round([(35.5, 6.2), (44.2, 6.2), (44.6, 6.4), (44.6, 7.4), (43.9, 7.4), (41.5, 7.45)], 108, lid=False, tones=0.015)
    # Slanting buttresses.
    for i in range(36):
        a = 2 * math.pi * (i + 0.5) / 36
        side = Vector((-math.sin(a), math.cos(a), 0)) * 0.32
        shape = [(46.8, 0.7), (48, 0.7), (44.5, 7.9), (42.6, 7.9), (42.6, 6.3)]
        s.hue = WHITE
        for e in (side, -side):
            s.face([on(a, *p) + e for p in shape])
        for p, q in zip(shape, shape[1:] + shape[:1]):
            s.face([on(a, *p) - side, on(a, *p) + side, on(a, *q) + side, on(a, *q) - side], 0.97)
    for turn in NAMED:
        def place(depth):
            return lambda u, z: on(math.radians(turn) + u / 43, 43 + depth, 7.7 + z)
        letters(s, "SUPER BOCK ARENA", 2.3, place(0), WHITE)


model("super-bock-arena", {"dome": dome, "base": base}, {
    "north": ((-38, 100, 8), (0, 0, 14), 50, (1100, 620)), "air": ((-50, 110, 75), (0, 0, 10), 45, (1000, 760)), "near": ((-22, 62, 3), (-12, 38, 10), 60, (900, 700)),
})
