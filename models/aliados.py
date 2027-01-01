"""The Avenida dos Aliados and the Praça da Liberdade: the fronts on both sides, Dom Pedro IV, the fountains and the trees.

  blender --background --factory-startup --python models/aliados.py -- [--preview DIR [view ...]]

Our own model. Outlines and trees come from OpenStreetMap, the fronts from photographs: where each tower, dome and gable
stands is right, the windows in between are a likeness. Metres east and north of 41.1480, -8.6110; the south of it stands on
the hill of models/hill.py. The city hall is in models/camara.py.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import terrain  # noqa: E402
from masonry import DARK, PALE, Side, arch, band, figure, hipped, lay, model, prism, rod, sides, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402

AT = terrain.HILL["at"]
EAST, NORTH = (-8.6110 - AT[0]) * 111320 * math.cos(math.radians(AT[1])), (41.1480 - AT[1]) * 111200
SLATE, LEAD, TILE, PANE, SHOP, COPPER, BRONZE, IRON = "#7e878e", "#98a1a6", "#b9603f", "#56646d", "#3b4347", "#79ad97", "#4a5a4e", "#34403c"
WHITE, LIGHT, WARM, GREY, DUSK = "#ebe6da", "#d6cebc", "#cbbd9f", "#bdb4a2", "#b3a58c"


def ground(x, y):
    return terrain.ground(x + EAST, y + NORTH)


def window(side, u, z, w, h, trim, arched=False, edge=0.2, out=0.0):
    """A plain window, of few faces: there are more than a thousand."""
    s = side.stone
    inner = arch(u, z, w, h) if arched else [(u - w / 2, z), (u + w / 2, z), (u + w / 2, z + h), (u - w / 2, z + h)]
    if arched:
        inner = inner[:2] + inner[2::2]
    side.slab(inner, out, out + 0.03, PANE, 1 + rng.uniform(-0.12, 0.12))
    m, k = (u, z + h / 2), len(inner)
    outer = [(a + math.copysign(edge, a - m[0]) * (1 if abs(a - m[0]) > 0.05 else 0), b + math.copysign(edge, b - m[1])) for a, b in inner]
    s.hue = trim
    for i in range(k):
        j = (i + 1) % k
        s.face([side(*inner[i], out + 0.14), side(*outer[i], out + 0.14), side(*outer[j], out + 0.14), side(*inner[j], out + 0.14)][::-1])
        s.face([side(*inner[i], out), side(*inner[j], out), side(*inner[j], out + 0.14), side(*inner[i], out + 0.14)], 0.8)
    s.hue = WHITE
    for a, b, c, d in ((u - 0.05, z, u + 0.05, z + h), (u - w / 2, z + h * 0.64, u + w / 2, z + h * 0.64 + 0.1)):
        s.face([side(a, b, out + 0.07), side(c, b, out + 0.07), side(c, d, out + 0.07), side(a, d, out + 0.07)])


def rail(side, u, z, long, out):
    side.box(u, z - 0.25, long, 0.25, 0, out + 0.75, PALE)
    s = side.stone
    s.hue = IRON
    d = out + 0.68
    s.face([side(u - long / 2, z + 0.8, d), side(u + long / 2, z + 0.8, d), side(u + long / 2, z + 0.92, d), side(u - long / 2, z + 0.92, d)])
    n = max(2, round(long / 0.75))
    for i in range(n):
        x = u - long / 2 + long * (i + 0.5) / n
        s.face([side(x - 0.07, z, d), side(x + 0.07, z, d), side(x + 0.07, z + 0.85, d), side(x - 0.07, z + 0.85, d)])


def gable(side, u, z, w, h, hue, back=2.5):
    """A curved gable with an oval window."""
    shape = [(u - w / 2, z), (u + w / 2, z), (u + w * 0.47, z + h * 0.35), (u + w * 0.34, z + h * 0.5), (u + w * 0.29, z + h * 0.78), (u + w * 0.15, z + h * 0.96), (u, z + h), (u - w * 0.15, z + h * 0.96), (u - w * 0.29, z + h * 0.78), (u - w * 0.34, z + h * 0.5), (u - w * 0.47, z + h * 0.35)]
    side.slab(shape, -back, 0.35, hue, 1.04)
    side.disc(u, z + h * 0.5, w * 0.15, 0.35, 0.5, PALE, 12, tall=1.25)
    side.disc(u, z + h * 0.5, w * 0.1, 0.5, 0.54, PANE, 12, tall=1.25)


def dome(s, x, y, r, z, drum, hue, trim=LIGHT, top=1.0, lit=True):
    n = 20
    s.hue = trim
    s.round([(r, z), (r, z + drum), (r + 0.45, z + drum + 0.1), (r + 0.45, z + drum + 0.55)], n, (x, y), 2)
    if lit and drum > 2:
        for k in range(8):
            a = 2 * math.pi * (k + 0.5) / 8
            side = Side(s, (x + math.cos(a) * r * 0.99, y + math.sin(a) * r * 0.99), (math.cos(a), math.sin(a)))
            window(side, 0, z + drum * 0.2, r * 0.38, drum * 0.62, PALE, True)
    z += drum + 0.55
    s.hue = hue
    s.round([((r + 0.1) * math.cos(t * math.pi / 15), z + r * top * math.sin(t * math.pi / 15)) for t in range(7)], n, (x, y), 2)
    z += r * top * 0.95
    s.hue = trim
    s.round([(0.5, z), (0.5, z + 1.1), (0.7, z + 1.2), (0.35, z + 1.8), (0.05, z + 3.1)], 8, (x, y), 2)


def spire(s, x, y, z, tiers, hue, clock=False):
    """A tower in tiers, each a ring of arches. `tiers` lists radius and height."""
    for k, (r, h) in enumerate(tiers):
        s.hue = hue
        s.round([(r, z), (r, z + h - 0.6), (r + 0.4, z + h - 0.45), (r + 0.4, z + h)], 16, (x, y), 2)
        for i in range(8):
            a = 2 * math.pi * i / 8
            side = Side(s, (x + math.cos(a) * r * 0.98, y + math.sin(a) * r * 0.98), (math.cos(a), math.sin(a)))
            if i % 2 == 0 and clock and k == 1:
                side.disc(0, z + h * 0.5, r * 0.42, 0, 0.35, PALE, 16)
                side.disc(0, z + h * 0.5, r * 0.34, 0.35, 0.39, "#f5f1e4", 16)
                side.slab([(-0.05, z + h * 0.5), (0.05, z + h * 0.5), (0.03, z + h * 0.5 + r * 0.3), (-0.03, z + h * 0.5 + r * 0.3)], 0.39, 0.43, DARK)
            else:
                window(side, 0, z + h * 0.16, r * 0.4, h * 0.6, PALE, True)
            if i % 2 and k < len(tiers) - 1:
                urn(s, (x + math.cos(a) * (r + 0.1), y + math.sin(a) * (r + 0.1)), z + h, min(2.2, h * 0.5), 1, hue)
        z += h
    r = tiers[-1][0]
    s.hue = hue
    s.round([(r, z), (r * 0.8, z + r * 0.9), (r * 0.4, z + r * 1.5), (r * 0.42, z + r * 1.9), (0.06, z + r * 3.4)], 12, (x, y), 2)
    rod(s, (x, y, z + r * 3.3), (x, y, z + r * 3.3 + 1.8), 0.05, DARK, 4)


def house(s, ring, fronts, floors=5, hue=LIGHT, bay=3.1, shop=5.4, floor=3.75, attic="mansard", rails=(1,), arched=(), oriels=(), gables=(), pilasters=2, roof=SLATE, modern=False, statues=False):
    """A building on the avenue. `fronts` are the sides of the ring to be seen, `oriels` and `gables` lie so far along the
    first of them, from -0.5 to 0.5."""
    first = fronts[0]
    a, b = ring[first], ring[(first + 1) % len(ring)]
    z0 = ground((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    deep = min(ground(*p) for p in ring) - 2.5
    top = z0 + shop + floors * floor
    prism(s, ring, deep, z0 + shop, hue, 0.93, lid=False)
    prism(s, ring, z0 + shop, top, hue, lid=False)
    for z, h, out in ((z0 + shop - 0.45, 0.45, 0.35), (top - floor - 0.25, 0.3, 0.3), (top - 0.35, 0.35, 0.35), (top, 0.4, 0.8)):
        band(s, ring, z, h, out, PALE if not modern else hue)
    for k in fronts:
        side, long = sides(s, ring)[k]
        if long < 2:
            continue
        n = max(1, round(long / bay))
        step = long / n
        bulge = [o * long for o in oriels] if k == first else []
        for o in bulge:
            # A bay window, several floors high.
            w, low, high = step * 1.5, z0 + shop + floor * 0.0, top - floor
            for (p, d0), (q, d1) in (((-w / 2 - 0.5, 0), (-w / 2, 1.1)), ((-w / 2, 1.1), (w / 2, 1.1)), ((w / 2, 1.1), (w / 2 + 0.5, 0))):
                s.hue = hue
                s.face([side(o + p, low, d0), side(o + q, low, d1), side(o + q, high, d1), side(o + p, high, d0)], 1.04)
            shape = [(-w / 2 - 0.5, 0), (-w / 2, 1.1), (w / 2, 1.1), (w / 2 + 0.5, 0)]
            s.hue = PALE
            s.face([side(o + p, high, d) for p, d in shape][::-1])
            s.face([side(o + p, low, d) for p, d in shape])
            for f in range(floors - 1):
                for e in (-0.25, 0.25):
                    window(side, o + e * w, low + f * floor + 0.75, w * 0.36, 2.35, PALE, out=1.1)
                side.box(o, low + f * floor + 0.1, w, 0.3, 1.1, 1.3, PALE)
            rail(side, o, high + 0.3, w, 0.4)
        for i in range(n):
            u = (i + 0.5 - n / 2) * step
            h = min(3.9, shop - 1.1)
            side.slab((arch(u, z0 + 0.1, step * 0.68, h) if not modern else [(u - step * 0.45, z0 + 0.1), (u + step * 0.45, z0 + 0.1), (u + step * 0.45, z0 + h), (u - step * 0.45, z0 + h)]), 0, 0.05, SHOP, 1 + rng.uniform(-0.2, 0.25))
            if not modern:
                side.bow(u, z0 + 0.1 + h - step * 0.34, step * 0.34, 0.25, 0, 0.2, PALE, n=6)
            if any(abs(u - o) < step * 1.0 for o in bulge):
                continue
            for f in range(floors):
                z = z0 + shop + f * floor + 0.75
                if modern:
                    window(side, u, z, step * 0.72, 2.0, hue, edge=0.15)
                elif f == floors - 1 and "twin" in arched:
                    for e in (-0.22, 0.22):
                        window(side, u + e * step, z + 0.3, step * 0.3, 1.9, PALE, True, 0.14)
                else:
                    window(side, u, z, step * 0.46, 2.45 if f else 2.6, PALE, f in arched)
                    if f == 0:
                        side.slab([(u - step * 0.36, z + 2.9), (u + step * 0.36, z + 2.9), (u, z + 3.3)], 0, 0.3, PALE)
                if f in rails and not modern:
                    if f == 1 or len(rails) > 1:
                        rail(side, u, z - 0.05, step * 0.7, 0)
        if 0 in rails:
            rail(side, 0, z0 + shop + 0.3, long - 0.6, 0.1)
        if pilasters and not modern:
            for i in range(0, n + 1, pilasters):
                u = max(-long / 2 + 0.35, min(long / 2 - 0.35, (i - n / 2) * step))
                if any(abs(u - o) < step * 1.1 for o in bulge):
                    continue
                side.box(u, z0 + shop, 0.6, top - z0 - shop - 0.3, 0, 0.3, hue, 1.07)
        if attic == "mansard":
            for i in range(n):
                u = (i + 0.5 - n / 2) * step
                if i % 2 == 0 or n < 4:
                    side.slab(arch(u, top + 0.5, step * 0.56, 2.5), -1.9, -0.25, PALE)
                    side.slab(arch(u, top + 0.75, step * 0.36, 1.9), -0.25, -0.2, PANE)
        for g in gables if k == first else ():
            gable(side, g * long, top + 0.35, min(6.5, step * 2.2), 5.4, hue)
            if statues:
                figure(side, g * long, top + 5.6, 2.6, -0.3)
    # The roof.
    z = top + 0.4
    low, inner = wider(ring, 0.15), wider(ring, -1.5)
    if attic == "mansard":
        s.hue = roof
        for i in range(len(ring)):
            j = (i + 1) % len(ring)
            s.face([(*low[i], z), (*low[j], z), (*inner[j], z + 3.2), (*inner[i], z + 3.2)], 1 + 0.04 * (i % 2))
        s.face([(*p, z + 3.2) for p in inner], 0.9)
    elif attic == "flat":
        prism(s, ring, z, z + 1.1, hue)
        lay(s, wider(ring, -0.4), z + 1.12, LEAD, 0.9)
    else:
        lay(s, low, z, TILE)
        if len(ring) == 4:
            hipped(s, *ring, z, 3.0, TILE, 0.3)
    return z0, top


def west(s):
    # A Nacional, with the clock tower on its corner.
    _, t = house(s, [(-57, -110), (-52, -107), (-50.6, -103), (-49, -89), (-67, -86), (-61, -110)], (2, 1, 0, 5, 4), 5, WHITE, 3.3, gables=(0.1,), arched=(4,), rails=(0, 2), statues=True)
    spire(s, -54.6, -105.2, t - 1, [(3.3, 5.5), (2.5, 6.5), (1.8, 5.0), (1.2, 3.2)], WHITE, clock=True)
    house(s, [(-49, -89), (-45, -68), (-65, -65), (-67, -86)], (0,), 5, LIGHT, 3.5, gables=(-0.28, 0.28), oriels=(0,), arched=(3,), rails=(0, 2))
    house(s, [(-45, -68), (-41, -41), (-62, -38), (-65, -65)], (0,), 5, WARM, 3.0, gables=(0,), oriels=(-0.3, 0.3), arched=(4,), rails=(1, 3))
    house(s, [(-41, -41), (-40, -30), (-62, -28), (-62, -38)], (0,), 5, GREY, 2.75, gables=(0,), rails=(0,))
    _, t = house(s, [(-40, -30), (-38.4, -22), (-39.2, -19), (-42, -17), (-62, -15), (-62, -28)], (0, 1, 2, 3), 5, LIGHT, 3.0, rails=(0, 2), arched=(4,))
    dome(s, -44, -22.4, 4.9, t + 0.4, 3.6, SLATE, LIGHT, 1.05)
    # O Comércio do Porto.
    _, t = house(s, [(-44, -4.5), (-39.6, -3.6), (-38, 0), (-37, 13), (-37, 28), (-59, 29), (-62, -2)], (3, 2, 1, 0, 6), 5, WARM, 3.2, gables=(0.2,), arched=("twin",), rails=(0, 2), statues=True)
    dome(s, -42, 0, 3.9, t + 0.4, 3.4, COPPER, WARM, 1.1)
    house(s, [(-37, 28), (-37, 39), (-62, 39), (-62, 29)], (0,), 5, WHITE, 2.75, oriels=(0,), rails=(1,))
    house(s, [(-37, 39), (-35, 72), (-61, 73), (-62, 39)], (0,), 5, LIGHT, 3.3, gables=(-0.36, 0.36), oriels=(-0.36, 0.36), arched=(4,), rails=(0, 2, 3))
    house(s, [(-35, 72), (-34, 121), (-36, 126), (-41, 127.5), (-45, 125.5), (-60, 112), (-61, 73)], (0, 1, 2, 3, 4), 6, "#d9ccb0", 3.3, attic="flat", modern=True, floor=3.5)


def east(s):
    _, t = house(s, [(4, -117.5), (7.5, -120), (17, -122), (20, -102), (6, -100)], (4, 0, 1), 5, WHITE, 3.1, arched=(3, "twin"), rails=(0, 1, 2), gables=(0.25,))
    spire(s, 7.4, -116, t - 1, [(3.5, 5.0), (2.8, 6.0), (2.1, 5.2), (1.4, 4.0), (0.9, 2.6)], WHITE)
    house(s, [(6, -100), (20, -102), (23, -82), (9, -80)], (3,), 5, WHITE, 3.3, arched=(0, 4), rails=(1,), oriels=(0,))
    _, t = house(s, [(9, -80), (23, -82), (26, -67), (11, -64)], (3,), 5, DUSK, 3.2, gables=(0.15,), rails=(0, 2))
    # Montepio Geral.
    _, t = house(s, [(11, -64), (28, -67), (31, -32), (20, -28.4), (16.6, -30)], (4, 3, 2), 5, DUSK, 3.2, gables=(0.34, -0.1), arched=(4,), rails=(0, 2), statues=True)
    dome(s, 20.6, -32.4, 4.4, t + 0.4, 3.8, LEAD, DUSK, 1.1)
    house(s, [(30, -41), (51, -44), (53, -36), (31, -31.5)], (2, 1), 5, DUSK, 3.2, rails=(0,))
    # Caixa Geral de Depósitos: tall half columns over two floors.
    ring = [(22, -11), (25, -15.5), (52.5, -22), (60, -3), (62, 4), (28, 12)]
    z0, t = house(s, ring, (5, 0, 1), 3, LIGHT, 3.6, shop=6.0, floor=4.1, attic="flat", rails=(), pilasters=0)
    for k in (5, 1):
        side, long = sides(s, ring)[k]
        n = round(long / 3.6)
        for i in range(n + 1):
            p = side(max(-long / 2 + 0.7, min(long / 2 - 0.7, (i - n / 2) * long / n)), 0, 0.3)
            s.hue = PALE
            s.round([(0.72, z0 + 6), (0.62, z0 + 6.6), (0.54, t - 4.9), (0.8, t - 4.3)], 10, (p.x, p.y), 2)
    dome(s, 25.6, -11.6, 3.7, t + 0.4, 4.8, LEAD, LIGHT, 0.75)
    # The newspapers and what is between them.
    house(s, [(28, 12), (43, 9), (44, 16), (30, 19)], (3,), 5, LIGHT, 2.5, rails=(0,), oriels=(0,))
    _, t = house(s, [(30, 19), (44, 16), (47, 24), (32, 28)], (3,), 5, DUSK, 3.0, gables=(-0.25,), arched=(4,), rails=(0, 2))
    dome(s, 34, 24.2, 2.6, t + 3.2, 1.0, LEAD, DUSK, 1.5)
    house(s, [(32, 28), (42, 25), (44, 33), (34, 36)], (3,), 5, LIGHT, 2.75, oriels=(0,), rails=(1, 3))
    _, t = house(s, [(34, 36), (44, 33), (47, 41), (37, 44)], (3,), 5, LIGHT, 2.75, rails=(0,), gables=(0,))
    house(s, [(37, 44), (64, 37), (64, 45), (39, 52)], (3,), 5, DUSK, 2.75, rails=(0, 2), gables=(0,), arched=(4,))
    _, t = house(s, [(39, 52), (52, 48), (59, 76), (46, 79)], (3,), 5, WARM, 3.0, oriels=(-0.33, 0.33), gables=(0,), rails=(0, 2), arched=(3,), statues=True)
    house(s, [(46, 79), (65, 76), (67, 85), (48, 89)], (3,), 5, DUSK, 3.3, rails=(0, 3), gables=(0,))
    house(s, [(48, 89), (65, 85), (66, 93), (50, 97)], (3,), 5, LIGHT, 2.7, rails=(1,))
    # The round corner with a pointed roof of tiles.
    _, t = house(s, [(50, 97), (66, 93), (72, 99), (65, 110), (59, 113), (55, 112), (53, 108)], (6, 5, 4, 3, 2), 5, WHITE, 3.0, attic="tile", arched=(4,), rails=(1,))
    s.hue = WHITE
    s.round([(3.6, ground(58, 109)), (3.6, t + 2.6), (4.0, t + 2.7), (4.0, t + 3.1)], 18, (58, 108.5), 2)
    for k in range(-2, 5):
        a = math.radians(70 + k * 38)
        side = Side(s, (58 + math.cos(a) * 3.55, 108.5 + math.sin(a) * 3.55), (math.cos(a), math.sin(a)))
        for f in range(6):
            window(side, 0, 6 + f * 3.75, 1.0, 2.3, PALE)
    s.hue = TILE
    s.round([(4.2, t + 3.1), (2.9, t + 6), (1.5, t + 9.4)], 18, (58, 108.5), 2)
    s.hue = PALE
    s.round([(1.7, t + 9.4), (1.7, t + 10.4), (0.9, t + 10.6), (0.1, t + 12)], 10, (58, 108.5), 2)


def liberty(s):
    """The buildings around the Praça da Liberdade."""
    _, t = house(s, [(12, -145), (40, -152), (50, -157), (54, -139), (21, -131.3), (16, -131.2), (13.6, -134)], (4, 3, 5, 6), 4, LIGHT, 3.2, rails=(0, 2), arched=(3,))
    dome(s, 18, -135, 3.8, t + 0.4, 3.2, SLATE, LIGHT, 1.1)
    house(s, [(7, -166), (24, -170), (32, -150), (12, -145)], (3,), 5, LIGHT, 3.3, attic="tile", rails=(0, 2, 4), pilasters=3)
    house(s, [(0, -198), (13, -201), (23, -170), (7, -166)], (3,), 4, WHITE, 3.6, attic="tile", gables=(0,), rails=(0, 2), arched=(0,))
    for ring in ([(-74, -187), (-71.5, -169.5), (-97, -169), (-97, -187)], [(-80, -211), (-74, -187), (-97, -187), (-97, -211)]):
        house(s, ring, (0,), 4, LIGHT, 3.1, attic="tile", rails=(0, 1, 2), shop=4.8, floor=3.4)
    # Banco de Portugal: two tall floors, a temple front and a green roof over it.
    ring = [(-71.4, -169), (-68.8, -148), (-66.2, -123), (-69, -118), (-91, -104.5), (-96, -107), (-97, -169)]
    z0, t = house(s, ring, (1, 0, 2, 3), 2, LIGHT, 4.3, shop=6.2, floor=6.0, attic="flat", rails=(), arched=(0,), pilasters=1)
    side = Side(s, (-69.2, -146), (0.993, -0.115))
    side.box(0, z0, 12.5, t - z0 + 0.6, 0, 1.0, LIGHT, 1.03)
    side.opening(0, z0 + 0.3, 2.4, 4.8, True, 0.5, 0.3, PALE, DARK, base=1.0)
    side.opening(0, z0 + 7.2, 3.2, 7.4, True, 0.5, 0.3, PALE, PANE, bars=3, base=1.0)
    for e in (-5.3, -3.6, 3.6, 5.3):
        p = side(e, 0, 1.4)
        s.hue = PALE
        s.round([(0.65, z0 + 6.2), (0.55, z0 + 6.8), (0.48, t - 1.2), (0.72, t - 0.5)], 10, (p.x, p.y), 2)
    side.slab([(-6.9, t + 0.4), (6.9, t + 0.4), (0, t + 3.8)], -2, 1.9, PALE)
    side.slab([(-5.0, t + 0.9), (5.0, t + 0.9), (0, t + 3.1)], 1.9, 1.95, WARM)
    c = side(0, 0, -5)
    sq = lambda r: [tuple((c + side.along * a * r + side.out * b * r).xy) for a, b in ((-1, -1), (-1, 1), (1, 1), (1, -1))][::-1]
    s.hue = "#a8bfae"
    s.loft([[(*p, t + z) for p in sq(r)] for r, z in ((4.4, 0.6), (4.4, 2.0), (3.6, 5), (3.1, 7.2))], 1, 0.03)
    for e in (-4.6, 4.6):
        figure(side, e, t + 2.1, 3.4, -0.6)
    dome(s, -70.5, -121.5, 3.1, t + 1.3, 0.8, "#a8bfae", LIGHT, 1.2)
    # The Palácio das Cardosas, along the whole south of the square.
    ring = [(-98, -240), (4, -241), (5, -228), (-98, -230)]
    house(s, ring, (2, 1), 3, GREY, 3.9, shop=5.2, floor=3.9, attic="tile", rails=(0, 1, 2), pilasters=4)
    z, side = ground(-46, -229), sides(s, ring)[2][0]
    t = z + 5.2 + 3 * 3.9
    side.box(0, z + 5.2, 16, t - z - 5, 0, 0.5, GREY, 1.06)
    side.slab([(-8.6, t + 0.4), (8.6, t + 0.4), (0, t + 4.4)], -3, 0.9, PALE)
    side.slab([(-6.6, t + 0.9), (6.6, t + 0.9), (0, t + 3.8)], 0.9, 0.95, GREY)


def rider(s, x, y, z, a):
    """Dom Pedro IV on his horse, by Anatole Calmels, looking along `a`."""
    way, left = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    at = lambda f, l, h: Vector((x, y, z)) + way * f + left * l + Vector((0, 0, h))
    b = BRONZE
    for p, q, r, t in ((at(-1.5, 0, 2.5), at(-0.9, 0, 2.6), 0.55, 0.8), (at(-0.9, 0, 2.6), at(0.9, 0, 2.5), 0.8, 0.78), (at(0.9, 0, 2.5), at(1.4, 0, 2.8), 0.78, 0.5),
                       (at(1.1, 0, 2.8), at(2.0, 0, 4.1), 0.6, 0.34), (at(1.9, 0, 4.15), at(2.75, 0, 3.6), 0.32, 0.18), (at(-1.8, 0, 2.7), at(-2.3, 0, 1.2), 0.2, 0.1)):
        rod(s, p, q, r, b, 9, tip=t)
    for f, l, up in ((-1.3, 0.4, 0), (-1.1, -0.4, 0), (1.1, 0.4, 0), (1.3, -0.4, 1)):
        knee = at(f + (0.7 if up else 0.12), l, 1.55 if up else 1.2)
        rod(s, at(f, l, 2.3), knee, 0.3, b, 7, tip=0.17)
        rod(s, knee, at(f + (0.35 if up else 0), l, 0.75 if up else 0), 0.16, b, 7, tip=0.14)
    rod(s, at(-0.1, 0, 3.1), at(0.05, 0, 4.7), 0.42, b, 8, tip=0.5)
    rod(s, at(0.05, 0, 4.7), at(0.1, 0, 5.05), 0.2, b, 7)
    s.hue = b
    c = at(0.12, 0, 0)
    s.round([(0.1, c.z + 4.95), (0.27, c.z + 5.15), (0.27, c.z + 5.4), (0.36, c.z + 5.5), (0.2, c.z + 5.75), (0.02, c.z + 5.8)], 9, (c.x, c.y), 3)
    for e in (-1, 1):
        rod(s, at(0, e * 0.35, 3.2), at(0.65, e * 0.85, 2.5), 0.26, b, 7)
        rod(s, at(0.65, e * 0.85, 2.5), at(0.45, e * 0.9, 1.5), 0.2, b, 7)
    rod(s, at(0.05, 0.5, 4.5), at(0.75, 0.45, 3.9), 0.17, b, 6)
    rod(s, at(0.05, -0.5, 4.5), at(0.8, -0.8, 4.3), 0.17, b, 6)


def middle(s):
    def steps(x, y, z, r, n, high=0.22, sides_=4, turn=math.pi / 4):
        s.hue = PALE
        for k in range(n):
            q = r - 0.5 * k
            ring = lambda h: [(x + q * 1.35 * math.cos(turn + 2 * math.pi * i / sides_), y + q * 1.35 * math.sin(turn + 2 * math.pi * i / sides_), h) for i in range(sides_)]
            s.loft([ring(z - (1 if k == 0 else 0) + high * k), ring(z + high * (k + 1))], 1, 0.02)
        return z + n * high

    # Dom Pedro IV.
    x, y = -34.1, -171.5
    z = steps(x, y, ground(x, y), 4.6, 4)
    box = lambda w, d, a, b, hue=WHITE: (setattr(s, "hue", hue), s.box((x, y, z + a), (w, d, b - a), math.radians(-9)))
    box(4.0, 5.6, 0, 1.2)
    box(3.2, 4.8, 1.2, 4.2)
    box(3.6, 5.2, 4.2, 4.6)
    box(2.7, 4.3, 4.6, 6.0)
    box(3.1, 4.8, 6.0, 6.4)
    for e in (-1, 1):
        Side(s, (x, y), (e * math.cos(math.radians(-9)), e * math.sin(math.radians(-9)))).box(0, z + 1.7, 2.9, 1.9, 1.6, 1.66, BRONZE)
    rider(s, x, y, z + 6.4, math.radians(-99))
    # Youth, by Henrique Moreira, over her fountain.
    x, y = -21.4, -94.3
    z = steps(x, y, ground(x, y), 3.4, 2, 0.35, 8)
    s.hue = "#8db4bd"
    s.round([(2.9, z), (2.9, z + 0.05)], 16, (x, y))
    s.hue = PALE
    s.round([(1.5, z), (1.5, z + 1.6), (1.1, z + 1.7), (1.0, z + 4.6), (1.3, z + 4.8), (1.3, z + 5.1)], 8, (x, y), 2)
    for k in range(4):
        side = Side(s, (x, y), (math.cos(k * math.pi / 2), math.sin(k * math.pi / 2)))
        side.disc(0, z + 2.3, 0.4, 0.9, 1.25, BRONZE, 9, 0.2)
    s.round([(0.34, z + 5.1), (0.3, z + 5.9), (0.42, z + 6.6), (0.3, z + 7.1), (0.4, z + 7.6), (0.13, z + 7.9), (0.22, z + 8.1), (0.2, z + 8.4), (0.03, z + 8.6)], 9, (x, y), 3)
    # The children with their basket of plenty.
    x, y = -13.7, -42.7
    z = steps(x, y, ground(x, y), 2.4, 2, 0.3)
    s.hue = PALE
    s.box((x, y, z), (1.9, 1.9, 2.3))
    for k in range(3):
        a = k * 2.1
        s.hue = BRONZE
        s.round([(0.3, z + 2.3), (0.26, z + 2.9), (0.33, z + 3.4), (0.12, z + 3.7), (0.2, z + 3.95), (0.03, z + 4.15)], 8, (x + 0.5 * math.cos(a), y + 0.5 * math.sin(a)), 3)
    s.round([(0.3, z + 3.9), (0.8, z + 4.3), (0.7, z + 4.6), (0.05, z + 4.9)], 9, (x, y), 3)
    # The mirror of water before the city hall, between walls of granite.
    pond = [(5, 102), (13, 101), (18, 133), (10, 134)]
    band(s, pond, -0.2, 0.95, 0.9, PALE)
    s.hue = PALE
    for a, b, c, d in zip(pond, pond[1:] + pond[:1], wider(pond, 0.9)[1:] + wider(pond, 0.9)[:1], wider(pond, 0.9)):
        s.face([(*a, 0.76), (*b, 0.76), (*c, 0.76), (*d, 0.76)][::-1], 1.03)
    lay(s, wider(pond, -0.05), 0.78, "#7fb3ab")
    side, long = sides(s, pond)[2]
    for k in range(4):
        side.box(0, 0, 6, 0.95 + 0.3 * k, 0.9 + 0.4 * k, 1.3 + 0.4 * k, PALE)


def lamps(s):
    spots = [(-26, y) for y in (-60, -30, 0, 30, 110)] + [(-38, y) for y in (-120, -90)] + [(2, -60), (8, -25), (16, 5), (22, 45), (28, 75), (33, 110), (-6, -95), (-12, -140), (-10, -190), (-48, -190), (-48, -155)]
    for x, y in spots:
        z = ground(x, y)
        rod(s, (x, y, z - 0.5), (x, y, z + 1.3), 0.26, IRON, 8, tip=0.16)
        rod(s, (x, y, z + 1.3), (x, y, z + 6.4), 0.1, IRON, 6)
        for k in range(3):
            a = 2 * math.pi * k / 3
            p = Vector((x + 0.75 * math.cos(a), y + 0.75 * math.sin(a), z + 5.9))
            rod(s, (x, y, z + 5.3), p, 0.05, IRON, 4)
            s.hue = "#fbf3da"
            s.round([(0.1, p.z), (0.28, p.z + 0.25), (0.24, p.z + 0.5), (0.03, p.z + 0.62)], 7, (p.x, p.y), 2)


TREES = """-5,-171 1,-141 -4,-164 0,-148 -7,-207 -53,-142 7,-142 -56,-158 -53,-134 -58,-174 -2,-156 -59,-182 -54,-149 3,-81 1,-103 2,-91 -1,-113 5,-70 7,-58 9,-43 9,-33 -45,-96 -46,-107
-36,-37 -41,-74 -38,-49 -34,-26 -40,-62 -43,-85 28,31 24,21 18,-4 22,13 20,4 37,70 39,80 41,88 30,41 34,56 35,63 32,49 45,102 43,95 22,93 2,111 14,86 -3,100 27,127 -0,123 21,123 -1,89 28,114 18,89
30,122 20,86 21,103 6,137 -1,115 1,131 -5,120 0,96 19,97 24,99 26,106 -6,86 23,131 -9,91 -8,98 13,80 -2,108 20,115 -6,113 25,119 16,82 23,111 -7,105 -4,94 -2,82 -30,71 48,109 -33,4 -30,81 -32,23
-31,61 -29,118 -29,127 -29,100 -29,109 -32,33 -32,42 -32,52 -33,13 -30,90 2,-165 -1,-180 6,-149 4,-157 -3,-188 1,-172"""
PINES = "-30,169 -28,199 -30,157 -30,178 -29,188 0,187 39,165 37,152 41,177 -2,174 -6,148 36,142 -4,161 61,152 61,142"


def trees(s):
    read = lambda text: [tuple(map(float, p.split(","))) for p in text.split()]
    for x, y in read(TREES):
        terrain.tree(s, x, y, rng.uniform(4.6, 5.8), ground=ground)
    for x, y in read(PINES):
        # Umbrella pines around the city hall.
        z, r = ground(x, y), rng.uniform(3.6, 4.6)
        lean = rng.uniform(-0.6, 0.6)
        rod(s, (x, y, z - 0.3), (x + lean, y, z + 4.6), 0.34, "#86684f", 6, tip=0.24)
        s.hue = rng.choice(("#5d7f48", "#688a50"))
        rings = [[(x + lean + r * f * rng.uniform(0.88, 1.12) * math.cos(a), y + r * f * rng.uniform(0.88, 1.12) * math.sin(a), z + h) for a in (2 * math.pi * i / 9 for i in range(9))] for f, h in ((0.3, 4.1), (0.9, 4.9), (1, 5.8), (0.7, 6.9), (0.25, 7.4))]
        s.loft(rings, 1, 0.07)


model("aliados", {"west": west, "east": east, "liberty": liberty, "middle": lambda s: (middle(s), lamps(s)), "trees": trees}, {
    "south": ((-20, -330, 75), (-8, -60, 12), 48, (1000, 900)), "air": ((-170, 210, 130), (-5, -20, 5), 48, (1200, 850)), "square": ((-22, -205, 12), (-26, -60, 20), 75, (1200, 750)), "west": ((20, 20, 30), (-50, 0, 14), 88, (1300, 620)), "east": ((-34, 0, 24), (40, 10, 15), 92, (1300, 620)),
}, soft=0.4)
