"""The Praça dos Leões, with its fountain, the rectory of the university, the churches of the Carmo and the Carmelitas with the
narrow house between them, and the Armazéns Cunhas.

  blender --background --factory-startup --python models/leoes.py -- [--preview DIR [view ...]]

Our own model. The outlines come from OpenStreetMap, by way of src/client/leoes.json. All that is named above follows photographs; the
other fronts are a likeness. The square is level, as models/hill_clerigos.py makes it. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from batalha import facing_up  # noqa: E402
from catarina import BLUES, IRON, LEAD, SHOP, TILE, WHITE, house, pane, parasol, rail, roofed, side_of, table, tiled  # noqa: E402
from masonry import DARK, GRANITE, PALE, Side, arch, figure, lay, letters, model, prism, rod, sides, tube, urn, wider  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "leoes.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
HERE = DATA["start"]
Z = 13.5
STONE, GREY, CAST, WATER = "#b9ad97", "#a89f8e", "#2f5a4e", "#a9ccd2"


class Lifted(Side):
    """A wall whose heights count from the square."""

    def __call__(self, u, z, d=0.0):
        return super().__call__(u, z + Z, d)


def wall(s, a, b):
    w, long = side_of(s, a, b)
    return Lifted(s, tuple(w.at)[:2], tuple(w.out)[:2]), long


def walls(s, ring):
    return [wall(s, a, b) for a, b in zip(ring, ring[1:] + ring[:1])]


def vase(s, w, u, z, d, high=1.6):
    p = w(u, 0, d)
    urn(s, (p.x, p.y), Z + z, high, 1.1)


def saint(w, u, z, high, d):
    """One who stands on a roof or in a niche."""
    figure(w, u, z + Z, high, d)


def cross(s, p, high):
    along = Vector((1, 0.07, 0)).normalized()
    rod(s, p, p + Vector((0, 0, high)), 0.11, PALE, 5)
    rod(s, p + Vector((0, 0, high * 0.68)) - along * high * 0.3, p + Vector((0, 0, high * 0.68)) + along * high * 0.3, 0.1, PALE, 5)


def gabled(s, a, b, c, d, z, rise, hue=TILE):
    """A roof over four corners whose ridge runs from the side ab to the side cd."""
    a, b, c, d = (Vector((*p, z)) for p in (a, b, c, d))
    e, f = (a + b) / 2 + Vector((0, 0, rise)), (c + d) / 2 + Vector((0, 0, rise))
    s.hue = hue
    s.face([b, c, f, e])
    s.face([d, a, e, f], 0.94)
    s.hue = GREY
    s.face([a, b, e])
    s.face([c, d, f])


def carmo(s, h):
    """The Igreja do Carmo, by José Figueiredo Seixas, of 1768, with the tiles by Silvestre Silvestri on its side, of 1912."""
    ring = h["ring"]
    eave = 15.2
    left, right, back = ring[4], ring[5], ring[0]
    prism(s, ring, Z - 4, Z + eave, GREY, lid=False)
    gabled(s, (left[0] + 0.3, left[1] + 1.5), (right[0] - 0.3, right[1] + 1.5), (back[0] - 0.3, back[1]), (ring[1][0], ring[1][1]), Z + eave, 3.2)
    w, long = wall(s, left, right)
    half = long / 2
    w.box(0, -1, long + 0.2, 2.4, 0, 0.35, STONE, 0.95)
    for u in (-half + 0.6, -3.7, 3.7, half - 0.6):
        for z, high in ((1.4, 6.2), (9.0, 5.4)):
            w.box(u, z, 1.15, high, 0, 0.5, STONE)
            w.box(u, z, 1.45, 0.7, 0, 0.62, STONE, 1.03)
            w.box(u, z + high - 0.8, 1.5, 0.8, 0, 0.7, PALE)
    for z, out in ((7.6, 0.9), (14.4, 1.1)):
        w.box(0, z, long + 0.4, 0.5, 0, out * 0.7, STONE)
        w.box(0, z + 0.5, long + 0.7, 0.45, 0, out, STONE, 1.05)
    # The door, Elijah and Elisha beside it, and Our Lady in her niche above.
    w.opening(0, 0.1, 2.3, 4.4, False, 0.5, 0.5, STONE, "#6b3a26", base=0.3)
    w.slab([(-2.1, 5.1), (2.1, 5.1), (1.3, 6.2), (0.5, 6.5), (0, 7.3), (-0.5, 6.5), (-1.3, 6.2)], 0.1, 0.9, STONE)
    for e in (-1, 1):
        w.slab(arch(e * 2.55, 1.7, 1.3, 3.6), 0.05, 0.1, "#7c7466")
        saint(w, e * 2.55, 1.7, 2.7, 0.55)
        w.opening(e * 5.2, 9.9, 1.3, 2.6, True, 0.35, 0.35, STONE, "#4b5960", 3, base=0.1)
        w.opening(e * 5.2, 3.2, 1.2, 2.2, False, 0.35, 0.3, STONE, "#4b5960", 3, base=0.1)
        w.crest(e * 5.2, 6.4, 0.6, 0.1, 0.9)
        w.opening(e * 2.3, 10.0, 0.9, 2.5, True, 0.25, 0.3, STONE, "#4b5960", 2, base=0.1)
    w.slab(arch(0, 9.2, 1.9, 4.2), 0.05, 0.12, "#6f685c")
    w.bow(0, 12.4, 1.0, 0.4, 0.05, 0.8, STONE, n=8)
    saint(w, 0, 9.3, 3.0, 0.6)
    # The gable rises in curves, full of carving, with the evangelists and a cross on it.
    shape = [(-half + 0.2, 15.35), (half - 0.2, 15.35), (half - 0.9, 16.8), (4.6, 17.5), (3.7, 18.6), (3.2, 20.2), (1.9, 21.0), (1.2, 22.0), (-1.2, 22.0), (-1.9, 21.0), (-3.2, 20.2), (-3.7, 18.6), (-4.6, 17.5), (-half + 0.9, 16.8)]
    w.slab(shape, -0.9, 0.35, STONE)
    s.hue = GREY
    s.face([w(u, z, -0.9) for u, z in shape[::-1]])
    for (a, b), (c, d) in zip(shape[2:], shape[3:]):
        p, q = w(a, b, -0.25), w(c, d, -0.25)
        rod(s, p, q, 0.34, PALE, 6)
    w.crest(0, 18.2, 1.25, 0.3, 1.3)
    for e in (-1, 1):
        for u, z, r in ((2.3, 16.7, 0.55), (4.1, 16.4, 0.45), (1.6, 20.3, 0.4)):
            w.disc(e * u, z, r, 0.3, 0.45, PALE, 9, 0.18)
        vase(s, w, e * (half - 0.7), 15.9, -0.2, 3.0)
        vase(s, w, e * 4.9, 17.6, -0.2, 2.2)
        saint(w, e * 3.2, 20.4, 2.4, -0.25)
        saint(w, e * 1.55, 21.8, 2.4, -0.25)
    w.slab([(-0.7, 22.0), (0.7, 22.0), (0.35, 23.4), (-0.35, 23.4)], -0.6, 0.1, STONE)
    cross(s, w(0, 23.3, -0.25), 2.8)
    # The side with the tiles: the coming of the Carmelites, in blue and white.
    w, long = wall(s, right, back)
    half = long / 2
    w.box(0, -1, long, 2.6, 0, 0.3, STONE, 0.95)
    w.box(0, eave - 0.9, long + 0.3, 0.9, 0, 0.8, STONE)
    tiled(w, -half + 1.5, -half + 5.4, 1.7, eave - 1.0, 3.9, 6.3)
    tiled(w, -half + 6.4, half - 9.8, 1.7, 8.7, 5.4, 7.0)
    tiled(w, -half + 6.4, half - 9.8, 8.9, eave - 1.0, 3.9, 5.2)
    tiled(w, half - 8.8, half - 1.3, 1.7, eave - 1.0, 3.8, 6.3)
    for u in (-half + 0.75, -half + 5.9, half - 9.3, half - 0.65):
        w.box(u, 1.2, 1.0, eave - 2, 0, 0.45, STONE)
        w.box(u, eave - 1.7, 1.25, 0.8, 0, 0.6, PALE)
        vase(s, w, u, eave, 0.1, 1.9)
    for u in (-half + 3.4, -4.3, 1.4, half - 5):
        w.opening(u, 9.7, 1.5, 2.8, False, 0.35, 0.3, STONE, "#4b5960", 3, base=0.15)
        w.slab([(u - 1.2, 12.9), (u + 1.2, 12.9), (u, 13.7)], 0.1, 0.5, STONE)
    w.opening(half - 5, 0.1, 1.5, 3.2, False, 0.35, 0.35, STONE, "#5b3a2a", base=0.3)
    w.opening(-half + 3.4, 0.1, 1.5, 3.2, False, 0.35, 0.35, STONE, "#5b3a2a", base=0.3)
    for i in range(int(long / 0.9)):
        w.box((i + 0.5) * 0.9 - half, eave, 0.3, 0.8, 0.2, 0.5, PALE)
    w.box(0, eave + 0.8, long, 0.2, 0.1, 0.6, PALE)
    w, long = wall(s, ring[0], ring[1])
    cross(s, w(0, eave + 3.1, -0.4), 1.8)


def carmelitas(s, h):
    """The Igreja dos Carmelitas, of 1628, with its tower; and squeezed between the two churches, a house 1.5 m wide."""
    ring = h["ring"]
    west, east = ring[12], ring[13]
    w, long = wall(s, west, east)
    half = long / 2
    eave = 13.5
    u0, u1 = -half + 5.1, half - 1.6
    spot = lambda u, d: tuple(w(u, 0, d).xy)
    # The nave, lower at the sides, and the yards behind as they are.
    prism(s, ring[:10] + [spot(-half + 6, -5), spot(half, -5)], Z - 4, Z + 11, WHITE)
    nave = [spot(u0, 0), spot(u1, 0), spot(u1, -34), spot(u0, -34)]
    prism(s, nave, Z - 4, Z + eave, GREY, lid=False)
    gabled(s, *nave, Z + eave, 3.4)
    mid, wide = (u0 + u1) / 2, u1 - u0
    w.box(mid, -1, wide, 2.0, 0, 0.25, STONE, 0.95)
    for u in (u0 + 0.5, mid - 2.35, mid + 2.35, u1 - 0.5):
        w.box(u, 1, 0.9, 6.6, 0, 0.35, STONE)
        w.box(u, 8.4, 0.9, 4.6, 0, 0.35, STONE)
        w.box(u, 6.9, 1.15, 0.7, 0, 0.45, PALE)
    w.box(mid, 7.5, wide + 0.2, 0.8, 0, 0.55, STONE, 1.04)
    w.box(mid, eave - 0.7, wide + 0.3, 0.8, 0, 0.65, STONE, 1.04)
    w.opening(mid, 0.1, 2.5, 4.7, True, 0.4, 0.35, STONE, DARK, base=0.1)
    w.slab(arch(mid, 5.6, 1.1, 2.0), 0.05, 0.12, "#7c7466")
    saint(w, mid, 5.6, 1.6, 0.4)
    w.opening(mid, 8.8, 1.9, 3.6, False, 0.35, 0.3, STONE, "#48565f", 4, base=0.1)
    for e in (-1, 1):
        u = mid + e * 4.0
        w.opening(u, 0.1, 1.5, 3.7, True, 0.3, 0.3, STONE, DARK, base=0.1)
        w.slab(arch(u, 4.9, 0.95, 2.0), 0.05, 0.12, "#7c7466")
        saint(w, u, 4.9, 1.6, 0.4)
        # A window like half an arch.
        half_ = [(u - e * 0.9, 8.8), (u + e * 0.8, 8.8), (u + e * 0.6, 10.0), (u - e * 0.1, 11.2), (u - e * 0.9, 12.0)]
        w.slab(half_ if e > 0 else half_[::-1], 0.1, 0.16, "#48565f")
        for (a, b), (c, d) in zip(half_[1:], half_[2:]):
            rod(s, w(a, b, 0.2), w(c, d, 0.2), 0.17, STONE, 5)
    top = [(u0, eave + 0.1), (u1, eave + 0.1), (mid + 3.2, eave + 2.2), (mid + 1.4, eave + 4.2), (mid, eave + 4.9), (mid - 1.4, eave + 4.2), (mid - 3.2, eave + 2.2)]
    w.slab(top, -0.7, 0.3, STONE)
    s.hue = GREY
    s.face([w(u, z, -0.7) for u, z in top[::-1]])
    for (a, b), (c, d) in zip(top[1:], top[2:] + top[:1]):
        rod(s, w(a, b, -0.2), w(c, d, -0.2), 0.3, PALE, 6)
    w.crest(mid, eave + 2.3, 1.0, 0.25, 1.2)
    cross(s, w(mid, eave + 4.9, -0.2), 2.4)
    for u, z in ((u0 + 0.5, eave + 0.2), (u1 - 0.5, eave + 0.2), (mid - 3.2, eave + 2.1), (mid + 3.2, eave + 2.1)):
        vase(s, w, u, z, -0.2, 2.1)
    # The tower at the left.
    box = [spot(-half, 0), spot(-half + 5.1, 0), spot(-half + 5.1, -5.6), spot(-half, -5.6)]
    prism(s, box, Z - 4, Z + 15, WHITE, lid=False)
    prism(s, box, Z + 15, Z + 22.2, WHITE)
    for k, (t, wide) in enumerate(walls(s, box)):
        for e in (-1, 1):
            t.box(e * (wide / 2 - 0.45), -1, 0.9, 16, 0, 0.25, STONE)
            t.box(e * (wide / 2 - 0.5), 15.4, 0.8, 6.3, 0, 0.3, STONE)
        for z, out in ((7.5, 0.35), (14.6, 0.7), (21.6, 0.9)):
            t.box(0, z, wide + 0.4, 0.8, 0, out, STONE, 1.04)
        t.box(0, 15.5, wide - 1.7, 6.0, 0, 0.04, "#cfd8e4")
        for i in range(5):
            for j in range(9):
                if abs(i - 2) > 0 and (i + j) % 2:
                    t.box((i - 2) * 0.72, 15.7 + j * 0.64, 0.36, 0.34, 0.04, 0.05, "#8ba3c9")
        t.opening(0, 16.6, 1.5, 3.9, True, 0.3, 0.25, STONE, DARK, base=0.08)
        p = t(0, 0, 0.25)
        s.hue = "#8a7445"
        s.round([(0.5, Z + 17.6), (0.4, Z + 17.9), (0.27, Z + 18.5), (0.05, Z + 18.7)], 9, (p.x, p.y), 2)
        for i in range(8):
            t.box((i - 3.5) * wide / 8, 22.4, 0.26, 0.9, 0.3, 0.55, PALE)
        t.box(0, 23.3, wide + 1, 0.2, 0.2, 0.65, STONE)
        if k == 0:
            t.box(0, 8.4, wide - 1.9, 6.1, 0, 0.05, "#dfe5ec")
            t.opening(0, 9.0, 1.4, 2.3, False, 0.3, 0.2, STONE, "#4f7a6b", 2, base=0.06)
            t.disc(0, 12.8, 0.75, 0.05, 0.16, STONE, 14)
            t.opening(0, 0.1, 1.5, 3.3, False, 0.3, 0.2, STONE, "#35453f", base=0.06)
            t.opening(0, 4.9, 1.2, 1.5, False, 0.25, 0.2, STONE, "#48565f", 2, base=0.06)
    c = sum((Vector((*p, 0)) for p in box), Vector()) / 4
    for p in box:
        urn(s, p, Z + 22.4, 2.0, 1.1)
    s.hue = "#dcd8cd"
    s.round([(2.3, Z + 22.2), (2.3, Z + 23.4), (1.7, Z + 23.9), (2.05, Z + 24.9), (1.9, Z + 25.9), (1.1, Z + 27.0), (0.5, Z + 27.6), (0.4, Z + 28.3), (0.05, Z + 29.2)], 10, (c.x, c.y), 2)
    cross(s, Vector((c.x, c.y, Z + 29)), 1.5)
    # The narrow house: a door, and a window on each of its floors.
    u = half - 0.8
    small = [spot(u - 0.78, 0.02), spot(u + 0.78, 0.02), spot(u + 0.78, -12), spot(u - 0.78, -12)]
    prism(s, small, Z - 4, Z + 12.3, "#c8bda8")
    w.opening(u, 0.1, 0.85, 2.3, False, 0.16, 0.1, STONE, "#2f5b46", base=0.04)
    w.slab([(u - 0.7, 2.75), (u + 0.7, 2.75), (u, 3.15)], 0.03, 0.2, STONE)
    for z in (4.1, 7.0, 9.7):
        w.opening(u, z, 0.72, 1.25, False, 0.15, 0.1, STONE, "#5d6d76", 2, base=0.04)
    w.box(u, 12.0, 1.6, 0.35, 0, 0.3, STONE)
    rod(s, w(half - 0.06, 0, 0.1), w(half - 0.06, 12, 0.1), 0.06, "#8d9092", 5)


def back(s, h):
    """The end of the hospital of the order, behind its church."""
    prism(s, h["ring"], Z - 4, Z + 10.5, "#cfc6b4", lid=False)
    roofed(s, h["ring"], Z + 10.5)
    w, long = wall(s, h["ring"][0], h["ring"][1])
    w.box(0, 10.1, long, 0.45, 0, 0.45, STONE)
    for f in range(3):
        for i in range(4):
            pane(w, (i - 1.5) * long / 4.2, 0.8 + f * 3.3, 1.2, 2.1)


def reitoria(s, h):
    """The rectory of the university, once the Academia Politécnica, by Carlos Amarante and others, of 1807 on."""
    ring, top, dark = h["ring"], 14.6, "#3f4344"
    prism(s, ring, Z - 5, Z + top, STONE, lid=False)
    lay(s, ring, Z + top - 0.3, "#a8a59c")
    for hole in DATA["courts"]:
        hole = [tuple(p) for p in hole]
        prism(s, wider(hole, 0.5), Z + top - 0.3, Z + top + 0.5, STONE)
        lay(s, hole, Z + top + 0.55, "#6f7a72")
    edge = wider(ring, -2)
    inner = wider(ring, -7)
    s.hue = "#b0705a"
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        s.face([(*edge[i], Z + top), (*edge[j], Z + top), (*inner[j], Z + top + 1.9), (*inner[i], Z + top + 1.9)])
        deep = wider(ring, -11)
        s.face([(*inner[i], Z + top + 1.9), (*inner[j], Z + top + 1.9), (*deep[j], Z + top), (*deep[i], Z + top)], 0.92)
    for w, long in walls(s, ring):
        if long < 4:
            continue
        w.box(0, -1, long + 0.2, 1.7, 0, 0.3, GREY)
        w.box(0, 5.9, long + 0.3, 0.5, 0, 0.4, STONE, 1.05)
        w.box(0, top - 0.9, long + 0.5, 0.5, 0, 0.6, STONE)
        w.box(0, top - 0.4, long + 0.9, 0.6, 0, 1.0, STONE, 1.05)
        for z in (1.5, 2.3, 3.1, 3.9, 4.7):
            w.box(0, z, long, 0.07, 0, 0.03, STONE, 0.8)
        n = round(long / 4.3) | 1
        for i in range(n):
            u = (i - n // 2) * long / n
            front = long > 50 and w.out.y > 0
            if front and abs(i - n // 2) <= 2:
                continue
            w.opening(u, 0.1 if front else 1.1, 2.1, 4.5 if front else 3.4, True, 0.3, 0.15, STONE, dark, 3, base=0.06)
            w.opening(u, 7.1, 1.55, 3.1, False, 0.32, 0.25, WHITE, "#5d6d76", 3)
            w.slab([(u - 1.25, 10.55), (u + 1.25, 10.55), (u, 11.1)], 0.05, 0.4, WHITE)
            w.opening(u, 11.7, 1.35, 1.1, False, 0.25, 0.2, WHITE, "#5d6d76", 2)
        if long > 50 and w.out.y > 0:
            # The middle, with a pediment over its columns and three banners.
            step = long / n
            wide = step * 5
            w.box(0, -1, wide, top + 1, 0, 0.7, STONE)
            for i in range(-2, 3):
                w.opening(i * step * 0.95, 0.1, 2.3, 4.8, True, 0.3, 0.15, STONE, dark, 3, base=0.76)
            w.box(0, 5.9, wide + 0.3, 0.5, 0.7, 1.1, STONE, 1.05)
            for i in range(6):
                u = (i - 2.5) * step * 0.95
                w.box(u, 6.4, 0.95, 6.9, 0.7, 1.05, STONE, 1.03)
                w.box(u, 12.6, 1.2, 0.8, 0.7, 1.2, PALE)
            for i in range(-2, 3):
                w.opening(i * step * 0.95, 7.1, 1.55, 3.3, False, 0.32, 0.2, WHITE, "#5d6d76", 3, base=0.75)
                w.opening(i * step * 0.95, 11.4, 1.4, 1.0, False, 0.2, 0.2, WHITE, "#5d6d76", 2, base=0.75)
            for i, hue in ((-1, "#c94f3f"), (0, "#3f78a8"), (1, "#e3b54a")):
                w.box(i * step * 0.95, 6.9, 2.1, 5.3, 1.0, 1.08, WHITE)
                w.box(i * step * 0.95, 7.3, 1.6, 2.6, 1.08, 1.1, hue)
                w.box(i * step * 0.95, 10.6, 1.2, 0.5, 1.08, 1.1, DARK)
            w.box(0, 13.4, wide + 0.6, 1.0, 0, 1.3, STONE)
            w.box(0, 14.4, wide + 1.0, 0.5, 0, 1.7, STONE, 1.05)
            shape = [(-wide / 2 - 0.3, 14.9), (wide / 2 + 0.3, 14.9), (0, 18.3)]
            w.slab(shape, -2, 1.1, STONE)
            s.hue = STONE
            s.face([w(u, z, -2) for u, z in shape[::-1]])
            for (a, b), (c, d) in (((-wide / 2 - 0.5, 15.0), (0, 18.5)), ((0, 18.5), (wide / 2 + 0.5, 15.0))):
                w.slab([(a, b), (c, d), (c, d + 0.5), (a, b + 0.5)], -2, 1.6, STONE, 1.05)
            w.crest(0, 16.3, 0.85, 1.1, 1.1)
            letters(s, "UNIVERSIDADE DO PORTO", 0.55, lambda x, y: w(x, 13.6 + y, 1.34), DARK)


def cunhas(s, h):
    """The Armazéns Cunhas, by Manuel Marques, of 1936, with a peacock in lights on top."""
    ring, cream, grey = h["ring"], "#e3d6ae", "#6b6f6c"
    top = 15.6
    prism(s, ring, Z - 3, Z + top, cream, lid=False)
    lay(s, ring, Z + top - 0.3, LEAD)
    w, long = wall(s, ring[0], ring[1])
    half = long / 2
    w.box(0, 0.1, long - 0.3, 3.6, 0, 0.05, "#2c3236")
    for u in (-half + 0.3, -2.5, 2.5, half - 0.3):
        w.box(u, 0, 0.55, 3.8, 0, 0.3, cream)
    w.slab([(-half, 3.9), (half, 3.9), (half, 4.15), (-half, 4.15)], 0, 2.0, grey)
    for z in (4.6, 8.1, 11.6):
        for i in range(5):
            pane(w, (i - 2) * 2.4, z, 1.5, 1.9, WHITE, fill="#7c8c94")
    for z, text, high in ((6.9, "VENDEMOS MAIS BARATO", 0.55), (10.1, "ARMAZENS CUNHAS", 0.85)):
        w.box(0, z, long + 0.1, 1.25, 0, 0.85, cream, 1.03)
        letters(s, text, high, lambda x, y: w(x, z + 0.22 + y, 0.9), "#2e3a3a")
    for u in (-half + 1.3, -half + 3.3, half - 3.3, half - 1.3):
        w.box(u, 4.6, 0.5, top - 3.9, 0, 0.7, grey)
    w.box(0, 11.4, 6.4, 6.2, -0.6, 0.32, cream)
    letters(s, "NOVIDADES", 0.62, lambda x, y: w(x, 16.6 + y, 0.38), "#2e3a3a")
    # The tail: three rows of feathers, each with its eye.
    w.disc(0, 13.0, 0.01, 0.3, 0.34, cream, 3)
    for r, n, size, hue in ((3.0, 17, 0.3, "#4f8f5a"), (2.35, 14, 0.27, "#3f7f5f"), (1.7, 11, 0.24, "#5fa060")):
        fan = [(r * 1.08 * math.cos(math.pi * (i - 0.4) / 20 + 0.06), 12.2 + r * 1.2 * math.sin(math.pi * i / 20)) for i in range(21)]
        w.slab([(u, z) for u, z in fan], 0.32, 0.36 + (3.2 - r) * 0.04, hue)
        for i in range(n):
            a = math.pi * (i + 0.5) / n
            u, z = r * math.cos(a), 12.25 + r * 1.1 * math.sin(a)
            w.disc(u, z, size, 0.4 + (3.2 - r) * 0.04, 0.43 + (3.2 - r) * 0.04, "#d9c35a", 7)
            w.disc(u, z, size * 0.55, 0.43 + (3.2 - r) * 0.04, 0.46 + (3.2 - r) * 0.04, "#27509a", 6)
    w.slab([(-0.3, 12.2), (0.3, 12.2), (0.36, 12.9), (0.16, 13.4), (0.14, 13.9), (-0.14, 13.9), (-0.16, 13.4), (-0.36, 12.9)], 0.5, 0.62, "#1f4a8c")


def lion(s, x, y, a):
    """One of the four, with wings. He sits and looks out along `a`, and water springs from his mouth."""
    c, d = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
    at = lambda f, e, h: Vector((x, y, Z + 1.95)) + c * f + d * e + Vector((0, 0, h))

    def limb(*pts):
        for (p, r), (q, t) in zip(pts, pts[1:]):
            rod(s, at(*p), at(*q), r, CAST, 8, tip=t)

    limb(((-0.55, 0, 0.3), 0.36), ((-0.2, 0, 0.55), 0.42), ((0.25, 0, 1.05), 0.36), ((0.35, 0, 1.45), 0.3))
    for e in (-0.28, 0.28):
        limb(((-0.45, e, 0.35), 0.3), ((0.05, e, 0.25), 0.18), ((0.3, e, 0.06), 0.12))
        limb(((0.35, e * 0.8, 1.0), 0.17), ((0.5, e * 0.8, 0.45), 0.12), ((0.52, e * 0.8, 0.05), 0.11), ((0.72, e * 0.8, 0.05), 0.12))
        # The wing, swept up and back.
        s.hue = CAST
        o = e * 1.35
        wing = [at(0.25, o, 0.95), at(0.3, o, 1.4), at(-0.05, o * 1.15, 2.05), at(-0.55, o * 1.25, 2.45), at(-0.6, o * 1.2, 1.8), at(-0.5, o * 1.1, 1.2), at(-0.15, o, 0.75)]
        s.face(wing)
        s.face([p + d * (0.05 if e < 0 else -0.05) for p in wing][::-1])
    limb(((0.3, 0, 1.4), 0.36), ((0.42, 0, 1.75), 0.38), ((0.4, 0, 2.05), 0.2))
    limb(((0.5, 0, 1.75), 0.26), ((0.85, 0, 1.66), 0.16))
    tube(s, [at(0.85 + 2.3 * t, 0, 1.66 + 0.55 * t - 3.0 * t * t) for t in (0, 0.25, 0.5, 0.75, 1)], 0.045, "#e6f0f2", 4)


def fountain(s):
    """The Fonte dos Leões, cast in the Val d'Osne in 1882."""
    x, y = DATA["fountain"]
    turn = math.radians(-9)
    # A basin of eight sides, longer at every other one.
    shape = lambda r, h: [(x + r * math.cos(turn + q), y + r * math.sin(turn + q), Z + h) for i in range(4) for q in (math.pi / 2 * i - 0.52, math.pi / 2 * i + 0.52)]
    s.hue = PALE
    s.loft([shape(6.5, -0.3), shape(6.5, 0.2), shape(6.0, 0.2), shape(6.0, 0.55), shape(6.25, 0.7), shape(6.25, 0.95), shape(5.6, 0.95), shape(5.6, 0.5)], 1, tones=0.02, lid=False)
    s.hue = WATER
    s.face(shape(5.65, 0.75))
    s.hue = CAST
    for r, lo, hi in ((1.25, 0.3, 1.6), (1.35, 1.6, 1.8), (1.2, 1.8, 1.95)):
        s.round([(r, Z + lo), (r, Z + hi)], 8, (x, y), 1)
    for i in range(4):
        a = turn + math.pi / 2 * i
        q = (x + math.cos(a) * 1.75, y + math.sin(a) * 1.75)
        for w, h0, h1 in ((1.5, 0.3, 0.75), (1.25, 0.75, 1.7), (1.4, 1.7, 1.95)):
            s.hue = CAST
            s.box((*q, Z + h0), (1.9 * (w / 1.4), w, h1 - h0), a)
        lion(s, x + math.cos(a) * 1.85, y + math.sin(a) * 1.85, a)
        b = a + math.pi / 4
        rod(s, (x + math.cos(b) * 0.75, y + math.sin(b) * 0.75, Z + 1.9), (x + math.cos(b) * 0.62, y + math.sin(b) * 0.62, Z + 4.7), 0.2, CAST, 8)
    s.hue = CAST
    s.round([(0.6, Z + 1.9), (0.42, Z + 2.3), (0.42, Z + 4.4), (0.75, Z + 4.75)], 10, (x, y), 2)
    s.round([(0.5, Z + 4.6), (1.5, Z + 4.85), (2.3, Z + 5.2), (2.45, Z + 5.42), (2.3, Z + 5.46), (1.2, Z + 5.2)], 24, (x, y), 2)
    s.round([(0.5, Z + 5.1), (0.32, Z + 5.5), (0.5, Z + 5.9), (0.26, Z + 6.2), (0.3, Z + 6.8)], 10, (x, y), 2)
    s.round([(0.25, Z + 6.7), (0.9, Z + 6.9), (1.25, Z + 7.15), (1.2, Z + 7.22), (0.6, Z + 7.08)], 18, (x, y), 2)
    s.round([(0.3, Z + 7.0), (0.18, Z + 7.4), (0.28, Z + 7.7), (0.12, Z + 8.0), (0.16, Z + 8.3), (0.02, Z + 8.9)], 8, (x, y), 2)
    lay(s, [(x + 2.1 * math.cos(i), y + 2.1 * math.sin(i)) for i in (2 * math.pi * k / 20 for k in range(20))], Z + 5.38, WATER)
    for i in range(10):
        a = turn + 2 * math.pi * i / 10 + 0.3
        tube(s, [(x + math.cos(a) * r, y + math.sin(a) * r, Z + h) for r, h in ((1.2, 7.15), (1.6, 6.8), (1.9, 6.1), (2.0, 5.4))], 0.03, "#e6f0f2", 3)


