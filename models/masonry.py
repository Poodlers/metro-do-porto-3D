"""Masonry that several models share: walls with windows, arches, urns, statues, railings and roofs."""
import math
import os
import sys

import bpy
from mathutils import Vector

from sculpt import Stone, export, paint, preview

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRANITE, PALE, LIME, TILE, DARK, PANE = "#aca08a", "#c2b7a2", "#f3efe6", "#bf6440", "#3a3a3c", "#59646c"
UP = Vector((0, 0, 1))


class Side:
    """A flat side of a building: `u` runs to the right as seen from outside, `z` up, and `d` out of the wall."""

    def __init__(self, stone, at, out):
        self.stone, self.at, self.out = stone, Vector((at[0], at[1], 0)), Vector((out[0], out[1], 0)).normalized()
        self.along = Vector((-self.out.y, self.out.x, 0))

    def __call__(self, u, z, d=0.0):
        return self.at + self.along * u + UP * z + self.out * d

    def slab(self, shape, low, high, hue, tone=1.0):
        """A shape, counter-clockwise from outside, standing out of the wall."""
        s = self.stone
        s.hue = hue
        s.face([self(u, z, high) for u, z in shape], tone)
        if high - low > 0.03:
            for (a, b), (c, d) in zip(shape, shape[1:] + shape[:1]):
                s.face([self(a, b, low), self(c, d, low), self(c, d, high), self(a, b, high)], tone * 0.95)

    def box(self, u, z, w, h, low, high, hue, tone=1.0):
        self.slab([(u - w / 2, z), (u + w / 2, z), (u + w / 2, z + h), (u - w / 2, z + h)], low, high, hue, tone)

    def frame(self, inner, outer, low, high, hue):
        """A raised band between two shapes of equally many corners."""
        s = self.stone
        s.hue = hue
        n = len(inner)
        for i in range(n):
            j = (i + 1) % n
            a, b, c, d = inner[i], inner[j], outer[j], outer[i]
            s.face([self(*d, high), self(*c, high), self(*b, high), self(*a, high)])
            s.face([self(*d, low), self(*c, low), self(*c, high), self(*d, high)])
            s.face([self(*b, low), self(*a, low), self(*a, high), self(*b, high)], 0.8)

    def opening(self, u, z, w, h, arched=True, edge=0.25, proud=0.16, hue=GRANITE, fill=DARK, bars=0, base=0.0):
        """A window or door in a frame of stone. `z` is its sill."""
        inner, outer = (arch(u, z - e * 0.8, w + 2 * e, h + 1.8 * e, arched) for e in (0, edge))
        self.slab(inner, base, base + 0.03, fill)
        self.frame(inner, outer, base, base + proud, hue)
        for k in range(1, bars):
            self.box(u - w / 2 + w * k / bars, z, 0.06, h * (0.86 if arched else 1), base, base + 0.07, LIME)
        for k in range(1, round(h / (w / max(bars, 1)) / 1.4) if bars else 0):
            self.box(u, z + h * k / round(h / (w / bars) / 1.4), w, 0.06, base, base + 0.07, LIME)

    def disc(self, u, z, r, low, high, hue, n=20, dome=0.0, tall=1.0):
        s = self.stone
        ring = [(u + r * math.cos(2 * math.pi * i / n), z + r * tall * math.sin(2 * math.pi * i / n)) for i in range(n)]
        if not dome:
            return self.slab(ring, low, high, hue)
        s.hue = hue
        half = [(u + (a - u) * 0.7, z + (b - z) * 0.7) for a, b in ring]
        for i in range(n):
            j = (i + 1) % n
            s.face([self(*ring[i], low), self(*ring[j], low), self(*ring[j], high), self(*ring[i], high)])
            s.face([self(*ring[i], high), self(*ring[j], high), self(*half[j], high + dome * 0.7), self(*half[i], high + dome * 0.7)])
        s.face([self(*p, high + dome * 0.7) for p in half])

    def crest(self, u, z, r, low, tall=1.25):
        """A coat of arms, with leaves around it."""
        for k in range(11):
            a = 2 * math.pi * (k + 0.5) / 11
            self.disc(u + r * 0.84 * math.cos(a), z + r * tall * 0.88 * math.sin(a), r * (0.34 if k % 3 else 0.42), low, low + 0.2, GRANITE, 7, 0.14)
        self.disc(u, z, r * 0.82, low, low + 0.3, PALE, 16, 0.22, tall)

    def bow(self, u, z, r, thick, low, high, hue, start=0.0, end=math.pi, flat=1.0, n=12):
        """An arched moulding."""
        turn = [start + (end - start) * k / n for k in range(n + 1)]
        ring = lambda q: [(u + q * math.cos(a), z + q * flat * math.sin(a)) for a in turn]
        a, b = ring(r), ring(r + thick)
        for k in range(n):
            self.slab([a[k], b[k], b[k + 1], a[k + 1]], low, high, hue)


