"""The gardens of the Palácio de Cristal, around the Super Bock Arena (models/super_bock_arena.py).

  blender --background --factory-startup --python models/palacio_de_cristal.py -- [--preview DIR [view ...]]

Our own model. Outlines, beds and fountains lie where OpenStreetMap has them, and looks come from photographs. Nobody has given away a
picture of the library, so only its outline is certain. The trees stand in the woods of the map, each at a place of our own choice.
Metres from the middle of the arena, +X east and +Y north.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import terrain  # noqa: E402
from masonry import Side, around, arch, band, hipped, lay, model, prism, rod, sides, tube, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402

GRANITE, PALE, WHITE, TILE, DARK, PANE, IRON, WATER = "#aca08a", "#c9bfaa", "#f2efe8", "#bf6440", "#3a3a3c", "#59707c", "#3f4a48", "#6f9aa3"
GRASS, HEDGE, HEDGE2, OCHRE, BLUE, GREEN, EARTH = "#a3bb7c", "#5f7f4b", "#6f8f55", "#dfa94e", "#6688a8", "#3f6a58", "#cdbb9b"
FLOWERS = ("#c94f5f", "#e3a23c", "#d9789a", "#8d6bb0", "#efe6d2")
FLAT = lambda x, y: 0.0


def area(ring):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2


def ccw(ring):
    ring = ring[:-1] if ring[0] == ring[-1] else ring
    return ring if area(ring) > 0 else ring[::-1]


def within(p, ring):
    inside = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if (ay > p[1]) != (by > p[1]) and p[0] < (bx - ax) * (p[1] - ay) / (by - ay) + ax:
            inside = not inside
    return inside


# The Jardim Émile David: lawns with flowers between round paths.
LAWNS = [ccw(r) for r in (
    [(33.4, 136.3), (42.2, 144.9), (39.9, 148.2), (36.5, 151.1), (33.6, 152.7), (30, 153.2), (27.1, 153.2), (23.5, 152.7), (21.5, 152), (24.2, 139.2), (26.9, 139.2), (29.3, 139), (31.5, 137.9)],
    [(18.5, 119.5), (20.8, 118.1), (23.7, 117), (26.9, 116.8), (29.6, 104.2), (26, 102.9), (21, 102.4), (18.1, 102.9), (15.4, 104.4), (12, 107.4), (9.3, 110.7)],
    [(45.1, 93), (52.1, 100.6), (56.8, 107.8), (58.6, 112.3), (55.5, 111.9), (52.2, 112.9), (49.6, 115), (46.6, 110), (44.4, 106.5), (41.3, 102.9), (37.7, 99.7), (35.4, 98.4), (34.7, 96.8)],
    [(30, 117.2), (32.7, 106.2), (37.7, 110.5), (41.3, 115.7), (43.5, 121.3), (36.3, 123.3), (33.8, 119.5)],
    [(-11.7, 123.3), (-11.1, 113.4), (-10.7, 110.3), (1.7, 106.7), (1, 109.4), (-0.8, 118.4), (-1.2, 123.7), (-1.5, 128.2), (-5.1, 128), (-7.5, 128.5), (-10.2, 129.4)],
    [(21.7, 138.8), (19.1, 150.5), (16.3, 148.7), (13.5, 146), (10.3, 141.8), (8.5, 138.1), (7.7, 134.5), (15.4, 132.3), (18.2, 136.3)],
    [(14.7, 129.4), (14.9, 126), (16.3, 122.4), (7.7, 114.5), (6.2, 119.5), (5.8, 126.6), (6.9, 131.9)],
    [(35.4, 134.3), (37.2, 130.7), (37.4, 127), (44.4, 124.6), (45.3, 130.3), (45.3, 135.4), (44.8, 139), (43.3, 142.4)],
)]
HEART = [(18.9, 131.3), (20.5, 133.7), (21.6, 134.7), (25.2, 136.1), (29.3, 135.7), (32.4, 133.6), (34.3, 130.6), (34.8, 127.6), (34.1, 124.5), (31.7, 121.4), (28.7, 119.9), (25.5, 119.6), (22.1, 120.8), (19.9, 122.7), (18.9, 124.3), (18.1, 127.8)]
# Woods, as rings.
WOODS = [
    [(69, 117), (98, 108), (112, 140), (95, 152), (66, 157), (68, 135), (64, 120)], [(66, 116), (95, 104), (83, 80), (50, 92), (59, 104)],
    [(43, 159), (64, 161), (96, 156), (115, 144), (117, 155), (68, 173), (54, 166), (42, 167)],
    [(0, 163), (12, 172), (-1, 188), (-16, 187), (-29, 176), (-37, 150), (-34, 142), (-39, 120), (-16, 113), (-15, 132), (-8, 153)],
    [(-50, 184), (-43, 171), (-30, 204), (-63, 216), (-75, 191)], [(-28, 98), (-48, 103), (-64, 50), (-45, 42), (-26, 94)],
    [(-101, 72), (-104, 107), (-63, 101), (-73, 73), (-95, 92)], [(-101, -40), (-88, 3), (-84, 2), (-97, -41)], [(-84, 15), (-71, 58), (-68, 57), (-80, 13)], [(-113, -80), (-104, -50), (-100, -51), (-109, -81)], [(-91, -35), (-75, 18), (-70, 17), (-86, -37)],
    [(-107, -109), (-82, -112), (-57, -112), (-38, -106), (-38, -96), (-71, -106), (-106, -104)],
    [(-5, -54), (25, -44), (36, -43), (11, -56), (-65, -99), (-100, -80), (-92, -42), (-74, -41), (-70, -65), (-51, -79), (-32, -80), (-14, -66)],
    [(-49, -5), (-38, -30), (-54, -28), (-73, -17), (-68, -2)], [(-54, -45), (-46, -52), (-38, -53), (-34, -47), (-46, -39)],
    [(-123, 41), (-124, 22), (-132, 25), (-134, 43)], [(-121, 22), (-119, 52), (-125, 70), (-110, 70)], [(-131, 73), (-122, 92), (-113, 74), (-122, 81)], [(-104, 131), (-116, 118), (-110, 90), (-103, 121)],
    [(-136, -9), (-123, 13), (-115, 18), (-132, -47), (-143, -43), (-148, -14), (-167, -14), (-168, -2), (-146, 5), (-134, 11)], [(-144, 42), (-152, 2), (-140, 13), (-124, 20), (-133, 35)],
    [(-144, -46), (-157, -67), (-143, -140), (-107, -137), (-78, -130), (-122, -132), (-138, -104), (-140, -87)], [(-134, -107), (-127, -124), (-102, -126), (-59, -119), (-41, -108), (-82, -112), (-117, -115)],
    [(-167, -81), (-237, -102), (-213, -134), (-184, -168), (-126, -164), (-132, -140), (-147, -149), (-164, -119)], [(-132, -140), (-73, -135), (-50, -134), (-57, -156), (-126, -164)],
    [(51, -44), (14, -58), (-10, -87), (2, -98), (24, -93), (31, -72), (45, -56), (83, -24), (81, -21)], [(73, -15), (79, 32), (70, 24), (56, -25)],
    [(-184, 74), (-155, 100), (-142, 83), (-112, 129), (-167, 121)], [(-168, 38), (-152, 73), (-155, 17), (-177, 27)], [(-214, 26), (-188, 23), (-183, 8), (-207, 4)],
]
LIBRARY = ccw([(-66.2, 188.7), (-93.7, 197), (-98.9, 179), (-92.7, 176.9), (-102.5, 130.4), (-102.9, 121.1), (-88.9, 121.7), (-74.6, 120.9), (-70.5, 135.1), (-80.7, 138.3)])
MUSEUM = ccw([(-233.9, 80.2), (-218.2, 69.6), (-205.5, 90.9), (-211, 94.3), (-206.5, 102), (-200.9, 98.6), (-194.6, 109.1), (-213.9, 104.9), (-222.7, 92.1)])
TAIT = ccw([(-202.3, 110.1), (-212.6, 108.5), (-218.9, 104.9), (-229.2, 92.3), (-237.6, 94.5), (-242.9, 101.4), (-241.8, 107.4), (-234.4, 104.7), (-229.5, 112.4), (-234.9, 118.4), (-229.7, 122.2), (-212.4, 114.5), (-202.5, 112.7)])
# What no tree may stand on.
TAKEN = [LIBRARY, MUSEUM, TAIT, [(-98, -98), (-72, -98), (-72, -80), (-98, -80)], [(30, -126), (64, -126), (64, -98), (30, -98)], [(-42, -113), (-20, -113), (-20, -98), (-42, -98)], [(-106, 46), (-78, 46), (-78, 70), (-106, 70)]]


def circle(x, y, r, n=24):
    return [(x + r * math.cos(2 * math.pi * i / n), y + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def basin(s, x, y, r, high=0.55, hue=PALE):
    """A round pool with a rim of stone."""
    s.hue = hue
    s.round([(r + 0.5, 0), (r + 0.5, high - 0.12), (r + 0.65, high - 0.1), (r + 0.65, high), (r, high), (r, high - 0.25)], 36, (x, y), 3, tones=0.03, lid=False)
    lay(s, circle(x, y, r + 0.02, 36), high - 0.2, WATER)


def jets(s, x, y, z, r, n, high):
    """Water that falls from a bowl all around."""
    for i in range(n):
        a = 2 * math.pi * i / n
        c, d = math.cos(a), math.sin(a)
        line = [(x + c * r * (1 + 0.28 * t), y + d * r * (1 + 0.28 * t), z - high * t * t) for t in (0, 0.35, 0.7, 1)]
        tube(s, line, 0.05, "#e6f0f2", 4)


def cast_iron(s, x, y):
    """One of the two fountains before the arena, cast in the Val d'Osne: bowls one over the other, with figures between them."""
    k = 1.25
    basin(s, x, y, 4.9)
    s.hue = IRON
    s.round([(k * r, k * z) for r, z in ((1.15, 0), (1.15, 0.5), (0.85, 0.6), (0.7, 1.2), (0.5, 1.35), (0.42, 2.1), (0.7, 2.35))], 12, (x, y), 2)
    s.round([(k * r, k * z) for r, z in ((0.3, 2.2), (1.2, 2.45), (1.75, 2.75), (1.85, 2.9), (1.7, 2.9), (0.9, 2.72))], 24, (x, y), 2)
    s.round([(k * r, k * z) for r, z in ((0.42, 2.7), (0.3, 3.1), (0.36, 3.8), (0.5, 4.0))], 10, (x, y), 2)
    s.round([(k * r, k * z) for r, z in ((0.25, 3.9), (0.7, 4.1), (1.02, 4.3), (1.06, 4.4), (0.5, 4.28))], 20, (x, y), 2)
    # Children around its foot and its stem, and one on top who holds up a shell.
    spots = [(1.0, 0.6, 1.45, i * math.pi / 2) for i in range(4)] + [(0.45, 2.85, 1.05, math.pi / 4 + i * 2 * math.pi / 3) for i in range(3)] + [(0, 4.3, 1.35, 0)]
    for r, z, high, a in spots:
        at = (x + k * r * math.cos(a), y + k * r * math.sin(a))
        s.round([(k * high * p, k * (z + high * q)) for p, q in ((0.14, 0), (0.17, 0.1), (0.13, 0.35), (0.17, 0.55), (0.15, 0.7), (0.06, 0.76), (0.1, 0.84), (0.09, 0.95), (0.02, 1))], 7, at, 3)
    rod(s, (x, y, k * 5.2), (x + 0.4, y, k * 6.05), 0.09, IRON, 5)
    s.round([(0.05, k * 6.0), (0.34, k * 6.14), (0.3, k * 6.2)], 8, (x + 0.42, y), 2)
    jets(s, x, y, k * 2.88, k * 1.85, 18, k * 2.5)
    jets(s, x, y, k * 4.38, k * 1.06, 12, k * 1.5)


