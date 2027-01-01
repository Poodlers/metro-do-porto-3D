"""The ground as models/hill.py bakes it, and trees that stand on it."""
import json
import math
import os

import bpy
from mathutils import Vector

from sculpt import rng

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def use(name):
    """Stands everything on the hills of that file from now on."""
    global HILL
    with open(os.path.join(ROOT, "src", "client", name), encoding="utf8") as f:
        HILL = json.load(f)


use("hill.json")
LEAF, LEAF2, BARK = "#7d9a5c", "#94ab69", "#8a7660"


def ground(x, y):
    w, h = HILL["size"]
    a, b = (x - HILL["from"][0]) / HILL["step"], (y - HILL["from"][1]) / HILL["step"]
    i, j = max(0, min(w - 2, int(a))), max(0, min(h - 2, int(b)))
    a, b = a - i, b - j
    g = lambda i, j: HILL["high"][j * w + i] / 10
    return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b


def tree(s, x, y, size, palm=False, floor=0.0, ground=ground):
    z = max(floor, ground(x, y)) - 0.3
    s.hue = BARK
    high = size * (1.9 if palm else 0.75)
    ring = lambda r, h: [(x + r * math.cos(w), y + r * math.sin(w), z + h) for w in (math.pi / 2.5 * i for i in range(5))]
    s.loft([ring(0.28, 0), ring(0.2, high)], 1, lid=False)
    if palm:
        s.hue = LEAF
        for i in range(9):
            w = 2 * math.pi * i / 9 + rng.uniform(-0.2, 0.2)
            c, d = Vector((math.cos(w), math.sin(w), 0)), Vector((-math.sin(w), math.cos(w), 0))
            o = Vector((x, y, z + high))
            m, e = o + c * size * 0.45 + Vector((0, 0, 0.7)), o + c * size * 0.85 - Vector((0, 0, 0.9))
            for f in ([o, m - d * 0.5, e, m + d * 0.5], [o, m + d * 0.5, e, m - d * 0.5]):
                s.face(f, 1 + rng.uniform(-0.1, 0.1))
        return
    s.hue = rng.choice((LEAF, LEAF2))
    turn = rng.uniform(0, 1)
    rings = []
    for k in range(5):
        t = math.pi * (k + 0.35) / 4.7
        r = size * 0.52 * math.sin(t)
        rings.append([(x + r * rng.uniform(0.86, 1.14) * math.cos(w + turn), y + r * rng.uniform(0.86, 1.14) * math.sin(w + turn), z + high + size * 0.42 * (1 - math.cos(t))) for w in (2 * math.pi * i / 8 for i in range(8))])
    s.loft(rings, 1, tones=0.06)
    s.face(rings[0][::-1], 0.8)


def plain(place=lambda x, y: (x, y)):
    """The ground itself, only for the pictures. `place` turns metres east and north into those of the model."""
    w, h = HILL["size"]
    mesh = bpy.data.meshes.new("hill")
    mesh.from_pydata([(*place(HILL["from"][0] + HILL["step"] * i, HILL["from"][1] + HILL["step"] * j), HILL["high"][j * w + i] / 10) for j in range(h) for i in range(w)], [],
                     [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i) for j in range(h - 1) for i in range(w - 1)])
    color = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
    color.data.foreach_set("color", [0.5, 0.55, 0.42, 1] * len(mesh.loops))
    bpy.context.scene.collection.objects.link(bpy.data.objects.new("hill", mesh))
