"""The Ponte Luís I, from photographs on Wikimedia Commons and its outline in OpenStreetMap.

blender --background --factory-startup --python models/ponte_luis.py [-- --preview DIR [views]]

The upper deck meets a hill at either end (models/hill.py). src/client/bridge.json says where, for the trains too.
"""
import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

from sculpt import Stone, export, paint, preview, rng

with open(os.path.join(ROOT, "src", "client", "bridge.json"), encoding="utf8") as f:
    SHAPE = json.load(f)
HIGH, ENDS = SHAPE["high"], SHAPE["ends"]

IRON, DARK, ROAD, PAVING, RAIL, STONE, YELLOW = "#8496a5", "#6c7e8d", "#5d636b", "#c5c3bd", "#c9cdd1", "#cdbd9f", "#f0c419"
# Half the width of the upper deck and of the lower one, and how deep the upper one's girders are.
WIDE, LOW, DEEP = 4.6, 4.4, 5.0
# Where the arch stands, half its width up there and down here, and where the stone towers are.
FOOT, CROWN, BASE, TOWER = 84.0, 3.4, 7.6, 91.0


def height(x):
    return HIGH


def middle(x):
    """Where the two tracks have their middle: they bend a little in Porto."""
    known = SHAPE["middle"]
    for (a, p), (b, q) in zip(known, known[1:]):
        if x <= b:
            return p + (q - p) * max(0, (x - a) / (b - a))
    return known[-1][1]


def beam(s, a, b, wide, thick=None, tone=1.0):
    """A bar of iron without ends."""
    a, b = Vector(a), Vector(b)
    along = (b - a).normalized()
    side = along.cross(Vector((0, 0, 1)))
    side = Vector((0, 1, 0)) if side.length < 0.05 else side.normalized()
    up = side.cross(along)
    u, v = side * wide / 2, up * (thick or wide) / 2
    ring = [-u - v, u - v, u + v, -u + v]
    for i in range(4):
        p, q = ring[i], ring[(i + 1) % 4]
        s.face([a + p, a + q, b + q, b + p], tone)


def ribbon(s, xs, left, right, up, tone=1.0, under=False):
    """A strip along the deck, `left` and `right` of the middle."""
    for a, b in zip(xs, xs[1:]):
        p = [(a, middle(a) + right, height(a) + up), (b, middle(b) + right, height(b) + up), (b, middle(b) + left, height(b) + up), (a, middle(a) + left, height(a) + up)]
        s.face(p[::-1] if under else p, tone)


def steps(a, b, long):
    n = max(1, round((b - a) / long))
    return [a + (b - a) * i / n for i in range(n + 1)]


def upper(s):
    xs = steps(ENDS[0], ENDS[1], 4.075)
    s.hue = PAVING
    ribbon(s, xs, WIDE, -WIDE, 0)
    s.hue = ROAD
    for y in (-1.75, 1.75):
        ribbon(s, xs, y + 1.6, y - 1.6, 0.05)
    s.hue = RAIL
    for y in (-1.75, 1.75):
        for r in (-0.72, 0.72):
            ribbon(s, xs, y + r + 0.07, y + r - 0.07, 0.10)
    # Where the girders have room under the deck. Beyond, it lies on stone.
    iron = [x for x in xs if height(x) > DEEP + 4]
    s.hue = DARK
    ribbon(s, iron, WIDE, -WIDE, -0.5, under=True)
    s.hue = IRON
    for side in (-1, 1):
        edge = lambda x, up, out=WIDE: (x, middle(x) + side * out, height(x) + up)
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            # The edge of the deck, and a railing.
            beam(s, edge(a, -0.25), edge(b, -0.25), 0.3, 0.6)
            beam(s, edge(a, 1.15), edge(b, 1.15), 0.12)
            beam(s, edge(a, 0.6), edge(b, 0.6), 0.06)
            beam(s, edge(a, 0), edge(a, 1.15), 0.10)
            if a not in iron or b not in iron:
                continue
            own = 3.4
            beam(s, edge(a, -0.6, own), edge(b, -0.6, own), 0.45)
            beam(s, edge(a, -DEEP, own), edge(b, -DEEP, own), 0.5)
            beam(s, edge(a, -0.6, own), edge(a, -DEEP, own), 0.28)
            beam(s, edge(a, -0.6, own), edge(b, -DEEP, own), 0.26)
            beam(s, edge(a, -DEEP, own), edge(b, -0.6, own), 0.26)
            # Brackets that carry the pavement, and bars across below.
            beam(s, edge(a, -0.5, WIDE), edge(a, -1.9, own), 0.2)
            if side > 0:
                beam(s, edge(a, -DEEP, own), edge(a, -DEEP, -own), 0.24)
                beam(s, edge(a, -DEEP, own), edge(b, -DEEP, -own), 0.2)
    # Masts for the overhead wire, one on either side with a beam between.
    s.hue = DARK
    for x in steps(ENDS[0] + 30, ENDS[1] - 12, 32):
        for side in (-1, 1):
            beam(s, (x, middle(x) + side * 4.3, height(x)), (x, middle(x) + side * 4.3, height(x) + 6.6), 0.2)
        beam(s, (x, middle(x) - 4.3, height(x) + 6.5), (x, middle(x) + 4.3, height(x) + 6.5), 0.16)
    # Stone below the ends.
    s.hue = STONE
    for low, step in ((ENDS[0], 1), (ENDS[1], -1)):
        inner = low + 18 * step
        ground = steps(min(low, inner), max(low, inner), 4.075)
        for a, b in zip(ground, ground[1:]):
            for side in (-1, 1):
                rows = max(1, round(min(height(a), height(b)) / 2.2))
                for r in range(rows):
                    q = [(x, middle(x) + side * 4.3, max(0, height(x) - 0.5) * k / rows) for x, k in ((a, r), (b, r), (b, r + 1), (a, r + 1))]
                    s.face(q if side < 0 else q[::-1], 1 + rng.uniform(-0.07, 0.07))
        w = [(inner, middle(inner) + y, z) for y, z in ((-4.3, 0), (4.3, 0), (4.3, height(inner) - 0.5), (-4.3, height(inner) - 0.5))]
        s.face(w if step > 0 else w[::-1], 0.95)