def statue(s, x, y, high=2.3):
    s.hue = PALE
    s.box((x, y, 0), (1.1, 1.1, 0.35))
    s.box((x, y, 0.35), (0.8, 0.8, 1.15))
    s.box((x, y, 1.5), (0.95, 0.95, 0.16))
    s.hue = WHITE
    s.round([(high * r, 1.66 + high * z) for r, z in ((0.17, 0), (0.2, 0.05), (0.16, 0.35), (0.19, 0.58), (0.17, 0.72), (0.07, 0.8), (0.085, 0.87), (0.07, 0.95), (0.02, 1))], 9, (x, y), 3)


def lamp(s, x, y):
    rod(s, (x, y, 0), (x, y, 0.8), 0.14, DARK, 6)
    rod(s, (x, y, 0.8), (x, y, 3.9), 0.07, DARK, 5)
    s.hue = "#f6ecc8"
    s.round([(0.12, 3.9), (0.26, 4.1), (0.28, 4.3), (0.18, 4.55), (0.03, 4.65)], 8, (x, y), 2)


def hedge(s, line, high, wide, hue=HEDGE):
    """Clipped box along a line."""
    for a, b in zip(line, line[1:]):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        long = (b - a).length
        if long > 0.1:
            s.hue = hue
            m = (a + b) / 2
            s.box((m.x, m.y, 0), (long + wide * 0.5, wide, high), math.atan2(b.y - a.y, b.x - a.x), rng.uniform(0.94, 1.06))