def arch(u, z, w, h, arched=True):
    if not arched:
        return [(u - w / 2, z), (u + w / 2, z), (u + w / 2, z + h), (u - w / 2, z + h)]
    r = w / 2
    return [(u - r, z), (u + r, z)] + [(u + r * math.cos(math.pi * k / 8), z + h - r + r * math.sin(math.pi * k / 8)) for k in range(9)]


def urn(s, at, z, high, wide=1.0, hue=GRANITE):
    s.hue = hue
    r = high * 0.19 * wide
    s.round([(r * a, z + high * b) for a, b in ((1.05, 0), (1.05, 0.1), (0.55, 0.13), (0.45, 0.22), (1.0, 0.36), (1.1, 0.46), (0.7, 0.58), (0.4, 0.66), (0.62, 0.74), (0.5, 0.88), (0.05, 1))], 9, at, 3)


def figure(side, u, z, high, d):
    """A saint, standing out of a niche."""
    at = side(u, 0, d)
    side.stone.hue = PALE
    side.stone.round([(high * a, z + high * b) for a, b in ((0.17, 0), (0.2, 0.05), (0.17, 0.35), (0.19, 0.6), (0.17, 0.74), (0.07, 0.8), (0.085, 0.86), (0.08, 0.95), (0.02, 1))], 9, at, 3)


def balusters(s, ring, z, high, every, hue=GRANITE, posts=0.0):
    """A railing of stone along a ring of places."""
    for a, b in zip(ring, ring[1:] + ring[:1]):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        long = (b - a).length
        if long < 0.05:
            continue
        way = (b - a) / long
        turn = math.atan2(way.y, way.x)
        s.hue = hue
        mid = (a + b) / 2
        s.box((mid.x, mid.y, z + high - 0.24), (long + 0.1, 0.42, 0.24), turn)
        s.box((mid.x, mid.y, z), (long + 0.1, 0.42, 0.2), turn)
        n = max(1, round(long / every))
        for k in range(n):
            p = a + way * long * (k + 0.5) / n
            s.box((p.x, p.y, z + 0.2), (every * 0.5, 0.22, high - 0.44), turn, 0.92)
        if posts:
            s.box((a.x, a.y, z), (posts, posts, high + 0.05), turn)


def around(ring):
    """The sides of a ring that runs counter-clockwise, each from the middle of its foot: place, way out and length."""
    out = []
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        long = math.hypot(bx - ax, by - ay)
        out.append((((ax + bx) / 2, (ay + by) / 2), ((by - ay) / long, (ax - bx) / long), long))
    return out


def sides(s, ring):
    return [(Side(s, at, out), long) for at, out, long in around(ring)]


def wider(ring, by):
    """A ring whose sides all lie that much farther out."""
    out = []
    n = len(ring)
    for i in range(n):
        (px, py), (x, y), (qx, qy) = ring[i - 1], ring[i], ring[(i + 1) % n]
        a, b = math.hypot(x - px, y - py), math.hypot(qx - x, qy - y)
        ax, ay, bx, by_ = (y - py) / a, (px - x) / a, (qy - y) / b, (x - qx) / b
        k = by / max(0.3, 1 + ax * bx + ay * by_)
        out.append((x + (ax + bx) * k, y + (ay + by_) * k))
    return out