def square(s):
    fountain(s)
    since = len(s.faces)
    # Slabs of granite before the rectory.
    a, b, c, d = (Vector((*p, Z + 0.06)) for p in ((-807, -63.5), (-749.5, -72.6), (-744.5, -38.5), (-801.5, -37.5)))
    n, m = 22, 12
    for i in range(n):
        for j in range(m):
            q = [(a.lerp(b, u / n)).lerp(d.lerp(c, u / n), v / m) for u, v in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))]
            s.hue = "#c6c0b4" if (i + j) % 2 else "#bcb6a9"
            s.face(q, rng.uniform(0.97, 1.03))
    facing_up(s, since)
    for x, y in DATA["trees"]:
        if y > -60 and x > -825:
            tree(s, x, y, 4.4, palm=True, ground=ground)
        else:
            tree(s, x, y, 4.8, ground=ground)
    for x, y, t in ((-795, -41.5, 0.0), (-753.5, -43, -0.15), (-756, -66, 1.42), (-801, -52, 1.42)):
        s.hue = PALE
        s.box((x, y, Z), (4.2 if abs(t) < 1 else 3.0, 0.8, 0.5), t)
    for x, y in ((-803, -40), (-747, -40), (-750.5, -68), (-841, -36), (-817, -30)):
        rod(s, (x, y, Z - 0.3), (x, y, Z + 8.5), 0.1, "#5d666a", 6)
        for e in (-1, 1):
            rod(s, (x, y, Z + 8.3), (x + e * 1.5, y, Z + 8.6), 0.05, "#5d666a", 4)
            s.hue = "#f6edcf"
            s.box((x + e * 1.5, y, Z + 8.45), (0.9, 0.35, 0.12), 0)
    # The tables of the Piolho, where the students sit.
    for i in range(6):
        for j in range(2):
            p = Vector((-843.6 + 2.6 * j, -80 + i * 3.1, 0))
            if any(math.dist(p.xy, q) < 1.5 for q in DATA["trees"]):
                continue
            p.z = ground(p.x, p.y)
            table(s, p)
            if (i + j) % 2 == 0:
                parasol(s, p + Vector((0.9, 0.9, 0)), "#b5303a" if i % 2 else "#f6f2e8", 1.6)


SPECIAL = {"carmo": carmo, "carmelitas": carmelitas, "back": back, "reitoria": reitoria, "cunhas": cunhas}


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
    model("leoes", {"houses": put(houses), "landmarks": put(landmarks), "square": put(square)}, seen({
        "carmo": ((-800, -44, 4), (-828, -12, 9), 72, (1100, 950)), "front": ((-838, -52, 3), (-836, -20, 11), 74, (1000, 1000)), "fountain": ((-788, -32, 3.5), (-772.6, -42.5, 4), 60, (900, 900)),
        "reitoria": ((-770, -18, 7), (-779, -70, 8), 74, (1200, 800)), "cunhas": ((-768, -44, 4), (-766, -14, 8), 66, (1000, 950)), "air": ((-730, -20, 60), (-800, -60, 0), 66, (1200, 950)), "piolho": ((-826, -60, 4), (-850, -75, 4), 74, (1000, 800)),
    }, *HERE), soft=0.42)