def bush(s, x, y, r, hue=None):
    s.hue = hue or rng.choice((HEDGE, HEDGE2))
    s.round([(r * 0.8, 0), (r, r * 0.45), (r * 0.85, r * 0.95), (r * 0.45, r * 1.25), (0.05, r * 1.35)], 9, (x, y), 3, tones=0.06)


def araucaria(s, x, y, high):
    """A Norfolk pine: storeys of flat branches on a straight trunk."""
    rod(s, (x, y, 0), (x, y, high), 0.35, terrain.BARK, 6, tip=0.05)
    n = round(high / 1.5)
    for i in range(1, n):
        f = i / n
        r, z = (1 - f) ** 0.8 * high * 0.25 + 0.3, 2 + (high - 2) * f
        turn = rng.uniform(0, 1)
        s.hue = "#5c7f58"
        for k in range(7):
            a = turn + 2 * math.pi * k / 7
            tip = (x + r * math.cos(a), y + r * math.sin(a), z - 0.1 * r + 0.25)
            side = Vector((-math.sin(a), math.cos(a), 0)) * r * 0.3
            m = Vector((x + r * 0.55 * math.cos(a), y + r * 0.55 * math.sin(a), z - 0.18 * r))
            for f2 in ([(x, y, z + 0.15), m - side, tip], [(x, y, z + 0.15), tip, m + side]):
                s.face(f2, rng.uniform(0.9, 1.1))


