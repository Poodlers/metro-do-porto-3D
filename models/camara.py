"""The city hall of Porto, by Correia da Silva, with the steps, Almeida Garrett and the blue letters before it.

  blender --background --factory-startup --python models/camara.py -- [--preview DIR [view ...]]

Our own model. Outline and the height of the tower come from OpenStreetMap, the rest from photographs. Metres; the origin is
the middle of the front, 24 m east and 206 m north of 41.1480, -8.6110. +X runs to the right along the front, 9.3 degrees
south of east, and +Y into the building.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import DARK, PALE, Side, arch, balusters, band, figure, lay, letters, model, prism, rod, sides, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402

GRANITE, SLATE, COPPER, PANE, PAVING, BRONZE, BLUE = "#c6bca6", "#8d959b", "#6fae95", "#4c5860", "#cfc9bb", "#4a5a4e", "#1d4fa3"
RING = [(-25, -1), (25, -1), (31.8, 4), (29.4, 12.8), (14.5, 50.5), (-15, 50.5), (-29.4, 12.8), (-31.8, 4)]
COURTS = [[(-22, 15), (-7.5, 15), (-7.5, 36), (-13.5, 36)], [(7.5, 15), (22, 15), (13.5, 36), (7.5, 36)]]
BASE, MAIN, TOP = 9.0, 20.0, 26.6
STONE = 1.0


def courses(s, ring, low, high, step):
    n = max(1, round((high - low) / step))
    for k in range(n):
        prism(s, ring, low + (high - low) * k / n, low + (high - low) * (k + 1) / n, GRANITE, (1 + rng.uniform(-0.04, 0.04)) * (0.93 if k % 2 else 1), lid=False)


def storeys(s, side, long, n, rich):
    """One side of the building: arches below, tall windows with pediments, and a gallery of small ones on top."""
    step = long / n
    for i in range(n):
        u = (i + 0.5 - n / 2) * step
        side.opening(u, 2.6, min(2.3, step * 0.55), 4.9, True, 0.5, 0.3, PALE, DARK, bars=2)
        side.opening(u, BASE + 1.5, min(1.9, step * 0.46), 4.6, False, 0.32, 0.25, PALE, PANE, bars=2)
        if rich:
            side.disc(u, BASE + 8.1, 0.75, 0, 0.3, PALE, 14)
            side.disc(u, BASE + 8.1, 0.5, 0.3, 0.34, DARK, 14)
            side.bow(u, BASE + 6.9, 1.35, 0.32, 0, 0.55, PALE, flat=0.6, n=8)
            side.box(u, BASE + 6.5, 3.1, 0.4, 0, 0.55, PALE)
            for e in (-1, 1):
                side.box(u + e * 1.35, BASE + 1.3, 0.36, 5.2, 0, 0.42, PALE)
            # A balcony with its railing.
            side.box(u, BASE + 0.5, 3.4, 0.3, 0, 1.1, PALE)
            side.box(u, BASE + 1.45, 3.4, 0.16, 0.8, 1.1, PALE)
            for k in range(7):
                side.box(u + (k - 3) * 0.5, BASE + 0.8, 0.2, 0.66, 0.88, 1.04, PALE, 0.95)
        else:
            side.slab([(u - 1.3, BASE + 6.5), (u + 1.3, BASE + 6.5), (u, BASE + 7.4)], 0, 0.35, PALE)
        for e in (-0.27, 0.27):
            side.opening(u + e * step, MAIN + 1.7, step * 0.3, 2.9, False, 0.18, 0.16, PALE, PANE)
    for i in range(n + 1):
        u = max(-long / 2 + 0.55, min(long / 2 - 0.55, (i - n / 2) * step))
        side.box(u, BASE + 0.5, 1.0, MAIN - BASE - 0.7, 0, 0.4, GRANITE, 1.07)
        side.box(u, MAIN + 0.9, 0.8, TOP - MAIN - 1.2, 0, 0.35, GRANITE, 1.07)
        p = side(u, 0, 0)
        urn(s, (p.x, p.y), TOP + 2.2, 2.4, 1, PALE)


def body(s):
    courses(s, RING, 0, BASE, 0.75)
    courses(s, RING, BASE, TOP, 2.2)
    for z, h, out in ((0, 1.6, 0.45), (BASE - 0.5, 0.5, 0.5), (BASE, 0.4, 0.8), (MAIN - 0.3, 0.4, 0.4), (MAIN + 0.1, 0.5, 0.9), (TOP - 0.4, 0.4, 0.4), (TOP, 0.5, 1.0)):
        band(s, RING, z, h, out, PALE)
    for k, (side, long) in enumerate(sides(s, RING)):
        if k == 0:
            # Both halves, left and right of the tower.
            for e in (-1, 1):
                storeys(s, Side(s, (e * 15.4, -1), (0, -1)), 18.6, 4, True)
        else:
            storeys(s, side, long, {1: 2, 2: 2, 3: 9, 4: 7, 5: 9, 6: 2, 7: 2}[k], k in (1, 7))
    balusters(s, wider(RING, 0.2), TOP + 0.5, 1.5, 0.9, PALE)
    # Grey roofs around two courtyards: wings in front, behind, at the sides and in the middle.
    z, up = TOP + 0.5, 3.4
    a, b = wider(RING, -1.6), [(-22, 15), (22, 15), (13.5, 36), (-13.5, 36)]
    lay(s, RING, z, SLATE, 0.9)
    def ridge(pts, top):
        s.hue = SLATE
        inner = [(*p, z + up) for p in top]
        low = [(*p, z) for p in pts]
        for i in range(len(pts)):
            j = (i + 1) % len(pts)
            s.face([low[i], low[j], inner[j], inner[i]], 1 + 0.05 * (i % 2))
        s.face(inner, 0.95)
    for pts in ([(-28.5, 2), (-23.5, 0.6), (23.5, 0.6), (28.5, 2), (27, 13.5), (-27, 13.5)], [(-12.5, 37.5), (12.5, 37.5), (13.4, 49), (-13.8, 49)], [(-6.4, 13.6), (6.4, 13.6), (6.4, 37.4), (-6.4, 37.4)],
                [(-27.6, 13.6), (-23.4, 13.6), (-14.6, 37.4), (-18.2, 37.4)], [(23.4, 13.6), (27.6, 13.6), (18.2, 37.4), (14.6, 37.4)]):
        ridge(pts, wider(pts, -1.7))
    for court in COURTS:
        # The courtyards, as dark wells in the roof.
        lay(s, court, z + 0.05, "#6b6a66")
    for e in (-1, 1):
        for i in range(4):
            side = Side(s, (e * (11 + i * 4.2), 1.4), (0, -1))
            side.slab(arch(0, z + 1.2, 1.3, 1.9), -1.5, 0.2, PALE)
            side.slab(arch(0, z + 1.4, 0.8, 1.4), 0.2, 0.24, DARK)


def tower(s):
    h = 6.1
    cx, cy = 0.0, 4.6
    sq = lambda r: [(cx - r, cy - r), (cx + r, cy - r), (cx + r, cy + r), (cx - r, cy + r)]
    courses(s, sq(h), 0, BASE, 0.75)
    courses(s, sq(h), BASE, 42, 1.8)
    front = Side(s, (cx, cy - h), (0, -1))
    # The door, a balcony and a tall window over it.
    front.opening(0, 1.7, 2.9, 5.4, True, 0.6, 0.5, PALE, "#4b3a2c", bars=2)
    front.box(0, BASE + 0.1, 8.5, 0.4, 0, 1.9, PALE)
    front.box(0, BASE + 1.35, 8.5, 0.18, 1.5, 1.9, PALE)
    for k in range(17):
        front.box((k - 8) * 0.5, BASE + 0.5, 0.22, 0.85, 1.6, 1.8, PALE, 0.95)
    front.opening(0, BASE + 1.2, 3.0, 7.4, True, 0.5, 0.35, PALE, PANE, bars=3)
    for e in (-1, 1):
        # Giants that carry the balcony.
        p = front(e * 2.9, 0, 0.9)
        s.hue = PALE
        s.round([(0.5, 1.6), (0.42, 3.2), (0.62, 4.6), (0.5, 6.0), (0.7, 6.5), (0.34, 7.0), (0.42, 7.7), (0.5, 9.0)], 10, (p.x, p.y), 3)
        for u in (3.6, 4.8):
            q = front(e * u, 0, 0.35)
            s.round([(0.42, BASE + 0.6), (0.34, BASE + 1), (0.3, MAIN - 1), (0.46, MAIN - 0.4)], 10, (q.x, q.y), 2)
    for z, d, out in ((0, 1.6, 0.4), (MAIN - 0.3, 0.9, 0.6), (TOP - 0.2, 0.7, 0.8), (33.6, 0.5, 0.35), (41.6, 0.4, 0.5), (42, 0.5, 1.0)):
        band(s, sq(h), z, d, out, PALE)
    for k, (side, _) in enumerate(sides(s, sq(h))):
        side.opening(0, TOP + 1.1, 2.2, 4.8, True, 0.45, 0.3, PALE, PANE, bars=2)
        for e in (-1, 1):
            side.opening(e * 3.2, TOP + 1.3, 1.0, 3.6, False, 0.25, 0.2, PALE, PANE)
            side.box(e * (h - 0.8), TOP + 0.5, 1.6, 41.6 - TOP - 0.5, 0, 0.35, GRANITE, 1.06)
        # The clock.
        side.disc(0, 37.7, 2.5, 0, 0.5, PALE, 28)
        side.disc(0, 37.7, 2.05, 0.5, 0.56, "#f5f1e4", 28)
        side.bow(0, 37.7, 2.5, 0.45, 0, 0.9, PALE, n=14)
        for t in range(12):
            a = math.pi * t / 6
            side.slab([(1.75 * math.cos(a) + d * 0.08, 37.7 + 1.75 * math.sin(a) + f * 0.16) for d, f in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 0.56, 0.6, DARK)
        side.slab([(-0.09, 37.6), (0.09, 37.6), (0.06, 39.3), (-0.06, 39.3)], 0.58, 0.66, DARK)
        side.slab([(-0.1, 37.6), (1.1, 38.2), (1.05, 38.36), (-0.1, 37.8)], 0.58, 0.66, DARK)
        side.opening(0, 34.2, 1.4, 0.9, False, 0.2, 0.2, PALE, PANE)
    for x, y in sq(h + 0.3):
        s.hue = PALE
        s.box((x, y, 42.5), (1.5, 1.5, 1.8))
        urn(s, (x, y), 44.3, 3.2, 1, PALE)
    # The belfry, which narrows in two steps, with cut corners.
    def octagon(r, c):
        return [(cx - r + c, cy - r), (cx + r - c, cy - r), (cx + r, cy - r + c), (cx + r, cy + r - c), (cx + r - c, cy + r), (cx - r + c, cy + r), (cx - r, cy + r - c), (cx - r, cy - r + c)]
    for r, c, low, high, w, tall in ((4.8, 1.7, 42.5, 53.4, 2.2, 7.6), (3.7, 1.4, 53.9, 58.6, 1.5, 3.2)):
        ring = octagon(r, c)
        courses(s, ring, low, high, 1.6)
        for k, (side, long) in enumerate(sides(s, ring)):
            if k % 2 == 0:
                side.opening(0, low + 1.2, w, tall, True, 0.4, 0.3, PALE, DARK)
                side.box(0, low + 0.8, w + 1.4, 0.3, 0, 0.7, PALE)
            else:
                side.box(0, low, long * 0.5, high - low, 0, 0.45, PALE)
                p = side(0, 0, 0.3)
                urn(s, (p.x, p.y), high + 0.5, 2.6 if low < 50 else 1.7, 1, PALE)
        band(s, ring, high - 0.3, 0.35, 0.3, PALE)
        band(s, ring, high, 0.5, 0.75, PALE)
    # The green dome and its lantern.
    s.hue = COPPER
    s.round([(3.6, 59.1), (3.75, 60), (3.5, 61.4), (2.9, 62.8), (1.9, 63.9), (1.1, 64.4)], 16, (cx, cy), 2)
    s.round([(0.85, 64.4), (0.85, 66), (1.15, 66.2), (0.9, 66.9), (0.3, 67.6), (0.12, 68.4)], 12, (cx, cy), 2)
    rod(s, (cx, cy, 68.3), (cx, cy, 71.5), 0.1, COPPER, 5, tip=0.03)
    for k in range(4):
        side = Side(s, (cx, cy), (math.cos(math.pi / 2 * k), math.sin(math.pi / 2 * k)))
        side.disc(0, 60.9, 0.8, 3.2, 3.9, PALE, 12)
        side.disc(0, 60.9, 0.5, 3.9, 3.94, DARK, 12)


def before(s):
    # Steps up to the door.
    for k in range(7):
        prism(s, [(-17 - 0.4 * (6 - k), -8 + 0.75 * k), (17 + 0.4 * (6 - k), -8 + 0.75 * k), (17 + 0.4 * (6 - k), -1), (-17 - 0.4 * (6 - k), -1)], 0.23 * k, 0.23 * (k + 1), PAVING, 1 if k % 2 else 0.95)
    # Almeida Garrett, by Barata Feyo.
    x, y = 0.5, -21.5
    for k in range(5):
        prism(s, [(x - 9 + k * 0.5, y - 6.5 + k * 0.7), (x + 9 - k * 0.5, y - 6.5 + k * 0.7), (x + 9 - k * 0.5, y + 4), (x - 9 + k * 0.5, y + 4)], 0.18 * k, 0.18 * (k + 1), PAVING, 1 if k % 2 else 0.94)
    s.hue = PALE
    s.box((x, y + 1, 0.9), (3.1, 3.1, 4.3))
    s.box((x, y + 1, 5.2), (3.5, 3.5, 0.35))
    s.hue = BRONZE
    s.round([(1.35, 5.5), (1.45, 6.2), (1.15, 7.4), (1.25, 8.6), (1.1, 9.3), (0.45, 9.7), (0.5, 10.1), (0.56, 10.5), (0.42, 10.95), (0.05, 11.1)], 12, (x, y + 1), 3, tones=0.06)
    for e in (-1, 1):
        rod(s, (x + e * 1.0, y + 0.9, 9.1), (x + e * 1.35, y + 0.2, 7.6), 0.32, BRONZE, 7)
        rod(s, (x + e * 1.35, y + 0.2, 7.6), (x + e * 0.5, y - 0.4, 7.9), 0.25, BRONZE, 7)
        rod(s, (x + e * 0.55, y + 0.4, 6.9), (x + e * 0.5, y - 0.75, 6.8), 0.42, BRONZE, 7)
        rod(s, (x + e * 0.5, y - 0.75, 6.8), (x + e * 0.5, y - 0.7, 5.5), 0.34, BRONZE, 7)
    # The letters everybody has their picture taken with.
    letters(s, "Porto.", 2.5, lambda u, z, d: (x + u, y - 4.6 - d, 0.85 + z), BLUE, deep=0.7, bold=0.06)
    for e in (-1, 1):
        for v in (-5, -15):
            x = e * 22
            rod(s, (x, v, 0), (x, v, 11), 0.1, "#dcdcd6", 6)
            # Portugal and the city, blue and white.
            for a, b, hue in ((0, 1.0, "#1b7a3d"), (1.0, 2.6, "#cf2b2b")) if v == -5 else ((0, 1.3, "#f4f4f0"), (1.3, 2.6, "#2f63b8")):
                s.hue = hue
                s.face([(x + a, v - 0.25 * a, 9.2), (x + b, v - 0.25 * b, 9.1), (x + b, v - 0.25 * b, 10.7), (x + a, v - 0.25 * a, 10.8)])


def hall(s):
    body(s)
    tower(s)


model("camara", {"hall": hall, "before": before}, {
    "front": ((0, -95, 12), (0, 0, 28), 48, (900, 900)), "near": ((-38, -52, 3), (0, 0, 22), 62, (900, 900)), "air": ((-75, -70, 80), (0, 15, 22), 45, (1000, 850)), "letters": ((-9, -40, 2), (0, -20, 6), 50, (800, 600)),
}, soft=0.42)
