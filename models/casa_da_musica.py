"""Casa da Música, the concert hall by the Rotunda da Boavista.

  blender --background --factory-startup --python models/casa_da_musica.py -- [--preview DIR [view ...]]

Our own model. Its corners were worked out from ten photographs at once, and agree with its outline in OpenStreetMap to
about a metre; windows and doors were then read off the photographs. Nobody seems to have photographed the north-west
side, which is plain here. Metres from 41.1589, -8.6307; +X is east, +Y north, +Z up.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from sculpt import Stone, export, paint, preview, rng  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONCRETE, JOINT, ROOF, GLASS, METAL, STEPS = "#f3f5f8", "#c3c5c7", "#cfd1d3", "#40808a", "#b9cbcb", "#dcdddc"

# Along the roof, from the south-west corner by way of the rotunda.
CORNERS = {k: Vector(v) for k, v in {
    "A": (-37.6, -30.0, 32.0), "B": (17.0, -33.7, 26.4), "K": (33.8, -13.0, 26.7), "T": (24.1, 7.3, 22.6), "U": (17.7, 20.0, 20.1),
    "n": (-21.3, 30.8, 35.5), "p": (-35.2, 13.7, 34.0), "N": (-46.4, -18.6, 32.0),
    # Where walls bend inwards.
    "F": (-37.1, -29.8, 20.9), "C": (16.6, -33.2, 11.6), "L": (33.2, -12.8, 11.5), "Q": (23.8, 6.8, 4.1), "P": (17.8, 19.5, 12.4),
    "g": (-22.5, 29.8, 14.4), "q": (-35.2, 13.7, 15.6), "G": (-45.5, -18.7, 16.9), "W": (-45.7, -18.8, 21.1),
    # On the ground.
    "D": (6.1, -32.2, 0), "E": (-4.8, -31.5, 0), "M": (28.9, -4.1, 0), "X": (26.3, 1.1, 0), "Y": (0.6, 23.1, 0),
    "j": (-20.3, 28.4, 0), "r": (-31.5, 14.6, 0), "J": (-39.6, -3.9, 0),
}.items()}
STOREY = 3.1


class Wall:
    """A flat wall through some corners, seen from outside in counter-clockwise order."""

    def __init__(self, corners):
        pts = [CORNERS[c] for c in corners]
        self.middle = sum(pts, Vector()) / len(pts)
        flat = np.array([p - self.middle for p in pts])
        self.out = Vector(np.linalg.svd(flat)[2][2]).normalized()
        turn = sum(((pts[i] - self.middle).cross(pts[(i + 1) % len(pts)] - self.middle) for i in range(len(pts))), Vector())
        if turn.dot(self.out) < 0:
            self.out.negate()
        self.pts = pts
        self.along = Vector((0, 0, 1)).cross(self.out).normalized()

    def on(self, p):
        """The place on it as high as `p`."""
        p = Vector(p)
        level = Vector((self.out.x, self.out.y, 0))
        return p - level * ((p - self.middle).dot(self.out) / level.dot(self.out))


def skin(stone, wall, outline, holes, lines, hue, tone=lambda p: 1.0):
    """Fills an outline but for its holes. `lines` are strips of another hue: a place on it, its normal, half its width and its hue."""
    rings = [outline, *holes]
    pts = sum(rings, [])
    flat = [Vector(((p - wall.middle).dot(wall.along), (p - wall.middle).dot(wall.out.cross(wall.along)))) for p in pts]
    edges, loops = [], []
    for ring in rings:
        i, n = sum(len(r) for r in loops), len(ring)
        loops.append(range(i, i + n))
        edges += [(i + k, i + (k + 1) % n) for k in range(n)]

    def within(p, loop):
        ring = [flat[i] for i in loop]
        return sum((a.y > p.y) != (b.y > p.y) and p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x for a, b in zip(ring, ring[1:] + ring[:1])) % 2 == 1

    _, _, found, source, *_ = delaunay_2d_cdt(flat, edges, [], 0, 1e-5)
    assert all(source), "a hole crosses the edge of its wall"
    triangles = [[source[i][0] for i in t] for t in found]
    middle = lambda t: sum((flat[i] for i in t), Vector((0, 0))) / 3
    triangles = [t for t in triangles if within(middle(t), loops[0]) and not any(within(middle(t), h) for h in loops[1:])]
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in pts]
    for t in triangles:
        a, b, c = (verts[i] for i in t)
        flip = (b.co - a.co).cross(c.co - a.co).dot(wall.out) < 0
        try:
            bm.faces.new((a, c, b) if flip else (a, b, c))
        except ValueError:
            pass
    for at, across, half, *_ in lines:
        for d in {-half, half}:
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-4, plane_co=at + across * d, plane_no=across)
    for f in bm.faces:
        if f.calc_area() < 1e-5:
            continue
        p = f.calc_center_median()
        strip = next((h for at, across, half, h in lines if half and abs((p - at).dot(across)) < half), None)
        stone.hue = strip or hue
        stone.face([v.co for v in f.verts], 1.0 if strip else tone(p))
    bm.free()


def patches(wall, spread, size):
    """Tones for the boards that the concrete was cast in: storeys crossed by diagonals."""
    known = {}

    def tone(p):
        u, z = (p - wall.middle).dot(wall.along), p.z
        key = (math.floor(z / STOREY), math.floor((u + z) / size), math.floor((u - z) / size))
        return known.setdefault(key, 1 + rng.uniform(-spread, spread))
    return tone


def concrete(stone, wall, holes=()):
    up = Vector((0, 0, 1))
    lines = [(Vector((0, 0, STOREY * k)), up, 0.07, JOINT) for k in range(1, 12)]
    reach = max(abs((p - wall.middle).dot(wall.along)) for p in wall.pts) + 36
    for turn in (1, -1):
        across = (wall.along + up * turn).normalized()
        count = int(reach / 7) + 1
        lines += [(wall.middle * 1 + across * (7 / math.sqrt(2) * k - (wall.middle.z * turn) / math.sqrt(2)), across, 0, None) for k in range(-count, count + 1)]
    skin(stone, wall, wall.pts, holes, lines, CONCRETE, patches(wall, 0.035, 7))


def glazing(stone, wall, hole, deep, columns, rows, slanted=False, ribbed=False, bar=0.09):
    """Glass set `deep` into a hole. Its bars run along the sides of the hole if they are slanted."""
    inner = [p - wall.out * deep for p in hole]
    stone.hue = CONCRETE
    for i in range(len(hole)):
        j = (i + 1) % len(hole)
        stone.face([hole[i], hole[j], inner[j], inner[i]], 0.9)
    us = [(p - wall.middle).dot(wall.along) for p in inner]
    lines = []
    if slanted:
        # The hole starts at its lower left corner, or its upper left one.
        a, b, c, d = inner
        for k in range(1, columns):
            low, high = a.lerp(b, k / columns), d.lerp(c, k / columns)
            lines.append((low, (high - low).cross(wall.out).normalized(), bar, METAL))
    else:
        for k in range(1, columns):
            at = wall.middle - wall.out * deep + wall.along * (min(us) + (max(us) - min(us)) * k / columns)
            lines.append((at, wall.along, 0 if ribbed else bar, METAL))
    low, high = min(p.z for p in inner), max(p.z for p in inner)
    for k in range(1, rows):
        lines.append((Vector((0, 0, low + (high - low) * k / rows)), Vector((0, 0, 1)), bar * 1.4, METAL))
    span = (max(us) - min(us)) / columns
    known = {}

    def tone(p):
        k = math.floor(((p - wall.middle).dot(wall.along) - min(us)) / span)
        r = math.floor((p.z - low) / (high - low) * rows)
        # Waves of glass catch the light on one side. The sky shows in the upper panes.
        wave = (1.35 if k % 2 else 0.8) if ribbed else known.setdefault((k, r), rng.uniform(0.85, 1.2))
        return wave * (0.8 + 0.5 * (r + 1) / rows)
    skin(stone, wall, inner, [], lines, GLASS, tone)


def stairs(stone, wall):
    """The flight up to the main door, which leaves the wall in mid-air."""
    left, right = wall.on((-13.7, -31.0, 4.0)), wall.on((-4.4, -31.6, 4.0))
    out = Vector((wall.out.x, wall.out.y, 0)).normalized()
    steps, going, rise = 16, 0.52, 0.25
    stone.hue = STEPS
    at = lambda side, d, z: Vector((side.x + out.x * d, side.y + out.y * d, z))
    landing = 1.6
    rim, under = [(0, 4.0), (landing, 4.0)], [(0, 3.5), (landing, 3.5)]
    for k in range(steps):
        d, z = landing + going * k, 4.0 - rise * k
        rim += [(d, z - rise), (d + going, z - rise)]
    end = landing + going * steps
    under += [(end - 0.4, 0)]
    for (a, za), (b, zb) in zip(rim, rim[1:]):
        stone.face([at(left, a, za), at(left, b, zb), at(right, b, zb), at(right, a, za)], 1.0 if za == zb else 0.72)
    for (a, za), (b, zb) in zip(under, under[1:]):
        stone.face([at(right, a, za), at(right, b, zb), at(left, b, zb), at(left, a, za)], 0.8)
    for side, turn in ((left, 1), (right, -1)):
        ring = [at(side, d, z) for d, z in under] + [at(side, d, z) for d, z in rim[::-1]]
        stone.face(ring[::turn], 0.92)
        # Panes of glass for railings, with a rail on top.
        for k, (hue, low, high, thick) in enumerate((("#b9d3cf", 0.0, 0.95, 0.03), (METAL, 0.95, 1.03, 0.05))):
            stone.hue = hue
            along = (right - left).normalized() * thick
            line = [(0, 4.0), (landing, 4.0), (end, 0.0)]
            for (a, za), (b, zb) in zip(line, line[1:]):
                p = [at(side, a, za + low), at(side, b, zb + low), at(side, b, zb + high), at(side, a, za + high)]
                stone.face([q - along for q in p])
                stone.face([q + along for q in p[::-1]])
                stone.face([p[3] - along, p[2] - along, p[2] + along, p[3] + along])
        stone.hue = STEPS


def build():
    stone = Stone()
    c = CORNERS
    south, end, under = Wall("ABCDEF"[::-1]), Wall("BKLC"[::-1]), Wall("CLMD"[::-1])
    east, north, prow = Wall("KTUPQXML"[::-1]), Wall("UngjYP"[::-1]), Wall("PYXQ"[::-1])
    west, belly = Wall("NAFGW"[::-1]), Wall("GFEJ"[::-1])
    hole = lambda wall, *pts: [wall.on(p) for p in pts]
    # All start at the lower left, seen from outside.
    window = hole(south, (0.8, -32.4, 21.9), (10.6, -33.1, 21.8), (10.75, -33.2, 26.8), (0.75, -32.5, 27.8))
    door = hole(south, (-10.3, -31.2, 4.0), (-5.0, -31.6, 4.0), (-5.0, -31.6, 6.3), (-13.8, -31.0, 6.3))
    foyer = hole(south, (-2.4, -31.7, 0.06), (4.2, -32.1, 0.06), (4.2, -32.1, 2.35), (-2.4, -31.7, 2.35))
    concrete(stone, south, [window, door, foyer])
    glazing(stone, south, window, 0.35, 5, 2)
    glazing(stone, south, door, 0.3, 3, 1)
    glazing(stone, south, foyer, 0.4, 7, 1)
    hall = hole(end, (16.9, -33.0, 11.9), (30.1, -16.7, 11.9), (30.6, -16.9, 26.2), (17.3, -33.3, 26.0))
    concrete(stone, end, [hall])
    glazing(stone, end, hall, 0.5, 26, 3, ribbed=True)
    cafe = hole(under, (9.4, -27.7, 0.06), (25.9, -7.4, 0.06), (29.4, -10.3, 5.8), (13.3, -30.3, 5.9))
    vent = hole(under, (28.3, -13.4, 7.2), (30.4, -10.9, 7.2), (32.3, -12.5, 10.5), (30.4, -14.9, 10.5))
    concrete(stone, under, [cafe, vent])
    glazing(stone, under, cafe, 0.7, 10, 2, slanted=True)
    stone.hue = "#8f8c84"
    stone.face([p - under.out * 0.02 for p in vent])
    # The glass at the north corner ends in a slant at the bottom.
    inset = lambda a, b, d: a + (b - a).normalized() * d
    corner = [inset(c["Q"], c["T"], 1.2), inset(c["P"], c["U"], 0.7), inset(c["U"], c["P"], 0.5), inset(c["T"], c["Q"], 0.5)]
    corner = hole(east, *[p + (c["T"] - c["U"]).normalized() * (0.5 if i in (1, 2) else 0) for i, p in enumerate(corner)])
    concrete(stone, east, [corner])
    glazing(stone, east, corner, 0.25, 7, 4)
    room = hole(north, (1.7, 23.7, 14.3), (-7.8, 26.2, 14.3), (-7.8, 26.5, 21.1), (1.7, 24.1, 21.1))
    grille = hole(north, (-13.4, 27.4, 12.0), (-19.2, 28.9, 12.0), (-19.2, 28.9, 13.5), (-13.4, 27.5, 13.5))
    stage = hole(north, (-3.7, 24.2, 0.06), (-14.2, 26.8, 0.06), (-14.2, 27.0, 2.0), (-3.7, 24.3, 2.0))
    peep = hole(north, (5.4, 22.1, 4.2), (4.0, 22.5, 4.2), (4.0, 22.6, 6.4), (7.0, 21.9, 6.4))
    concrete(stone, north, [room, grille, stage, peep])
    glazing(stone, north, room, 0.4, 3, 2)
    glazing(stone, north, peep, 0.3, 1, 1)
    stone.hue = "#8f8c84"
    for h in (grille, stage):
        stone.face([p - north.out * 0.02 for p in h])
    way = hole(prow, (15.4, 10.6, 0.06), (4.6, 20.2, 0.06), (6.8, 19.7, 1.9), (15.6, 11.8, 1.9))
    concrete(stone, prow, [way])
    glazing(stone, prow, way, 0.8, 5, 1)
    # A frame of concrete all around the glass of the west end, and below it a sliver of wall.
    lounge = [c["W"].lerp(c["F"], 0.05) + Vector((0, 0, 0.35)), c["F"].lerp(c["W"], 0.03) + Vector((0, 0, 0.35)), c["A"].lerp(c["N"], 0.03) - Vector((0, 0, 0.35)), c["N"].lerp(c["A"], 0.05) - Vector((0, 0, 0.35))]
    lounge = hole(west, *lounge)
    concrete(stone, west, [lounge])
    glazing(stone, west, lounge, 0.4, 16, 2, ribbed=True)
    bar = hole(belly, (-36.0, -6.8, 0.06), (-19.5, -20.0, 0.06), (-22.2, -24.2, 5.6), (-38.7, -11.2, 5.6))
    concrete(stone, belly, [bar])
    glazing(stone, belly, bar, 0.7, 9, 2, slanted=True)
    for ring in ("npqg", "gqrj", "pNGq", "qGJr"):
        concrete(stone, Wall(ring[::-1]))
    stone.hue = ROOF
    for ring in ("ABn", "BKn", "KTn", "TUn", "Anp", "ApN"):
        a, b, d = (c[k] for k in ring)
        up = (b - a).cross(d - a).z > 0
        stone.face([a, b, d] if up else [a, d, b], 1 + rng.uniform(-0.05, 0.05))
    stairs(stone, south)
    return stone.finish("casa")


VIEWS = {
    "c2": ((-13, -72, 1.6), (-10, -30, 17), 68, (960, 640)), "c4": ((15, -75, 1.7), (0, -30, 14), 65, (960, 640)),
    "c16": ((16, -86, 1.7), (3, -30, 12), 71, (960, 560)), "d8": ((77, -28, 1.7), (22, -8, 14), 70, (960, 642)),
    "c19": ((22, 87, 2.5), (0, 24, 12), 54, (960, 640)), "d13": ((-7, -83, 1.7), (-60, -20, 16), 75, (960, 640)),
    "air": ((95, -110, 90), (-5, 0, 10), 36, (1100, 800)), "airback": ((-110, 100, 90), (-5, 0, 10), 36, (1100, 800)),
}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    casa = build()
    white = Vector((1, 1, 1))
    paint([(casa, lambda p, n, sky: white * (0.62 + 0.38 * sky))])
    export([casa], os.path.join(ROOT, "public", "models", "casa-da-musica.glb"))
    if "--preview" in args:
        i = args.index("--preview")
        preview(args[i + 1], VIEWS, args[i + 2:])


main()
