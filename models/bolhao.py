"""The Mercado do Bolhão, by António Correia da Silva (1914), as it is since its restoration.

  blender --background --factory-startup --python models/bolhao.py -- [--preview DIR [view ...]]

Our own model. Outlines come from OpenStreetMap and looks from photographs; heights are estimates. The street behind it lies a storey
higher than the one before it, but the map is flat here, so its northern half stands on windows that reach down to the ground.
Metres from the middle of its outline, +X east and +Y north.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import Side, arch, around, band, lay, model, prism, rod, sides, tube, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402

CREAM, PALE, SHADE, PLINTH = "#ead9b2", "#f3e8cd", "#d6c396", "#b9ab92"
SLATE, SLATE2, COPPER, GLASS, DARK, IRON = "#70737d", "#7d808a", "#6f9f8c", "#8ba3b0", "#3c4145", "#8d9a94"
METAL, METAL2, FLOOR, WHITE, RED, WOOD = "#b9bdc2", "#d3d6d6", "#dedad2", "#f4f2ec", "#b5303a", "#9a7b58"
FRUIT = ("#e58a2e", "#cf3f38", "#e9c53c", "#7fae45", "#b4508a", "#efe7d6", "#d9663a")
TOP = 14.0


def cross(a, b, c, d):
    """Where the line through a and b meets that through c and d."""
    (ax, ay), (bx, by), (cx, cy), (dx, dy) = a, b, c, d
    k = ((cx - ax) * (dy - cy) - (cy - ay) * (dx - cx)) / ((bx - ax) * (dy - cy) - (by - ay) * (dx - cx))
    return ax + (bx - ax) * k, ay + (by - ay) * k


SW, SE, NE, NW = (-47.0, -57.5), (-6.4, -73.2), (50.3, 57.9), (-1.9, 73.6)
WEST, EAST = (-50.0, -51.4), (0.3, -69.8)
OUTER = [cross(SW, SE, WEST, NW), cross(SW, SE, EAST, NE), NE, NW]
YARD = [(-32.3, -48.6), (-8.2, -58.3), (31.1, 45.2), (7.3, 54.2)]
TOWERS = [(-45.6, -53.1), (-4.5, -68.9)]


def ring(f):
    """From the street at 0 to the courtyard at 1."""
    return [(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f) for a, b in zip(OUTER, YARD)]


def between(s, a, za, b, zb, hue, tone=1.0):
    """A sloping strip all around, from one ring to one farther in."""
    s.hue = hue
    for i in range(4):
        j = (i + 1) % 4
        s.face([(*a[i], za), (*a[j], za), (*b[j], zb), (*b[i], zb)], tone * (1 + 0.02 * (i % 2)))


def course(s, walls, z, high, out, hue):
    """A moulding along the walls. Open in the middle, where the courtyard is."""
    edge = wider(walls, out)
    prism(s, edge, z, z + high, hue, lid=False)
    for i in range(len(walls)):
        j = (i + 1) % len(walls)
        s.face([(*edge[i], z + high), (*edge[j], z + high), (*walls[j], z + high), (*walls[i], z + high)])
        s.face([(*edge[j], z), (*edge[i], z), (*walls[i], z), (*walls[j], z)], 0.85)


def cresting(s, a, b, z, high=0.8, every=1.6):
    """Ironwork along a ridge."""
    a, b = Vector((*a, z)), Vector((*b, z))
    n = max(1, round((b - a).length / every))
    up = Vector((0, 0, high))
    rod(s, a + up * 0.8, b + up * 0.8, 0.05, COPPER, 3)
    rod(s, a + up * 0.3, b + up * 0.3, 0.04, COPPER, 3)
    for i in range(n + 1):
        p = a + (b - a) * i / n
        rod(s, p, p + up, 0.05, COPPER, 3)


def spike(s, x, y, z, high):
    s.hue = COPPER
    s.round([(0.3, z), (0.34, z + 0.25), (0.12, z + 0.5), (0.2, z + high * 0.3), (0.07, z + high * 0.4), (0.05, z + high)], 6, (x, y), 2)


def bay(w, u, wide, low_half):
    """One stretch of wall between two pilasters."""
    if low_half:
        # A shop, small windows above it, and the great windows of the upper floor behind a balustrade.
        w.opening(u, 0.35, wide - 1.3, 3.9, False, 0.16, 0.12, PALE, DARK)
        w.box(u, 3.3, wide - 1.3, 0.08, 0.03, 0.08, IRON)
        for k in (-1, 0, 1):
            w.opening(u + k * (wide - 1.1) / 3, 5.3, (wide - 1.1) / 3 - 0.35, 1.7, False, 0.1, 0.1, PALE, GLASS)
    else:
        w.opening(u, 0.35, wide - 1.3, 6.5, False, 0.2, 0.14, PALE, DARK)
        w.box(u, 4.7, wide - 1.3, 0.14, 0.03, 0.1, IRON)
        for k in (-1, 1):
            w.box(u + k * (wide - 1.3) / 6, 0.35, 0.09, 6.4, 0.03, 0.09, IRON)
    w.box(u, 8.0, wide - 0.9, 0.16, 0, 0.34, PALE)
    w.box(u, 8.75, wide - 0.9, 0.16, 0, 0.34, PALE)
    n = round((wide - 1) / 0.5)
    for i in range(n):
        w.box(u - (wide - 1) / 2 + (wide - 1) * (i + 0.5) / n, 8.16, 0.2, 0.6, 0.05, 0.26, PALE)
    w.opening(u, 8.95, wide - 1.1, 3.5, False, 0.12, 0.1, PALE, GLASS)
    for k in (-1, 1):
        w.box(u + k * (wide - 1.1) / 6, 8.95, 0.09, 3.5, 0.03, 0.09, IRON)
    w.box(u, 11.5, wide - 1.1, 0.09, 0.03, 0.09, IRON)


def pilaster(w, u):
    w.box(u, 0, 0.9, 12.7, 0, 0.3, CREAM, 1.03)
    w.box(u, 0, 1.05, 0.9, 0, 0.4, PLINTH)
    # Scrolls that carry the cornice.
    w.box(u, 11.3, 0.6, 1.3, 0.3, 0.75, PALE)
    w.box(u, 10.9, 0.45, 0.4, 0.3, 0.55, PALE)


def bays(w, a, b, low_half):
    n = max(1, round((b - a) / 4.4))
    wide = (b - a) / n
    for i in range(n):
        bay(w, a + wide * (i + 0.5), wide, low_half)
        pilaster(w, a + wide * i)
    pilaster(w, b)


def pavilion(s, w):
    """Halfway along the long sides: stairs behind a great arch of glass, under a steep roof of slate."""
    w.slab(arch(0, 0, 11.6, 19.6), -2.0, 0.7, CREAM)
    w.bow(0, 13.8, 4.3, 0.9, 0.7, 1.05, PALE, n=14)
    for e in (-1, 1):
        w.box(e * 4.75, 5.4, 0.9, 8.4, 0.7, 1.05, PALE)
        w.box(e * 5.3, 0, 1.0, 5.2, 0.7, 1.0, PALE)
        w.box(e * 4.75, 13.2, 1.3, 0.6, 0.7, 1.2, PALE)
    w.box(0, 5.0, 11.8, 0.4, 0.7, 1.1, PALE)
    w.opening(0, 5.6, 8.4, 12.4, True, 0.1, 0.12, PALE, GLASS, base=0.7)
    for k in range(-2, 3):
        w.box(k * 1.4, 5.6, 0.1, 12.2 - abs(k) ** 2 * 0.55, 0.7, 0.8, IRON)
    for z in (7.4, 9.2, 11, 12.8, 14.6):
        w.box(0, z, 8.3 if z < 14 else 7.9, 0.1, 0.7, 0.8, IRON)
    w.box(0, 13.5, 4.4, 0.35, 0.75, 1.15, COPPER)
    w.opening(0, 0.1, 8.0, 4.4, False, 0.2, 0.12, PALE, DARK, base=0.7)
    for k in (-1, 1):
        w.box(k * 1.4, 0.1, 0.5, 4.4, 0.72, 0.95, CREAM)
    w.slab([(-1.1, 18.0), (1.1, 18.0), (1.3, 20.3), (-1.3, 20.3)], 0.7, 1.15, PALE)
    low = [w(u, 0, d) for u, d in ((-6.6, -1.6), (6.6, -1.6), (6.6, -12.4), (-6.6, -12.4))]
    top = [w(u, 0, d) for u, d in ((-3.1, -5.2), (3.1, -5.2), (3.1, -8.8), (-3.1, -8.8))]
    s.hue = SLATE
    s.loft([[(p.x, p.y, z) for p in r] for r, z in ((low, 13.9), (low, 15.0), (top, 21.6))], 1, tones=0.03)
    for i in range(4):
        a, b = top[i], top[(i + 1) % 4]
        cresting(s, (a.x, a.y), (b.x, b.y), 21.6, 0.9, 1.1)
        spike(s, a.x, a.y, 21.6, 2.3)
    # Its other arch looks over the courtyard.
    back = Side(s, tuple(w(0, 0, -12.2))[:2], tuple(-w.out)[:2])
    back.slab(arch(0, 11.5, 8.6, 8.2), -1.5, 0.5, WHITE)
    back.opening(0, 15.3, 5.6, 2.9, True, 0.5, 0.2, PALE, GLASS, base=0.5)
    for k in (-1, 0, 1):
        back.box(k * 1.3, 15.3, 0.1, 2.7 - abs(k) * 0.6, 0.5, 0.6, IRON)


def group(s, w):
    """Mercury and Flora with the arms of the city, over the main door."""
    w.box(0, TOP, 7.6, 0.8, -0.8, 0.5, PALE)
    w.crest(0, 16.3, 1.35, 0.1)
    for e in (-1, 1):
        at = w(e * 2.3, 0, 0)
        s.hue = PALE
        s.round([(1.0, 14.8), (0.95, 15.4), (0.6, 15.9), (0.62, 16.4), (0.5, 16.8), (0.2, 17.0), (0.27, 17.3), (0.22, 17.6), (0.03, 17.7)], 9, (at.x, at.y), 3)
        rod(s, w(e * 2.1, 16.5, 0.3), w(e * 1.2, 17.0, 0.5), 0.18, PALE, 6)
        rod(s, w(e * 2.5, 15.2, 0.3), w(e * 3.9, 14.9, 0.4), 0.34, PALE, 7, tip=0.2)
    at = w(0, 0, 0)
    urn(s, (at.x, at.y), 17.7, 1.3, 1.3, PALE)


def door(s, w, u):
    """The main door, with a balcony and a window over it."""
    w.slab([(u - 3.4, 0), (u - 2.9, 0), (u - 2.9, 7.3), (u - 3.4, 7.3)], 0, 0.55, PALE)
    w.slab([(u + 2.9, 0), (u + 3.4, 0), (u + 3.4, 7.3), (u + 2.9, 7.3)], 0, 0.55, PALE)
    low = [(u + 2.9 * math.cos(math.pi * i / 10), 4.1 + 1.9 * math.sin(math.pi * i / 10)) for i in range(11)]
    w.slab([(u - 2.9, 0), (u + 2.9, 0)] + low, 0, 0.04, DARK)
    w.bow(u, 4.1, 2.9, 0.5, 0, 0.5, PALE, flat=0.66)
    for k in range(-2, 3):
        w.box(u + k * 1.0, 3.7, 0.06, 2.1 - abs(k) * 0.35, 0.04, 0.12, IRON)
    w.box(u, 3.6, 5.8, 0.12, 0.04, 0.14, IRON)
    w.box(u, 7.5, 7.0, 0.4, 0, 1.1, PALE)
    w.box(u, 8.75, 7.0, 0.18, 0.8, 1.1, PALE)
    for i in range(12):
        w.box(u - 3.2 + 6.4 * i / 11, 7.9, 0.22, 0.85, 0.85, 1.05, PALE)
    w.opening(u, 8.95, 5.4, 3.5, False, 0.2, 0.2, PALE, GLASS, 5)
    for e in (-1, 1):
        w.box(u + e * 3.6, 7.6, 0.9, 5.1, 0, 0.5, CREAM)


def tower(s, at):
    n, r = 20, 4.9
    c = [(at[0] + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    prism(s, c, 0, TOP, CREAM)
    band(s, c, 0, 0.9, 0.2, PLINTH)
    # Towards the streets, not into the building.
    inward = Vector((0 - at[0], 0 - at[1])).normalized()
    for k, (w, long) in enumerate(sides(s, c)):
        if w.out.x * inward.x + w.out.y * inward.y > 0.45:
            continue
        if k % 4 == 3:
            w.box(0, 0, 1.0, 12.8, 0, 0.35, PALE)
            w.box(0, 11.2, 0.7, 1.5, 0.35, 0.8, PALE)
        else:
            w.box(0, 0.4, long - 0.2, 3.8, 0, 0.06, DARK)
            w.box(0, 5.3, long - 0.5, 1.7, 0, 0.06, GLASS)
            w.box(0, 8.95, long - 0.22, 3.5, 0, 0.06, GLASS)
            w.box(0, 11.4, long, 0.1, 0.06, 0.12, IRON)
            for e in (-0.45, 0, 0.45):
                w.box(e, 8.1, 0.2, 0.65, 0.05, 0.28, PALE)
    for z, high, out, hue in ((4.5, 0.35, 0.3, PALE), (7.5, 0.5, 0.3, PALE), (8.75, 0.18, 0.35, PALE), (12.7, 0.5, 0.35, PALE), (13.2, 0.8, 0.9, PALE)):
        band(s, c, z, high, out, hue)
    s.hue = CREAM
    s.round([(4.7, TOP), (4.7, 14.5), (4.35, 14.6), (4.35, 17.0), (4.75, 17.15), (4.75, 17.5), (4.3, 17.6)], 24, at, 2, lid=False)
    for i in range(8):
        a = 2 * math.pi * (i + 0.5) / 8
        w = Side(s, (at[0] + 4.28 * math.cos(a), at[1] + 4.28 * math.sin(a)), (math.cos(a), math.sin(a)))
        w.disc(0, 15.9, 1.05, 0, 0.35, PALE, 14)
        w.disc(0, 15.9, 0.72, 0.35, 0.39, DARK, 14)
        w.bow(0, 16.3, 1.15, 0.35, 0, 0.55, PALE, n=8)
    s.hue = SLATE
    s.round([(4.35, 17.55), (4.45, 18.5), (4.2, 19.8), (3.55, 21.1), (2.5, 22.2), (1.3, 22.9), (0.5, 23.2)], 24, at, 3, tones=0.03)
    s.hue = COPPER
    s.round([(0.75, 23.0), (0.8, 23.35), (0.45, 23.6), (0.4, 24.3), (0.6, 24.5), (0.15, 25.0), (0.1, 26.2), (0.04, 28.2)], 8, at, 2)


def corner(s, i):
    """A steep roof over each corner at the back, with doors below it."""
    o, y = OUTER[i], ring(0.95)[i]
    m = Vector(((o[0] + y[0]) / 2, (o[1] + y[1]) / 2, 0))
    a, b = Vector((*OUTER[i - 1], 0)) - Vector((*o, 0)), Vector((*OUTER[(i + 1) % 4], 0)) - Vector((*o, 0))
    a, b = a.normalized(), b.normalized()
    o = Vector((*o, 0))
    low = [o + b * 0.1 + a * 0.1, o + a * 13.4, o + a * 13.4 + b * 13.4, o + b * 13.4]
    mid = sum(low, Vector()) / 4
    top = [mid + (p - mid) * 0.22 for p in low]
    if (low[1] - low[0]).cross(low[2] - low[1]).z < 0:
        low, top = low[::-1], top[::-1]
    s.hue = SLATE
    s.loft([[(p.x, p.y, z) for p in r] for r, z in ((low, TOP), (low, TOP + 0.3), (top, 20.4))], 1, tones=0.03)
    for p, q in zip(top, top[1:] + top[:1]):
        cresting(s, (p.x, p.y), (q.x, q.y), 20.4, 0.9, 1.0)
        spike(s, p.x, p.y, 20.4, 2.4)


def building(s):
    walls = [SW, SE, EAST, NE, NW, WEST]
    prism(s, walls, 0, TOP, CREAM, lid=False)
    course(s, walls, 0, 0.35, 0.12, PLINTH)
    for z, high, out in ((7.3, 0.35, 0.22), (12.7, 0.5, 0.3), (13.2, 0.8, 1.0)):
        course(s, walls, z, high, out, PALE)
    south, _, east, north, west, _ = sides(s, walls)
    w, long = south
    bays(w, -long / 2 + 3.4, -3.9, True)
    bays(w, 3.9, long / 2 - 3.4, True)
    door(s, w, 0)
    group(s, w)
    for (w, long), at, uphill in ((east, (24.5, -7.3), 1), (west, (-25.6, 12.4), -1)):
        u = (Vector((*at, 0)) - w.at).dot(w.along)
        bays(w, -long / 2 + (3.8 if uphill > 0 else 1.0), u - 6.3, uphill > 0)
        bays(w, u + 6.3, long / 2 - (1.0 if uphill > 0 else 3.8), uphill < 0)
        pavilion(s, Side(s, tuple(w(u, 0, 0))[:2], tuple(w.out)[:2]))
    w, long = north
    bays(w, -long / 2 + 1, -3.6, False)
    bays(w, 3.6, long / 2 - 1, False)
    door(s, w, 0)
    w.slab([(-4.4, TOP), (4.4, TOP), (3.6, 15.6), (0, 16.6), (-3.6, 15.6)], -0.8, 0.4, PALE)
    w.disc(0, 15.1, 0.7, 0.4, 0.5, GLASS)
    for at in TOWERS:
        tower(s, at)
    for i in (2, 3):
        corner(s, i)
    # Slate towards the street, up to a ridge with ironwork, and down to a white wall over the galleries.
    ridge, wall = ring(0.40), ring(0.66)
    edge, above = wider(walls, 0.5), [ridge[i] for i in (0, 1, 1, 2, 3, 0)]
    s.hue = SLATE
    for i in range(6):
        j = (i + 1) % 6
        s.face([(*edge[i], TOP), (*edge[j], TOP), (*above[j], 17.4)] + ([(*above[i], 17.4)] if above[i] != above[j] else []))
    between(s, ridge, 17.4, wall, 16.2, SLATE2)
    for i in range(4):
        cresting(s, ridge[i], ridge[(i + 1) % 4], 17.4)
    between(s, wall, 16.2, wall, 13.1, WHITE)
    for i, (at, out, long) in enumerate(around(wall)):
        # It looks inwards.
        w = Side(s, at, (-out[0], -out[1]))
        w.box(0, 15.6, long, 0.55, 0, 0.45, PALE)
        for k in range(round(long / 4.4)):
            w.box(-long / 2 + 4.4 * (k + 0.5), 13.6, 3.2, 0.9, 0.0, 0.06, GLASS)


def yard(s):
    """Two floors of shops around it, the upper one behind a gallery."""
    back, edge, over = ring(0.72), YARD, ring(1.04)
    lay(s, ring(0.72), 0.06, FLOOR)
    between(s, ring(0.64), 13.3, over, 11.0, SLATE2, 1.04)
    between(s, over, 10.7, ring(0.64), 12.3, WHITE, 0.8)
    between(s, over, 11.0, over, 10.7, WHITE)
    between(s, back, 13.0, back, 0.0, CREAM)
    # The floor of the gallery.
    between(s, back, 7.05, edge, 7.05, FLOOR)
    between(s, edge, 7.05, edge, 6.5, WHITE)
    between(s, edge, 6.5, back, 6.5, PALE, 0.78)
    for at, out, long in around(back):
        w = Side(s, at, (-out[0], -out[1]))
        n = round(long / 4.2)
        for k in range(n):
            u = -long / 2 + long * (k + 0.5) / n
            w.opening(u, 0.2, 2.9, 3.4, False, 0.15, 0.1, PALE, DARK)
            w.box(u, 3.7, 3.1, 0.7, 0, 0.1, rng.choice((IRON, COPPER, RED, "#3f5f78")))
            w.opening(u, 7.1, 2.4, 3.0, False, 0.15, 0.1, WHITE, GLASS)
    for at, out, long in around(edge):
        w = Side(s, at, (-out[0], -out[1]))
        n = round(long / 4.6)
        for k in range(n + 1):
            u = -long / 2 + long * k / n
            rod(s, w(u, 7.05, -0.15), w(u, 11.1, -0.15), 0.11, IRON, 6)
            # Brackets below, as in the photographs.
            rod(s, w(u, 4.4, -2.9), w(u, 6.5, -0.4), 0.12, IRON, 5)
            rod(s, w(u, 6.4, -4.4), w(u, 6.4, -0.1), 0.12, IRON, 5)
        for z in (7.25, 8.1):
            rod(s, w(-long / 2, z, -0.1), w(long / 2, z, -0.1), 0.05, IRON, 4)
        m = round(long / 0.7)
        for k in range(m):
            u = -long / 2 + long * (k + 0.5) / m
            rod(s, w(u, 7.2, -0.1), w(u, 8.1, -0.1), 0.03, IRON, 3)
        for k in range(n):
            if rng.random() < 0.22:
                w.box(-long / 2 + long * (k + 0.25) / n, 8.0, 1.0, 2.8, -0.3, -0.25, rng.choice(("#5f93a8", "#d9c27a", WHITE)))


ALONG = Vector((-9.9 + 32.3, 9.7 + 48.6, 0)).normalized()
ACROSS = Vector((ALONG.y, -ALONG.x, 0))
MID = (Vector((-32.3, -48.6, 0)) + Vector((-8.2, -58.3, 0))) / 2


def place(u, v, z=0.0):
    """Metres from the southern edge of the courtyard along it, and to the right of its middle."""
    return MID + ALONG * u + ACROSS * v + Vector((0, 0, z))


def shopper(s, p, turn):
    shirt, legs = rng.choice(("#3f6a94", "#b5473f", "#e3ddd0", "#5c7f5a", "#d9a441", "#6d5a86")), rng.choice(("#39465a", "#4c4640", "#7a7466"))
    c, d = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    up = lambda z: p + Vector((0, 0, z))
    for e in (-0.11, 0.11):
        rod(s, up(0) + d * e + c * e * 1.6, up(0.85) + d * e, 0.1, legs, 5)
    rod(s, up(0.8), up(1.45), 0.2, shirt, 7, tip=0.22)
    for e in (-0.27, 0.27):
        rod(s, up(1.4) + d * e, up(0.85) + d * e * 1.15 + c * 0.14, 0.07, shirt, 4)
    s.hue = rng.choice(("#d9a47c", "#c98f66", "#8a5d3e"))
    s.round([(0.05, 1.45), (0.13, 1.55), (0.14, 1.68), (0.09, 1.8), (0.02, 1.83)], 7, (p.x, p.y), 2)
    s.hue = rng.choice(("#3a2a20", "#6b4a2c", "#8d8780"))
    s.round([(0.15, 1.68), (0.14, 1.78), (0.04, 1.87)], 7, tuple(p - c * 0.02)[:2], 2)


def stall(s, u, v, long):
    """A counter of stone with boxes of fruit, fish and flowers on it."""
    p = place(u, v)
    turn = math.atan2(ALONG.y, ALONG.x)
    s.hue = "#8f9396"
    s.box((p.x, p.y, 0), (long, 1.9, 0.85), turn)
    for e in (-1, 1):
        n = round(long / 0.9)
        for i in range(n):
            q = place(u - long / 2 + long * (i + 0.5) / n, v + e * 0.5)
            s.hue = rng.choice(FRUIT)
            s.box((q.x, q.y, 0.85), (0.75, 0.75, rng.uniform(0.18, 0.4)), turn, rng.uniform(0.93, 1.07))


def hall(s, start, end):
    """Roofs of metal in folds, one over each of the streets between the stalls."""
    half, n = 12.2, 6
    step = 2 * half / n
    low, high = 3.7, 5.5
    for i in range(n):
        a, m, b = -half + i * step, -half + (i + 0.5) * step, -half + (i + 1) * step
        for (p, zp), (q, zq), hue in (((a, low), (m, high), METAL), ((m, high), (b, low), METAL2)):
            for w in range(4):
                u0, u1 = start + (end - start) * w / 4, start + (end - start) * (w + 1) / 4
                f = [place(u0, p, zp), place(u0, q, zq), place(u1, q, zq), place(u1, p, zp)]
                s.hue = hue
                s.face(f[::-1], 1 + 0.02 * (w % 2))
            s.hue = WHITE
            s.face([place(start, p, zp - 0.25), place(start, q, zq - 0.25), place(start, q, zq), place(start, p, zp)], 0.97)
            s.face([place(end, q, zq - 0.25), place(end, p, zp - 0.25), place(end, p, zp), place(end, q, zq)], 0.97)
            if hue == METAL:
                # Its seams.
                k = start + 1.5
                while k < end - 1:
                    rod(s, place(k, p, zp + 0.03), place(k, q, zq + 0.03), 0.04, "#9a9fa6", 3)
                    k += 3
        rod(s, place(start, m, high + 0.05), place(end, m, high + 0.05), 0.13, "#8f949c", 4)
        for k in range(int((end - start) / 7) + 1):
            u = start + 0.4 + (end - start - 0.8) * k / int((end - start) / 7)
            rod(s, place(u, a), place(u, a, low), 0.08, WHITE, 5)
        if 0 < i < n:
            long = 5.2
            for k in range(int((end - start - 2) / 6.6)):
                stall(s, start + 4.2 + k * 6.6, a, long)
    for k in range(int((end - start) / 7) + 1):
        u = start + 0.4 + (end - start - 0.8) * k / int((end - start) / 7)
        rod(s, place(u, half), place(u, half, low), 0.08, WHITE, 5)
    for _ in range(round((end - start) * 0.55)):
        i = rng.randrange(n)
        shopper(s, place(rng.uniform(start - 1.5, end), -half + (i + 0.5) * step + rng.uniform(-0.7, 0.7)), rng.uniform(0, 6.3))


def market(s):
    length = (Vector((7.3, 54.2, 0)) - Vector((-32.3, -48.6, 0))).length
    hall(s, 8.5, 57.0)
    hall(s, 64.5, 95.0)
    # The way across, from one gallery to the other.
    at = 60.8
    for d, hue in ((7.05, FLOOR), (6.5, PALE)):
        f = [place(at - 2.3, -13.2, d), place(at - 2.3, 13.2, d), place(at + 2.3, 13.2, d), place(at + 2.3, -13.2, d)]
        s.hue = hue
        s.face(f[::-1] if d > 7 else f)
    for e in (-1, 1):
        s.hue = WHITE
        f = [place(at + e * 2.3, -13.2, 6.5), place(at + e * 2.3, 13.2, 6.5), place(at + e * 2.3, 13.2, 7.05), place(at + e * 2.3, -13.2, 7.05)]
        s.face(f if e < 0 else f[::-1])
        for z in (7.3, 8.1):
            rod(s, place(at + e * 2.25, -13, z), place(at + e * 2.25, 13, z), 0.05, IRON, 4)
        for i in range(37):
            v = -13 + 26 * i / 36
            rod(s, place(at + e * 2.25, v, 7.1), place(at + e * 2.25, v, 8.1), 0.03, IRON, 3)
        for v in (-12.6, -6.3, 0, 6.3, 12.6):
            rod(s, place(at + e * 2.2, v, 7.0), place(at + e * 2.2, v, 10.6), 0.1, IRON, 6)
        for v in (-8.5, 0, 8.5):
            rod(s, place(at + e * 1.7, v), place(at + e * 1.7, v, 6.5), 0.24, PALE, 8)
        s.hue = SLATE2
        f = [place(at + e * 2.9, -13.2, 10.6), place(at + e * 2.9, 13.2, 10.6), place(at, 13.2, 11.8), place(at, -13.2, 11.8)]
        s.face(f if e < 0 else f[::-1])
        s.hue = WHITE
        g = [p - Vector((0, 0, 0.15)) for p in f]
        s.face(g[::-1] if e < 0 else g, 0.82)
    for v, t in ((-9, 0.4), (-3, 2), (5, 4), (10, 1)):
        shopper(s, place(at + rng.uniform(-1.2, 1.2), v, 0) + Vector((0, 0, 0)), t)
    # Stairs at the northern end, down from the street behind.
    for i in range(14):
        z = 7.0 * (14 - i) / 14
        for e in (-1, 1):
            p = place(length - 1.2 - 1.4, e * (2.6 + 0.56 * i))
            s.hue = PALE
            s.box((p.x, p.y, 0), (2.6, 0.58, z), math.atan2(ALONG.y, ALONG.x), 1 - 0.02 * (i % 2))
    for e in (-1, 1):
        tube(s, [place(length - 4.0, e * 2.4, 8.0), place(length - 4.0, e * 10.4, 1.0)], 0.06, IRON, 4)
    p = place(length - 2.6, 0)
    s.hue = PALE
    s.box((p.x, p.y, 0), (2.8, 4.9, 7.0), math.atan2(ALONG.y, ALONG.x))
    # The old fountain, in the square at the other end.
    x, y = place(4.0, 0)[:2]
    s.hue = PLINTH
    s.round([(2.1, 0), (2.1, 0.5), (1.85, 0.55), (1.8, 0.3)], 16, (x, y), 2, lid=False)
    lay(s, [(x + 1.85 * math.cos(2 * math.pi * i / 16), y + 1.85 * math.sin(2 * math.pi * i / 16)) for i in range(16)], 0.36, "#6f9aa3")
    s.hue = PALE
    s.round([(0.75, 0.2), (0.75, 1.1), (0.55, 1.25), (0.5, 2.1), (0.65, 2.25), (0.3, 2.5), (0.22, 4.4), (0.34, 4.6), (0.12, 5.0), (0.03, 5.5)], 8, (x, y), 2)
    for u, v in ((2, -7), (3, 6), (5.6, -4), (6, 9), (1.5, 3), (length - 6, -5), (length - 7, 4), (length - 6.5, 9)):
        shopper(s, place(u, v), rng.uniform(0, 6.3))


def street(s):
    """Awnings and tables before the cafés on the Rua Formosa."""
    (w, long), *_ = sides(s, [SW, SE, EAST, NE, NW, WEST])
    for a, b in ((-long / 2 + 3.4, -3.9), (3.9, long / 2 - 3.4)):
        n = round((b - a) / 4.4)
        wide = (b - a) / n
        for i in range(n):
            u = a + wide * (i + 0.5)
            s.hue = RED if i % 2 else "#e3a23c"
            p = [w(u - 1.6, 3.9, 0.15), w(u + 1.6, 3.9, 0.15), w(u + 1.6, 3.1, 1.6), w(u - 1.6, 3.1, 1.6)]
            s.face(p[::-1])
            s.face([q - Vector((0, 0, 0.05)) for q in p], 0.8)
            s.face([p[3] - Vector((0, 0, 0.3)), p[2] - Vector((0, 0, 0.3)), p[2], p[3]])
            if i != 1:
                q = w(u, 0, 3.0)
                rod(s, q, q + Vector((0, 0, 2.5)), 0.05, WOOD, 4)
                s.hue = RED
                s.round([(1.35, 2.3), (0.05, 2.9)], 8, (q.x, q.y), 1, lid=False, tones=0.02)
                s.hue = WHITE
                s.round([(0.45, 0.72), (0.45, 0.78)], 8, (q.x, q.y), 1)


model("bolhao", {"building": building, "yard": yard, "market": market, "street": street}, {
    "corner": ((-82, -88, 16), (-30, -45, 7), 52, (1200, 800)), "air": ((-75, -120, 85), (0, -5, 4), 50, (1300, 950)), "yard": ((-19, -50, 9.5), (8, 20, 5), 68, (1200, 800)),
    "side": ((-75, 35, 12), (-25, 12, 9), 55, (1200, 800)), "back": ((52, 105, 24), (20, 50, 8), 55, (1200, 800)),
}, soft=0.42)
