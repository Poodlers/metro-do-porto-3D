"""Where the Ponte Luís I lands in Porto: the cliff of the Guindais, the Fernandine wall that climbs it, the funicular beside
that, and the mouth of line D's tunnel below the Sé.

blender --background --factory-startup --python models/guindais.py [-- --preview DIR [views]]

From photographs on Wikimedia Commons and outlines in OpenStreetMap. Run models/hill.py first: everything stands on that ground.
In metres from the middle of the bridge: along it towards Gaia (+X), to the left of that (+Y), and up from its lower deck."""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

import terrain
from sculpt import Stone, export, paint, preview, rng

with open(os.path.join(ROOT, "src", "client", "bridge.json"), encoding="utf8") as f:
    SHAPE = json.load(f)
TURN = math.radians(SHAPE["turned"])
HIGH, LANDS = SHAPE["high"], SHAPE["ends"][0]
WALL, OLD, MORTAR, ROCK, ROCK2, CONCRETE, STEEL, CAR, GLASS, PORTAL, GRASS, DARK = "#a99f8b", "#978d7a", "#c1b8a4", "#a39a8a", "#8d8576", "#cfccc4", "#6d757c", "#eef1f2", "#4d6270", "#cbbfa6", "#8fae6c", "#34373b"
# Way 459911510, from its lowest tower up, and the middles of its towers (ways 1567139551 to 3).
FERNANDINE = [(-158, 20), (-161, 24), (-186, 52), (-204, 70), (-214, 80), (-224, 90), (-234, 98), (-248, 110), (-259, 116), (-279, 128), (-304, 143)]
TOWERS = [((-154.5, 18.5), 0.4), ((-248.8, 113.5), 0.58), ((-305.8, 144.3), 0.5)]
FUNICULAR = [(-117, 20), (-121, 22), (-137, 34), (-169, 59), (-197, 81), (-213, 93), (-237, 113)]
# What OpenStreetMap has as cliffs.
CLIFFS = [
    [(-151, 129), (-155, 145), (-152, 149), (-156, 159)], [(-135, 6), (-132, 9), (-131, 14), (-132, 19), (-136, 23), (-154, 43)],
    [(-138, -8), (-129, 8), (-128, 15), (-129, 20)], [(-135, -10), (-126, 6), (-124, 14)], [(-139, 6), (-136, 10), (-135, 15), (-138, 22), (-149, 30)],
    [(-139, -23), (-134, -18), (-129, -8), (-122, 7)], [(-185, 13), (-171, 12), (-157, 8), (-149, 8), (-145, 13)], [(-183, 10), (-158, 7), (-143, 7)],
    [(-163, -37), (-156, -31), (-152, -27)], [(-187, -71), (-180, -58), (-170, -47), (-159, -38), (-145, -28)], [(-198, -70), (-194, -65), (-189, -56), (-183, -48), (-178, -42)],
    [(-213, -90), (-218, -74), (-224, -59), (-234, -43)],
]


def middle(x):
    known = SHAPE["middle"]
    for (a, p), (b, q) in zip(known, known[1:]):
        if x <= b:
            return p + (q - p) * max(0, (x - a) / (b - a))
    return known[-1][1]


def ground(x, y):
    return terrain.ground(x * math.cos(TURN) - y * math.sin(TURN), x * math.sin(TURN) + y * math.cos(TURN))


def walk(line, step):
    """Points along a line, about `step` apart, with the direction there."""
    out = []
    for a, b in zip(line, line[1:]):
        a, b = Vector(a), Vector(b)
        n = max(1, round((b - a).length / step))
        out += [(a + (b - a) * i / n, (b - a).normalized()) for i in range(n)]
    return out + [(Vector(line[-1]), out[-1][1])]