def garden(s):
    for ring in LAWNS:
        prism(s, ring, 0, 0.16, GRASS)
        hedge(s, wider(ring, -0.35) + wider(ring, -0.35)[:1], 0.5, 0.45)
        # A bed of flowers inside it, and round bushes.
        cx, cy = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
        inner = [(cx + (x - cx) * 0.52, cy + (y - cy) * 0.52) for x, y in ring]
        prism(s, inner, 0.16, 0.45, rng.choice(FLOWERS), 1.0)
        for i, (x, y) in enumerate(ring):
            if i % 2 == 0:
                bush(s, cx + (x - cx) * 0.78, cy + (y - cy) * 0.78, rng.uniform(0.6, 1.0))
    prism(s, ccw(HEART), 0, 0.2, GRASS)
    cx, cy = 26.5, 127.8
    for f, hue in ((0.82, FLOWERS[0]), (0.62, GRASS), (0.42, FLOWERS[1]), (0.22, FLOWERS[3])):
        prism(s, circle(cx, cy, 8 * f, 28), 0, 0.3 + (1 - f) * 0.5, hue)
    bush(s, cx, cy, 1.1)
    cast_iron(s, 55.8, 120.2)
    cast_iron(s, -4.5, 137.1)
    for p in ((43.8, 104.5), (7.7, 151.8), (53.6, 139.1), (-1.9, 119.3)):
        statue(s, *p)
    for p in ((46, 120), (5, 133), (32, 99), (20, 157), (38, 157), (3, 105), (62, 100), (12, 97), (48, 86), (-14, 104), (-62, 60), (-56, 84), (-50, 108), (-44, 130), (-38, 152), (-76, 32), (-84, 0), (-92, -24), (-100, -48), (-68, -94), (-30, -94)):
        lamp(s, *p)
    for x, y, high in ((19, 145, 21), (37, 143, 23), (12, 109, 19), (52, 106, 20)):
        araucaria(s, x, y, high)


def library(s):
    """The Biblioteca Almeida Garrett, by José Manuel Soares."""
    prism(s, LIBRARY, 0, 0.5, GRANITE)
    prism(s, wider(LIBRARY, -0.5), 0.5, 10.6, PANE)
    for z in (0.5, 3.9, 7.2):
        band(s, LIBRARY, z, 0.5, 0.05, WHITE)
    for side, long in sides(s, LIBRARY):
        # Panels of stone near the corners, and fins before the glass.
        for e in (-1, 1):
            wide = min(3.4, long / 2)
            side.box(e * (long / 2 - wide / 2), 0.5, wide, 10.1, -0.4, 0.05, PALE)
        n = int((long - 7) / 1.5)
        for i in range(1, n):
            side.box(-long / 2 + 3.5 + (long - 7) * i / n, 0.9, 0.16, 9.6, -0.5, 0.25, "#a9795a")
    band(s, LIBRARY, 10.6, 0.9, 0.5, WHITE)
    lay(s, wider(LIBRARY, -0.3), 11.52, GRASS)
    # Lights in its roof.
    for i in range(5):
        x, y = -85 - 2.1 * (i - 2) * 0.4 + 4 * (i / 4 - 0.5), 140 + i * 11
        s.hue = WHITE
        s.box((x, y, 11.5), (7, 3, 0.9), 0.28)
        s.hue = PANE
        s.box((x, y, 12.4), (6.4, 2.4, 0.3), 0.28)
    # A roof over the door towards the avenue.
    door = Side(s, (-73, 130), (0.96, -0.28))
    door.box(0, 3.6, 9, 0.4, 0, 4, WHITE)
    door.box(0, 0.5, 6, 3.1, 0, 0.12, DARK)
    for u in (-4, 4):
        p = door(u, 0, 3.6)
        rod(s, p, (p.x, p.y, 3.6), 0.14, WHITE, 6)


