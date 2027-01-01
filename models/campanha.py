"""The station of Porto-Campanhã: the old building of the Companhia Real with its clock, the platforms under their shells of concrete,
the white tower, and the terminal Minho e Douro below the offices of glass.

  blender --background --factory-startup --python models/campanha.py -- [--preview DIR [view ...]]

Our own model, after photographs. Platforms, tracks and outlines come from OpenStreetMap, by way of src/client/campanha.json. Metres; +X
runs along the tracks, away from the river, and +Y to the square in front. The south corner of the old building is the origin.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import DARK, TILE, Side, arch, band, hipped, lay, letters, model, prism, rod, sides, wider  # noqa: E402
from sculpt import rng  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "campanha.json"), encoding="utf8") as f:
    DATA = json.load(f)
WHITE, GRANITE, PALE, PANE = "#f1efe8", "#a89c86", "#bdb19b", "#5d6c76"
CONCRETE, SHELL, PAVING, YELLOW, STEEL = "#b5b2aa", "#a9a59b", "#c4c0b7", "#e8c12f", "#8f979c"
BLUE, RED, TAN, TIMBER = "#6f9fce", "#b8292f", "#c9b48d", "#b37a45"
# How high the platforms are.
EDGE = 0.6
box = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]


def block(s, x0, x1, back, front, floors, skip=()):
    """A wing of the old building: white walls between corners of granite, with arched windows. `skip` are the ends that stand against
    others."""
    ring = box(x0, back, x1, front)
    top = 11.6 if floors == 2 else 6.6
    prism(s, ring, 0, top, WHITE, lid=False)
    for k, (w, long) in enumerate(sides(s, ring)):
        if k in skip:
            continue
        w.box(0, 0, long + 0.1, 0.95, 0, 0.14, GRANITE, 0.95)
        for e in (-1, 1):
            w.box(e * (long / 2 - 0.5), 0.9, 1.0, top - 0.9, 0, 0.12, GRANITE)
        n = max(2, round(long / 3.9))
        for i in range(n):
            u = (i + 0.5 - n / 2) * (long - 1.6) / n
            door = i % 3 == 1
            w.opening(u, 0.15 if door else 1.25, 1.9, 4.8 if door else 3.7, True, 0.34, 0.18, GRANITE, PANE, bars=3)
            if floors == 2:
                w.opening(u, 7.7, 1.45, 2.7, True, 0.3, 0.16, GRANITE, PANE, bars=2)
                w.box(u, 10.75, 2.3, 0.2, 0, 0.3, GRANITE)
        if floors == 2:
            w.box(0, 6.5, long + 0.2, 0.55, 0, 0.22, GRANITE)
        w.box(0, top - 0.7, long + 0.2, 0.7, 0, 0.14, GRANITE)
    band(s, ring, top, 0.35, 0.45, PALE)
    hipped(s, *ring, top + 0.35, 2.3, TILE, 0.3, gables=(3 in skip and floors == 1, 1 in skip and floors == 1))


def centre(s):
    """The middle of the old building, with the clock over its three doors."""
    x0, x1, front = 36.1, 66.8, 15.5
    ring, top = box(x0, 0, x1, front), 12.7
    prism(s, ring, 0, top, WHITE, lid=False)
    for k, (w, long) in enumerate(sides(s, ring)):
        half = long / 2
        w.box(0, 0, long + 0.2, 1.0, 0, 0.18, GRANITE, 0.95)
        w.box(0, 6.5, long + 0.3, 0.8, 0, 0.28, GRANITE)
        w.box(0, 11.5, long + 0.2, 1.2, 0, 0.2, GRANITE)
        for e in (-1, 1):
            for a, out in ((half - 0.65, 0.2), (half - 1.9, 0.12)):
                w.box(e * a, 1.0, 1.05, 10.6, 0, out, GRANITE, 1.03)
        if k in (0, 2):
            # Three bays of granite between two of white on either side.
            w.box(0, 0.9, 13.6, 10.7, 0, 0.14, GRANITE, 1.04)
            for u in (-6.5, -2.2, 2.2, 6.5):
                w.box(u, 1.0, 0.95, 5.5, 0.14, 0.42, PALE)
                w.box(u, 7.3, 0.85, 4.2, 0.14, 0.4, PALE)
                w.box(u, 11.1, 1.2, 0.5, 0.14, 0.5, PALE)
            for u in (-4.35, 0, 4.35):
                w.opening(u, 0.15, 2.5, 5.2, True, 0.3, 0.14, PALE, PANE, bars=3, base=0.14)
                w.opening(u, 7.9, 1.7, 3.0, True, 0.3, 0.14, PALE, PANE, bars=2, base=0.14)
                w.box(u, 7.35, 2.4, 0.5, 0.14, 0.4, PALE)
            for u in (-11.8, -8.6, 8.6, 11.8):
                w.opening(u, 1.25, 2.0, 3.8, True, 0.36, 0.2, GRANITE, PANE, bars=3)
                w.opening(u, 7.9, 1.6, 2.9, True, 0.34, 0.18, GRANITE, PANE, bars=2)
                w.box(u, 11.05, 2.6, 0.22, 0, 0.4, PALE)
        else:
            for u in (-4.2, 0, 4.2):
                w.opening(u, 7.9, 1.6, 2.9, True, 0.34, 0.18, GRANITE, PANE, bars=2)
                w.box(u, 11.05, 2.6, 0.22, 0, 0.4, PALE)
    band(s, ring, top, 0.3, 0.6, PALE)
    band(s, ring, top + 0.3, 0.3, 0.3, PALE)
    hipped(s, *ring, top + 0.6, 3.3, TILE, -0.3)
    w = Side(s, ((x0 + x1) / 2, front), (0, 1))
    # The parapet with the name, and the clock between its scrolls.
    w.box(0, top + 0.5, 15.0, 1.5, -1.0, 0.35, GRANITE, 1.05)
    w.box(0, top + 2.0, 15.5, 0.3, -1.1, 0.55, PALE)
    letters(s, "CAMPANHÃ", 0.72, lambda a, b: w(a, top + 0.9 + b, 0.38), "#3a352c")
    for e in (-1, 1):
        letters(s, "PORTO", 0.5, lambda a, b: w(e * 5.6 + a, top + 1.0 + b, 0.38), "#3a352c")
    z = top + 2.3
    w.slab([(-3.4, z), (3.4, z), (3.1, z + 0.7), (2.5, z + 1.3), (2.35, z + 3.1), (1.75, z + 3.3), (1.2, z + 4.05), (0, z + 4.35), (-1.2, z + 4.05), (-1.75, z + 3.3), (-2.35, z + 3.1), (-2.5, z + 1.3), (-3.1, z + 0.7)], -0.9, 0.2, GRANITE, 1.05)
    for e in (-1, 1):
        w.disc(e * 3.05, z + 0.65, 0.62, 0.0, 0.4, PALE, 12, 0.1)
        w.box(e * 2.1, z + 3.0, 1.1, 0.28, -0.9, 0.5, PALE)
    w.bow(0, z + 2.0, 1.42, 0.5, 0.2, 0.5, PALE, 0, 2 * math.pi, n=24)
    w.disc(0, z + 2.0, 1.42, 0.2, 0.26, "#fbfaf4", 24)
    for k in range(12):
        a = math.pi * k / 6
        w.slab([(math.cos(a) * r - math.sin(a) * q, z + 2.0 + math.sin(a) * r + math.cos(a) * q) for r, q in ((1.05, -0.05), (1.3, -0.05), (1.3, 0.05), (1.05, 0.05))], 0.26, 0.28, DARK)
    # Five minutes to ten.
    for a, r, q in ((math.radians(90 + 62.5), 0.72, 0.075), (math.radians(90 + 30), 1.1, 0.05)):
        w.slab([(math.cos(a) * b - math.sin(a) * c, z + 2.0 + math.sin(a) * b + math.cos(a) * c) for b, c in ((-0.2, -q), (r, -q), (r, q), (-0.2, q))], 0.28, 0.31, DARK)
    w.disc(0, z + 4.4, 0.6, -0.6, 0.35, PALE, 9, 0.15, 1.2)
    # The flags over the door.
    for e, hue in ((-1, "#1f6b3c"), (1, "#1d3f8f")):
        rod(s, w(e * 1.1, 7.6, 0.4), w(e * 1.1, 10.2, 2.0), 0.05, WHITE, 5)
        s.hue = hue
        a, b = w(e * 1.1, 10.1, 1.95), w(e * 1.1, 8.9, 1.2)
        s.face([a, b, b + Vector((0, 0, -1.3)), a + Vector((0, 0, -1.4))])
        s.face([a + Vector((0, 0, -1.4)), b + Vector((0, 0, -1.3)), b, a])


def old(s):
    block(s, 0, 13.8, 0, 12.2, 2)
    block(s, 88.8, 102.8, 0, 12.7, 2)
    block(s, 13.8, 36.1, 0, 11.8, 1, (1, 3))
    block(s, 66.8, 88.8, 0, 11.9, 1, (1, 3))
    centre(s)
    # The signal box to the south, and the water tower before it.
    ring = box(-58.8, 0, -19.1, 9.2)
    prism(s, ring, 0, 13.4, "#ddd9cf")
    for w, long in sides(s, ring):
        for z in (1.2, 4.4, 7.6, 10.8):
            w.box(0, z, long - 1.4, 1.5, 0, 0.05, "#46525a")
            for k in range(1, round(long / 2)):
                w.box(-long / 2 + k * long / round(long / 2), z, 0.3, 1.5, 0, 0.09, "#ddd9cf")
    band(s, ring, 13.4, 0.5, 0.2, CONCRETE)
    s.hue = PALE
    at = (-12.1, 4.6)
    s.round([(3.9, 0), (3.8, 0.7), (3.5, 0.9), (3.4, 6.2), (3.9, 6.7)], 8, at, 1)
    s.hue = "#7e868a"
    s.round([(3.7, 6.7), (3.7, 9.6), (3.9, 9.8), (0.3, 11.2)], 16, at, 1)


def sign(s, x, y, z):
    """The name of the station, hanging from a roof, to be read from both sides."""
    s.hue = "#f7f7f4"
    s.box((x, y, z), (3.5, 0.12, 0.72))
    for e in (-1, 1):
        rod(s, (x + e * 1.4, y, z + 0.7), (x + e * 1.4, y, z + 1.5), 0.04, DARK, 4)
        w = Side(s, (x, y), (0, e))
        letters(s, "CAMPANHÃ", 0.4, lambda a, b: w(a, z + 0.16 + b, 0.08), "#1d1d1f")


def shell(s, x0, x1, y0, y1):
    """A roof of concrete, folded up to its edges and down to each column in its middle."""
    n = round((x1 - x0) / 13.9)
    bay, mid = (x1 - x0) / n, (y0 + y1) / 2
    steps = 8
    rows = []
    for k in range(n * steps + 1):
        rise = math.sin(math.pi * k / steps) ** 2
        x = x0 + bay * k / steps
        # From one edge to the other, above and below.
        above = [(y0, 5.75 + 0.5 * rise), (y0 + 2.4, 5.6 + 0.4 * rise), (mid, 5.45 + 0.35 * rise), (y1 - 2.4, 5.6 + 0.4 * rise), (y1, 5.75 + 0.5 * rise)]
        below = [(y0, 5.55 + 0.5 * rise), (y0 + 2.4, 5.1 + 0.6 * rise), (mid, 4.65 + 0.75 * rise), (y1 - 2.4, 5.1 + 0.6 * rise), (y1, 5.55 + 0.5 * rise)]
        rows.append([Vector((x, *p)) for p in above + below[::-1]])
    m = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(m):
            j = (i + 1) % m
            s.hue = SHELL if i < 4 else CONCRETE
            s.face([a[i], b[i], b[j], a[j]])
    s.hue = CONCRETE
    s.face(rows[0])
    s.face(rows[-1][::-1])
    for k in range(n):
        x = x0 + bay * (k + 0.5)
        # Under the lowest places of the shell, which are between two bays.
        x = x0 + bay * k if k else x0 + 0.6
        foot, head = [(a * 0.42, b * 0.32) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], [(a * 0.95, b * 0.75) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        ring = lambda q, z: [(x + a, mid + b, z) for a, b in q]
        s.hue = CONCRETE
        s.loft([ring(foot, EDGE), ring(foot, 3.2), ring(head, 4.9)], 1, 0.02, lid=False)
        if k % 2:
            sign(s, x + 6.9, mid, 3.9)
        # Benches with their backs to each other.
        for e in (-1, 1):
            s.hue = STEEL
            s.box((x + 4.5, mid + e * 0.45, EDGE + 0.42), (2.6, 0.5, 0.06))
            s.box((x + 4.5, mid + e * 0.18, EDGE + 0.45), (2.6, 0.06, 0.5))
            for q in (-1, 1):
                s.box((x + 4.5 + q, mid + e * 0.45, EDGE), (0.08, 0.4, 0.42))


def along(s, x0, x1):
    """The roof before the old building: timber on columns with red arms, behind a tilted edge of metal."""
    s.hue = "#a7a9a6"
    s.face([(x0, 0, 6.3), (x0, -7.3, 5.7), (x1, -7.3, 5.7), (x1, 0, 6.3)])
    s.hue = TIMBER
    s.face([(x0, 0, 6.1), (x1, 0, 6.1), (x1, -7.3, 5.5), (x0, -7.3, 5.5)])
    s.hue = TAN
    s.face([(x0, -7.3, 5.3), (x1, -7.3, 5.3), (x1, -7.9, 6.5), (x0, -7.9, 6.5)])
    s.face([(x0, -7.9, 6.5), (x1, -7.9, 6.5), (x1, -7.3, 5.3), (x0, -7.3, 5.3)])
    n = round((x1 - x0) / 8.5)
    for k in range(n):
        x, y = x0 + (k + 0.5) * (x1 - x0) / n, -4.4
        rod(s, (x, y, EDGE), (x, y, EDGE + 0.6), 0.3, CONCRETE, 8)
        rod(s, (x, y, EDGE + 0.6), (x, y, 3.0), 0.15, BLUE, 8)
        rod(s, (x, y, 3.0), (x, y, 5.7), 0.15, WHITE, 8)
        for e in (-1, 1):
            s.hue = RED
            a, b, c = Vector((x, y + e * 0.1, 4.4)), Vector((x, y + e * 0.1, 5.6)), Vector((x, y + e * 2.1, 5.6))
            for d in (-0.06, 0.06):
                q = Vector((d, 0, 0))
                face = [a + q, c + q, b + q]
                s.face(face if (e > 0) == (d > 0) else face[::-1])
            s.hue = "#35383b"
            s.round([(0.3, 4.75), (0.16, 5.0), (0.05, 5.4)], 7, (x, y + e * 1.5), 1)
            s.hue = "#fbf0cf"
            s.round([(0.05, 4.5), (0.2, 4.6), (0.2, 4.76)], 7, (x, y + e * 1.5), 1)
        if k % 3 == 1:
            sign(s, x + (x1 - x0) / n / 2, -6.0, 3.9)


def platforms(s):
    for ring in DATA["platforms"]:
        prism(s, [tuple(p) for p in ring], 0, EDGE, CONCRETE, 1.02)
    # A yellow line along each edge.
    for x0, x1, y0, y1 in ((-84, 390, -7.8, -6.2), (-60, 356, -15.6, -15.4), (-60, 356, -24.4, -23.7), (-60, 390, -32.7, -32.1), (-60, 390, -41.7, -40.6), (-40, 342, -50.4, -49.8), (-14, 342, -59.0, -58.3), (6, 260, -68.0, -67.0), (8, 260, -76.0, -75.7)):
        s.hue = YELLOW
        s.face([(x0, y0, EDGE + 0.03), (x1, y1, EDGE + 0.03), (x1, y1 + 0.3, EDGE + 0.03), (x0, y0 + 0.3, EDGE + 0.03)])
    along(s, -68.9, 121.0)
    shell(s, 7.9, 216.9, -24.2, -15.7)
    shell(s, 8.1, 217.0, -40.8, -32.8)
    shell(s, 19.2, 106.8, -59.0, -50.0)
    shell(s, 7.8, 96.0, -76.2, -67.6)


def tracks(s):
    """Ballast, sleepers and rails."""
    for line in DATA["rails"]:
        for a, b in zip(line, line[1:]):
            a, b = Vector((*a, 0)), Vector((*b, 0))
            long = (b - a).length
            if long < 0.5:
                continue
            way = (b - a) / long
            side = Vector((-way.y, way.x, 0))
            up = lambda p, z: (p.x, p.y, z)
            s.hue = "#a3988a"
            s.face([up(a - side * 1.5, 0.05), up(b - side * 1.5, 0.05), up(b + side * 1.5, 0.05), up(a + side * 1.5, 0.05)])
            for e in (-1, 1):
                s.hue = "#6b5a4c"
                p, q = a + side * (e * 0.83 - 0.05), b + side * (e * 0.83 - 0.05)
                s.face([up(p, 0.14), up(q, 0.14), up(q + side * 0.1, 0.14), up(p + side * 0.1, 0.14)])
    # Masts for the wires, beyond the roofs.
    for x in (-70, -40, 232, 282, 332):
        for y in (-20, -37, -54, -71.5):
            if y < -50 and x < 0 or y < -60 and x > 300:
                continue
            rod(s, (x, y, EDGE), (x, y, 8.6), 0.16, STEEL, 6)
            for e in (-1, 1):
                rod(s, (x, y, 7.4), (x, y + e * 5.2, 7.0), 0.06, STEEL, 4)
                rod(s, (x, y, 6.5), (x, y + e * 5.2, 7.0), 0.05, STEEL, 4)
                rod(s, (x, y + e * 5.2, 7.0), (x, y + e * 5.2, 6.3), 0.05, RED, 4)


def glazed(s, ring, low, floors, high=3.3):
    """Offices behind glass, with a pale line at every floor."""
    top = low + floors * high
    prism(s, ring, low, top, "#47626f", lid=False)
    for w, long in sides(s, ring):
        for k in range(floors):
            z = low + k * high
            w.box(0, z, long, 0.55, 0, 0.16, "#c3cacc")
            w.box(0, z + 1.9, long, 0.1, 0, 0.1, "#9fb0b6")
        n = round(long / 1.9)
        for i in range(1, n):
            w.box(-long / 2 + i * long / n, low, 0.09, top - low, 0, 0.13, "#9fb0b6")
        if long > 12:
            for i in range(round(long / 7)):
                for k in range(floors):
                    if rng.random() < 0.55:
                        w.box(-long / 2 + (i + rng.uniform(0.2, 0.8)) * 7, low + k * high + 0.55, 1.8, 2.7, 0, 0.05, rng.choice(("#6d8b99", "#39505c", "#7f9ba6")))
    band(s, ring, top, 0.6, 0.15, "#c3cacc")
    prism(s, wider(ring, -0.6), top, top + 0.65, "#8d9698")


def terminal(s):
    """The deck over the platforms to Minho and Douro, its hall of glass towards the square and the offices on it."""
    deck = [tuple(p) for p in DATA["deck"]]
    prism(s, deck, 6.5, 7.7, CONCRETE)
    s.hue = "#8f8c85"
    s.face([(*p, 6.5) for p in deck][::-1])
    for x in range(178, 376, 14):
        for y in (1.2, 14.5, 30, 49.5, 69):
            if y > 65 and not 205 < x < 250 and x < 300 or y > 65 and x > 302:
                continue
            rod(s, (x, y, 0), (x, y, 6.6), 0.55, CONCRETE, 10)
    # The hall.
    hall = box(147.6, 3.4, 170.6, 53.0)
    lay(s, hall, 0.08, PAVING, 1.04)
    for place, out, long in (((147.4, 28.2), (-1, 0), 50.4), ((159, 53.4), (0, 1), 23.6)):
        w = Side(s, place, out)
        w.box(0, 0, long, 6.5, -0.1, 0, "#5a737e")
        for i in range(round(long / 2.1) + 1):
            w.box(-long / 2 + i * long / round(long / 2.1), 0, 0.1, 6.5, 0, 0.12, "#d5dadb")
        for z in (2.5, 4.5):
            w.box(0, z, long, 0.1, 0, 0.1, "#d5dadb")
        for k in range(round(long / 12)):
            u = (k + 0.5) * long / round(long / 12) - long / 2
            w.box(u, 0, 3.4, 2.5, 0, 0.16, "#2c3a42")
            for e in (-1.7, 0, 1.7):
                w.box(u + e, 0, 0.14, 2.6, 0.1, 0.24, "#eef0ef")
        # A roof of glass on arms.
        for i in range(round(long / 4) + 1):
            u = -long / 2 + i * long / round(long / 4)
            rod(s, w(u, 7.7, -0.8), w(u, 7.2, 3.6), 0.08, "#dfe3e3", 4)
        s.hue = "#a8c3cb"
        s.face([w(-long / 2, 7.75, 0), w(-long / 2, 7.25, 3.6), w(long / 2, 7.25, 3.6), w(long / 2, 7.75, 0)])
    w = Side(s, (146.5, 28.2), (-1, 0))
    letters(s, "TERMINAL MINHO E DOURO", 0.75, lambda a, b: w(a, 6.72 + b, 0.05), "#3b4043")
    glazed(s, [tuple(p) for p in DATA["office"]["front"]], 7.7, 4)
    glazed(s, [tuple(p) for p in DATA["office"]["back"]], 7.7, 3)
    glazed(s, [tuple(p) for p in DATA["office"]["link"]], 7.7, 4)
    s.hue = "#dcd9d0"
    s.round([(5.9, 7.7), (5.9, 22.3), (5.3, 22.4)], 24, (221.2, 68.8), 24)
    # Flower beds and roof lights on the deck.
    for x, y in ((345, 8), (330, 8), (315, 8), (325, 58), (345, 58), (365, 58), (268, 60), (284, 60)):
        s.hue = "#dfe4e4"
        s.box((x, y, 7.7), (5, 3, 0.6))
        s.hue = "#8fb0bb"
        s.box((x, y, 8.3), (4.6, 2.6, 0.12))


def tower(s):
    """The white tower, open at its foot between tall piers."""
    ring = [tuple(p) for p in DATA["tower"]]
    prism(s, ring, 0, 21.0, "#ecebe5")
    for w, long in sides(s, ring):
        # The joints of its slabs.
        for k in range(1, 15):
            w.box(0, k * 1.4, long, 0.05, 0, 0.02, "#cfcdc5")
        for i in range(1, round(long / 2.6)):
            w.box(-long / 2 + i * long / round(long / 2.6), 0, 0.05, 21, 0, 0.02, "#d6d4cc")
        if long > 10:
            for k in range(3):
                w.box((k - 1) * 2.7, 0, 1.7, 6.2, 0, 0.05, "#4c4f50")
    band(s, ring, 20.8, 0.4, 0.06, "#d6d4cc")


def metro(s):
    """The stop of the metro beside the street, under a thin roof."""
    prism(s, box(89.5, 63.3, 172, 69.2), 0, 0.4, CONCRETE, 1.05)
    prism(s, box(108, 49.2, 172, 53.2), 0, 0.4, CONCRETE, 1.05)
    for y0, y1 in ((63.35, 63.7), (52.8, 53.15)):
        lay(s, box(92 if y0 > 60 else 109, y0, 171, y1), 0.43, YELLOW)
    ring = [tuple(p) for p in DATA["stop"]]
    prism(s, ring, 4.5, 4.9, "#e4e6e4")
    s.hue = "#b9bdbb"
    s.face([(*p, 4.5) for p in ring][::-1])
    for x in range(93, 196, 9):
        rod(s, (x, 68.3 if x < 170 else 79, 0.3), (x, 68.3 if x < 170 else 79, 4.5), 0.14, STEEL, 6)
    s.hue = "#f7f7f4"
    for x in (105, 135, 162):
        s.box((x, 66.2, 3.3), (4.2, 0.12, 0.7))
        for e in (-1, 1):
            w = Side(s, (x, 66.2), (0, e))
            letters(s, "Campanhã", 0.36, lambda a, b: w(a, 3.5 + b, 0.08), "#1d3f6f")
            rod(s, (x + e * 1.6, 66.2, 4.0), (x + e * 1.6, 66.2, 4.5), 0.03, DARK, 4)
        s.hue = "#f7f7f4"
    for x in (98, 118, 128, 148, 158):
        s.hue = "#5e6669"
        s.box((x, 67.6, 0.8), (2.4, 0.5, 0.08))
        s.box((x, 67.6, 0.4), (1.6, 0.3, 0.4))


def taxi(s, x, y, turn):
    """A taxi in black, with its roof in green as they have to be."""
    c, n = math.cos(turn), math.sin(turn)
    at = lambda a, b, z: (x + a * c - b * n, y + a * n + b * c, z)
    s.hue = "#1d1f21"
    ring = lambda a0, a1, half, z: [at(a0, -half, z), at(a1, -half, z), at(a1, half, z), at(a0, half, z)]
    s.loft([ring(-2.15, 2.15, 0.84, 0.3), ring(-2.2, 2.2, 0.9, 0.62), ring(-2.1, 2.1, 0.86, 0.95)], 1, 0.0)
    s.hue = "#3d4d57"
    s.loft([ring(-1.7, 1.15, 0.8, 0.95), ring(-1.25, 0.55, 0.66, 1.42)], 1, 0.0, lid=False)
    s.hue = "#2fa58c"
    s.face(ring(-1.25, 0.55, 0.66, 1.43))
    s.hue = "#f6f2dc"
    s.box(at(-0.3, 0, 1.43), (0.18, 0.6, 0.18), turn)
    for a in (-1.35, 1.35):
        for b in (-0.86, 0.86):
            p = Vector(at(a, b - 0.06, 0.32))
            rod(s, p, Vector(at(a, b + 0.06, 0.32)), 0.32, "#2b2b2d", 9)
    for a, hue in ((2.2, "#fff6d8"), (-2.2, "#c8342c")):
        for b in (-0.62, 0.62):
            s.hue = hue
            s.box(at(a, b, 0.62), (0.06, 0.34, 0.16), turn)


def square(s):
    # Slabs of concrete between the old building and the terminal, and the pavement before it.
    for x0, y0, x1, y1 in ((-4, 12.4, 104, 18.2), (104, 2.6, 146.4, 18.2), (92, 18.2, 146.4, 46.5)):
        for i in range(max(1, round((x1 - x0) / 6))):
            for k in range(max(1, round((y1 - y0) / 6))):
                w, d = (x1 - x0) / max(1, round((x1 - x0) / 6)), (y1 - y0) / max(1, round((y1 - y0) / 6))
                lay(s, box(x0 + i * w, y0 + k * d, x0 + (i + 1) * w, y0 + (k + 1) * d), 0.07, PAVING, rng.uniform(0.96, 1.05))
    # The bed with its hedges in the middle of the turning place.
    bed = [(44 + 19 * math.copysign(abs(math.cos(a)) ** 0.5, math.cos(a)), 32 + 4.2 * math.copysign(abs(math.sin(a)) ** 0.7, math.sin(a))) for a in (2 * math.pi * k / 24 for k in range(24))]
    prism(s, bed, 0, 0.35, PALE)
    lay(s, wider(bed, -0.4), 0.4, "#8fa65c")
    for k in range(46):
        x, y = rng.uniform(27, 61), rng.uniform(29.4, 34.6)
        r = rng.uniform(0.6, 1.1)
        s.hue = rng.choice(("#4f7a3a", "#5f8a42", "#6f9648", "#c9b13a"))
        s.round([(r, 0.35), (r * 1.1, 0.6), (r * 0.5, 0.95 + r * 0.2)], 7, (x, y), 2)
    for x, y, size in ((31, 32, 5.5), (57, 32, 5.2), (98, 44, 5.0), (112, 44, 5.4), (126, 44, 5.1)):
        tree(s, x, y, size, ground=lambda *_: 0.0)
    for k in range(6):
        taxi(s, 8 + k * 6.1, 20.4, math.pi)
    for k in range(3):
        taxi(s, 66 + k * 6.3, 20.4, math.pi)
    # Low walls, the stairs down to the metro, lamps, the red booth and bollards.
    for x, y, w, d in ((97, 30, 0.6, 12), (118, 33, 14, 0.6), (118, 36.5, 14, 0.6), (125, 34.8, 0.6, 3.5)):
        s.hue = CONCRETE
        s.box((x, y, 0), (w, d, 1.1))
    lay(s, box(111, 33.3, 124.7, 36.2), 0.1, "#55504c")
    for k in range(7):
        s.hue = "#8b8780"
        s.box((111.6 + k * 0.5, 34.8, 0.1), (0.25, 2.8, 0.06))
    for x, y in ((-2, 17.4), (17, 17.4), (34, 17.4), (69, 17.4), (88, 17.4), (104, 22), (104, 38), (136, 22), (136, 40)):
        rod(s, (x, y, 0), (x, y, 6.2), 0.1, "#6d7376", 6)
        s.hue = "#6d7376"
        s.round([(0.1, 6.0), (0.55, 6.2), (0.5, 6.35), (0.1, 6.45)], 9, (x, y + 0.5), 3)
    s.hue = RED
    s.box((90, 23.5, 0), (2.6, 2.2, 2.8))
    w = Side(s, (90, 24.6), (0, 1))
    letters(s, "CORREIOS", 0.3, lambda a, b: w(a, 2.3 + b, 0.03), "#ffffff")
    for k in range(14):
        rod(s, (92 + k * 3.6, 18.6 if k < 1 else 46.9, 0), (92 + k * 3.6, 18.6 if k < 1 else 46.9, 0.8), 0.12, CONCRETE, 7)


if __name__ == "__main__":
    model("campanha", {"station": old, "platforms": platforms, "tracks": tracks, "terminal": lambda s: [b(s) for b in (terminal, tower, metro)], "square": square}, {
        "front": ((51, 62, 5), (51, 10, 9), 58, (1300, 850)), "corner": ((70, 75, 9), (112, 6, 9), 70, (1300, 850)), "tracks": ((-45, -10, 9), (60, -18, 3), 66, (1300, 850)),
        "air": ((-60, 120, 110), (120, -5, 0), 62, (1500, 950)), "east": ((60, -130, 45), (120, 0, 0), 66, (1500, 900)), "along": ((70, -11.8, 3), (120, -12, 3), 80, (1200, 800)),
    }, soft=0.42)
