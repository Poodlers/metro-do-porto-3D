"""The Praça de Dom João I, with the Teatro Rivoli, the Palácio Atlântico and the horses, and a tent on it.

  blender --background --factory-startup --python models/joao.py -- [--preview DIR [view ...]]

Our own model. The outlines come from OpenStreetMap, by way of src/client/joao.json, and the looks of the theatre, the three banks, the
Rialto and the horses from photographs. The small fronts between them are a likeness. The tent is a nod to those who camped here for a
place to live. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from batalha import facing_up, offset, ribbon  # noqa: E402
from catarina import IRON, LEAD, SHOP, WHITE, house, level, pane, rail  # noqa: E402
from masonry import DARK, GRANITE, PALE, figure, lay, letters, model, prism, rod, sides, tube, wider  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "joao.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
HERE = DATA["start"]
BRONZE, GLASS, MAROON, STEEL = "#3b4640", "#53646f", "#6d3029", "#6e777c"
# The square is level, while the streets around it fall to the north.
FLOOR = 1.62
PLACE = [(-242.5, 10), (-202.5, -1.2), (-197.5, 9), (-194, 9.5), (-187.5, 23), (-191, 25.5), (-190.5, 29.5), (-226, 46), (-232.5, 46.5), (-240, 31), (-237, 29)]


def strips(w, long, z, floors, floor, panel, glass=GLASS, every=1.6, sill=1.15, proud=0.12):
    """Storeys of panels with a long window over each."""
    for f in range(floors):
        b = z + f * floor
        w.box(0, b, long, sill, 0, proud, panel, 1 + 0.02 * (f % 2))
        w.box(0, b + sill, long - 0.3, floor - sill, 0, 0.03, glass, rng.uniform(0.94, 1.06))
        n = max(1, round(long / every))
        for i in range(1, n):
            w.box((i / n - 0.5) * long, b + sill, 0.12, floor - sill, 0.03, 0.1, STEEL)
    w.box(0, z + floors * floor, long, 0.9, 0, proud, panel)


def atlantico(s, h):
    """The Palácio Atlântico, of 1951, by the office ARS Arquitectos: a colonnade, and white storeys over it."""
    ring, base, floor, n = h["ring"], 8.2, 3.35, 8
    z0 = min(level(h), 0.3)
    top = base + n * floor + 0.9
    tower = [ring[0], ring[1], ring[2], ring[3], ring[6], ring[7], ring[8]]
    prism(s, wider(ring, -1.6), -3, base, "#8d8a83")
    lay(s, ring, base + 0.01, "#e4e1d8")
    wide = [(-229.6, 61.0), (-181.4, 38.7), (-175.7, 39.9), (-158.7, 77.6), (-169.2, 82.6), (-185.2, 75.4), (-190.2, 65.2), (-221.3, 79.3)]
    prism(s, wide, base, top, "#e4e1d8", lid=False)
    lay(s, wide, top - 0.3, LEAD)
    for k, (w, long) in enumerate(sides(s, wide)):
        if long < 7:
            w.box(0, base, long, top - base, 0, 0.1, "#e4e1d8")
            continue
        strips(w, long, base, n, floor, "#eceae3")
        # The colonnade, with the shopfronts of the bank behind it.
        for i in range(round(long / 4.6) + 1):
            u = (i / round(long / 4.6) - 0.5) * (long - 1.2)
            w.box(u, z0 - 1.5, 0.9, base - z0 + 1.5, -0.9, 0.02, "#a39d92")
        w.box(0, base - 0.9, long, 0.95, -1.5, 0.12, "#c9c4b9")
        w.box(0, z0 + 0.3, long - 3, 3.4, -1.58, -1.5, "#2e3940")
        w.box(0, z0 + 3.7, long - 3, 1.0, -1.58, -1.3, "#c4143c")
        w.box(0, z0 + 4.9, long - 3, 2.2, -1.58, -1.52, GLASS)
    w, long = sides(s, wide)[0]
    for e in (-16, 0, 16):
        letters(s, "Millennium bcp", 0.55, lambda x, y: w(e + x, z0 + 3.95 + y, -1.26), WHITE)
    # A curved floor on the roof, with the name over it.
    back = [w((t / 10 - 0.5) * (long - 5), 0, -2.2 - 2.6 * math.sin(math.pi * t / 10)).xy for t in range(11)]
    far = [w(u, 0, -12).xy for u in ((long - 5) / 2, -(long - 5) / 2)]
    cap = [tuple(p) for p in back + far]
    prism(s, cap, top - 0.3, top + 3, "#d8d5cc")
    prism(s, wider(cap, 0.7), top + 3, top + 3.35, WHITE)
    for x, y in zip(back, back[1:]):
        s.hue = GLASS
        d = w.out * 0.06
        s.face([(x.x + d.x, x.y + d.y, top + 0.8), (y.x + d.x, y.y + d.y, top + 0.8), (y.x + d.x, y.y + d.y, top + 2.5), (x.x + d.x, x.y + d.y, top + 2.5)])
    letters(s, "Millennium", 2.1, lambda x, y: w(6 + x, top + 3.6 + y, -4.3), "#c4143c")


def curved(s, h, z0, floors, floor, base, panel, glass=GLASS, fins=True):
    """An office block with white bands and sun blinds."""
    ring = h["ring"]
    top = base + floors * floor + 0.9
    prism(s, ring, -3, top, panel, lid=False)
    lay(s, ring, top - 0.3, LEAD)
    for k, (w, long) in enumerate(sides(s, ring)):
        if k not in h["front"] and k not in h["side"]:
            continue
        strips(w, long, base, floors, floor, panel, glass, 1.3, 0.85, 0.35)
        if fins:
            for f in range(floors):
                n = max(1, round(long / 1.3))
                for i in range(n + 1):
                    w.box((i / n - 0.5) * (long - 0.1), base + f * floor + 0.85, 0.09, floor - 0.85, 0.05, 0.4, WHITE)
        w.box(0, base - 0.55, long, 0.6, 0, 0.7, panel, 1.03)
        w.box(0, z0 + 0.1, max(0.4, long - 0.5), base - z0 - 0.8, 0, 0.06, SHOP)
        for i in range(1, round(long / 3.5)):
            w.box((i / round(long / 3.5) - 0.5) * long, z0, 0.35, base - z0 - 0.5, 0.06, 0.2, panel)
    return top


def bonjardim(s, h):
    curved(s, h, 0, 6, 3.5, 5, "#e9e6df")


def caixa(s, h):
    """The office of the Caixa Geral de Depósitos."""
    top = curved(s, h, 0.2, 6, 3.5, 5, "#c9c2b2", "#3e4a53", False)
    w, long = sides(s, h["ring"])[h["front"][0]]
    prism(s, [tuple(w(u, 0, d).xy) for u, d in ((-5, -13), (5, -13), (5, -6), (-5, -6))][::-1], top - 0.3, top + 4, "#5d666e")
    w.box(0, top + 1.2, 3.4, 3.4, -5.95, -5.8, "#1d4f9a")
    w.box(0, top + 2.0, 1.8, 1.8, -5.8, -5.75, WHITE)
    letters(s, "Caixa Geral de Depósitos", 0.75, lambda x, y: w(x, top - 0.85 + y, 0.38), "#2d4f86")


def rialto(s, h):
    """The Edifício Rialto, by Rogério de Azevedo, of 1944: once the highest house of the city."""
    ring, grey, n, floor = h["ring"], "#b9b4a8", 8, 3.4
    z0 = level(h)
    base = z0 + 5
    top = base + n * floor
    prism(s, ring, -2, top, grey, lid=False)
    lay(s, ring, top - 0.3, LEAD)
    for k, (w, long) in enumerate(sides(s, ring)):
        if k not in h["front"] or long < 3.3:
            # Plain at the back.
            m = int(long / 5)
            for f in range(n):
                for i in range(m):
                    pane(w, (i + 0.5 - m / 2) * long / m, base + 0.6 + f * floor, 1.3, 1.7, "#d5d0c4", bars=False)
            continue
        w.box(0, top - 0.3, long + 0.4, 0.6, -0.2, 0.5, grey, 1.05)
        w.box(0, base - 0.4, long + 0.2, 0.45, 0, 0.5, grey, 1.05)
        w.box(0, z0 + 0.1, long - 0.6, 3.9, 0, 0.06, SHOP)
        m = max(1, round(long / 3.5))
        for i in range(m + 1):
            w.box((i / m - 0.5) * (long - 0.7), z0 - 0.5, 0.7, base - z0, 0.06, 0.25, grey)
        for f in range(n):
            for i in range(m):
                u = (i + 0.5 - m / 2) * long / m
                pane(w, u, base + 0.3 + f * floor, 1.9, 2.3, "#d5d0c4", bars=f % 2 == 0)
                if long > 20 and f > 0 and i % 3 != 2:
                    rail(w, u, base + 0.1 + f * floor, 3.3, 0.8)
    w, long = max(sides(s, ring), key=lambda q: q[1])
    # Two floors set back at the top.
    back = [tuple(w(u, 0, d).xy) for u, d in ((-long / 2 + 3, -2.6), (-long / 2 + 3, -11), (long / 2 - 3, -11), (long / 2 - 3, -2.6))]
    prism(s, back, top - 0.3, top + 5.6, grey)
    for f in range(2):
        for i in range(8):
            pane(w, (i - 3.5) * 3.5, top + 0.2 + f * 2.8, 2.2, 1.9, "#d5d0c4", out=-2.6)
    w.box(0, top + 5.6, long - 5, 0.3, -11.3, -2.2, grey, 1.05)
    letters(s, "RIALTO", 0.48, lambda x, y: w(x, z0 + 4.07 + y, 0.3), DARK)


def rivoli(s, h):
    """The Teatro Rivoli, by Júlio de Brito, of 1932, with the relief by Henrique Moreira around its corner."""
    ring, hue, top = h["ring"], "#c3c7ca", 15.5
    # The corner is rounder than the map has it.
    c, r = Vector((-269.5, 25.2, 0)), 8.5
    turn = [math.radians(a) for a in range(-104, 1, 8)]
    bow = [c + Vector((math.cos(a), math.sin(a), 0)) * r for a in turn]
    body = ring[:1] + [tuple(p.xy) for p in bow] + ring[5:]
    prism(s, body, -2, top, hue, lid=False)
    lay(s, body, top - 0.4, LEAD)
    for w, long in sides(s, body):
        if long < 4:
            continue
        w.box(0, top - 0.3, long, 0.5, -0.3, 0.45, hue, 1.05)
        w.box(0, 12.4, long, 0.35, 0, 0.2, hue, 1.04)
    # All along the front: doors, tall windows, small windows.
    line = [Vector((-331, 32.6, 0)), *bow, Vector((-261, 38.6, 0))]
    solid = [tuple(p.xy) for p in bow] + [(-272, 34), (-280, 22)]
    prism(s, solid, -2, top + 2.6, hue)
    ribbon(s, bow, top + 2.2, top + 2.7, -0.3, 0.6, hue, 1.06)
    ribbon(s, bow, top - 2.4, top - 2.1, 0, 0.3, hue, 1.05)
    ribbon(s, bow, top - 2.0, top + 1.7, 0.02, 0.1, "#aeb4b8")
    # Muses, actors and musicians.
    for i in range(15):
        a = math.radians(-96 + i * 6.2)
        at, out = c + Vector((math.cos(a), math.sin(a), 0)) * (r + 0.12), Vector((math.cos(a), math.sin(a), 0))
        z, tall = top - 1.95 + (0.5 if i % 3 == 1 else 0), 2.9 if i % 3 != 1 else 2.6
        lean = Vector((-out.y, out.x, 0)) * rng.uniform(-0.25, 0.25)
        up = lambda q: at + lean * (q / tall) + Vector((0, 0, z + q))
        rod(s, up(0), up(tall * 0.55), 0.26, hue, 6, 1.05, 0.2)
        rod(s, up(tall * 0.5), up(tall * 0.82), 0.22, hue, 6, 1.05, 0.28)
        p = up(tall * 0.9)
        s.hue = hue
        s.round([(0.05, p.z - 0.16), (0.16, p.z), (0.05, p.z + 0.2)], 6, tuple(p.xy), 2)
        side = Vector((-out.y, out.x, 0)) * rng.choice((-1, 1))
        rod(s, up(tall * 0.76), up(tall * rng.uniform(0.6, 1.0)) + side * 0.55 + out * 0.1, 0.08, hue, 4, 1.05)
    ribbon(s, line, 4.7, 5.15, 0, 2.3, hue, 1.06)
    ribbon(s, line, 4.6, 4.7, 0.1, 2.0, "#f3e3b5")
    lengths = [0]
    for a, b in zip(line, line[1:]):
        lengths.append(lengths[-1] + (b - a).length)

    def spot(m, d):
        k = next(i for i in range(len(line) - 1) if m <= lengths[i + 1] or i == len(line) - 2)
        a, b = line[k], line[k + 1]
        way = (b - a).normalized()
        return a + way * (m - lengths[k]) + Vector((way.y, -way.x, 0)) * d

    m = 2.5
    while m < lengths[-1] - 2:
        for z, tall, wide in ((0.5, 3.6, 2.4), (5.9, 4.0, 2.3), (11.0 - 0.2, 1.4, 2.0)):
            a, b = spot(m - wide / 2, 0.14), spot(m + wide / 2, 0.14)
            z += max(0, ground(*a.xy)) * (1 if z < 1 else 0)
            s.hue = "#41525c" if z > 5 else "#26292c"
            s.face([(*a.xy, z), (*b.xy, z), (*b.xy, z + tall), (*a.xy, z + tall)])
            for i in range(4):
                p = a.lerp(b, i / 3)
                rod(s, Vector((*p.xy, z)), Vector((*p.xy, z + tall)), 0.05, "#8d9496", 3)
            if tall == 4.0:
                for q in (1.3, 2.6):
                    rod(s, Vector((*a.xy, z + q)), Vector((*b.xy, z + q)), 0.05, "#8d9496", 3)
        m += 4.1
    w, _ = sides(s, [(-328, 32), (-279.5, 20), (-279.5, 30)])[0]
    w.box(8, 13.0, 30, 1.5, 0.1, 0.5, "#2a2d31")
    letters(s, "Teatro Municipal do Porto  Rivoli", 0.95, lambda x, y: w(8 + x, 13.3 + y, 0.54), WHITE)
    # Long posters on the front.
    for u, hue_, wide in ((20.5, "#e2532d", 2.0), (-17, "#7a5aa8", 2.6)):
        w.box(u, 5.9, wide, 8.6, 0.2, 0.4, hue_)
        for i in range(4):
            w.box(u, 7.0 + i * 1.7, wide * 0.62, 0.5, 0.4, 0.43, WHITE)
    # The stage, high over the roof.
    prism(s, [(-322, 34), (-292, 26.5), (-287.5, 44), (-317.5, 51.5)], top - 0.5, top + 4.5, "#7f8890")
    prism(s, [(-325, 37), (-309, 33), (-305.5, 48), (-321.5, 52)], top, top + 11, "#6b737b")


def tamer(s, x, y, turn):
    """One of the Corcéis, by João Fragoso, of 1957: a rearing horse and the man who holds it, in bronze on a high plinth."""
    c, d, z = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0)), ground(x, y)
    high = 6.6 - z
    s.hue = MAROON
    s.box((x, y, z - 1), (4.6, 2.5, high + 1), turn)
    s.hue = GRANITE
    s.box((x, y, z - 1), (5.0, 2.9, 1.3), turn)
    o = Vector((x, y, z + high))
    at = lambda f, a, h: o + c * f + d * a + Vector((0, 0, h))
    s.hue = BRONZE
    s.box(o, (4.0, 1.9, 0.18), turn)

    def limb(*pts):
        for (p, r), (q, t) in zip(pts, pts[1:]):
            rod(s, at(*p), at(*q), r, BRONZE, 8, tip=t)

    # The body rises from the haunches to the chest, and the neck bends over.
    limb(((-1.15, 0, 1.35), 0.3), ((-0.85, 0, 1.55), 0.56), ((-0.2, 0, 2.05), 0.52), ((0.4, 0, 2.6), 0.56), ((0.68, 0, 2.95), 0.34))
    limb(((0.35, 0, 2.75), 0.42), ((0.72, 0, 3.4), 0.3), ((0.98, 0, 3.75), 0.2))
    limb(((0.85, 0, 3.85), 0.21), ((1.2, 0, 3.66), 0.18), ((1.52, 0, 3.3), 0.1))
    for e in (-0.1, 0.1):
        limb(((0.9, e, 3.95), 0.06), ((0.9, e * 1.4, 4.2), 0.015))
    limb(((0.2, 0, 3.05), 0.1), ((0.48, 0, 3.6), 0.13), ((0.8, 0, 4.0), 0.07))
    for e, k in ((-0.3, 0.0), (0.3, 0.35)):
        limb(((-0.85, e, 1.5), 0.36), ((-0.55 + k, e, 0.95), 0.2), ((-1.05 + k, e, 0.55), 0.12), ((-0.9 + k, e, 0.12), 0.1), ((-0.68 + k, e, 0.1), 0.12))
        limb(((0.5, e, 2.5), 0.26), ((1.15, e, 2.55 - k), 0.14), ((1.1 + k, e, 2.0 - k), 0.09), ((1.25 + k, e, 1.85 - k), 0.1))
    limb(((-1.2, 0, 1.6), 0.12), ((-1.5, 0, 1.3), 0.17), ((-1.55, 0, 0.3), 0.06))
    # The man leans back before it, with a hand at the bridle.
    for e in (-0.18, 0.2):
        limb(((1.75 - e, -0.35 + e, 0.15), 0.1), ((1.7 - e * 0.5, -0.35 + e, 0.7), 0.13), ((1.6, -0.35 + e * 0.6, 1.25), 0.17))
    limb(((1.6, -0.35, 1.2), 0.24), ((1.68, -0.35, 1.65), 0.22), ((1.75, -0.35, 2.05), 0.3), ((1.74, -0.35, 2.2), 0.14))
    limb(((1.75, -0.1, 2.05), 0.1), ((1.55, 0.05, 2.6), 0.08), ((1.4, 0, 3.2), 0.07))
    limb(((1.75, -0.6, 2.05), 0.1), ((1.3, -0.65, 2.2), 0.08), ((0.95, -0.45, 2.7), 0.07))
    p = at(1.74, -0.35, 2.2)
    s.hue = BRONZE
    s.round([(0.08, p.z), (0.17, p.z + 0.16), (0.16, p.z + 0.32), (0.04, p.z + 0.42)], 8, tuple(p.xy), 2)


def camp(s, x, y, turn):
    """A little tent of two poles, with what its people have around it."""
    c, d = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    at = lambda u, v, z=0.0: Vector((x, y, FLOOR + 0.05)) + c * u + d * v + Vector((0, 0, z))
    R, H, n, m = 1.55, 1.5, 12, 6

    def skin(i, j):
        # Almost square on the ground, and round at the top.
        a, t = 2 * math.pi * i / n + math.pi / n, math.pi / 2 * j / m
        r = R * math.cos(t) ** 0.72 * (1 + 0.13 * abs(math.sin(2 * a)) * math.cos(t))
        return at(r * math.cos(a), r * math.sin(a), H * math.sin(t))

    for j in range(m):
        for i in range(n):
            door = i in (n - 1,) and j < 4
            s.hue = "#39434c" if door else ("#2f7f86" if j < 2 or i % 6 in (1, 4) else "#e7843c")
            s.face([skin(i, j), skin(i + 1, j), skin(i + 1, j + 1), skin(i, j + 1)] if j < m - 1 else [skin(i, j), skin(i + 1, j), skin(i, j + 1)], rng.uniform(0.96, 1.04))
    for i in (1, 4, 7, 10):
        tube(s, [skin(i + 0.5, j / 2) + Vector((0, 0, 0.02)) for j in range(0, 2 * m + 1, 2)], 0.025, "#d9dde0", 4)
        peg = at(2.1 * math.cos(2 * math.pi * (i + 1) / n), 2.1 * math.sin(2 * math.pi * (i + 1) / n))
        rod(s, skin(i + 0.5, 2), peg, 0.012, WHITE, 3)
    # A mat and a sleeping bag, two camping chairs, a rucksack, a stove with its pot.
    for u, v, size, hue, a in ((2.7, -0.9, (1.9, 0.62, 0.05), "#3c6fa6", 0.2), (2.65, -0.9, (1.5, 0.5, 0.16), "#b5303a", 0.2), (1.9, 1.6, (0.4, 0.3, 0.62), "#4c6b3c", 0.5), (3.0, 0.55, (0.34, 0.34, 0.16), "#8d9496", 0)):
        s.hue = hue
        s.box(at(u, v), size, turn + a)
    p = at(3.0, 0.55, 0.16)
    s.hue = "#50575c"
    s.round([(0.13, p.z), (0.14, p.z + 0.16)], 8, tuple(p.xy), 2)
    for u, v, a in ((3.4, 1.5, -2.4), (4.1, 0.7, 2.9)):
        q = at(u, v)
        s.hue = "#2c5f8a"
        s.box(q + Vector((0, 0, 0.4)), (0.5, 0.5, 0.05), turn + a)
        b = q - Vector((math.cos(turn + a), math.sin(turn + a), 0)) * 0.25
        s.box(b + Vector((0, 0, 0.42)), (0.05, 0.5, 0.5), turn + a)
        for e in (-0.2, 0.2):
            for g in (-0.2, 0.2):
                rod(s, q + Vector((e, g, 0)), q + Vector((e, g, 0.42)), 0.02, IRON, 3)
    # The banner behind it.
    a, b = at(-2.5, -2.6), at(-2.5, 2.6)
    for q in (a, b):
        rod(s, q, q + Vector((0, 0, 2.5)), 0.035, "#8a6a45", 5)
    lift = lambda x, z, o=0.0: a.lerp(b, x / 5.2 + 0.5) + c * o + Vector((0, 0, z))
    s.hue = "#f4f0e4"
    s.face([lift(-2.6, 1.35), lift(2.6, 1.35), lift(2.6, 2.4), lift(-2.6, 2.4)])
    s.face([lift(2.6, 1.35, -0.02), lift(-2.6, 1.35, -0.02), lift(-2.6, 2.4, -0.02), lift(2.6, 2.4, -0.02)])
    letters(s, "CASA PARA TODOS", 0.36, lambda x, z: lift(x * 1.0, 1.66 + z, 0.03), "#b5303a")
    letters(s, "CASA PARA TODOS", 0.36, lambda x, z: lift(-x * 1.0, 1.66 + z, -0.05), "#b5303a")


def square(s):
    # Up from the streets, with granite around it.
    prism(s, PLACE, -1.5, FLOOR, GRANITE)
    edge = [Vector((*p, 0)) for p in PLACE]
    inside = lambda x, y: sum((b > y) != (e > y) and x < a + (y - b) * (c - a) / (e - b) for (a, b), (c, e) in zip(PLACE, PLACE[1:] + PLACE[:1])) % 2
    since = len(s.faces)
    u, v = Vector((40, -11.2, 0)).normalized(), Vector((11.2, 40, 0)).normalized()
    o = Vector((-242.5, 10, 0))
    for i in range(-3, 24):
        for j in range(-1, 21):
            q = [o + u * ((i + a) * 2.4) + v * ((j + b) * 2.4) for a, b in ((0.02, 0.02), (0.98, 0.02), (0.98, 0.98), (0.02, 0.98))]
            if all(inside(*p.xy) for p in q):
                s.hue = "#c8c2b6" if (i + j) % 2 else "#bdb7ab"
                s.face([(*p.xy, FLOOR + 0.02) for p in q], rng.uniform(0.97, 1.03))
    # Large slabs where a film of water mirrors the theatre.
    w0 = [(-230, 18), (-207, 11.5), (-203, 20), (-226, 27.5)]
    lay(s, w0, FLOOR + 0.03, "#9fb3bb")
    lay(s, wider(w0, -0.35), FLOOR + 0.04, "#b4c6cd", 1.04)
    facing_up(s, since)
    # Steps down to the streets at both sides, and the way into the car park below on the north.
    for k, (a, b) in enumerate(zip(edge, edge[1:] + edge[:1])):
        way, long = (b - a).normalized(), (b - a).length
        out = Vector((way.y, -way.x, 0))
        low = min(ground(*a.xy), ground(*b.xy))
        rise = FLOOR - low
        if k in (3, 9, 10) or k == 0:
            n = max(1, round(rise / 0.19))
            for i in range(1, n):
                mid = (a + b) / 2 + out * (0.42 * (i - 0.5))
                s.hue = PALE
                s.box((mid.x, mid.y, low - 1), (long, 0.44 + 0.02, rise - 0.19 * i + 1), math.atan2(way.y, way.x), 1 - 0.03 * (i % 2))
        elif k in (6, 7, 5):
            p = (a + b) / 2
            s.hue = GRANITE
            s.box((p.x - out.x * 0.25, p.y - out.y * 0.25, FLOOR), (long, 0.5, 0.95), math.atan2(way.y, way.x))
            for t in (-0.22, 0.22) if k == 6 else ():
                q = p + way * long * t
                s.hue = "#2b2f33"
                s.box((q.x, q.y, low), (4.2, 0.12, 1.5), math.atan2(way.y, way.x))
                s.hue = "#1f5b9c"
                s.box((q.x + out.x * 0.1, q.y + out.y * 0.1, low + 1.75), (1.0, 0.1, 0.7), math.atan2(way.y, way.x))
    tamer(s, -234.5, 42.5, math.radians(-62))
    tamer(s, -192.5, 21, math.radians(-62))
    for x, y in ((-237.5, 13.5), (-235.5, 36), (-201, 5), (-221, 40.5), (-208, 34.5)):
        s.hue = PALE
        s.box((x, y, FLOOR), (2.4, 0.6, 0.45), math.radians(-16 if y < 20 else -24))
    for x, y in ((-240, 12), (-204, 2), (-196, 27), (-225, 43)):
        rod(s, (x, y, FLOOR), (x, y, FLOOR + 9), 0.09, STEEL, 6)
        for a in (0.4, 3.54):
            q = Vector((x + math.cos(a) * 1.3, y + math.sin(a) * 1.3, FLOOR + 8.9))
            rod(s, (x, y, FLOOR + 8.8), q, 0.05, STEEL, 4)
            s.hue = "#f6edcf"
            s.box(q - Vector((0, 0, 0.14)), (0.8, 0.3, 0.12), a)
    for x, y in ((-177, 6), (-171, 19.5), (-184, 11), (-182, 17), (-188, 5), (-180, 23.5), (-171, 32), (-257, 44), (-257, 52), (-257, 60), (-257, 68)):
        if not any((x - q.x) ** 2 + (y - q.y) ** 2 < 9 for q in edge) and not (-175 < x < -160 and y < 20):
            tree(s, x, y, 4.6, ground=ground)
    # The bus shelter on the south.
    a, b = Vector((-238, 6.2, 0)), Vector((-230, 4, 0))
    for t in (0, 0.5, 1):
        p = a.lerp(b, t)
        rod(s, (*p.xy, ground(*p.xy) - 0.2), (*p.xy, ground(*p.xy) + 2.5), 0.05, STEEL, 5)
    p, z = a.lerp(b, 0.5), ground(*a.lerp(b, 0.5).xy)
    s.hue = "#8fa3ad"
    s.box((p.x, p.y, z + 0.3), (7.6, 0.05, 1.9), math.atan2(b.y - a.y, b.x - a.x))
    s.hue = STEEL
    s.box((p.x - 0.2, p.y - 0.7, z + 2.5), (8.2, 1.7, 0.1), math.atan2(b.y - a.y, b.x - a.x))
    camp(s, *DATA["tent"], math.radians(-62))


SPECIAL = {"atlantico": atlantico, "bonjardim": bonjardim, "rialto": rialto, "caixa": caixa, "rivoli": rivoli}


def houses(s):
    for h in HOUSES:
        if not h.get("name"):
            house(s, h)


def landmarks(s):
    for h in HOUSES:
        if h.get("name"):
            SPECIAL[h["name"]](s, h)


if __name__ == "__main__":
    put = lambda build: settled(build, *HERE)
    model("joao", {"houses": put(houses), "landmarks": put(landmarks), "square": put(square)}, seen({
        "air": ((-215, -75, 60), (-215, 35, 2), 60, (1200, 950)), "rivoli": ((-236, -2, 5), (-274, 25, 9), 66, (1100, 850)), "atlantico": ((-222, 2, 4), (-202, 52, 14), 74, (1100, 900)),
        "horse": ((-186, 8, 4), (-192.5, 21, 6.5), 55, (800, 850)), "tent": ((-214, 15, 3.6), (-219, 30, 2), 50, (1000, 750)), "rialto": ((-205, 44, 9), (-225, -10, 16), 70, (1000, 900)), "west": ((-185, 0, 8), (-245, 60, 9), 72, (1200, 850)),
    }, *HERE), soft=0.42)