def block(s, at, along, long, wide, low, high, hue, tone=1.0, lean=1.0):
    d = Vector(along)
    n = Vector((-d.y, d.x))
    ring = lambda k, z: [(*(Vector(at) + d * a * k * long / 2 + n * b * k * wide / 2), z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    p, q = ring(1, low), ring(lean, high)
    s.hue = hue
    for i in range(4):
        j = (i + 1) % 4
        s.face([p[i], p[j], q[j], q[i]], tone)
    s.face(q, tone)


def merlon(s, at, along, z, thick):
    """Its battlements have points, unlike most."""
    block(s, at, along, 1.0, thick, z, z + 1.0, WALL, 1.04)
    block(s, at, along, 1.0, thick, z + 1.0, z + 1.8, WALL, 1.08, lean=0.06)


def courses(s, p, q, low, high, out, hue):
    """A stretch of wall face from `p` to `q`, seen with `p` on the left, in courses of uneven stone."""
    rows = max(2, round((high - low) / 1.5))
    s.hue = hue
    for r in range(rows):
        a, b = low + (high - low) * r / rows, low + (high - low) * (r + 1) / rows
        s.face([(*(p + out), a), (*(q + out), a), (*(q + out), b), (*(p + out), b)], 1 + rng.uniform(-0.09, 0.07))


def fernandine(s):
    thick, tall = 2.4, 9.0
    spots = walk(FERNANDINE, 2.1)
    # It climbs in steps, each as high as the ground asks for.
    for (p, d), (q, _) in zip(spots, spots[1:]):
        n = Vector((-d.y, d.x)) * thick / 2
        ground_ = [ground(*(e + m)) for e in (p, q) for m in (n, -n)]
        low, high = min(ground_) - 1.5, sum(ground_) / 4 + tall
        courses(s, p, q, low, high, -n, WALL)
        courses(s, q, p, low, high, n, WALL)
        s.hue = OLD
        s.face([(*(p - n), high), (*(q - n), high), (*(q + n), high), (*(p + n), high)])
        for e, k in ((p, -1), (q, 1)):
            f = [(*(e - n), low), (*(e + n), low), (*(e + n), high), (*(e - n), high)]
            s.face(f[::-1] if k < 0 else f)
        # On the side that looks out over the river.
        merlon(s, (p + q) / 2 + n * 0.72, d, high, 0.6)
    for (at, turn) in TOWERS:
        d = Vector((math.cos(turn), math.sin(turn)))
        n = Vector((-d.y, d.x))
        at = Vector(at)
        half = 3.7
        corner = [at + d * a * half + n * b * half for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        low = min(ground(*c) for c in corner) - 2
        high = ground(*at) + 13
        for i in range(4):
            courses(s, corner[i], corner[(i + 1) % 4], low, high, Vector((0, 0)), WALL)
        s.hue = OLD
        s.face([(*c, high) for c in corner])
        for i in range(4):
            a, b = corner[i], corner[(i + 1) % 4]
            for k in range(5):
                merlon(s, (a + (b - a) * (k + 0.5) / 5) * 0.94 + at * 0.06, (b - a).normalized(), high, 0.6)


def funicular(s):
    """One track with a loop in the middle, steps beside it, and two cars."""
    spots = walk(FUNICULAR, 3)
    long = [0.0]
    for (p, _), (q, _) in zip(spots, spots[1:]):
        long.append(long[-1] + (q - p).length)
    top = ground(*FUNICULAR[-1]) + 0.4
    even = [0.6 + (top - 0.6) * min(1, m / long[-1]) for m in long]
    # Never under the ground, and smooth.
    z = [max(e, ground(*p) + 0.35) for e, (p, _) in zip(even, spots)]
    for _ in range(6):
        z = [z[0]] + [max((a + b + c) / 3, ground(*p) + 0.3) for a, b, c, (p, _) in zip(z, z[1:], z[2:], spots[1:])] + [z[-1]]
    side = lambda i, y, up=0.0: (*(spots[i][0] + Vector((-spots[i][1].y, spots[i][1].x)) * y), z[i] + up)
    for i in range(len(spots) - 1):
        j = i + 1
        for l, r, up, hue in ((1.7, -1.7, 0, CONCRETE), (0.62, 0.5, 0.16, DARK), (-0.5, -0.62, 0.16, DARK), (3.1, 1.9, 0.1, CONCRETE)):
            s.hue = hue
            s.face([side(i, r, up), side(j, r, up), side(j, l, up), side(i, l, up)], 1 + (0.08 * (i % 2) if l == 3.1 else 0))
        s.hue = CONCRETE
        low = min(ground(*spots[k][0]) for k in (i, j)) - 1.5
        for y, flip in ((-1.7, False), (3.1, True)):
            f = [(*side(i, y)[:2], min(low, z[i])), (*side(j, y)[:2], min(low, z[j])), side(j, y), side(i, y)]
            s.face(f[::-1] if flip else f, 0.86)
        # A railing, and masts for its lamps.
        a, b = Vector(side(i, 3.1, 1.0)), Vector(side(j, 3.1, 1.0))
        s.hue = STEEL
        for q in ([a, b, b + Vector((0, 0, 0.09)), a + Vector((0, 0, 0.09))],):
            s.face(q)
            s.face(q[::-1])
        block(s, side(i, 3.1)[:2], spots[i][1], 0.08, 0.08, z[i], z[i] + (5.5 if i % 5 == 2 else 1.05), STEEL)
    for i in (round(len(spots) * 0.3), round(len(spots) * 0.86)):
        p, d = spots[i]
        slope = (z[i + 1] - z[i - 1]) / (long[i + 1] - long[i - 1])
        # The cabin stays level on its slanting frame.
        reach = 2.6
        block(s, p, d, 2 * reach, 1.7, z[i] - reach * slope + 0.2, z[i] + reach * abs(slope) + 0.5, STEEL)
        base = z[i] + reach * abs(slope) + 0.5
        block(s, p, d, 2 * reach, 2.3, base, base + 0.9, CAR)
        block(s, p, d, 2 * reach - 0.1, 2.2, base + 0.9, base + 2.3, GLASS)
        block(s, p, d, 2 * reach, 2.3, base + 2.3, base + 2.6, CAR)


def rock(s, x, y, size):
    """An angular boulder, half in the ground."""
    z = ground(x, y)
    s.hue = rng.choice((ROCK, ROCK2, MORTAR))
    turn, flat = rng.uniform(0, 6), rng.uniform(0.7, 1.25)
    rings = []
    for up, r in ((-0.5, 1.0), (0.12, 0.95), (0.5, 0.62), (0.72, 0.2)):
        rings.append([(x + size * r * rng.uniform(0.8, 1.2) * math.cos(w + turn) * flat, y + size * r * rng.uniform(0.8, 1.2) * math.sin(w + turn), z + size * up * rng.uniform(0.85, 1.15)) for w in (2 * math.pi * i / 7 for i in range(7))])
    s.loft(rings, 1, tones=0.10)


def bush(s, x, y, size):
    z = ground(x, y)
    s.hue = rng.choice((terrain.LEAF, terrain.LEAF2, GRASS))
    rings = [[(x + size * r * rng.uniform(0.85, 1.15) * math.cos(w), y + size * r * rng.uniform(0.85, 1.15) * math.sin(w), z + size * up) for w in (2 * math.pi * i / 7 for i in range(7))] for up, r in ((-0.3, 0.8), (0.25, 1.0), (0.65, 0.65), (0.85, 0.2))]
    s.loft(rings, 1, tones=0.07)


def clear(x, y, by=0.0):
    """Is a place free of the tracks, the wall and the piers of the bridge?"""
    if x > LANDS - 80 and abs(y - middle(x)) < 7.5 + by:
        return False
    for line, wide in ((FERNANDINE, 2.2), (FUNICULAR, 3.6)):
        for a, b in zip(line, line[1:]):
            a, b, p = Vector(a), Vector(b), Vector((x, y))
            f = max(0, min(1, (p - a).dot(b - a) / (b - a).length_squared))
            if (p - a - (b - a) * f).length < wide + by:
                return False
    return True


def cliff(s):
    for line in CLIFFS:
        for p, _ in walk(line, 3.0):
            for _ in range(2):
                x, y, size = p.x + rng.uniform(-2.5, 2.5), p.y + rng.uniform(-2.5, 2.5), rng.uniform(1.6, 4.2)
                under = abs(y - middle(x)) < 9 and any(abs(x - q) < 6 for q in (-128, -165, -202))
                if ground(x, y) > 2.5 and not under and (clear(x, y, size * 0.6) or (abs(y) < 9 and x > LANDS + 25)):
                    rock(s, x, y, size)
                if rng.random() < 0.4 and ground(x + 3, y) > 3 and clear(x + 3, y + 1, 1.5):
                    bush(s, x + 3, y + 1, rng.uniform(1.0, 2.2))


def garden(s):
    """The green slope between the wall and the bridge. Where each tree stands is made up."""
    placed = []
    for _ in range(3000):
        if len(placed) == 34:
            break
        x = rng.uniform(-262, -150)
        y = rng.uniform(12, 105)
        # Below the wall, on the side of the bridge.
        wall = min(((q.x - x) ** 2 + (q.y - y) ** 2, q.y - y) for q, _ in walk(FERNANDINE, 4))[1]
        if wall > 3 and clear(x, y, 3.2) and all(math.hypot(x - a, y - b) > 7.5 for a, b in placed) and not (-215 < x < -170 and y < 20):
            placed.append((x, y))
            terrain.tree(s, x, y, rng.uniform(5, 8.5), palm=len(placed) % 7 == 0, ground=ground)


def tunnel(s):
    """Granite walls beside the tracks where they leave the bridge (way 332760420), and the mouth of the tunnel."""
    mouth, back = LANDS - 52, LANDS - 66
    xs = [LANDS + (mouth - LANDS) * i / 13 for i in range(14)]
    for side in (-1, 1):
        for a, b in zip(xs, xs[1:]):
            pa, pb = Vector((a, middle(a) + side * 5.0)), Vector((b, middle(b) + side * 5.0))
            # The higher, the nearer to the tunnel.
            up = 1.2 + 2.6 * (LANDS - a) / 52
            block(s, (pa + pb) / 2, (pb - pa).normalized(), (pb - pa).length + 0.02, 0.8, HIGH - 3, HIGH + up, PORTAL, 1 + rng.uniform(-0.05, 0.05))
            block(s, (pa + pb) / 2, (pb - pa).normalized(), (pb - pa).length + 0.02, 1.0, HIGH + up, HIGH + up + 0.25, MORTAR)
    m = middle(mouth)
    # An arch wide enough for two trains.
    wide, spring, top = 4.35, 3.6, 7.4
    curve = [(wide * math.cos(t), spring + 2.5 * math.sin(t)) for t in (math.pi * i / 10 for i in range(11))]
    for x, flip in ((mouth, False), (back, True)):
        y0 = middle(x)
        faces = [[(-6.6, -3), (-wide, -3), (-wide, spring), (-6.6, spring)], [(wide, -3), (6.6, -3), (6.6, spring), (wide, spring)]]
        for (a, z), (b, y) in zip(curve, curve[1:]):
            faces.append([(b, y), (a, z), (a, top), (b, top)])
        faces += [[(wide, spring), (6.6, spring), (6.6, top), (wide, top)], [(-6.6, spring), (-wide, spring), (-wide, top), (-6.6, top)]]
        s.hue = PORTAL
        for f in faces:
            q = [(x, y0 + y, HIGH + z) for y, z in f]
            s.face(q[::-1] if flip else q, 1 + rng.uniform(-0.04, 0.04))
    inner = [(wide, -0.5)] + curve + [(-wide, -0.5)]
    s.hue = DARK
    for (a, z), (b, y) in zip(inner, inner[1:]):
        s.face([(mouth, m + a, HIGH + z), (back, middle(back) + a, HIGH + z), (back, middle(back) + b, HIGH + y), (mouth, m + b, HIGH + y)], 1.2)
    for side in (-1, 1):
        s.hue = PORTAL
        f = [(mouth, m + side * 6.6, HIGH - 3), (back, middle(back) + side * 6.6, HIGH - 3), (back, middle(back) + side * 6.6, HIGH + top), (mouth, m + side * 6.6, HIGH + top)]
        s.face(f if side < 0 else f[::-1])
    block(s, (mouth + 0.1, m), (1, 0), 1.2, 14.0, HIGH + top, HIGH + top + 0.7, MORTAR)
    s.hue = GRASS
    s.face([(mouth, m - 6.6, HIGH + top), (mouth, m + 6.6, HIGH + top), (back, middle(back) + 6.6, HIGH + top), (back, middle(back) - 6.6, HIGH + top)][::-1])
    # Earth over the first part of it.
    end = back - 26
    s.face([(back, middle(back) - 6.6, HIGH + top), (back, middle(back) + 6.6, HIGH + top), (end, middle(end) + 6.6, ground(end, middle(end)) - 0.3), (end, middle(end) - 6.6, ground(end, middle(end)) - 0.3)][::-1])
    for side in (-1, 1):
        f = [(back, middle(back) + side * 6.6, HIGH + top), (end, middle(end) + side * 6.6, ground(end, middle(end)) - 0.3), (back, middle(back) + side * 6.6, HIGH - 3)]
        s.face(f if side > 0 else f[::-1])


def build():
    s = Stone()
    s.hue = WALL
    fernandine(s)
    funicular(s)
    cliff(s)
    garden(s)
    tunnel(s)
    return s.finish("guindais")


VIEWS = {
    "river": ((60, 150, 60), (-170, 40, 26), 50, (1200, 800)), "west": ((40, -170, 70), (-190, 0, 28), 50, (1200, 800)),
    "mouth": ((-212, -3, 50), (-286, 2, 46), 60, (1000, 700)), "wall": ((-130, 70, 40), (-200, 60, 34), 65, (1000, 700)),
}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    made = build()
    white = Vector((1, 1, 1))
    paint([(made, lambda p, n, sky: white * (0.62 + 0.38 * sky))])
    export([made], os.path.join(ROOT, "public", "models", "guindais.glb"))
    if "--preview" in args:
        terrain.plain(lambda x, y: (x * math.cos(TURN) + y * math.sin(TURN), y * math.cos(TURN) - x * math.sin(TURN)))
        bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, "public", "models", "ponte-luis.glb"))
        i = args.index("--preview")
        preview(args[i + 1], VIEWS, args[i + 2:])


main()