def arch(s):
    s.hue = IRON
    n = 28
    top = HIGH - DEEP - 0.5
    # Two curves: deep at the feet, shallow at the crown.
    outer = lambda t: 17.0 + (top - 17.0) * (1 - abs(t) ** 2.15)
    inner = lambda t: 1.0 + (top - 7.5 - 1.0) * (1 - abs(t) ** 2.05)
    wide = lambda z: BASE + (CROWN - BASE) * min(1, z / top)
    at = lambda i, side, curve: (lambda t: Vector((FOOT * t, -0.7 + side * wide(curve(t)), curve(t))))(-1 + 2 * i / n)
    for side in (-1, 1):
        for i in range(n):
            o, o2, u, u2 = at(i, side, outer), at(i + 1, side, outer), at(i, side, inner), at(i + 1, side, inner)
            beam(s, o, o2, 0.9, 1.0, 1.04)
            beam(s, u, u2, 0.9, 1.0, 1.04)
            beam(s, o, u, 0.5)
            beam(s, o, u2, 0.42)
            beam(s, u, o2, 0.42)
        beam(s, at(n, side, outer), at(n, side, inner), 0.6)
    for i in range(n + 1):
        for curve in (outer, inner):
            a, b = at(i, -1, curve), at(i, 1, curve)
            beam(s, a, b, 0.4)
            if i < n:
                beam(s, a, at(i + 1, 1, curve), 0.3)
                beam(s, b, at(i + 1, -1, curve), 0.3)
    return outer, inner


def pier(s, x, low, high, along, foot, head, floors):
    """Four leaning legs with crosses between them. `foot` and `head` are half as wide as it is across."""
    corner = lambda k, a, b: Vector((x + a * (along[0] + (along[1] - along[0]) * k), middle(x) + b * (foot + (head - foot) * k), low + (high - low) * k))
    s.hue = IRON
    for a in (-1, 1):
        for b in (-1, 1):
            beam(s, corner(0, a, b), corner(1, a, b), 0.6)
    for f in range(floors):
        k, l = f / floors, (f + 1) / floors
        for p, q in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            beam(s, corner(k, *p), corner(l, *q), 0.26)
            beam(s, corner(k, *q), corner(l, *p), 0.26)
            beam(s, corner(l, *p), corner(l, *q), 0.32)


