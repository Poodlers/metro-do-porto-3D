"""The Monument to the Heroes of the Peninsular War, in the middle of the Rotunda da Boavista.

  blender --background --factory-startup --python models/monument.py -- [--preview DIR [view ...]]

Our own model, sculpted from photographs. The base is 16.5 m wide, as in OpenStreetMap; heights were measured from that
in photographs taken from known places. Metres, +Z up; +X is the front, where Victory stands, and +Y her left.
Colours are painted corner by corner, darker where the sky cannot reach.
"""
import functools
import gzip
import json
import math
import os
import random
import struct
import sys
import time

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GRANITE, BRONZE, PATINA = "#bfb8aa", "#48534f", "#86a297"
UP = Vector((0, 0, 1))
rng = random.Random(1809)


def linear(h):
    return Vector([(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))])


# ---------------------------------------------------------------- stone

class Stone:
    """Granite, a face at a time, each block in a slightly different tone."""

    def __init__(self):
        self.verts, self.faces, self.tones = [], [], []

    def face(self, pts, tone=1.0):
        i = len(self.verts)
        self.verts += [Vector(p) for p in pts]
        self.faces.append(tuple(range(i, i + len(pts))))
        self.tones.append(tone)

    def loft(self, outlines, blocks=4, tones=0.07, lid=True, dark=()):
        """Joins outlines of equally many points, bottom to top. Every `blocks` faces share a tone."""
        for k, (a, b) in enumerate(zip(outlines, outlines[1:])):
            n = len(a)
            shift = (k % 2) * (blocks // 2)
            shade = [1 + rng.uniform(-tones, tones) for _ in range(n // blocks + 2)]
            for i in range(n):
                j = (i + 1) % n
                self.face([a[i], a[j], b[j], b[i]], shade[(i + shift) % n // blocks] * (0.72 if k in dark else 1))
        if lid:
            self.face(outlines[-1])

    def square(self, profile, per=8, blocks=2, cut=0.0, **kw):
        """`profile` lists (half width, z). `cut` takes that much off the corners."""
        def ring(h, z):
            c = max(cut, 0.001)
            corners = [(h, -h + c), (h, h - c), (h - c, h), (-h + c, h), (-h, h - c), (-h, -h + c), (-h + c, -h), (h - c, -h)]
            out = []
            for i in range(8):
                p, q = corners[i], corners[(i + 1) % 8]
                steps = per if i % 2 == 0 else 1
                out += [(p[0] + (q[0] - p[0]) * t / steps, p[1] + (q[1] - p[1]) * t / steps, z) for t in range(steps)]
            return out
        self.loft([ring(h, z) for h, z in profile], blocks, **kw)

    def round(self, profile, n=40, at=(0, 0), blocks=5, **kw):
        """`profile` lists (radius, z) or (radius, z, x of the middle)."""
        rings = []
        for r, z, *mid in profile:
            x = mid[0] if mid else at[0]
            rings.append([(x + r * math.cos(2 * math.pi * i / n), at[1] + r * math.sin(2 * math.pi * i / n), z) for i in range(n)])
        self.loft(rings, blocks, **kw)

    def box(self, at, size, turn=0.0, tone=1.0):
        """A box turned about the vertical, open below; `at` is the middle of its foot."""
        c, s = math.cos(turn), math.sin(turn)
        w, d, h = size[0] / 2, size[1] / 2, size[2]
        ring = lambda z: [(at[0] + x * c - y * s, at[1] + x * s + y * c, at[2] + z) for x, y in ((-w, -d), (w, -d), (w, d), (-w, d))]
        a, b = ring(0), ring(h)
        self.face(b, tone)
        for i in range(4):
            j = (i + 1) % 4
            self.face([a[i], a[j], b[j], b[i]], tone)

    def finish(self, name):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        attr = mesh.attributes.new("tone", "FLOAT", "FACE")
        attr.data.foreach_set("value", self.tones)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        bm.to_mesh(mesh)
        bm.free()
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=math.radians(28))
        return link(name, mesh)


def link(name, mesh):
    o = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(o)
    return o


# ---------------------------------------------------------------- bronze

@functools.cache
def globe(n, rings):
    """A ball of radius 1 with its poles along z: points and faces."""
    pts = [Vector((0, 0, 1))]
    for k in range(1, rings):
        a = math.pi * k / rings
        pts += [Vector((math.sin(a) * math.cos(2 * math.pi * i / n), math.sin(a) * math.sin(2 * math.pi * i / n), math.cos(a))) for i in range(n)]
    pts.append(Vector((0, 0, -1)))
    at = lambda k, i: 1 + (k - 1) * n + i % n
    faces = [(0, at(1, i), at(1, i + 1)) for i in range(n)] + [(len(pts) - 1, at(rings - 1, i + 1), at(rings - 1, i)) for i in range(n)]
    faces += [(at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1)) for k in range(1, rings - 1) for i in range(n)]
    return pts, faces


class Clay:
    """Simple solids that `finish` fuses into one sculpted surface."""

    def __init__(self):
        self.verts, self.faces = [], []

    def add(self, pts, faces):
        i = len(self.verts)
        self.verts += pts
        self.faces += [tuple(i + k for k in f) for f in faces]

    def ball(self, at, size, turn=None, n=12):
        size = size if isinstance(size, (tuple, list)) else (size,) * 3
        m = Matrix.Translation(at) @ (turn or Matrix()).to_4x4() @ Matrix.Diagonal((*size, 1))
        pts, faces = globe(n, max(6, n * 2 // 3))
        self.add([m @ p for p in pts], faces)

    def limb(self, a, b, r0, r1=None, n=8, caps=True):
        a, b = Vector(a), Vector(b)
        r1 = r0 if r1 is None else r1
        d = b - a
        if d.length < 1e-5:
            return
        turn = d.to_track_quat("Z", "Y").to_matrix()
        around = [turn @ Vector((math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n), 0)) for i in range(n)]
        self.add([a + v * r0 for v in around] + [b + v * max(r1, 0.001) for v in around],
                 [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n))[::-1], tuple(range(n, 2 * n))])
        if caps:
            self.ball(a, r0, n=n)
            self.ball(b, r1, n=n)

    def chain(self, pts, radii, n=10):
        for (a, r), (b, s) in zip(zip(pts, radii), list(zip(pts, radii))[1:]):
            self.limb(a, b, r, s, n)

    def leaf(self, a, b, width, thick, face=UP):
        """A flat, rounded feather or strip from a to b, its flat side towards `face`."""
        a, b = Vector(a), Vector(b)
        x = (b - a).normalized()
        y = Vector(face).cross(x).normalized()
        turn = Matrix((x, y, x.cross(y))).transposed()
        pts, faces = globe(6, 6)
        made = []
        for p in pts:
            # The poles of the ball become the two ends, and its sides are made nearly straight.
            t = p.z
            wide = math.sqrt((1 - t ** 6) / (1 - t * t)) if abs(t) < 0.999 else 0
            made.append((a + b) / 2 + turn @ Vector((t * (b - a).length / 2, p.x * wide * width / 2, p.y * wide * thick / 2)))
        self.add(made, faces)

    def block(self, at, size, turn=None):
        m = Matrix.Translation(at) @ (turn or Matrix()).to_4x4() @ Matrix.Diagonal((*size, 1))
        self.add([m @ Vector((x, y, z)) for x in (-0.5, 0.5) for y in (-0.5, 0.5) for z in (-0.5, 0.5)],
                 [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])

    def wheel(self, at, r, width=0.2, spokes=10):
        """A gun wheel standing along x."""
        x, y, z = at
        n = 28
        rim = []
        for i in range(n):
            a = 2 * math.pi * i / n
            rim += [Vector((x + q * math.cos(a), y + w, z + q * math.sin(a))) for q, w in ((r, -width / 2), (r, width / 2), (r * 0.82, width / 2), (r * 0.82, -width / 2))]
        self.add(rim, [(4 * i + k, 4 * ((i + 1) % n) + k, 4 * ((i + 1) % n) + (k + 1) % 4, 4 * i + (k + 1) % 4) for i in range(n) for k in range(4)])
        for i in range(spokes):
            a = 2 * math.pi * i / spokes + 0.15
            self.limb((x, y, z), (x + r * 0.86 * math.cos(a), y, z + r * 0.86 * math.sin(a)), r * 0.075, r * 0.06, 6, False)
        self.limb((x, y - width * 1.1, z), (x, y + width * 1.1, z), r * 0.17, r * 0.17, 12)

    def finish(self, name, voxel=None, faces=None, rough=0.0, grain=2.0):
        """`voxel` fuses everything at that resolution, `faces` is how many triangles to keep."""
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.verts, [], self.faces)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(mesh)
        bm.free()
        o = link(name, mesh)
        if voxel:
            m = o.modifiers.new("fuse", "REMESH")
            m.mode, m.voxel_size = "VOXEL", voxel
            s = o.modifiers.new("soften", "SMOOTH")
            s.factor, s.iterations = 0.5, 2
            bake_modifiers(o)
        if rough:
            normals = [v.normal.copy() for v in o.data.vertices]
            for v, d in zip(o.data.vertices, normals):
                v.co += d * rough * noise.noise(v.co * grain, noise_basis="PERLIN_ORIGINAL")
        if faces and len(o.data.polygons) * 2 > faces:
            m = o.modifiers.new("fewer", "DECIMATE")
            m.ratio = faces / sum(len(p.vertices) - 2 for p in o.data.polygons)
            bake_modifiers(o)
        o.data.shade_smooth()
        if not voxel:
            o.data.set_sharp_from_angle(angle=math.radians(50))
        return o


def bake_modifiers(o):
    done = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.clear()
    o.data = done


def person(clay, at, heading=0.0, h=3.1, lean=(0, 0, 1), look=None, arms=None, legs=None, hat=None, coat=False, skirt=False, hair=True, bulk=1.22):
    """Adds somebody `h` tall. `at` is the pelvis and `heading` the way they face, in degrees from +X towards +Y.

    Everything else is in their own frame (forward, left, up): arms and legs each list two directions, for the upper
    and lower half, left limb first. Returns where the hands are.
    """
    turn = Matrix.Rotation(math.radians(heading), 3, "Z")
    at = Vector(at)
    to = lambda v: turn @ Vector(v).normalized()
    spine, left = to(lean), turn @ Vector((0, 1, 0))
    front = left.cross(spine).normalized()
    u = h * bulk
    neck = at + spine * 0.29 * h
    chest = at + spine * 0.20 * h
    basis = Matrix((front, left, spine)).transposed()
    clay.ball(at, (0.066 * u, 0.088 * u, 0.075 * u), basis)
    clay.limb(at, chest, 0.062 * u, 0.076 * u)
    clay.ball(chest, (0.070 * u, 0.103 * u, 0.095 * u), basis)
    clay.limb(chest, neck + spine * 0.02 * h, 0.05 * u, 0.032 * u)
    gaze = to(look) if look else (front + spine * 0.1).normalized()
    crown = (spine + UP * 0.6 - gaze * (spine + UP * 0.6).dot(gaze)).normalized()
    face = Matrix((gaze, crown.cross(gaze), crown)).transposed()
    head = neck + (spine * 0.6 + UP * 0.4).normalized() * 0.085 * h + gaze * 0.012 * h
    clay.ball(head, (0.056 * h, 0.048 * h, 0.064 * h), face)
    clay.ball(head + gaze * 0.052 * h - crown * 0.006 * h, (0.016 * h, 0.010 * h, 0.018 * h), face, 8)
    clay.ball(head + gaze * 0.030 * h - crown * 0.045 * h, (0.024 * h, 0.024 * h, 0.018 * h), face, 8)
    clay.ball(head + gaze * 0.040 * h + crown * 0.018 * h, (0.014 * h, 0.034 * h, 0.009 * h), face, 8)
    if hair and not hat:
        for _ in range(12):
            d = (Vector((rng.uniform(-1, 0.45), rng.uniform(-1, 1), rng.uniform(0.1, 1)))).normalized()
            clay.ball(head + face @ Vector((d.x * 0.045 * h, d.y * 0.040 * h, d.z * 0.058 * h)), 0.021 * h, n=8)
    if hat == "shako":
        clay.limb(head + crown * 0.025 * h, head + crown * 0.115 * h, 0.050 * h, 0.058 * h, 12, False)
        clay.ball(head + gaze * 0.045 * h + crown * 0.030 * h, (0.032 * h, 0.040 * h, 0.008 * h), face, 8)
        clay.limb(head + crown * 0.10 * h + gaze * 0.055 * h, head + crown * 0.17 * h + gaze * 0.055 * h, 0.013 * h, 0.017 * h, 8)
    if hat == "bicorne":
        clay.ball(head + crown * 0.055 * h, (0.040 * h, 0.092 * h, 0.030 * h), face)
        clay.ball(head + crown * 0.085 * h, (0.024 * h, 0.055 * h, 0.040 * h), face)
    if hat == "hood":
        clay.ball(head - gaze * 0.012 * h, (0.058 * h, 0.060 * h, 0.075 * h), face)
        clay.limb(head - gaze * 0.03 * h, chest - front * 0.03 * h, 0.055 * h, 0.095 * h)
    hands = []
    for side, (upper, lower) in zip((1, -1), arms or (((0.1, 0.2, -1), (0.4, 0, -1)), ((0.1, -0.2, -1), (0.4, 0, -1)))):
        shoulder = at + spine * 0.262 * h + left * side * 0.098 * u
        elbow = shoulder + to(upper) * 0.165 * h
        hand = elbow + to(lower) * 0.150 * h
        clay.chain([shoulder, elbow, hand], [0.040 * u, 0.031 * u, 0.022 * u])
        clay.ball(hand + to(lower) * 0.018 * h, 0.033 * h, n=8)
        hands.append(hand + to(lower) * 0.02 * h)
    for side, (upper, lower) in zip((1, -1), legs or (((0.05, 0.1, -1), (0, 0, -1)), ((0.05, -0.1, -1), (0, 0, -1)))):
        hip = at + left * side * 0.048 * u - spine * 0.02 * h
        knee = hip + to(upper) * 0.235 * h
        ankle = knee + to(lower) * 0.225 * h
        clay.chain([hip, knee, ankle], [0.058 * u, 0.042 * u, 0.027 * u])
        clay.ball(knee.lerp(ankle, 0.3) - front * 0.008 * h, 0.038 * u, n=8)
        toes = to(lower).cross(left * -1)
        toes = toes if toes.dot(front) > -0.2 else -toes
        clay.chain([ankle, ankle + toes * 0.075 * h - UP * 0.012 * h], [0.030 * h, 0.022 * h])
    if coat:
        clay.limb(at + spine * 0.10 * h, at - spine * 0.09 * h - front * 0.03 * h, 0.075 * u, 0.110 * u, 12, False)
        for s in (1, -1):
            clay.ball(at + spine * 0.255 * h + left * s * 0.088 * u, (0.042 * u, 0.042 * u, 0.030 * u), basis, 8)
    if skirt:
        foot = at - UP * 0.46 * h - front * 0.03 * h
        clay.limb(at + spine * 0.05 * h, foot, 0.070 * u, 0.17 * u, 14, False)
        for k in range(9):
            a = 2 * math.pi * k / 9
            rim = Vector((math.cos(a), math.sin(a), 0))
            clay.limb(at + rim * 0.055 * u, foot + rim * 0.165 * u, 0.018 * h, 0.028 * h, 6)
    return hands


def musket(name, a, b):
    """Too thin to be fused with whoever holds it."""
    clay = Clay()
    a, b = Vector(a), Vector(b)
    clay.limb(a, b, 0.05, 0.035, 8)
    clay.limb(a, a.lerp(b, 0.28), 0.11, 0.07, 8)
    return clay.finish(name)


def rocks(clay, spots, size, seed=0):
    r = random.Random(seed)
    for x, y, z in spots:
        clay.ball((x, y, z), [size * r.uniform(0.7, 1.3) for _ in range(3)], n=10)


FIGURE = dict(voxel=0.055, rough=0.05, grain=3.2)


def gun(name, side, wheel_x, muzzle, breech, trail):
    """A field gun pointing to the front, on the platform of one side."""
    y = side * 3.95
    z = PLATFORM + 1.22
    c = Clay()
    for dy in (-0.78, 0.78):
        c.wheel((wheel_x, y + dy, z), 1.2)
    c.limb((wheel_x, y - 0.8, z), (wheel_x, y + 0.8, z), 0.13, n=8)
    a, b = Vector((breech[0], y, breech[1])), Vector((muzzle[0], y, muzzle[1]))
    c.limb(a, b, 0.34, 0.24, 16, False)
    c.limb(a.lerp(b, 0.93), b, 0.24, 0.32, 16, False)
    for t in (0.0, 0.3, 0.55):
        c.limb(a.lerp(b, t), a.lerp(b, t + 0.03), 0.40 - 0.12 * t, n=16, caps=False)
    c.ball(a, 0.3)
    c.ball(a - (b - a).normalized() * 0.38, 0.13, n=8)
    # The trail: two long cheeks that meet the ground behind.
    end = Vector((trail, y, PLATFORM + 0.55))
    start = Vector((wheel_x + 0.5, y, z + 0.18))
    d = (end - start).normalized()
    turn = Matrix((d, Vector((0, 1, 0)), d.cross(Vector((0, 1, 0))))).transposed()
    for dy in (-0.3, 0.3):
        c.block((start + end) / 2 + Vector((0, dy, 0)), ((end - start).length, 0.16, 0.48), turn)
    c.block((start + end) / 2, ((end - start).length * 0.5, 0.6, 0.2), turn)
    return c.finish(name)


# ---------------------------------------------------------------- the parts of the monument

PLATFORM, APSE, DADO, PEDESTAL, ABACUS, PLINTH = 5.5, 3.35, 9.9, 13.4, 34.3, 35.6


def masonry():
    s = Stone()
    # The spreading foot, square with a round bay in front and behind.
    s.square([(8.25, -0.3), (8.25, 0.5), (8.05, 0.55), (7.45, 0.95), (6.85, 1.45), (6.45, 1.95), (6.3, 2.2), (6.2, 2.25), (6.15, 2.95), (6.0, 3.0), (5.55, 3.05), (5.5, 3.42), (5.2, 3.45)], per=10, cut=0.5)
    for e in (1, -1):
        bay = [(6.3, -0.3, 4.05), (6.3, 0.42, 4.05), (6.05, 0.5, 4.15), (5.3, 0.9, 4.4), (4.5, 1.4, 4.7), (3.85, 1.95, 4.95), (3.65, 2.25, 5.05), (3.7, 2.3, 5.05), (3.7, 2.55, 5.05), (3.3, 2.62, 5.1), (3.2, 2.95, 5.1), (3.25, APSE, 5.1)]
        s.round([(r, z, e * x) for r, z, x in bay], n=48, blocks=4)
    # Three rough rolls and a cornice.
    rolls = [(5.12, 3.45)]
    for k in range(3):
        z = 3.5 + k * 0.5
        rolls += [(5.12, z), (5.3, z + 0.06), (5.36, z + 0.22), (5.3, z + 0.38), (5.12, z + 0.44)]
    s.square(rolls + [(5.12, 5.0), (5.2, 5.05), (5.2, 5.12), (5.42, 5.22), (5.45, PLATFORM)], per=6, blocks=2, cut=0.45, dark=(0, 5, 10, 15))
    # Dado, cornice, and the block with the dates.
    s.square([(2.75, 5.4)] + [(2.75 - 0.06 * k / 7, PLATFORM + (DADO - PLATFORM) * k / 7) for k in range(1, 8)] + [(2.8, 9.95), (2.85, 10.1), (3.05, 10.3), (3.15, 10.38), (3.2, 10.42), (3.2, 10.85), (3.05, 10.98), (2.75, 11.12), (2.5, 11.4), (2.4, 11.75), (2.38, 11.8), (2.36, 12.35), (2.34, 12.9), (2.25, 12.92), (2.2, PEDESTAL)], per=8)
    for side, text in ((1, "MDCCCVIII"), (-1, "MDCCCIX")):
        letters(s, side, text)
    # The arms of the city, on the front bay: a shield in a wreath.
    for k in range(18):
        a = 2 * math.pi * k / 18
        s.box((8.55 - 0.42 * math.sin(a), 0.8 * math.cos(a), 1.25 + 0.62 * math.sin(a)), (0.35, 0.3, 0.26), 0, 0.92)
    s.box((8.35, 0, 0.85), (0.75, 0.85, 0.85), 0, 0.96)
    # The column. Its foot is a drum with four plaques, its shaft rises in even courses.
    s.round([(1.75, PEDESTAL), (1.75, 14.1), (1.52, 14.3), (1.5, 15.7), (1.62, 15.75), (1.6, 16.15), (1.46, 16.2)] + [(1.45 - 0.05 * k / 4, 16.2 + 3.5 * k / 4) for k in range(1, 5)] + [(1.43, 19.75), (1.43, 19.85), (1.26, 19.88), (1.25, 20.75), (1.36, 20.78)], dark=(12,))
    s.round([(1.36 - 0.26 * (k / 17) ** 1.25, 20.78 + 10.92 * k / 17) for k in range(18)] + [(0.99, 31.72), (0.99, 32.55), (1.12, 32.6), (1.16, 32.68), (1.12, 32.76), (1.09, 32.8), (1.09, 33.05), (1.2, 33.1), (1.22, 33.2), (1.38, 33.3), (1.52, 33.48), (1.55, 33.65), (1.48, 33.8), (1.4, 33.82)], dark=(18,))
    for r, z0, z1, n in ((1.29, 19.87, 20.78, 28), (1.03, 31.7, 32.58, 24)):
        for k in range(n):
            a = 2 * math.pi * k / n
            s.box((r * math.cos(a), r * math.sin(a), z0), (0.15, 2 * math.pi * r / n * 0.42, z1 - z0), a)
    s.square([(1.62, 33.8), (1.66, 33.82), (1.66, ABACUS)], per=3)
    s.square([(1.28, ABACUS), (1.28, 34.66), (1.12, 34.68), (1.12, PLINTH)], per=3)
    s.box((0, 0, 34.68), (2.38, 1.0, PLINTH - 34.68))
    s.box((0, 0, 34.68), (1.0, 2.38, PLINTH - 34.68))
    # Wickerwork around the drum, and the plaques under the four officers.
    for row in range(3):
        for k in range(40):
            a = 2 * math.pi * (k + row % 2 / 2) / 40
            s.box((1.53 * math.cos(a), 1.53 * math.sin(a), 14.45 + row * 0.42), (0.1, 0.12, 0.34), a, 0.95)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        c, d = math.cos(a), math.sin(a)
        s.box((1.55 * c, 1.55 * d, 14.7), (0.5, 0.92, 1.55), a, 1.03)
        s.box((1.55 * c, 1.55 * d, 16.2), (0.62, 0.7, 0.3), a)
        for e in (-0.2, 0.2):
            s.box((1.82 * c - e * d, 1.82 * d + e * c, 14.95), (0.12, 0.13, 0.75), a, 0.88)
            s.box((1.82 * c - e * d, 1.82 * d + e * c, 15.85), (0.14, 0.2, 0.2), a, 0.97)
    return s.finish("masonry")


STROKES = {
    "M": [((0, 0), (0, 1)), ((0, 1), (0.5, 0.35)), ((0.5, 0.35), (1, 1)), ((1, 1), (1, 0))],
    "D": [((0, 0), (0, 1)), ((0, 1), (0.6, 0.95)), ((0.6, 0.95), (0.95, 0.5)), ((0.95, 0.5), (0.6, 0.05)), ((0.6, 0.05), (0, 0))],
    "C": [((0.95, 0.85), (0.5, 1)), ((0.5, 1), (0.05, 0.6)), ((0.05, 0.6), (0.05, 0.4)), ((0.05, 0.4), (0.5, 0)), ((0.5, 0), (0.95, 0.15))],
    "V": [((0, 1), (0.5, 0)), ((0.5, 0), (1, 1))],
    "I": [((0.5, 0), (0.5, 1))],
    "X": [((0, 0), (1, 1)), ((0, 1), (1, 0))],
}


def letters(s, side, text):
    high, wide, gap = 0.42, 0.3, 0.09
    total = sum(gap + (0.1 if t == "I" else wide) for t in text) - gap
    y = -total / 2
    for t in text:
        w = 0.1 if t == "I" else wide
        for (u0, v0), (u1, v1) in STROKES[t]:
            p, q = Vector((u0 * w, v0 * high)), Vector((u1 * w, v1 * high))
            across = Vector((-(q - p).y, (q - p).x)).normalized() * 0.032
            pts = [p + across, p - across, q - across, q + across]
            # Read from outside, so the back runs the other way.
            out = [(side * 2.42, side * (y + a.x), 12.2 + a.y) for a in pts]
            n = (Vector(out[1]) - Vector(out[0])).cross(Vector(out[2]) - Vector(out[0]))
            s.face(out if n.x * side > 0 else out[::-1], 0.38)
        y += w + gap


def garland():
    """Stone roses heaped around the foot of the column."""
    c = Clay()
    for row, (r, z, n) in enumerate(((1.95, 13.5, 34), (1.88, 13.75, 32), (1.72, 14.0, 30), (1.6, 14.2, 28))):
        for k in range(n):
            a = 2 * math.pi * (k + row % 2 / 2) / n + rng.uniform(-0.03, 0.03)
            c.ball((r * math.cos(a), r * math.sin(a), z + rng.uniform(-0.05, 0.05)), rng.uniform(0.17, 0.23), n=7)
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        d = Vector((math.cos(a), math.sin(a), 0))
        c.chain([d * 1.7 + UP * 14.6, d * 2.05 + UP * 14.2, d * 2.15 + UP * 13.75], [0.17, 0.2, 0.26], 8)
    return c.finish("garland", voxel=0.06, faces=3100)


def reliefs():
    """Four officers in the round, with battle scenes between them."""
    parts = []
    for k in range(4):
        a = 45 + k * 90
        r = math.radians(a)
        c = Clay()
        e = 1 if k % 2 else -1
        person(c, (1.66 * math.cos(r), 1.66 * math.sin(r), 16.45 + 1.52), a, 3.15, (-0.03, 0, 1), (1, 0.25 * e, 0), (((-0.05, 0.35, -1), (0.35, 0.05, -1)), ((-0.05, -0.35, -1), (0.35, -0.05, -1))), (((0.12, 0.22, -1), (-0.05, 0.05, -1)), ((0.04, -0.2, -1), (-0.02, -0.05, -1))), "bicorne", True)
        side = Vector((-math.sin(r), math.cos(r), 0))
        base = Vector((1.72 * math.cos(r), 1.72 * math.sin(r), 0))
        c.limb(base + side * 0.5 * e + UP * 17.6, base + side * 0.62 * e + UP * 16.4, 0.04, 0.02, 6)
        parts.append(c.finish(f"officer{k}", voxel=0.05, faces=1250, rough=0.02, grain=4))
    c = Clay()
    for k in range(4):
        a = k * 90
        r = math.radians(a)
        out = Vector((math.cos(r), math.sin(r), 0))
        side = Vector((-math.sin(r), math.cos(r), 0))
        spot = lambda across, z, deep=1.40: (out * math.cos(across / 1.4) + side * math.sin(across / 1.4)) * deep + UP * z
        turn = a + 90
        if k % 2:
            person(c, spot(-0.25, 17.75, 1.3), turn, 2.5, (0.35, 0, 1), None, (((1, 0, -0.2), (1, 0, 0.2)), ((0.6, 0, -0.8), (1, 0, 0.1))), (((0.7, 0, -0.8), (-0.1, 0, -1)), ((-0.6, 0, -0.9), (-0.5, 0, -0.8))), "shako")
            c.limb(spot(-0.55, 17.8, 1.48), spot(0.62, 18.6, 1.48), 0.045, 0.03, 6)
        else:
            person(c, spot(0.35, 17.3, 1.32), turn - 180, 2.3, (0.2, 0, 1), None, None, (((1, 0, -0.1), (0, 0, -1)), ((0.1, 0, -1), (-1, 0, -0.2))))
        # A horse's head and neck, a flag, and lances behind them.
        c.chain([spot(0.55, 18.2, 1.3), spot(0.35, 18.9, 1.36), spot(0.02, 18.75, 1.42)], [0.34, 0.2, 0.1], 8)
        for q in range(5):
            x = -0.6 + q * 0.28
            c.limb(spot(x, 18.0, 1.39), spot(x + 0.22, 19.55, 1.40), 0.03, 0.02, 6)
        for q in range(14):
            t = 2 * math.pi * q / 14
            t2 = 2 * math.pi * (q + 1) / 14
            m = -0.42
            c.limb(spot(m + 0.45 * math.cos(t), 16.95 + 0.45 * math.sin(t), 1.45), spot(m + 0.45 * math.cos(t2), 16.95 + 0.45 * math.sin(t2), 1.45), 0.06, n=6, caps=False)
            if q % 2:
                c.limb(spot(m, 16.95, 1.45), spot(m + 0.45 * math.cos(t), 16.95 + 0.45 * math.sin(t), 1.45), 0.035, n=6, caps=False)
    # Fused with the drum behind it.
    c.limb((0, 0, 16.2), (0, 0, 19.7), 1.43, 1.41, 48, False)
    parts.append(c.finish("scenes", voxel=0.055, faces=5400))
    return parts


def lion_and_eagle():
    c = Clay()
    X = lambda x, y, z: Vector((x, y, z))
    c.ball(X(-0.72, 0, 36.85), (0.80, 0.78, 0.90))
    c.limb(X(-0.72, 0, 36.95), X(0.12, 0, 38.35), 0.78, 0.74, 14)
    for e in (1, -1):
        c.ball(X(0.18, e * 0.46, 38.0), (0.46, 0.34, 0.62))
        c.chain([X(0.30, e * 0.48, 37.7), X(0.30, e * 0.42, 36.95), X(0.55, e * 0.34, 36.35)], [0.34, 0.25, 0.20])
        c.ball(X(0.68, e * 0.34, 36.24), (0.32, 0.22, 0.17))
        c.ball(X(-0.40, e * 0.66, 36.80), (0.66, 0.30, 0.60), Matrix.Rotation(0.5, 3, "Y"))
        c.chain([X(0.05, e * 0.70, 36.75), X(-0.35, e * 0.72, 36.22), X(0.12, e * 0.76, 36.16)], [0.24, 0.18, 0.17])
    c.chain([X(-1.35, 0, 36.4), X(-1.45, 0.5, 36.15), X(-1.0, 1.0, 36.1)], [0.14, 0.12, 0.15])
    # The head hangs over its prey.
    head, gaze = X(1.02, 0, 38.18), Vector((0.80, 0.05, -0.60)).normalized()
    crown = (UP - gaze * UP.dot(gaze)).normalized()
    c.ball(X(0.55, 0, 38.38), (0.80, 0.86, 0.98))
    c.ball(head + gaze * 0.22, 0.48)
    c.limb(head + gaze * 0.4, head + gaze * 0.84 - crown * 0.04, 0.33, 0.25)
    c.limb(head + gaze * 0.35 - crown * 0.36, head + gaze * 0.70 - crown * 0.42, 0.22, 0.15)
    c.ball(head + gaze * 1.05 + crown * 0.08, 0.12, n=8)
    for e in (1, -1):
        c.ball(head + gaze * 0.58 + crown * 0.28 + Vector((0, e * 0.22, 0)), (0.15, 0.15, 0.10), n=8)
        c.ball(head - gaze * 0.02 + crown * 0.50 + Vector((0, e * 0.50, 0)), 0.12, n=8)
    # Locks of the mane, in rings from the face back to the shoulders and down the chest.
    for ring in range(6):
        for k in range(19):
            a = 2 * math.pi * (k + ring % 2 / 2) / 19
            out = crown * math.cos(a) + Vector((0, 1, 0)) * math.sin(a)
            root = head + gaze * (0.10 - 0.19 * ring) + out * (0.60 + 0.08 * ring - 0.012 * ring * ring)
            tip = root + (out * 0.24 - gaze * 0.34 - UP * 0.24) * rng.uniform(0.8, 1.2)
            c.chain([root - out * 0.1, root.lerp(tip, 0.5) + out * 0.05, tip], [0.15, 0.11, 0.04], 6)
    lion = c.finish("lion", voxel=0.045, faces=3600, rough=0.03, grain=3)

    c = Clay()
    c.limb(X(-0.75, 0, 35.86), X(0.75, 0, 35.86), 0.36, 0.46, 12)
    c.chain([X(0.75, 0.05, 35.9), X(1.12, 0.35, 35.85), X(1.32, 0.78, 35.55), X(1.36, 1.02, 35.25)], [0.44, 0.33, 0.24, 0.20])
    c.chain([X(1.36, 1.05, 35.22), X(1.38, 1.28, 35.02), X(1.36, 1.30, 34.82)], [0.16, 0.10, 0.03], 8)
    for e in (1, -1):
        c.chain([X(-0.55, e * 0.45, 35.75), X(-0.95, e * 0.95, 35.3), X(-1.05, e * 1.2, 34.65)], [0.27, 0.2, 0.09], 8)
        for q in (-0.22, 0, 0.22):
            c.limb(X(-1.05, e * 1.2, 34.65), X(-1.05 + q, e * 1.42, 34.45), 0.07, 0.03, 6)
    for _ in range(110):
        x, a = rng.uniform(-0.8, 1.0), rng.uniform(-1.9, 1.9)
        p = X(x, 0.46 * math.sin(a), 35.86 + 0.42 * math.cos(a))
        c.leaf(p, p + X(-0.3, 0.05 * math.sin(a), -0.02), 0.2, 0.08, (0, math.sin(a), math.cos(a)))
    body = c.finish("eagle", voxel=0.05, faces=1800)

    # The south wing sweeps back, the north one hangs down. Tail feathers fan out behind.
    c = Clay()
    for e, wrist, tip in ((-1, X(0.75, -1.75, 36.05), X(-2.0, -3.05, 33.75)), (1, X(0.95, 1.55, 36.15), X(0.25, 2.55, 33.6))):
        root = X(0.35, e * 0.35, 35.95)
        back = X(-1.15, e * 0.85, 35.45)
        c.chain([root, root.lerp(wrist, 0.5) + UP * 0.16, wrist], [0.24, 0.19, 0.15], 8)
        for q in range(9):
            t = q / 8
            start = root.lerp(wrist, 0.25 + 0.75 * t)
            end = back.lerp(tip, 0.12 + 0.88 * t) + UP * 0.10 * math.sin(t * 9)
            lie = (wrist - back).cross(end - start) * -e
            c.leaf(start, end, 0.44, 0.08, lie)
            c.leaf(start, start.lerp(end, 0.62), 0.46, 0.17, lie)
            c.leaf(start, start.lerp(end, 0.34), 0.42, 0.26, lie)
    for q in range(9):
        t = q / 8 - 0.5
        c.leaf(X(-0.7, t * 0.4, 35.92), X(-2.15 + 0.5 * abs(t), t * 2.0, 35.75 - 0.3 * abs(t)), 0.34, 0.10, (0, t * 0.7, 1))
    return [lion, body, c.finish("feathers")]


def victory():
    parts = []
    c = Clay()
    left, right = person(c, (6.0, 0, 7.75), 0, 4.3, (0.42, 0, 1), (1, -0.1, 0.05), (((0.10, 0.85, 1), (0.15, 0.30, 1)), ((0.05, -0.42, 1), (0.05, -0.05, 1))), (((0.1, 0.1, -1), (-0.4, 0, -1)), ((0.3, -0.1, -1), (-0.3, 0, -1))), bulk=1.05)
    for e in (1, -1):
        c.ball((6.62, e * 0.17, 8.62), (0.19, 0.17, 0.17))
    # Her dress streams back down to the rock, and a cloak billows behind her.
    for k in range(13):
        a = math.pi * (k / 12 - 0.5) * 1.5
        c.chain([(6.05 + 0.20 * math.cos(a), 0.30 * math.sin(a), 7.9), (5.95 + 0.38 * math.cos(a), 0.55 * math.sin(a), 6.6), (5.5 + 0.55 * math.cos(a), 0.95 * math.sin(a), 5.0)], [0.17, 0.22, 0.30], 8)
    for k in range(7):
        t = k / 6
        c.chain([(6.15, -0.45 + 0.9 * t, 8.9), (5.45 - 0.2 * math.sin(t * 7), -1.0 + 1.6 * t, 7.9 + 0.2 * math.sin(t * 9)), (4.55 + 0.25 * math.cos(t * 8), -1.75 + 2.4 * t, 6.9 + 0.3 * math.sin(t * 8)), (4.6, -1.5 + 2.1 * t, 5.9)], [0.10, 0.17, 0.20, 0.12], 8)
    c.chain([left + Vector((0, 0, 0.1)), left + Vector((-0.25, -0.05, -1.1)), left + Vector((-0.5, -0.35, -2.3)), (5.6, 0.85, 7.2)], [0.10, 0.22, 0.26, 0.2], 8)
    parts.append(c.finish("victory", faces=3100, **FIGURE))
    c = Clay()
    c.limb(right - UP * 0.2, right + UP * 0.25, 0.07, n=8)
    c.limb(right + UP * 0.25 + Vector((0, -0.28, 0)), right + UP * 0.25 + Vector((0, 0.28, 0)), 0.05, n=8)
    c.limb(right + UP * 0.25, right + Vector((0.12, -0.08, 2.1)), 0.085, 0.02, 6)
    pole = Vector((-0.55, -0.42, 0.72)).normalized()
    c.limb(left - pole * 1.5, left + pole * 2.1, 0.05, n=8)
    c.limb(left + pole * 2.1, left + pole * 2.5, 0.14, 0.01, 4, False)
    parts.append(c.finish("sword"))
    c = Clay()
    for k in range(5):
        q = Vector((0.05 * k, 0.09 * (k - 2), -0.10 - 0.13 * k))
        c.chain([left + pole * 2.0, left + pole * 1.2 + q, left + pole * 0.2 + q * 1.3], [0.05, 0.14, 0.12], 8)
    parts.append(c.finish("flag", voxel=0.05, faces=400))
    return parts


def defenders():
    """Below Victory: three men who hold on, over a fallen horse and its rider."""
    parts = []
    c = Clay()
    rocks(c, [(5.6 + 0.35 * (k % 3), -2.3 + 0.42 * k, 3.6 + 1.5 * math.exp(-((k - 5.5) / 3.4) ** 2)) for k in range(12)], 0.62, 1)
    rocks(c, [(6.8, -1.7 + 0.5 * k, 3.65) for k in range(8)], 0.5, 2)
    rocks(c, [(5.5, -0.6 + 0.5 * k, 5.1) for k in range(3)], 0.6, 3)
    parts.append(c.finish("rock", voxel=0.09, faces=900, rough=0.22, grain=2.2))
    c = Clay()
    hands = person(c, (6.35, -0.85, 5.75), -8, 3.2, (0.38, 0, 1), (1, 0, -0.15), (((0.35, 0.35, -1), (1, -0.5, 0.05)), ((-0.15, -0.5, -1), (1, 0.45, -0.1))), (((0.5, 0.1, -1), (-0.25, 0, -1)), ((-0.3, -0.2, -1), (-0.4, 0, -1))), "shako", True)
    parts.append(musket("musket-soldier", hands[1] + Vector((-0.4, -0.75, -0.3)), hands[0] + Vector((0.3, 1.0, 0.45))))
    parts.append(c.finish("soldier", faces=1400, **FIGURE))
    c = Clay()
    hands = person(c, (6.55, 0.55, 5.65), 12, 3.2, (0.55, 0, 1), (1, 0.15, 0.1), (((0.45, 0.3, -1), (1, -0.35, 0.2)), ((0.1, -0.4, -1), (1, 0.5, 0.0))), (((0.7, 0.1, -1), (-0.1, 0, -1)), ((-0.5, 0, -1), (-0.6, 0, -1))))
    parts.append(musket("musket-townsman", hands[1] + Vector((-0.35, -0.6, -0.4)), hands[0] + Vector((0.35, 0.95, 0.6))))
    parts.append(c.finish("townsman", faces=1400, **FIGURE))
    c = Clay()
    person(c, (5.7, 0.15, 5.95), -20, 3.2, (0.25, 0, 1), (1, -0.4, 0), (((0.4, 0.4, -1), (1, 0, -0.2)), ((0.55, -1, 0.15), (0.6, -1, 0.2))), None)
    parts.append(c.finish("sailor", faces=900, **FIGURE))
    c = Clay()
    # The horse lies across, its head hanging to the south.
    c.limb((7.15, 0.75, 4.15), (7.25, -0.75, 4.05), 0.62, 0.60, 14)
    c.chain([(7.2, -0.8, 4.25), (7.4, -1.45, 4.15), (7.65, -1.95, 3.75)], [0.48, 0.36, 0.25])
    c.chain([(7.65, -1.95, 3.8), (7.85, -2.15, 3.3), (7.92, -2.2, 3.0)], [0.26, 0.19, 0.13])
    for e in (-0.1, 0.1):
        c.limb((7.62, -2.0 + e, 3.98), (7.6, -2.1 + e, 4.22), 0.07, 0.02, 6)
    c.chain([(7.5, -0.5, 3.9), (7.95, 0.05, 3.95), (7.85, 0.75, 3.6)], [0.27, 0.16, 0.11])
    c.chain([(7.4, 0.8, 4.0), (7.8, 1.5, 4.0), (7.7, 2.1, 3.6)], [0.32, 0.18, 0.11])
    parts.append(c.finish("horse", faces=1100, **FIGURE))
    c = Clay()
    person(c, (7.35, 0.65, 4.85), 100, 3.1, (-0.95, 0.2, 0.12), (0.1, -0.3, 1), (((-0.9, -0.6, 0.2), (0.2, -0.9, -0.3)), ((-0.5, -0.8, -0.3), (0.4, -0.4, -0.8))), (((1, 0.1, -0.35), (0.7, 0, -0.9)), ((1, -0.35, 0.1), (0.8, -0.2, -0.9))))
    parts.append(c.finish("fallen", faces=1000, **FIGURE))
    return parts


def south_group():
    """Townspeople drag a gun up, while a soldier climbs onto the platform."""
    P = PLATFORM
    parts = [gun("gunSouth", -1, 3.0, (4.75, P + 2.35), (1.35, P + 1.75), -1.0)]
    c = Clay()
    rocks(c, [(-4.3 + 0.75 * k, -3.9 + 0.3 * (k % 2), P + 0.05) for k in range(12)], 0.42, 4)
    rocks(c, [(0.3 + 0.35 * k, -3.4, P + 1.05 - 0.1 * k) for k in range(4)], 0.5, 5)
    parts.append(c.finish("groundSouth", voxel=0.09, faces=800, rough=0.25, grain=2.4))
    c = Clay()
    person(c, (-3.75, -4.35, P + 1.45), 180, 3.2, (0.62, 0, 1), (1, 0.25, -0.1), (((-0.55, 0.3, -1), (0.6, -0.3, -0.7)), ((-0.55, -0.3, -1), (0.6, 0.3, -0.7))), (((0.65, 0.1, -1), (-0.25, 0, -1)), ((-0.5, 0, -1), (-0.5, 0, -1))), coat=True)
    parts.append(c.finish("puller1", faces=1300, **FIGURE))
    c = Clay()
    person(c, (-2.45, -4.0, P + 1.45), 200, 3.2, (0.45, 0, 1), (1, 0.2, -0.6), (((0.35, 0.2, -1), (0.4, -0.3, -1)), ((0.45, -0.2, -1), (0.4, 0.3, -1))), (((0.45, 0.1, -1), (-0.3, 0, -1)), ((-0.3, 0, -1), (-0.4, 0, -1))), coat=True)
    parts.append(c.finish("puller2", faces=1150, **FIGURE))
    for k, (x, y) in enumerate(((-1.5, -4.25), (-0.95, -3.35))):
        c = Clay()
        person(c, (x, y, P + 1.4), 0, 3.2, (-0.40, 0, 1), (1, -0.6, -0.25), (((0.75, 0.05, -0.75), (0.9, -0.1, -0.6)), ((0.75, -0.05, -0.75), (0.9, 0.1, -0.6))), (((0.75, 0.1, -0.75), (0.25, 0, -1)), ((0.25, 0, -1), (-0.1, 0, -1))), skirt=k == 1)
        parts.append(c.finish(f"hauler{k}", faces=1150, **FIGURE))
    c = Clay()
    person(c, (3.85, -4.35, P + 0.95), 150, 3.2, (0.75, 0, 0.8), (1, 0.5, 0.1), (((0.6, 0.4, -0.7), (0.7, 0, -0.7)), ((0.9, -0.2, 0.1), (0.8, 0, 0.3))), (((0.65, 0.2, -0.75), (-0.9, 0, -0.35)), ((-0.85, -0.1, -0.45), (-1, 0, -0.2))))
    parts.append(c.finish("pusher", faces=1250, **FIGURE))
    c = Clay()
    person(c, (-2.55, -5.72, P - 0.35), 78, 3.2, (0.30, -0.25, 1), (1, -0.2, 0.3), (((0.6, 0.6, 0.55), (0.9, 0, 0.4)), ((0.5, -0.7, 0.45), (0.9, 0.1, 0.3))), (((0.10, 0.75, -0.8), (-0.25, 0.15, -1)), ((0.35, -0.85, -0.55), (-0.3, -0.35, -1))), "shako", True)
    parts.append(musket("musket-climber", (-3.65, -6.05, P - 0.05), (-1.35, -5.95, P + 1.45)))
    parts.append(c.finish("climber", faces=1450, **FIGURE))
    return parts


def north_group():
    """The other gun, with soldiers and an officer who urges them on."""
    P = PLATFORM
    parts = [gun("gunNorth", 1, 2.2, (4.35, P + 1.75), (0.75, P + 1.75), -1.9)]
    c = Clay()
    rocks(c, [(-4.3 + 0.75 * k, 3.9 - 0.3 * (k % 2), P + 0.05) for k in range(12)], 0.42, 6)
    parts.append(c.finish("groundNorth", voxel=0.09, faces=650, rough=0.25, grain=2.4))
    c = Clay()
    person(c, (3.75, 4.75, P + 1.5), 12, 3.25, (0.55, 0, 1), (1, 0.1, -0.05), (((-0.1, 0.35, -1), (0.75, 0, -0.8)), ((-0.2, -0.3, -1), (0.6, 0.0, -0.4))), (((0.8, 0.1, -0.75), (-0.1, 0, -1)), ((-0.55, 0, -1), (-0.6, 0, -0.9))), coat=True)
    parts.append(c.finish("leader", faces=1450, **FIGURE))
    c = Clay()
    person(c, (0.75, 3.1, P + 1.7), 172, 3.2, (0.2, 0, 1), (1, -0.2, 0), (((0.9, 0.2, -0.2), (1, 0, 0)), ((0.3, -0.4, -1), (0.8, 0, -0.5))), None, "bicorne", True)
    parts.append(c.finish("officer", faces=1000, **FIGURE))
    c = Clay()
    person(c, (-0.75, 4.35, P + 1.25), 20, 3.2, (0.45, 0, 1), (1, 0.5, -0.1), (((0.8, 0.2, -0.6), (1, -0.1, 0.1)), ((0.7, -0.2, -0.7), (1, 0.1, 0.1))), (((0.8, 0.1, -0.5), (-0.6, 0, -0.9)), ((-0.6, 0, -0.8), (-0.8, 0, -0.5))), "shako", True)
    parts.append(c.finish("gunner", faces=1150, **FIGURE))
    c = Clay()
    person(c, (-2.05, 4.65, P + 1.05), 10, 3.2, (0.9, 0, 0.7), (1, 0, 0.1), (((0.85, 0.3, 0.3), (1, 0, 0.3)), ((0.8, -0.3, 0.0), (1, 0, 0.3))), (((0.6, 0.1, -0.7), (-0.9, 0, -0.4)), ((-0.8, 0, -0.5), (-0.9, 0, -0.4))))
    parts.append(c.finish("shover", faces=1150, **FIGURE))
    c = Clay()
    person(c, (-4.15, 3.95, P + 0.95), 150, 3.1, (0.3, 0, 1), (1, 0.1, -0.6), (((0.5, 0.3, -0.9), (0.9, -0.5, 0.2)), ((0.5, -0.3, -0.9), (0.9, 0.5, 0.2))), (((0.6, 0.1, -0.8), (-1, 0, -0.2)), ((0.5, 0, -0.9), (-1, 0, -0.2))), "hood")
    for k in range(9):
        a = 2 * math.pi * k / 9
        c.limb((-4.15 + 0.2 * math.cos(a), 3.95 + 0.2 * math.sin(a), P + 1.3), (-4.05 + 0.62 * math.cos(a), 3.95 + 0.62 * math.sin(a), P + 0.12), 0.15, 0.17, 7)
    parts.append(c.finish("woman", faces=1100, **FIGURE))
    return parts


def boat_group():
    """The disaster of the Bridge of Boats: a boat rears up out of the water with people clinging to it."""
    parts = []
    c = Clay()
    bow, stern = Vector((-7.75, 2.55, 7.35)), Vector((-5.55, -1.15, 4.95))
    along = (stern - bow).normalized()
    # It heels over, so that its side shows.
    mast = (Vector((0.62, 0.1, 0.8)) - along * Vector((0.62, 0.1, 0.8)).dot(along)).normalized()
    across = mast.cross(along).normalized()
    rings = []
    length = (stern - bow).length
    for k in range(10):
        t = k / 9
        half = 1.35 * min(1, t * 1.5) ** 0.65 + 0.05
        deep = 1.55 + 0.75 * min(1, t * 2)
        mid = bow + along * length * t - mast * 0.18 * math.sin(math.pi * min(1, t))
        ring = []
        for a, d in ((1, 0), (1.04, 0.3), (0.9, 0.62), (0.5, 0.9), (0.06, 1.0), (-0.06, 1.0), (-0.5, 0.9), (-0.9, 0.62), (-1.04, 0.3), (-1, 0)):
            # The stem is raked.
            ring.append(mid + across * half * a - mast * deep * d + along * (0.55 * d if k == 0 else 0))
        rings.append(ring)
    c.add(sum(rings, []), [(10 * k + i, 10 * k + 10 + i, 10 * k + 10 + (i + 1) % 10, 10 * k + (i + 1) % 10) for k in range(9) for i in range(10)] + [tuple(range(10)), tuple(range(90, 100))[::-1]])
    for i in (0, 9):
        for a, b in zip(rings, rings[1:]):
            c.limb(a[i], b[i], 0.11, n=6, caps=False)
    for i in (1, 8):
        for a, b in zip(rings, rings[1:]):
            c.limb(a[i], b[i], 0.05, n=4, caps=False)
    c.limb(bow + mast * 0.35, bow - mast * 1.6 + along * 0.6, 0.13, n=8)
    parts.append(c.finish("boat"))
    c = Clay()
    for k in range(46):
        a = math.pi / 2 + math.pi * (k + rng.random()) / 46
        r = rng.uniform(1.2, 2.75)
        x, y = -5.25 + r * math.cos(a), r * math.sin(a)
        high = 0.25 + 0.75 * (2.9 - r) / 1.7 + 0.35 * rng.random()
        c.ball((x, y, APSE + high * 0.4), (0.5, 0.5, high), n=8)
        c.chain([(x, y, APSE + high), (x - 0.2, y + 0.3, APSE + high + 0.25), (x - 0.35, y + 0.55, APSE + high + 0.1)], [0.22, 0.16, 0.07], 7)
    rocks(c, [(-6.0 + 0.3 * (k % 2), -0.5 - 0.42 * k, 5.2 - 0.36 * k) for k in range(5)], 0.62, 8)
    parts.append(c.finish("waves", voxel=0.08, faces=1550, rough=0.2, grain=2.4))
    c = Clay()
    person(c, (-5.35, -0.15, 6.35), 200, 3.2, (0.35, 0.1, 1), (0.6, -0.8, -0.3), (((0.5, 0.6, -0.6), (0.6, -0.7, 0.3)), ((0.5, -0.6, -0.5), (0.6, 0.6, 0.2))), None, skirt=True)
    parts.append(c.finish("mother", faces=1150, **FIGURE))
    c = Clay()
    person(c, (-5.45, -0.75, 6.25), 160, 3.0, (0.45, 0.35, 1), (0.8, 0.5, -0.4), (((0.6, 0.5, -0.4), (0.7, 0.6, -0.2)), ((0.6, -0.5, -0.8), (0.8, 0.1, -0.7))), None)
    parts.append(c.finish("clinging", faces=950, **FIGURE))
    c = Clay()
    # Slumped over the side, hanging down to the water.
    person(c, (-6.75, -1.35, 5.15), 200, 3.1, (0.35, 0.3, 0.9), (0.5, 0.8, -0.5), (((0.4, 0.7, -0.4), (0.5, 0.5, -0.7)), ((0.3, -0.4, -1), (0.2, 0, -1))), (((0.35, 0.1, -1), (-0.1, 0, -1)), ((0.25, -0.1, -1), (-0.2, 0, -1))), skirt=True)
    parts.append(c.finish("drowning", faces=1200, **FIGURE))
    return parts


# ---------------------------------------------------------------- colour

def paint(stone, bronze):
    """Colours every corner: the tone of its block or its patina, dimmed by how much of the sky is hidden from it."""
    everything = bmesh.new()
    for o in stone + bronze:
        everything.from_mesh(o.data)
    bmesh.ops.create_grid(everything, x_segments=1, y_segments=1, size=40)
    tree = BVHTree.FromBMesh(everything)
    everything.free()
    golden = math.pi * (3 - math.sqrt(5))
    rays = [Vector((math.sqrt(t) * math.cos(i * golden), math.sqrt(t) * math.sin(i * golden), math.sqrt(1 - t))) for i, t in ((i, (i + 0.5) / 20) for i in range(20))]

    def open_sky(p, n):
        turn = n.to_track_quat("Z", "Y").to_matrix()
        seen = 0.0
        for r in rays:
            hit = tree.ray_cast(p + n * 0.03, turn @ r, 3.5)
            seen += 1 if hit[0] is None else min(1, hit[3] / 3.5) ** 0.7
        return seen / len(rays)

    granite, metal, green = linear(GRANITE), linear(BRONZE), linear(PATINA)
    for o, is_stone in [(o, True) for o in stone] + [(o, False) for o in bronze]:
        mesh = o.data
        tone = mesh.attributes.get("tone")
        color = mesh.color_attributes.new("Color", "BYTE_COLOR", "CORNER")
        count = len(mesh.loops)
        normals, corners, colors = np.empty(count * 3, np.float32), np.empty(count, np.int32), np.ones((count, 4), np.float32)
        mesh.corner_normals.foreach_get("vector", normals)
        mesh.loops.foreach_get("vertex_index", corners)
        normals, corners = normals.reshape(-1, 3).tolist(), corners.tolist()
        places = [v.co.copy() for v in mesh.vertices]
        known = {}
        for poly in mesh.polygons:
            shade = tone.data[poly.index].value if tone else 1
            for i in poly.loop_indices:
                n, v = normals[i], corners[i]
                key = (v, round(n[0], 1), round(n[1], 1), round(n[2], 1))
                if key not in known:
                    n, p = Vector(n), places[v]
                    sky = open_sky(p, n)
                    if is_stone:
                        # Rain leaves the granite darker in streaks.
                        streak = 1 + 0.07 * noise.noise(Vector((p.x * 1.3, p.y * 1.3, p.z * 0.25)))
                        known[key] = granite * (0.42 + 0.58 * sky) * streak
                    else:
                        wet = 0.32 + 0.45 * n.z + 0.45 * noise.noise(p * 1.4)
                        known[key] = metal.lerp(green, max(0, min(1, wet))) * (0.30 + 0.70 * sky)
                colors[i, :3] = known[key] * shade
        color.data.foreach_set("color", np.minimum(colors, 1).ravel())
        mesh.color_attributes.active_color = color
        if tone:
            mesh.attributes.remove(mesh.attributes["tone"])


def join(objects, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    o = bpy.context.object
    o.name = o.data.name = name
    return o


def export(objects, path):
    """Writes the model as a GLB with short numbers (KHR_mesh_quantization), a third the size of Blender's own."""
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def add(data, target, kind, component, **more):
        while len(blob) % 4:
            blob.append(0)
        stride = {"byteStride": data.strides[0]} if target == 34962 else {}
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": data.nbytes, "target": target, **stride})
        blob.extend(data.tobytes())
        accessors.append({"bufferView": len(views) - 1, "componentType": component, "count": len(data), "type": kind, **more})
        return len(accessors) - 1

    for o in objects:
        mesh = o.data
        mesh.calc_loop_triangles()
        corners = np.empty(len(mesh.loop_triangles) * 3, np.int32)
        mesh.loop_triangles.foreach_get("loops", corners)
        n = len(mesh.loops)
        vertex, normal, color, co = np.empty(n, np.int32), np.empty(n * 3, np.float32), np.empty(n * 4, np.float32), np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.loops.foreach_get("vertex_index", vertex)
        mesh.corner_normals.foreach_get("vector", normal)
        mesh.color_attributes["Color"].data.foreach_get("color", color)
        mesh.vertices.foreach_get("co", co)
        # glTF is Y-up.
        up = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
        co, normal = up(co.reshape(-1, 3))[vertex], up(normal.reshape(-1, 3))
        low, size = co.min(0), float((co.max(0) - co.min(0)).max())
        row = np.zeros(n, [("p", "<u2", 4), ("n", "i1", 4), ("c", "u1", 4)])
        row["p"][:, :3] = np.round((co - low) / size * 65535)
        row["n"][:, :3] = np.round(normal * 127)
        # Square roots keep the dark tones apart in one byte; src/client/monument.ts squares them again.
        row["c"][:, :3] = np.round(np.sqrt(np.clip(color.reshape(-1, 4)[:, :3], 0, 1)) * 255)
        row["c"][:, 3] = 255
        rows, index = np.unique(row, return_inverse=True)
        # In the order they are drawn, which also packs better.
        order, first = np.unique(index[corners], return_index=True)
        rank = np.empty(len(rows), np.int64)
        rank[order[np.argsort(first)]] = np.arange(len(order))
        rows, faces = rows[order[np.argsort(first)]], rank[index[corners]]
        short = len(rows) < 65536
        at = {
            "POSITION": add(rows["p"].copy(), 34962, "VEC3", 5123, normalized=True, min=[int(x) for x in rows["p"][:, :3].min(0)], max=[int(x) for x in rows["p"][:, :3].max(0)]),
            "NORMAL": add(rows["n"].copy(), 34962, "VEC3", 5120, normalized=True),
            "COLOR_0": add(rows["c"].copy(), 34962, "VEC4", 5121, normalized=True),
        }
        meshes.append({"name": o.name, "primitives": [{"attributes": at, "indices": add(faces.astype("<u2" if short else "<u4"), 34963, "SCALAR", 5123 if short else 5125)}]})
        nodes.append({"name": o.name, "mesh": len(meshes) - 1, "translation": [float(x) for x in low], "scale": [size] * 3})
        print("BUILT", o.name, len(corners) // 3, "triangles", len(rows), "vertices")
    while len(blob) % 4:
        blob.append(0)
    head = json.dumps({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": list(range(len(nodes)))}], "nodes": nodes, "meshes": meshes,
        "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"],
        "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(blob)}],
    }, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(blob)))
        f.write(struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print("SIZE", os.path.getsize(path), "gzip", len(gzip.compress(open(path, "rb").read())))


def preview(folder, only):
    """Pictures from where the photographs were taken: all of them, or `only` some."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "VERTEX"
    scene.display.render_aa = "8"
    scene.view_settings.view_transform = "Standard"
    scene.world = bpy.data.worlds.new("sky")
    scene.world.color = (0.25, 0.45, 0.8)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    views = {
        "east": ((44, 0, 1.6), (0, 0, 18.5), 50, (700, 1000)), "west": ((-50, 0, 1.6), (0, 0, 18.5), 46, (700, 1000)),
        "south": ((0, -32, 1.6), (0, 0, 7), 42, (1200, 800)), "north": ((3, 32, 4), (0, 0, 7), 42, (1200, 800)),
        "front": ((24, -11, 3), (3, 0, 8), 36, (1200, 900)), "back": ((-24, 5, 5), (-3, 0, 7), 34, (1200, 900)),
        "lionEast": ((30, -4, 18), (0, 0, 35.5), 15, (800, 900)), "lionSouth": ((-6, -30, 18), (0, 0, 35.5), 15, (800, 900)),
        "column": ((16, -16, 6), (0, 0, 17), 24, (800, 900)),
    }
    for name, (at, to, angle, size) in views.items():
        if only and name not in only:
            continue
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        cam.data.angle = math.radians(angle)
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = os.path.join(folder, name + ".png")
        bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    began = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    stone = [masonry(), garland(), *reliefs()]
    bronze = [*lion_and_eagle(), *victory(), *defenders(), *south_group(), *north_group(), *boat_group()]
    print("PARTS", sorted(((sum(len(p.vertices) - 2 for p in o.data.polygons), o.name) for o in stone + bronze), reverse=True)[:14])
    paint(stone, bronze)
    export([join(stone, "stone"), join(bronze, "bronze")], os.path.join(ROOT, "public", "models", "monument.glb"))
    print("SECONDS", round(time.time() - began))
    if "--preview" in args:
        i = args.index("--preview")
        preview(args[i + 1], args[i + 2:])


main()
