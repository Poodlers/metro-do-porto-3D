"""São Bento station, by José Marques da Silva.

  blender --background --factory-startup --python models/sao_bento.py -- [--preview DIR [view ...]]

Our own model. Outlines, platforms and tracks come from OpenStreetMap, the rest from photographs. Metres; the origin is
41.1457, -8.6102, +X runs along the tracks, 5.55 degrees south of east, and +Y to their left. The front looks down -X.
The object `glass` is drawn see-through, so that the trains can be seen, see src/client/landmarks.ts.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import DARK, PALE, TILE, Side, arch, balusters, band, hipped, model, prism, rod, sides, urn  # noqa: E402
from sculpt import rng  # noqa: E402

GRANITE, SLATE, PANE, FRAME, IRON, SHED, PLATFORM = "#b3a68f", "#8f979c", "#5b686e", "#ece7da", "#2e5145", "#a9b7b5", "#bdb8ae"
NORTH, SOUTH = (3.0, 18.7), (-54.3, -38.7)
FRONT, CORNER, END = -31.0, -16.2, 10.9
EAVES = 15.6
box = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def courses(s, ring, low, high, step=1.05):
    """Granite in courses of slightly different tones."""
    n = max(1, round((high - low) / step))
    for k in range(n):
        prism(s, ring, low + (high - low) * k / n, low + (high - low) * (k + 1) / n, GRANITE, 1 + rng.uniform(-0.05, 0.05) - (0.05 if k % 2 else 0), lid=False)


def bays(side, long, every=3.5, doors=()):
    """Three floors of windows between pilasters."""
    n = max(1, round(long / every))
    for i in range(n):
        u = (i + 0.5 - n / 2) * long / n
        for z, h in ((1.5, 3.3), (7.0, 2.7), (11.3, 2.5)):
            door = z < 2 and i in doors
            side.opening(u, 0.4 if door else z, 1.55, h + 1.1 if door else h, False, 0.28, 0.18, PALE, "#3f5c50" if door else PANE, bars=2)
            if z > 2 and z < 8:
                side.box(u, z + h + 0.3, 2.5, 0.28, 0, 0.45, PALE)
    for i in range(n + 1):
        u = (i - n / 2) * long / n
        u = max(-long / 2 + 0.45, min(long / 2 - 0.45, u))
        side.box(u, 6.3, 0.8, EAVES - 6.3, 0, 0.3, GRANITE, 1.08)


def pavilion(s, y0, y1, outer):
    ring = box(FRONT, y0, END, y1)
    courses(s, ring, 0, 5.8)
    courses(s, ring, 5.8, EAVES, 2.2)
    for z, h, out in ((0, 1.0, 0.25), (5.7, 0.5, 0.35), (10.4, 0.3, 0.25), (EAVES, 0.5, 0.35), (EAVES + 0.5, 0.45, 0.8)):
        band(s, ring, z, h, out, PALE)
    for k, (side, long) in enumerate(sides(s, ring)):
        # Not where the hall and the shed stand against it.
        if k == (0 if outer > 0 else 2):
            continue
        bays(side, long, doors=(1,) if k == 3 else (3, 8) if long > 30 else ())
    top = EAVES + 0.95
    hipped(s, (CORNER + 0.5, y0), (END, y0), (END, y1), (CORNER + 0.5, y1), top, 3.6, TILE, 0.5)
    # The corner on the square has a roof of its own, with clocks.
    cx, cy = (FRONT + CORNER) / 2, (y0 + y1) / 2
    w, d = (CORNER - FRONT) / 2, (y1 - y0) / 2
    at = lambda f, z: [(cx + a * (w - f), cy + b * (d - f), z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    prism(s, [p[:2] for p in at(0.4, 0)], top, top + 1.5, GRANITE)
    band(s, [p[:2] for p in at(0.4, 0)], top + 1.3, 0.35, 0.3, PALE)
    s.hue = SLATE
    s.loft([at(0.9, top + 1.6), at(2.1, top + 3.6), at(3.4, top + 5.4), at(5.0, top + 7.0)], 1, 0.03)
    s.hue = PALE
    s.loft([at(4.8, top + 6.9), at(4.6, top + 7.1), at(4.8, top + 7.4), at(5.4, top + 7.5)], 1, 0.02)
    for a in (-1, 1):
        x = cx + a * (w - 5.6)
        rod(s, (x, cy, top + 7.4), (x, cy, top + 9.4), 0.28, SLATE, 8, tip=0.1)
        rod(s, (x, cy, top + 9.4), (x, cy, top + 11.4), 0.07, DARK, 5)
    for place, out in (((FRONT + 0.4, cy), (-1, 0)), ((cx, y1 - 0.4 if outer > 0 else y0 + 0.4), (0, outer))):
        side = Side(s, place, out)
        z = top + 0.1
        shape = arch(0, z, 5.2, 5.6)
        side.slab(shape, -2.2, 0.35, GRANITE, 1.05)
        side.bow(0, z + 3.0, 2.3, 0.6, 0.3, 0.75, PALE)
        side.disc(0, z + 3.0, 1.55, 0.3, 0.55, PALE, 24)
        side.disc(0, z + 3.0, 1.25, 0.5, 0.62, "#f4f0e2", 24)
        side.slab([(-0.07, z + 2.9), (0.07, z + 2.9), (0.05, z + 4.0), (-0.05, z + 4.0)], 0.6, 0.68, DARK)
        side.slab([(-0.1, z + 2.9), (0.8, z + 3.3), (0.76, z + 3.42), (-0.1, z + 3.1)], 0.6, 0.68, DARK)
        for e in (-1, 1):
            side.slab([(e * 2.6 - 0.9, z), (e * 2.6 + 0.9, z), (e * 2.6 + 0.5, z + 1.7), (e * 2.6 - 0.5, z + 1.7)], -0.5, 0.3, PALE)
            p = side(e * 4.6, 0, -0.4)
            urn(s, (p.x, p.y), top + 1.6, 2.2)


def hall(s):
    y0, y1 = SOUTH[1], NORTH[0]
    ring = box(-32.8, y0, CORNER, y1)
    courses(s, ring, 0, 12.4, 1.25)
    for z, h, out in ((0, 0.8, 0.2), (5.5, 0.45, 0.3), (12.3, 0.5, 0.35), (12.8, 0.45, 0.8)):
        band(s, ring, z, h, out, PALE)
    prism(s, ring, 13.2, 13.3, PLATFORM)
    balusters(s, [(-32.9, y1), (-32.9, y0), (-32.5, y0), (-32.5, y1)], 13.25, 1.3, 0.75, PALE)
    hipped(s, (-31.2, y0 + 1), (CORNER, y0 + 1), (CORNER, y1 - 1), (-31.2, y1 - 1), 13.3, 3.4, TILE, 0)
    for k in (1, 3):
        side, long = sides(s, ring)[k]
        for i in range(7):
            u = (i - 3) * long / 7
            door = i in (2, 3, 4)
            side.opening(u, 0.3 if door else 1.2, 3.4, 4.8 if door else 3.9, False, 0.35, 0.25, PALE, "#4a5a50" if door else PANE, bars=4)
            side.opening(u, 6.5, 3.7, 5.2, True, 0.5, 0.4, PALE, "#8d9690", bars=5)
            side.box(u, 11.5, 0.8, 1.0, 0.1, 0.65, PALE)
        for i in range(8):
            u = max(-long / 2 + 0.5, min(long / 2 - 0.5, (i - 3.5) * long / 7))
            side.box(u, 0.8, 1.0, 11.6, 0, 0.35, GRANITE, 1.08)
            if k == 3:
                p = side(u, 0, 0)
                urn(s, (p.x, p.y), 14.5, 1.5)
    for k in range(3):
        prism(s, box(-36 + k * 0.45, y0 + 9, -32.8, y1 - 9), k * 0.17, k * 0.17 + 0.17, PALE)


def wings(s):
    for y0, y1, x1 in ((8.2, 18.8, 148.8), (-54.0, -43.2, 148)):
        ring = box(END, y0, x1, y1)
        prism(s, ring, 0, 5.4, "#e9e2cf")
        band(s, ring, 0, 0.9, 0.08, GRANITE)
        band(s, ring, 5.2, 0.3, 0.3, GRANITE)
        hipped(s, *ring, 5.5, 2.9, TILE, 0.7)
        for k in (0, 2):
            side, long = sides(s, ring)[k]
            n = 24
            for i in range(n):
                side.opening((i + 0.5 - n / 2) * long / n, 0.2 if i % 3 == 1 else 1.4, 1.5, 3.4 if i % 3 == 1 else 2.2, True, 0.25, 0.1, GRANITE, "#35584a" if i % 3 == 1 else PANE)
    for ring in (box(7.7, -7.1, 149, -4.7), box(17.2, -4.9, 149, -2.1), box(7.7, -20.8, 93.1, -15.4), box(93.1, -19.8, 160, -16.4), box(7.7, -31.8, 134, -29.3), box(17.3, -34.4, 149.4, -30.3), box(CORNER, -38, 7.7, 2.5)):
        prism(s, ring, 0, 0.55, PLATFORM)


def columns(s):
    """Green iron along the platforms, and what the glass lies on."""
    for y, end in ((-6, 146), (-30.6, 146)):
        for k in range(23):
            x = -10 + k * 7
            if x > end:
                break
            rod(s, (x, y, 0.5), (x, y, 1.5), 0.34, IRON, 8, tip=0.24)
            rod(s, (x, y, 1.5), (x, y, 7.8), 0.17, IRON, 8)
            s.hue = IRON
            s.box((x, y, 5.4), (0.6, 0.6, 0.5))
            for e in (-1, 1):
                rod(s, (x, y, 5.9), (x + e * 1.6, y, 7.9), 0.09, IRON, 4)
                rod(s, (x, y, 5.9), (x, y + e * 1.9, 7.9), 0.09, IRON, 4)
            if x < 87:
                # Half of a truss from each side.
                up = -1 if y > -18 else 1
                rod(s, (x, y, 8), (x, -18.3, 12.6), 0.12, IRON, 4)
                rod(s, (x, y, 8), (x, -18.3, 9.6), 0.07, IRON, 4)
                for t in (0.33, 0.66):
                    w = y + (-18.3 - y) * t
                    rod(s, (x, w, 8 + 4.6 * t), (x, w, 8 + 1.6 * t), 0.06, IRON, 4)
        rod(s, (CORNER, y, 7.95), (end, y, 7.95), 0.2, IRON, 4)
    rod(s, (CORNER, -18.3, 12.65), (87.4, -18.3, 12.65), 0.2, IRON, 4)


def glass(s):
    def slope(x0, x1, y0, z0, y1, z1, hue, every=3.5):
        n = round((x1 - x0) / every)
        for k in range(n):
            a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
            s.hue = hue
            s.face([(a, y0, z0), (b, y0, z0), (b, y1, z1), (a, y1, z1)], 1 if k % 2 else 0.88)
    for y in (-5.2, -31.4):
        m = y + (-18.3 - y) * 0.45
        slope(CORNER, 87.4, y, 7.9, m, 10.0, SHED)
        slope(CORNER, 87.4, m, 10.05, -18.3, 12.6, "#dfeef0")
    slope(CORNER, 148.9, -6.4, 7.6, 3.0, 6.2, SHED)
    slope(CORNER, 149.4, -30.2, 7.6, -38.6, 6.2, SHED)
    slope(95.1, 144.3, -10.6, 7.2, -6.4, 7.6, SHED)
    slope(95.1, 144.5, -25.4, 7.2, -30.2, 7.6, SHED)


# The mouths of the tunnels: where the middle is, half the width, how high the sides stand and the arch rises over them.
MOUTHS = ((2.1, 4.3, 1.8, 4.3), (-18.0, 9.5, 0.9, 8.4), (-37.4, 4.1, 1.8, 4.1))
FACE, TOP = 150.0, 12.0


def portal(s):
    """The wall at the end of the tracks, with the tunnels under Batalha."""
    dark = "#3d3a36"
    wall = Side(s, (FACE, -18, 0), (-1, 0, 0))
    across = lambda y: (Vector((FACE, y, 0)) - wall(0, 0)).dot(wall.along)
    edges = []
    for mid, half, stand, rise in MOUTHS:
        n = 18
        curve = [(mid + half * math.cos(math.pi * i / n), stand + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]
        line = [(mid + half, -1)] + curve + [(mid - half, -1)]
        for (y0, z0), (y1, z1) in zip(curve, curve[1:]):
            # Stone from the arch up to the top, in courses.
            for k in range(4):
                a = [(FACE, y, z + (TOP - z) * t) for y, z, t in ((y0, z0, k / 4), (y1, z1, k / 4), (y1, z1, (k + 1) / 4), (y0, z0, (k + 1) / 4))]
                s.hue = GRANITE
                s.face(a, 1 + rng.uniform(-0.06, 0.06))
        # Long wedges around it.
        m = 31 if half > 6 else 17
        long = 1.25 if half > 6 else 0.8
        for i in range(m):
            t0, t1 = math.pi * (i + 0.04) / m, math.pi * (i + 0.96) / m
            far = long * (1.25 if i % 2 else 0.95)
            p = [(half * math.cos(t0), rise * math.sin(t0)), (half * math.cos(t1), rise * math.sin(t1)), ((half + far) * math.cos(t1), (rise + far) * math.sin(t1)), ((half + far) * math.cos(t0), (rise + far) * math.sin(t0))]
            wall.slab([(across(mid + y), stand + z) for y, z in p], 0, 0.16, GRANITE, rng.uniform(0.84, 1.02))
        # Inside it grows dark.
        for k in range(6):
            x0, x1 = FACE + 0.7 * k, FACE + 0.7 * (k + 1)
            tone = (0.9, 0.6, 0.38, 0.22, 0.12, 0.06)[k]
            s.hue = "#8c8377"
            for (y0, z0), (y1, z1) in zip(line, line[1:]):
                s.face([(x0, y0, z0), (x1, y0, z0), (x1, y1, z1), (x0, y1, z1)], tone * rng.uniform(0.93, 1.05))
            s.hue = "#6f675c"
            s.face([(x0, mid - half, 0.03), (x1, mid - half, 0.03), (x1, mid + half, 0.03), (x0, mid + half, 0.03)], tone)
        s.hue = "#0d0c0b"
        s.face([(FACE + 4.2, y, z) for y, z in line])
        edges += [mid + half, mid - half]
    ends = [10.5] + edges + [-47.5]
    for a, b in zip(ends[::2], ends[1::2]):
        for k in range(11):
            s.hue = GRANITE
            s.face([(FACE, a, TOP * k / 11), (FACE, b, TOP * k / 11), (FACE, b, TOP * (k + 1) / 11), (FACE, a, TOP * (k + 1) / 11)], 1 + rng.uniform(-0.07, 0.07))
    for a in (10.5, -47.5):
        s.face([(FACE, a, 0), (FACE + 24, a, 0), (FACE + 24, a, TOP), (FACE, a, TOP)], 0.9)
    s.hue = "#98a67c"
    s.face([(FACE, 10.5, TOP), (FACE, -47.5, TOP), (FACE + 24, -47.5, TOP), (FACE + 24, 10.5, TOP)])
    # A cornice, a parapet, and a stone with the date over the middle one.
    u = across(-18.5)
    wall.box(u, TOP - 0.5, 58, 0.3, 0, 0.35, GRANITE, 1.05)
    wall.box(u, TOP, 58, 0.35, -0.5, 0.5, GRANITE, 1.08)
    wall.box(u, TOP + 0.35, 58, 0.9, -0.4, 0.1, GRANITE, 0.97)
    wall.box(u, TOP + 1.25, 58, 0.2, -0.5, 0.2, GRANITE, 1.08)
    u = across(-18)
    wall.box(u, TOP - 1.75, 3.0, 1.1, 0, 0.3, GRANITE, 1.06)
    wall.box(u, TOP - 1.55, 2.2, 0.65, 0.3, 0.36, "#a8864e")
    # Signals on the platform between the two tracks.
    for y in (-17.7, -18.5):
        rod(s, (FACE - 2.5, y, 0.5), (FACE - 2.5, y, 4.3), 0.09, "#d8d8d4", 6)
        s.hue = dark
        s.box((FACE - 2.5, y, 3.3), (0.25, 0.5, 1.5))
        s.hue = "#e0342c"
        s.box((FACE - 2.66, y, 3.7), (0.08, 0.26, 0.26))


def station(s):
    hall(s)
    pavilion(s, *NORTH, 1)
    pavilion(s, *SOUTH, -1)


model("sao-bento", {"station": station, "wings": wings, "iron": columns, "glass": glass, "portal": portal}, {
    "front": ((-95, -18, 9), (-20, -18, 9), 62, (1200, 560)), "corner": ((-85, -95, 14), (-15, -35, 10), 40, (1100, 700)), "air": ((-70, 95, 75), (45, -15, 0), 52, (1200, 760)), "mouth": ((112, -18.3, 4), (150, -18, 6), 72, (1200, 700)), "mouths": ((96, -75, 30), (152, -18, 4), 50, (1200, 700)), "in": ((20, -18, 3), (-16, -18, 7), 75, (900, 600)),
}, soft=0.42)