def block(s, x, y, long, wide, high, low=0.0):
    """A tower of cut stone with a cornice."""
    s.hue = STONE
    courses = max(1, round((high - low) / 1.7))
    ring = lambda z, more: [(x + a * (long / 2 + more), y + b * (wide / 2 + more), z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    zs = [low + (high - low) * i / courses for i in range(courses + 1)]
    for a, b in zip(zs, zs[1:]):
        p, q = ring(a, 0), ring(b, 0)
        for i in range(4):
            j = (i + 1) % 4
            s.face([p[i], p[j], q[j], q[i]], 1 + rng.uniform(-0.07, 0.07))
    s.loft([ring(high, 0), ring(high, 0.5), ring(high + 0.8, 0.5)], 1, tones=0.03)


def cheeks(s, x):
    """Rounds the corners of the arch in a stone tower."""
    for y, turn in ((-5.3, 1), (3.9, -1)):
        curve = [(y + turn * 3.4 * (1 - math.cos(t)), 8.0 + 3.4 * math.sin(t)) for t in (math.pi / 2 * i / 5 for i in range(6))]
        for a, b in zip(curve, curve[1:]):
            s.face([(x - 3.75, *a), (x + 3.75, *a), (x + 3.75, *b), (x - 3.75, *b)][::turn], 0.8)
            for e in (-3.75, 3.75):
                f = [(x + e, *a), (x + e, *b), (x + e, y, 11.4)]
                s.face(f if (e < 0) == (turn < 0) else f[::-1])


def lower(s, inner):
    s.hue = ROAD
    xs = steps(-TOWER - 4, TOWER + 4, 6)
    for a, b in zip(xs, xs[1:]):
        for l, r, z, hue in ((3.1, -3.1, 0.06, ROAD), (LOW, 3.1, 0.16, PAVING), (-3.1, -LOW, 0.16, PAVING)):
            s.hue = hue
            s.face([(a, r - 0.4, z), (b, r - 0.4, z), (b, l - 0.4, z), (a, l - 0.4, z)])
    s.hue = IRON
    for side in (-1, 1):
        y = -0.4 + side * LOW
        for a, b in zip(xs, xs[1:]):
            # Nothing of the map hides what is below the ground, so its girders seem to hang over the water.
            beam(s, (a, y, 1.3), (b, y, 1.3), 0.18)
            beam(s, (a, y, -0.1), (b, y, -0.1), 0.4, 0.5)
            beam(s, (a, y, -2.6), (b, y, -2.6), 0.4)
            beam(s, (a, y, 1.3), (a, y, -2.6), 0.2)
            beam(s, (a, y, -0.1), (b, y, -2.6), 0.22)
            beam(s, (a, y, -2.6), (b, y, -0.1), 0.22)
    # It hangs from the arch.
    for x in (-50, -17, 17, 50):
        z = inner(x / FOOT)
        pier(s, x, -0.1, z + 0.5, (0.9, 0.9), LOW + 0.4, 4.4, max(2, round(z / 7)))


def build():
    s = Stone()
    s.hue = IRON
    outer, inner = arch(s)
    upper(s)
    lower(s, inner)
    # From the arch up to the deck.
    for x in (-50, 50):
        pier(s, x, outer(x / FOOT), HIGH - DEEP, (1.1, 0.9), 4.6, 3.4, 1)
    for side in (-1, 1):
        for y in (-7.6, 6.2):
            block(s, side * TOWER, y, 7.5, 4.6, 11.4)
        # They are the two legs of an arch over the road.
        block(s, side * TOWER, -0.7, 7.5, 18.4, 16.0, 11.4)
        cheeks(s, side * TOWER)
        x = side * TOWER
        pier(s, x, 16.8, height(x) - DEEP, (2.7, 1.5), 6.6, 3.4, 4)
    for x in (-128, -165, -202, 124, 157):
        block(s, x, middle(x), 7.5 if height(x) > 25 else 5, 13.5 if height(x) > 25 else 11, 3.2)
        pier(s, x, 4, height(x) - DEEP, (2.5, 1.5), 5.6, 3.4, max(1, round((height(x) - DEEP - 4) / 6)))
    body = s.finish("bridge")
    bands = []
    # The colour of the line: on each track up close, and over both from afar.
    for name, strips in (("line-near", ((-2.5, -1.0), (1.0, 2.5))), ("line-far", ((-3.7, 3.7),))):
        b = Stone()
        b.hue = YELLOW
        for l, r in strips:
            ribbon(b, steps(ENDS[0], ENDS[1], 4.075), r, l, 0.075 if name == "line-near" else 0.3)
        bands.append(b.finish(name))
    return body, bands


VIEWS = {
    "river": ((-150, -190, 6), (5, 0, 20), 70, (1100, 720)), "side": ((-20, -420, 30), (-20, 0, 16), 66, (1500, 460)),
    "air": ((230, -190, 130), (10, 0, 12), 60, (1200, 800)), "deck": ((-150, 12, 52), (40, 0, 36), 60, (1000, 700)),
    "porto": ((-330, -230, 60), (-280, 0, 10), 70, (1400, 600)),
}


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body, bands = build()
    white = Vector((1, 1, 1))
    paint([(body, lambda p, n, sky: white * (0.55 + 0.45 * sky))] + [(b, lambda p, n, sky: white) for b in bands])
    export([body, *bands], os.path.join(ROOT, "public", "models", "ponte-luis.glb"))
    if "--preview" in args:
        bands[1].hide_render = True
        i = args.index("--preview")
        preview(args[i + 1], VIEWS, args[i + 2:])


if __name__ == "__main__":
    main()