def prism(s, ring, low, high, hue, tone=1.0, lid=True):
    """Straight walls along a ring."""
    s.hue = hue
    for a, b in zip(ring, ring[1:] + ring[:1]):
        s.face([(*a, low), (*b, low), (*b, high), (*a, high)], tone)
    if lid:
        s.face([(*p, high) for p in ring], tone)


def band(s, ring, z, high, out, hue, tone=1.0):
    """A cornice or plinth around a ring."""
    edge = wider(ring, out)
    prism(s, edge, z, z + high, hue, tone)


def hipped(s, a, b, c, d, z, high, hue, over=0.5, gables=(False, False)):
    """A roof over four corners, counter-clockwise, with its ridge from the middle of side d-a to that of b-c."""
    a, b, c, d = (Vector((*p, z)) for p in wider([a, b, c, d], over))
    p, q = (a + d) / 2, (b + c) / 2
    along = (q - p).normalized()
    half = (d - a).length / 2
    half = min(half, (q - p).length / 2 - 0.05)
    p, q = p + along * (0 if gables[0] else half) + UP * high, q - along * (0 if gables[1] else half) + UP * high
    s.hue = hue
    for f, tone in (([a, b, q, p], 1), ([c, d, p, q], 0.95), ([d, a, p], 1.02), ([b, c, q], 0.97)):
        s.face(f, tone)
    return p, q


def rod(s, a, b, r, hue, n=6, tone=1.0, tip=None):
    """A round bar from a to b."""
    a, b = Vector(a), Vector(b)
    way = (b - a).normalized()
    u = way.cross(UP if abs(way.z) < 0.9 else Vector((1, 0, 0))).normalized()
    v = way.cross(u)
    s.hue = hue
    ring = lambda m, q: [m + (u * math.cos(2 * math.pi * k / n) + v * math.sin(2 * math.pi * k / n)) * q for k in range(n)]
    p, q = ring(a, r), ring(b, r if tip is None else tip)
    for k in range(n):
        s.face([p[k], q[k], q[(k + 1) % n], p[(k + 1) % n]], tone)
    s.face(q, tone)


def tube(s, line, r, hue, n=6, closed=False):
    """A round bar along a line of places."""
    for a, b in zip(line, line[1:] + (line[:1] if closed else [])):
        rod(s, a, b, r, hue, n)


def lay(s, ring, z, hue, tone=1.0):
    s.hue = hue
    s.face([(*p, z) for p in ring], tone)


def letters(s, text, high, place, hue, deep=0.0, bold=0.0):
    """Writes, with capitals so high. `place` takes metres to the right of the middle and up, and out if the letters are
    `deep`, and returns where that is."""
    curve = bpy.data.curves.new("text", "FONT")
    curve.body, curve.align_x, curve.size, curve.resolution_u = text, "CENTER", high / 0.69, 5 if deep else 2
    curve.extrude, curve.offset = deep / 2, bold
    o = bpy.data.objects.new("text", curve)
    mesh = o.to_mesh()
    s.hue = hue
    for p in mesh.polygons:
        s.face([place(*(mesh.vertices[i].co if deep else mesh.vertices[i].co.xy)) for i in p.vertices])
    o.to_mesh_clear()
    bpy.data.objects.remove(o)


def model(file, builders, views, soft=0.4, shade=None):
    """Builds, paints and writes a model. Called with `-- --preview DIR [view ...]` it also takes pictures."""
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = []
    for name, build in builders.items():
        s = Stone()
        build(s)
        parts.append(s.finish(name))
    look = shade or (lambda p, n, sky: Vector((1, 1, 1)) * (1 - soft + soft * sky))
    paint([(o, look) for o in parts])
    export(parts, os.path.join(ROOT, "public", "models", file + ".glb"))
    if "--preview" in args:
        i = args.index("--preview")
        preview(args[i + 1], views, args[i + 2:])