def chapel(s):
    """The Capela de Carlos Alberto, in memory of the king of Sardinia who died in exile near by."""
    x0, x1, y0, y1, wall, top = -93.6, -77.6, -94.2, -86.0, 8.6, 12.6
    ring = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    prism(s, ring, 0, wall, WHITE, lid=False)
    band(s, ring, 0, 0.8, 0.15, GRANITE)
    band(s, ring, wall - 0.5, 0.5, 0.25, PALE)
    mid = (y0 + y1) / 2
    hipped(s, (x0, y0), (x1, y0), (x1, y1), (x0, y1), wall, top - wall, TILE, 0.35, (True, True))
    for x, way in ((x1, 1), (x0, -1)):
        s.hue = PALE
        f = [(x, y0, wall), (x, y1, wall), (x, mid, top)]
        s.face(f if way > 0 else f[::-1])
    for side, long in sides(s, ring):
        if long > 10:
            for u in (-5, 0, 5):
                side.opening(u, 3.4, 1.3, 3.4)
                side.box(u + 2.5, 0.8, 0.7, wall - 1.3, 0, 0.18, PALE)
    front = Side(s, (x1, mid), (1, 0))
    for u in (-3.6, -2.0, 2.0, 3.6):
        front.box(u, 0.8, 0.62, wall - 1.3, 0, 0.3, PALE)
    front.opening(0, 0.4, 1.7, 3.4, False, fill=GREEN)
    front.slab([(-1.5, 4.0), (1.5, 4.0), (0, 5.0)], 0, 0.4, GRANITE)
    front.disc(0, 6.5, 1.35, 0, 0.16, GRANITE, 20)
    front.disc(0, 6.5, 1.1, 0.16, 0.2, "#5b87a0", 20)
    for k in range(6):
        a = math.pi * k / 6
        front.slab([(1.1 * math.cos(a) + 0.05 * math.sin(a), 6.5 + 1.1 * math.sin(a) - 0.05 * math.cos(a)), (1.1 * math.cos(a) - 0.05 * math.sin(a), 6.5 + 1.1 * math.sin(a) + 0.05 * math.cos(a)), (-1.1 * math.cos(a) - 0.05 * math.sin(a), 6.5 - 1.1 * math.sin(a) + 0.05 * math.cos(a)), (-1.1 * math.cos(a) + 0.05 * math.sin(a), 6.5 - 1.1 * math.sin(a) - 0.05 * math.cos(a))], 0.2, 0.25, WHITE)
    # The gable, its edges and the two figures beside the door.
    for a, b in (((-4.5, wall), (0, top + 0.3)), ((0, top + 0.3), (4.5, wall))):
        front.slab([a, b, (b[0], b[1] + 0.45), (a[0], a[1] + 0.45)], -0.2, 0.45, GRANITE)
    for u in (-2.8, 2.8):
        p = front(u, 0, 0.35)
        s.hue = GRANITE
        s.box((p.x, p.y, 0), (0.7, 0.7, 2.4))
        urn(s, (p.x, p.y), 2.4, 1.5, 1.3, WHITE)
    rod(s, (x1 - 0.2, mid, top + 0.5), (x1 - 0.2, mid, top + 2.0), 0.09, GRANITE, 5)
    rod(s, (x1 - 0.2, mid - 0.5, top + 1.5), (x1 - 0.2, mid + 0.5, top + 1.5), 0.09, GRANITE, 5)


def shell(s):
    """The Concha Acústica, where bands play."""
    mid, way = Vector((-96.0, 57.8, 0)), Vector((0.95, -0.31, 0)).normalized()
    left = Vector((-way.y, way.x, 0))
    at = lambda u, d, z: mid + left * u + way * d + Vector((0, 0, z))
    half, deep, low, high = 5.9, 5.6, 1.2, 8.2
    stage = [(half * 1.08 * math.cos(a), deep * -math.sin(a) + 1.5) for a in (math.pi * i / 12 for i in range(13))]
    pts = [at(u, d, 0) for u, d in stage] + [at(-half * 1.08, 3.2, 0), at(half * 1.08, 3.2, 0)]
    prism(s, ccw([(p.x, p.y) for p in pts]), 0, low, GRANITE)
    n, m = 14, 7
    def skin(a, t, out=0.0):
        """`a` runs around the opening from one foot to the other, and `t` from the opening to the back."""
        r = math.cos(t * math.pi / 2) ** 0.75 if t < 1 else 0.0
        u, z = (half + out) * math.cos(a), (high - low + out) * math.sin(a) ** 0.72
        return at(u * (0.25 + 0.75 * r), 1.5 - (deep - 0.3 + out) * math.sin(t * math.pi / 2), low + z * (0.35 + 0.65 * r))
    for i in range(n):
        for j in range(m):
            a, b, t, v = math.pi * i / n, math.pi * (i + 1) / n, j / m, (j + 1) / m
            s.hue = WHITE
            s.face([skin(a, t), skin(a, v), skin(b, v), skin(b, t)], 0.97)
            s.hue = "#4e6558"
            s.face([skin(a, t, 0.3), skin(b, t, 0.3), skin(b, v, 0.3), skin(a, v, 0.3)])
    back = [skin(math.pi * i / n, 1) for i in range(n + 1)]
    s.hue = WHITE
    s.face(back, 0.95)
    s.hue = "#4e6558"
    s.face([skin(math.pi * i / n, 1, 0.3) for i in range(n + 1)][::-1])
    # Its frame of dark iron, with pillars and an ornament.
    rim = [skin(math.pi * i / 20, 0, 0.25) for i in range(21)]
    tube(s, rim, 0.38, DARK, 6)
    for e in (-1, 1):
        p = at(e * (half + 0.7), 1.6, 0)
        s.hue = DARK
        s.box((p.x, p.y, 0), (1.2, 1.2, low), math.atan2(way.y, way.x))
        rod(s, (p.x, p.y, low), (p.x, p.y, 6.4), 0.3, DARK, 8)
        urn(s, (p.x, p.y), 6.4, 1.3, 1.4, DARK)
    p = skin(math.pi / 2, 0, 0.5)
    for u, z in ((0, 1.2), (-0.7, 0.8), (0.7, 0.8), (-1.3, 0.4), (1.3, 0.4)):
        rod(s, p + left * u * 0.5, p + left * u + Vector((0, 0, z)), 0.1, DARK, 5)
    rail = [at(u, 3.1, low + 0.9) for u in (-5.5, 0, 5.5)]
    tube(s, rail, 0.05, WHITE, 4)


def windows(s, ring, floors, every, wide, high, hue, shutters=None, fill=PANE):
    for side, long in sides(s, ring):
        n = int((long - 1) / every)
        for i in range(n):
            u = (i - (n - 1) / 2) * every
            for z in floors:
                side.opening(u, z, wide, high, False, 0.2, 0.1, hue, fill, 2)
                if shutters:
                    for e in (-1, 1):
                        side.box(u + e * (wide * 0.75 + 0.18), z, wide * 0.45, high, 0.02, 0.1, shutters)


def roof(s, ring, z, high, over=0.6, hue=TILE):
    """Tiles that rise from every side to a smaller ring, as steep as a hip."""
    edge, top = wider(ring, over), [(p[0], p[1]) for p in ring]
    cx, cy = sum(p[0] for p in ring) / len(ring), sum(p[1] for p in ring) / len(ring)
    top = [(cx + (x - cx) * 0.42, cy + (y - cy) * 0.42) for x, y in top]
    s.hue = hue
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        s.face([(*edge[i], z), (*edge[j], z), (*top[j], z + high), (*top[i], z + high)], rng.uniform(0.95, 1.05))
    s.face([(*p, z + high) for p in top], 0.97)
    s.face([(*p, z) for p in edge[::-1]], 0.8)


def house(s, ring, high, floors, wall, trim, every=3.0, wide=1.1, tall=1.9, shutters=None, rise=2.2):
    prism(s, ring, 0, high, wall, lid=False)
    band(s, ring, 0, 0.7, 0.08, trim)
    band(s, ring, high - 0.4, 0.4, 0.2, trim)
    windows(s, ring, floors, every, wide, tall, trim, shutters)
    for (x, y) in ring:
        s.hue = trim
        s.box((x, y, 0), (0.7, 0.7, high - 0.4), 0.5)
    roof(s, ring, high, rise)


def houses(s):
    # The Casa do Roseiral, ochre, in two wings.
    for ring in ([(34.1, -106), (51, -106), (50.7, -101.5), (34.1, -101.9)], [(44.4, -122.8), (58.3, -122.2), (59.5, -116.2), (51.9, -115.3), (51.2, -106), (43.6, -106)]):
        house(s, ccw(ring), 7.0, (1.0, 4.3), OCHRE, WHITE, 2.6, 1.1, 1.7)
    # The Quinta da Macieirinha, where Carlos Alberto died: white, with granite corners, blue shutters and arches below.
    house(s, MUSEUM, 11.2, (4.6, 8.0), WHITE, GRANITE, 3.0, 1.1, 2.1, BLUE, 2.6)
    for side, long in sides(s, MUSEUM):
        n = int((long - 1) / 3.0)
        for i in range(n):
            u = (i - (n - 1) / 2) * 3.0
            side.opening(u, 0.2, 1.9, 2.9)
            if long > 15:
                # Yellow awnings over the arches towards the garden.
                side.slab([(u - 1.1, 2.2), (u + 1.1, 2.2), (u + 0.8, 3.2), (u - 0.8, 3.2)], 0.1, 0.9, "#e8b93a")
    house(s, TAIT, 7.6, (1.1, 4.5), WHITE, GRANITE, 3.2, 1.1, 1.8, GREEN, 2.4)
    for x, y in ((-210, 88), (-224, 86), (-215, 109), (-236, 99)):
        s.hue = WHITE
        s.box((x, y, 9), (1.0, 1.6, 5.2), 0.5)
    # The centre for the environment, low and green.
    house(s, ccw([(-39.7, -108.4), (-23.8, -105.1), (-27.6, -101.2), (-38, -104.4)]), 3.6, (1.0,), "#e6dfc8", GREEN, 2.4, 1.1, 1.4, None, 1.3)
    # The café beside the arena.
    ring = ccw([(-45, 8.0), (-55.3, 10.1), (-54.7, -1.5), (-45, 2.4)])
    prism(s, ring, 0, 3.4, PANE)
    band(s, ring, 3.4, 0.4, 0.8, WHITE)
    for i in range(6):
        x, y = -60 - (i % 2) * 4, 0 + i * 3.4
        rod(s, (x, y, 0), (x, y, 2.5), 0.05, WHITE, 4)
        s.hue = "#c8403a" if i % 2 else "#b7c24a"
        s.round([(1.7, 2.3), (0.05, 2.95)], 8, (x, y), 1, lid=False, tones=0.02)
    # The kiosks beside the gate, and the gate itself.
    for x, y in ((21, 187.2), (62, 173.6)):
        ring = [(x + 2.1 * a - 0.7 * b, y + 0.7 * a + 2.1 * b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        prism(s, ring, 0, 3.0, "#3e6b58", lid=False)
        windows(s, ring, (1.0,), 2.2, 1.9, 1.5, WHITE)
        roof(s, ring, 3.0, 1.6, 0.8, "#7d8b86")
    for x, y in ((31.5, 171.7), (44, 167.3), (117.6, 153.9)):
        ring = [(x + 1.15 * a - 0.38 * b, y + 0.38 * a + 1.15 * b) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        prism(s, ring, 0, 4.2, PALE)
        band(s, ring, 4.2, 0.35, 0.25, GRANITE)
        urn(s, (x, y), 4.55, 1.5, 1.5)
    for a, b in (((32.6, 171.3), (42.9, 167.7)),):
        for i in range(17):
            f = (i + 0.5) / 17
            x, y = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
            rod(s, (x, y, 0), (x, y, 2.5 + 0.7 * math.sin(math.pi * f)), 0.05, DARK, 4)
        for z in (0.4, 2.2):
            rod(s, (*a, z), (*b, z), 0.06, DARK, 4)
    # The little tower at the end of the gardens, with a view of the river.
    at = (-144.6, -146.7)
    s.hue = GRANITE
    s.round([(2.3, 0), (2.1, 0.6), (1.95, 6.6), (2.35, 7.0), (2.35, 7.7)], 16, at, 2, tones=0.06)
    for i in range(8):
        a = 2 * math.pi * i / 8
        s.box((at[0] + 2.1 * math.cos(a), at[1] + 2.1 * math.sin(a), 7.7), (0.5, 0.8, 0.8), a)


def rose_garden(s):
    """The Jardim do Roseiral, with its pools in a row, and the coat of arms of the old city hall."""
    ring = [(77.4, -80.7), (80.1, -80.7), (79.6, -61), (77.2, -61)]
    prism(s, wider(ring, 0.7), 0, 0.35, PALE)
    for i in range(4):
        y0, y1 = -80.4 + i * 4.9, -76.2 + i * 4.9
        lay(s, [(77.6, y0), (79.8, y0), (79.6, y1), (77.5, y1)], 0.38 + 0.001 * i, WATER)
    # The fountain at their head.
    s.hue = GRANITE
    s.box((78.3, -59.6, 0), (5.4, 1.0, 2.4))
    s.round([(1.5, 2.4), (1.4, 2.9), (0.9, 3.6), (0.3, 4.0)], 12, (78.3, -59.6), 3)
    basin(s, 78.3, -61.8, 1.2, 0.8)
    wall = Side(s, (70.5, -64.3), (0.74, -0.67))
    wall.box(0, 0, 6.6, 1.6, -0.5, 0.3, PALE)
    wall.bow(0, 1.6, 2.1, 0.5, -0.4, 0.4, GRANITE)
    wall.crest(0, 2.6, 1.0, 0.1)
    for x in (70.5, 74, 84, 87.5):
        for y in range(-92, -66, 5):
            line = [(x - 1.2, y), (x + 1.2, y), (x + 1.2, y + 3.4), (x - 1.2, y + 3.4), (x - 1.2, y)]
            hedge(s, line, 0.45, 0.35)
            for _ in range(5):
                bush(s, x + rng.uniform(-0.8, 0.8), y + rng.uniform(0.5, 2.9), 0.34, rng.choice(FLOWERS[:3]))
    basin(s, 46.7, -76.3, 1.9)
    urn(s, (46.7, -76.3), 0.3, 2.2, 1.2)
    for r in (5, 8):
        for i in range(12):
            a = 2 * math.pi * i / 12
            bush(s, 46.7 + r * math.cos(a), -76.3 + r * math.sin(a), 0.45, rng.choice(FLOWERS[:3]))
    # The garden of box before the view of the river, with the fountain of São Crispim.
    for r in (3.6, 6.2, 8.6):
        for q in range(4):
            a = q * math.pi / 2
            hedge(s, [(-158.9 + r * math.cos(a + 0.2 + 1.17 * k / 5), -39.8 + r * math.sin(a + 0.2 + 1.17 * k / 5)) for k in range(6)], 0.6, 0.5)
    basin(s, -158.9, -39.8, 1.8)
    urn(s, (-158.9, -39.8), 0.3, 2.4, 1.2)
    # Smaller fountains.
    basin(s, -119.1, -53.3, 3.4)
    s.hue = GRANITE
    s.round([(0.9, 0.3), (0.5, 0.6), (0.4, 1.7), (1.4, 2.1), (1.5, 2.3), (0.4, 2.2), (0.3, 3.0), (0.05, 3.3)], 14, (-119.1, -53.3), 2)
    jets(s, -119.1, -53.3, 2.25, 1.5, 12, 1.8)
    basin(s, -24, -100.5, 1.5)
    urn(s, (-24, -100.5), 0.3, 1.8)
    basin(s, 89.2, -109.7, 1.1, 0.8)
    statue(s, 89.2, -109.7, 1.5)
    for p in ((7.1, -51.2), (-33.1, -132.4), (-42.1, 52.1)):
        statue(s, *p, 1.9)
    basin(s, -208.6, 51.2, 1.9)
    basin(s, -231.3, 70, 2.1)


def peacock(s, x, y, turn, fan=False):
    """They walk about freely here."""
    c, d = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    o, up, k = Vector((x, y, 0)), Vector((0, 0, 1)), 1.7
    at = lambda a, b, z: o + (c * a + d * b + up * z) * k
    for e in (-0.08, 0.08):
        rod(s, at(0, e, 0), at(0, e, 0.35), 0.03, "#8a7660", 4)
    rod(s, at(-0.3, 0, 0.45), at(0.22, 0, 0.55), 0.3, "#1f5fa8", 7, tip=0.2)
    rod(s, at(0.2, 0, 0.5), at(0.34, 0, 1.0), 0.16, "#1f5fa8", 6, tip=0.1)
    rod(s, at(0.3, 0, 1.0), at(0.5, 0, 0.98), 0.11, "#1f5fa8", 5, tip=0.02)
    for e in (-0.06, 0, 0.06):
        rod(s, at(0.33, 0, 1.05), at(0.3, e, 1.24), 0.02, "#2f8f86", 3)
    n = 9
    for i in range(n):
        a = math.pi * (0.06 + 0.88 * (i + 0.5) / n)
        b = math.pi * 0.05
        if fan:
            p = lambda w, r: at(-0.22 - 0.1 * r, r * math.cos(w), 0.45 + r * math.sin(w))
            s.hue = "#3c8f5a" if i % 2 else "#2f7f62"
            s.face([p(a - b, 0.1), p(a - b, 1.15), p(a + b, 1.15), p(a + b, 0.1)])
            s.hue = "#28509c"
            s.face([p(a - b * 0.5, 0.9) + c * 0.03, p(a + b * 0.5, 0.9) + c * 0.03, p(a + b * 0.5, 1.05) + c * 0.03, p(a - b * 0.5, 1.05) + c * 0.03])
    if not fan:
        s.hue = "#3c8f5a"
        s.face([at(-0.25, -0.14, 0.5), at(-0.25, 0.14, 0.5), at(-1.5, 0.26, 0.1), at(-1.5, -0.26, 0.1)])


def trees(s):
    for ring in WOODS:
        ring = ccw(ring)
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        want, here = max(2, round(area(ring) / 95)), []
        for _ in range(900):
            p = rng.uniform(min(xs), max(xs)), rng.uniform(min(ys), max(ys))
            if len(here) == want:
                break
            if not within(p, ring) or any(within(p, wider(ccw(t), 2.5)) for t in TAKEN) or any(math.dist(p, q) < 6.5 for q in here) or math.hypot(*p) < 49:
                continue
            here.append(p)
            terrain.tree(s, *p, rng.uniform(7.5, 12.5), ground=FLAT)
    # The Avenida das Tílias: limes in two rows, from the gate to the chapel.
    a, b = Vector((-38, 176)), Vector((-97, -46))
    way = (b - a).normalized()
    for i in range(23):
        for e in (-1, 1):
            p = a + way * (5 + i * 10) + Vector((-way.y, way.x)) * 6.5 * e
            if not any(within(p, wider(ccw(t), 2)) for t in TAKEN) and math.hypot(*p) > 50:
                terrain.tree(s, p.x, p.y, rng.uniform(8.5, 10), ground=FLAT)
    for p in ((-70, -84), (-71, -97), (34, 92), (-112, -36), (-118, -66), (62, -92), (92, -52), (-226, 62), (-200, 84)):
        terrain.tree(s, *p, 7.5, palm=True, ground=FLAT)
    for x, y, turn, fan in ((30, 112, 1.2, True), (41, 128, 3.0, False), (-66, -88, 0.3, True), (-58, -84, 2.2, False), (-46, 62, 5.0, False), (70, -96, 1.0, False), (-62, 118, 0.6, False)):
        peacock(s, x, y, turn, fan)


model("palacio-de-cristal", {"gardens": lambda s: (garden(s), rose_garden(s)), "buildings": lambda s: (library(s), chapel(s), shell(s), houses(s)), "trees": trees}, {
    "fountain": ((26, 84, 14), (30, 130, 1), 62, (1100, 800)), "iron": ((45, 106, 3.5), (55.8, 120.2, 4), 50, (800, 800)), "library": ((-25, 130, 26), (-84, 155, 4), 52, (1100, 760)),
    "chapel": ((-58, -80, 5), (-82, -90, 5.5), 55, (900, 800)), "shell": ((-72, 48, 5), (-96, 58, 4), 50, (900, 700)), "house": ((-196, 40, 24), (-216, 92, 4), 58, (1100, 760)), "roses": ((66, -128, 16), (62, -85, 1), 62, (1100, 760)), "air": ((-10, -330, 230), (-50, 0, 0), 52, (1300, 900)),
}, soft=0.42)
