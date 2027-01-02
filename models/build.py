"""Builds every vehicle model from scratch and writes public/models/*.glb.

  blender --background --factory-startup --python models/build.py -- [model ...] [--preview DIR]

Our own low-detail models, drawn from photographs and published dimensions. Metres; +X is forward, +Y left, +Z up.
Each section (see src/client/consist.ts) is one node centred on the origin. Its door leaves are its children, named
after the side they are on (l, r) and the way they slide (f, b): "body-rf". Materials starting with "light" glow.
The Avatars of the Playback's Traveller are built in traveller.py.
"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from layers import shared  # noqa: E402
from traveller import build_alien, build_dragon, build_traveller  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

COLORS = {
    "glass": "#15181c", "black": "#1d1f22", "tyre": "#141414", "under": "#2b2d30", "steel": "#8d9196",
    "white": "#eef0f0", "silver": "#c3c7ca", "grey": "#85898d", "dark": "#4a4e53", "roofbox": "#6a6e73",
    "metroyellow": "#f3b61c", "stcpblue": "#1479b8", "unirblue": "#1f62d0", "unirgreen": "#35b27d", "uniryellow": "#f6b32d", "unirred": "#e4572e", "cpyellow": "#f2a31b", "cpnavy": "#39424f", "cpred": "#b3223a",
    "lime": "#b9d532", "red": "#c9252c", "mbyellow": "#f2e21b", "amber": "#c98a2b",
    "tramochre": "#b8651f", "tramcream": "#ead9a8", "tramwood": "#7a4a22", "tramroof": "#5d564c", "brass": "#c9a24a",
    "teal": "#4fc9b0", "stcpgreen": "#2fae7a",
    "doorway": "#d9b777", "skin": "#e8b48c", "cheek": "#dd9478", "hair": "#4a2c1a", "eye": "#ffffff", "pupil": "#1b1512",
    "jacket": "#ffc21a", "jacketdark": "#dc9c08", "trousers": "#2c4a7c", "shoe": "#d8372f", "sole": "#f4f1ea", "pack": "#1f8a83", "packdark": "#15625d", "mouth": "#7a2320",
    "alien": "#1e7be0", "alienpale": "#7cc0f7", "aliendark": "#1558b0", "aliencheek": "#4fa0f2", "alienglow": "#ffd24a",
    "dragon": "#1f56b8", "dragonpale": "#a9cbf2", "horn": "#eef1f4", "iris": "#2fb3d8", "shirtblue": "#1a45a0", "shorts": "#17357c",
    "light_head": "#fff3d0", "light_tail": "#d4161c",
}


def material(name):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    h = COLORS[name].lstrip("#")
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    rgb = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb]
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    shader = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = 0.6
    return m


class Section:
    """Collects faces by material and turns them into one object."""

    def __init__(self, name):
        self.name, self.verts, self.faces, self.mats, self.smooth, self.leaves = name, [], [], [], [], {}

    def leaf(self, side, way):
        """The door leaves on one side that slide the same way."""
        key = ("l" if side > 0 else "r") + ("f" if way > 0 else "b")
        if key not in self.leaves:
            self.leaves[key] = Section(f"{self.name}-{key}")
        return self.leaves[key]

    def face(self, pts, mat, smooth=False):
        i = len(self.verts)
        self.verts += pts
        self.faces.append(tuple(range(i, i + len(pts))))
        self.mats.append(mat)
        self.smooth.append(smooth)

    def box(self, x, y, z, mat, top=None):
        """x, y, z are (from, to) ranges; `top` shrinks the upper face by that much all round."""
        (x0, x1), (y0, y1), (z0, z1) = x, y, z
        s = top or 0
        a = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0)]
        b = [(x0 + s, y0 + s, z1), (x1 - s, y0 + s, z1), (x1 - s, y1 - s, z1), (x0 + s, y1 - s, z1)]
        self.face(a[::-1], mat)
        self.face(b, mat)
        for i in range(4):
            j = (i + 1) % 4
            self.face([a[i], a[j], b[j], b[i]], mat)

    def both(self, x, y, z, mat):
        """The same box on both sides; y is measured outwards from the middle."""
        self.box(x, y, z, mat)
        self.box(x, (-y[1], -y[0]), z, mat)

    def wheel(self, x, y, r, width, hub="steel", n=18):
        for side in (1, -1):
            y0, y1 = side * (y - width), side * y
            ring = [(x + r * math.cos(2 * math.pi * k / n), r + r * math.sin(2 * math.pi * k / n)) for k in range(n)]
            for k in range(n):
                p, q = ring[k], ring[(k + 1) % n]
                quad = [(p[0], y0, p[1]), (q[0], y0, q[1]), (q[0], y1, q[1]), (p[0], y1, p[1])]
                self.face(quad[::-1] if side > 0 else quad, "tyre")
            for radius, mat, out in ((r, "tyre", 0), (r * 0.6, hub, 0.012)):
                disc = [(x + radius * math.cos(2 * math.pi * k / n), side * (y + out), r + radius * math.sin(2 * math.pi * k / n)) for k in range(n)]
                self.face(disc[::-1] if side > 0 else disc, mat)

    def bogie(self, x, r=0.44, y=0.92):
        self.wheel(x - 1.3, y, r, 0.14, "dark", 14)
        self.wheel(x + 1.3, y, r, 0.14, "dark", 14)
        self.both((x - 1.75, x + 1.75), (y + 0.02, y + 0.16), (0.36, 0.72), "under")

    def hull(self, levels, stations, paint=None, front=None, back=None):
        """A body from horizontal bands.

        levels: (z, half width, material of the band above it), bottom to top; the last closes the roof.
        stations: (x, width scale, shift) from back to front, where shift(z) moves points along x.
        paint(x, band) may replace a band's material; front/back(band) paint the end faces.
        """
        flat = lambda z: 0.0
        grid = [[(x + (shift or flat)(z), w * scale, z) for z, w, _ in levels] for x, scale, shift in stations]
        bands = range(len(levels) - 1)
        for s in range(len(grid) - 1):
            a, b = grid[s], grid[s + 1]
            for j in bands:
                mat = levels[j][2]
                if paint:
                    mat = paint((stations[s][0] + stations[s + 1][0]) / 2, j) or mat
                right = [neg(a[j]), neg(b[j]), neg(b[j + 1]), neg(a[j + 1])]
                left = [b[j], a[j], a[j + 1], b[j + 1]]
                self.face(right, mat, True)
                self.face(left, mat, True)
            self.face([neg(a[-1]), neg(b[-1]), b[-1], a[-1]], levels[-1][2], True)
            self.face([a[0], b[0], neg(b[0]), neg(a[0])], "under")
        for end, painter, sign in ((grid[-1], front, 1), (grid[0], back, -1)):
            for j in bands:
                mat = (painter(j) if painter else None) or levels[j][2]
                quad = [neg(end[j]), end[j], end[j + 1], neg(end[j + 1])]
                self.face(quad if sign > 0 else quad[::-1], mat, True)

    def apart(self):
        """Of faces that look the same way from the same place, a graphics card cannot tell which is in front, and flickers between them.
        Those built later are moved out a little, so that they are seen."""
        planes = {}
        for face, mat in zip(self.faces, self.mats):
            pts = [Vector(self.verts[i]) for i in face]
            n = sum(((a - pts[0]).cross(b - pts[0]) for a, b in zip(pts[1:], pts[2:])), Vector())
            if n.length < 1e-6:
                continue
            n.normalize()
            main = max(range(3), key=lambda k: abs(n[k]))
            flat = [tuple(c for k, c in enumerate(p) if k != main) for p in pts]
            triangles = [(flat[0], b, c) for b, c in zip(flat[1:], flat[2:])]
            own = planes.setdefault(tuple(round(c, 2) + 0.0 for c in n), [])
            start = at = n.dot(pts[0])
            under = [d for d, other, before in own if other != mat and abs(d - at) < 0.03 and sum(shared(a, b) for a in triangles for b in before) > 1e-4]
            while any(abs(d - at) < 0.0015 for d in under):
                at = max(d for d in under if abs(d - at) < 0.0015) + 0.002
            if at > start:
                for i in face:
                    self.verts[i] = tuple(Vector(self.verts[i]) + n * (at - start))
            own.append((at, mat, triangles))

    def finish(self):
        self.apart()
        mesh = bpy.data.meshes.new(self.name + "_mesh")
        mesh.from_pydata(self.verts, [], self.faces)
        names = sorted(set(self.mats))
        for n in names:
            mesh.materials.append(material(n))
        for p, m, s in zip(mesh.polygons, self.mats, self.smooth):
            p.material_index = names.index(m)
            p.use_smooth = s
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0005)
        bpy.ops.object.mode_set(mode="OBJECT")
        mesh.set_sharp_from_angle(angle=math.radians(32))
        obj.select_set(False)
        for leaf in self.leaves.values():
            leaf.finish().parent = obj
        return obj


def neg(p):
    return (p[0], -p[1], p[2])


def rake(z0, z1, back, power=1.6):
    """Leans an end backwards: nothing at z0, `back` metres at z1, along a curve."""
    return lambda z: -back * max(0.0, min(1.0, (z - z0) / (z1 - z0))) ** power


def glazing(s, x0, x1, y, z, every, pillar="black", width=0.09):
    """Window pillars along both sides of a glass band."""
    n = max(1, round((x1 - x0) / every))
    for k in range(n + 1):
        x = x0 + (x1 - x0) * k / n
        s.both((x - width / 2, x + width / 2), (y - 0.05, y + 0.006), z, pillar)


def door(s, x, y, z, width, sides=(1, -1), frame="black", leaves=2):
    """A glazed door standing just proud of the side. Its leaves are parts of their own, which slide aside over a dark
    doorway; see DOORS in src/client/consist.ts."""
    for side in sides:
        def on(part, x0, x1, y0, y1, z0, z1, mat):
            lo, hi = sorted((side * (y + y0), side * (y + y1)))
            part.box((x0, x1), (lo, hi), (z0, z1), mat)
        x0, x1 = x - width / 2, x + width / 2
        on(s, x0, x1, -0.04, 0.006, *z, "doorway")
        on(s, x0, x1, -0.04, 0.010, z[0], z[0] + 0.05, "metroyellow")  # edge of the step
        on(s, x - 0.02, x + 0.02, -0.04, 0.009, z[0] + 0.05, z[1], "brass")  # pole to hold on to
        size = width / leaves
        for k in range(leaves):
            a = x0 + k * size
            leaf = s.leaf(side, 1 if k else -1)
            on(leaf, a, a + size, 0.011, 0.016, *z, frame)
            on(leaf, a + 0.06, a + size - 0.06, 0.014, 0.026, z[0] + 0.14, z[1] - 0.12, "glass")


# ---------------------------------------------------------------- vehicles


def face_lights(s, x, z=(0.62, 0.80), y=0.86):
    for side in (y, -y):
        s.box((x - 0.10, x + 0.035), (side - 0.2, side + 0.2), z, "light_head")
        s.box((-x - 0.03, -x + 0.05), (side - 0.1, side + 0.1), (0.75, 1.15), "light_tail")


def axle(s, x, z=(0.32, 1.06)):
    s.both((x - 0.62, x + 0.62), (1.15, 1.281), z, "black")
    s.wheel(x, 1.288, 0.48, 0.28)


def mirrors(s, x):
    s.both((x - 0.38, x - 0.20), (1.30, 1.50), (1.75, 2.25), "black")


STCP_LEVELS = [
    (0.30, 1.20, "grey"), (0.52, 1.265, "white"), (1.22, 1.275, "glass"), (2.46, 1.262, "stcpblue"),
    (2.78, 1.235, "stcpblue"), (2.95, 1.10, "stcpblue"), (3.02, 0.80, "stcpblue"),
]


def citybus(gas=False, levels=STCP_LEVELS, skirt="white", trim=True):
    s = Section("body")
    lean = rake(0.9, 3.0, 0.34)
    tail = rake(0.9, 3.0, -0.10)
    s.hull(
        levels,
        [(-6.0, 0.955, tail), (-5.86, 0.99, tail), (-5.6, 1, None), (0, 1, None), (5.45, 1, None), (5.78, 0.985, lean), (5.93, 0.94, lean), (6.0, 0.88, lean)],
        front=lambda j: {0: "grey", 1: skirt, 2: "glass", 3: levels[3][2]}.get(j),
        back=lambda j: {0: "grey", 1: skirt, 2: "glass"}.get(j),
    )
    glazing(s, -5.5, 5.3, 1.268, (1.22, 2.46), 1.45)
    for x, w in ((4.85, 1.2), (0.55, 1.3), (-3.25, 1.3)):
        door(s, x, 1.272, (0.36, 2.44), w, sides=(-1,))
    for x in (3.35, -2.35):
        axle(s, x)
    if trim:
        s.both((-5.4, 5.2), (1.2, 1.281), (0.56, 0.62), "amber")
    else:
        # Lines wandering over the middle of the bus, like a route map.
        for x, z, mat in (
            ((-1.9, 0.0), (2.50, 2.57), "uniryellow"), ((-2.6, -0.7), (2.36, 2.43), "unirred"), ((-4.6, -2.9), (2.60, 2.67), "unirgreen"),
            ((-1.36, -1.28), (0.62, 2.40), "unirred"), ((-1.66, -1.58), (1.30, 2.55), "unirgreen"), ((-1.66, -1.0), (1.30, 1.37), "unirgreen"),
        ):
            s.both(x, (1.2, 1.283), z, mat)
    s.box((5.5, 5.75), (-0.92, 0.92), (2.38, 2.86), "black")  # sign housing; the map writes the text
    face_lights(s, 6.0)
    s.box((5.95, 6.03), (-0.55, 0.55), (0.60, 0.78), "grey")
    if gas:
        s.box((-4.6, -1.0), (-0.78, 0.78), (3.0, 3.24), "white", 0.1)  # gas tanks
        s.box((1.6, 3.4), (-0.7, 0.7), (3.0, 3.18), "white", 0.08)
    else:
        s.box((-1.2, 1.2), (-0.8, 0.8), (3.0, 3.16), "roofbox", 0.08)  # air conditioning
    mirrors(s, 6.0)
    return [s.finish()]


UNIR_LEVELS = [
    (0.30, 1.20, "dark"), (0.42, 1.265, "unirblue"), (1.16, 1.275, "glass"), (2.46, 1.262, "black"),
    (2.78, 1.235, "white"), (2.95, 1.10, "white"), (3.02, 0.80, "white"),
]


def unirbus():
    """Blue below, black around the windows, white on top, with a few lines in the network's colours."""
    return citybus(levels=UNIR_LEVELS, skirt="unirblue", trim=False)


def bus():
    return citybus(gas=True)


def bellows(s, x, top=2.92):
    """Folds reaching forward from the front of a rear section into the gap."""
    for k in range(6):
        a = x + k * 0.095
        s.box((a, a + 0.06), (-1.2, 1.2), (0.35, top), "steel")
        s.box((a + 0.06, a + 0.095), (-1.12, 1.12), (0.42, top - 0.08), "dark")


def articulated():
    f = Section("front")
    lean = rake(0.9, 3.0, 0.34)
    end = lambda j: {0: "grey", 1: "white", 2: "glass", 3: "black"}.get(j)
    f.hull(STCP_LEVELS, [(-5.05, 1, None), (4.5, 1, None), (4.83, 0.985, lean), (4.98, 0.94, lean), (5.05, 0.88, lean)], front=end)
    glazing(f, -4.9, 4.35, 1.268, (1.22, 2.46), 1.45)
    for x, w in ((3.9, 1.2), (-0.1, 1.3), (-4.0, 1.3)):
        door(f, x, 1.272, (0.36, 2.44), w, sides=(-1,))
    for x in (2.4, -2.55):
        axle(f, x)
    f.box((4.55, 4.80), (-0.92, 0.92), (2.38, 2.86), "black")
    f.box((-3.4, -0.4), (-0.78, 0.78), (3.0, 3.24), "white", 0.1)
    for y in (0.86, -0.86):
        f.box((4.95, 5.085), (y - 0.2, y + 0.2), (0.62, 0.80), "light_head")
    mirrors(f, 5.05)
    r = Section("rear")
    tail = rake(0.9, 3.0, -0.10)
    r.hull(STCP_LEVELS, [(-3.7, 0.955, tail), (-3.56, 0.99, tail), (-3.3, 1, None), (3.7, 1, None)], back=lambda j: {0: "grey", 1: "white", 2: "glass"}.get(j))
    glazing(r, -3.2, 3.5, 1.268, (1.22, 2.46), 1.45)
    door(r, 1.6, 1.272, (0.36, 2.44), 1.3, sides=(-1,))
    axle(r, -0.6)
    bellows(r, 3.7)
    for y in (0.88, -0.88):
        r.box((-3.74, -3.62), (y - 0.1, y + 0.1), (0.75, 1.15), "light_tail")
    for sec, x0, x1 in ((f, -4.95, 4.3), (r, -3.2, 3.6)):
        sec.both((x0, x1), (1.2, 1.281), (0.56, 0.62), "amber")
    return [f.finish(), r.finish()]


def doubledecker():
    s = Section("body")
    levels = [
        (0.30, 1.20, "grey"), (0.62, 1.265, "white"), (1.12, 1.275, "glass"), (2.05, 1.275, "stcpblue"), (2.55, 1.272, "glass"),
        (3.62, 1.245, "black"), (3.92, 1.16, "black"), (4.06, 0.90, "white"),
    ]
    lean = rake(1.0, 4.06, 0.55, 1.3)
    tail = rake(1.0, 4.06, -0.15)
    s.hull(
        levels,
        [(-6.85, 0.955, tail), (-6.7, 0.99, tail), (-6.45, 1, None), (0, 1, None), (6.05, 1, None), (6.5, 0.99, lean), (6.76, 0.95, lean), (6.85, 0.90, lean)],
        paint=lambda x, j: "stcpblue" if x > 6.05 and x < 6.5 and j in (1, 2, 4) else None,
        front=lambda j: {0: "grey", 1: "white", 2: "glass", 3: "black", 4: "glass"}.get(j),
        back=lambda j: {0: "grey", 1: "white", 2: "white", 3: "stcpblue"}.get(j),
    )
    glazing(s, -6.3, 5.9, 1.268, (1.12, 2.05), 1.5)
    glazing(s, -6.3, 5.9, 1.262, (2.55, 3.6), 1.5)
    for x in (5.55, 1.0):
        door(s, x, 1.272, (0.36, 2.04), 1.25, sides=(-1,))
    for x in (4.05, -3.35, -4.75):
        axle(s, x)
    s.both((-6.4, 5.9), (1.2, 1.281), (0.64, 0.69), "stcpgreen")
    for x, w, h in ((-5.9, 0.7, 0.30), (-1.6, 0.9, 0.36), (0.0, 0.6, 0.24), (2.6, 0.8, 0.30)):
        s.both((x - w / 2, x + w / 2), (1.2, 1.283), (0.66, 0.66 + h), "stcpgreen")
    s.box((6.35, 6.62), (-0.95, 0.95), (2.05, 2.52), "black")
    face_lights(s, 6.85)
    mirrors(s, 6.85)
    return [s.finish()]


def ecity():
    # Black flanks framed by a thin teal line; the blue wraps the white face.
    s = Section("body")
    levels = [
        (0.28, 1.20, "white"), (0.44, 1.265, "black"), (1.02, 1.275, "glass"), (2.52, 1.265, "black"),
        (2.92, 1.245, "stcpblue"), (3.10, 1.14, "stcpblue"), (3.20, 0.90, "dark"),
    ]
    lean = rake(0.9, 3.2, 0.26)
    tail = rake(0.9, 3.2, -0.06)
    s.hull(
        levels,
        [(-6.0, 0.965, tail), (-5.88, 0.99, tail), (-5.65, 1, None), (0, 1, None), (5.5, 1, None), (5.76, 0.99, lean), (5.93, 0.95, lean), (6.0, 0.89, lean)],
        paint=lambda x, j: "stcpblue" if 5.5 < x < 5.9 and j < 5 else None,
        front=lambda j: {0: "stcpblue", 1: "white", 2: "glass", 3: "black", 4: "black", 5: "black"}.get(j),
        back=lambda j: {0: "stcpblue", 1: "white", 2: "black"}.get(j),
    )
    glazing(s, -5.5, 4.3, 1.268, (1.10, 2.45), 1.6)
    for x, w in ((4.75, 1.2), (0.55, 1.3), (-3.6, 1.3)):
        door(s, x, 1.272, (0.34, 2.5), w, sides=(-1,))
    for x in (3.3, -2.45):
        axle(s, x)
    s.both((-5.4, 5.3), (1.2, 1.272), (2.74, 2.78), "teal")
    for x0, x1 in ((-5.4, -3.2), (-1.7, 2.5), (4.05, 5.3)):
        s.both((x0, x1), (1.2, 1.279), (0.52, 0.56), "teal")
    s.both((5.26, 5.30), (1.2, 1.279), (0.52, 2.78), "teal")
    s.box((5.55, 5.80), (-0.95, 0.95), (2.48, 2.94), "black")
    face_lights(s, 6.0, (0.78, 0.92))
    s.box((-4.8, 3.2), (-0.95, 0.95), (3.18, 3.36), "dark", 0.08)  # batteries
    mirrors(s, 6.0)
    return [s.finish()]


def chinese(length, doors, wheels):
    """The electric Zhongtong buses, long and short: a blue arch around a black windscreen, and a dark grille."""
    s = Section("body")
    h = length / 2
    levels = [
        (0.28, 1.20, "grey"), (0.50, 1.255, "white"), (1.00, 1.265, "glass"), (2.50, 1.255, "stcpblue"),
        (2.84, 1.235, "stcpblue"), (3.02, 1.12, "stcpblue"), (3.10, 0.85, "white"),
    ]
    lean = rake(0.9, 3.1, 0.30)
    tail = rake(0.9, 3.1, -0.08)
    s.hull(
        levels,
        [(-h, 0.96, tail), (-h + 0.13, 0.99, tail), (-h + 0.4, 1, None), (0, 1, None), (h - 0.55, 1, None), (h - 0.24, 0.985, lean), (h - 0.07, 0.94, lean), (h, 0.88, lean)],
        paint=lambda x, j: "stcpblue" if h - 0.55 < x < h - 0.1 and j in (1, 2) else None,
        front=lambda j: {0: "grey", 1: "white", 2: "glass", 3: "glass"}.get(j),
        back=lambda j: {0: "grey", 1: "white", 2: "stcpblue"}.get(j),
    )
    glazing(s, -h + 0.5, h - 0.7, 1.258, (1.00, 2.50), 1.5)
    for x, w in doors:
        door(s, x, 1.262, (0.34, 2.46), w, sides=(-1,))
    for x in wheels:
        axle(s, x, (0.30, 1.02))
    s.box((h - 0.05, h + 0.03), (-0.62, 0.62), (0.56, 0.88), "black")
    s.box((h, h + 0.04), (-0.5, 0.5), (0.70, 0.74), "silver")
    s.box((h - 0.45, h - 0.20), (-0.95, 0.95), (2.44, 2.90), "black")
    face_lights(s, h, (0.60, 0.76), 0.92)
    s.box((-h * 0.7, h * 0.25), (-0.85, 0.85), (3.08, 3.28), "white", 0.08)  # batteries
    mirrors(s, h)
    return [s.finish()]


def zhongtong():
    return chinese(12.0, ((4.8, 1.2), (0.4, 1.3), (-3.5, 1.3)), (3.3, -2.45))


def mini():
    return chinese(8.5, ((3.1, 1.0), (-0.3, 1.3)), (1.85, -2.3))


def metrobus():
    levels = [
        (0.28, 1.20, "silver"), (0.44, 1.265, "mbyellow"), (0.60, 1.27, "silver"), (0.80, 1.275, "glass"), (2.55, 1.262, "mbyellow"),
        (2.70, 1.24, "silver"), (3.05, 1.14, "silver"), (3.24, 0.98, "silver"), (3.30, 0.70, "silver"),
    ]
    end = lambda j: {0: "silver", 1: "silver", 2: "black", 3: "glass", 4: "black"}.get(j)
    out = []
    f = Section("front")
    lean = rake(0.8, 3.3, 0.5)
    f.hull(levels, [(-5.05, 1, None), (4.4, 1, None), (4.8, 0.985, lean), (4.98, 0.94, lean), (5.05, 0.87, lean)], front=end)
    glazing(f, -4.9, 4.2, 1.268, (0.80, 2.55), 1.55)
    for x in (3.55, 0.2, -3.6):
        door(f, x, 1.272, (0.34, 2.5), 1.3)
    f.box((4.5, 4.73), (-0.95, 0.95), (2.46, 2.94), "black")
    r = Section("rear")
    tail = rake(0.8, 3.3, -0.12)
    r.hull(levels, [(-3.7, 0.94, tail), (-3.55, 0.99, tail), (-3.2, 1, None), (3.7, 1, None)], back=end)
    glazing(r, -3.1, 3.5, 1.268, (0.80, 2.55), 1.55)
    door(r, 0.9, 1.272, (0.34, 2.5), 1.3)
    bellows(r, 3.7, 3.18)
    for sec, xs in ((f, (2.0, -2.2)), (r, (-1.4,))):
        for x in xs:
            sec.both((x - 0.62, x + 0.62), (1.15, 1.281), (0.30, 1.04), "black")
            sec.wheel(x, 1.288, 0.48, 0.28)
    for y in (0.88, -0.88):
        f.box((4.97, 5.075), (y - 0.18, y + 0.18), (0.62, 0.76), "light_head")
        r.box((-3.74, -3.62), (y - 0.1, y + 0.1), (0.7, 1.2), "light_tail")
    out += [f.finish(), r.finish()]
    return out


def eurotram():
    # Dark underskirt, yellow bands under and over deep black windows, silver roof.
    levels = [
        (0.22, 1.24, "dark"), (0.80, 1.315, "dark"), (0.98, 1.325, "metroyellow"), (1.16, 1.325, "glass"), (2.52, 1.30, "metroyellow"),
        (2.80, 1.26, "dark"), (3.02, 1.12, "silver"), (3.14, 0.86, "silver"), (3.17, 0.45, "silver"),
    ]
    out = []
    for name, half, doors in (("long", 3.6, (-1.95, 1.95)), ("short", 1.2, ())):
        s = Section(name)
        s.hull(levels, [(-half, 0.97, None), (-half + 0.1, 1, None), (half - 0.1, 1, None), (half, 0.97, None)], front=lambda j: "black", back=lambda j: "black")
        glazing(s, -half + 0.15, half - 0.15, 1.318, (1.16, 2.52), 1.2)
        for x in doors:
            door(s, x, 1.322, (0.34, 2.62), 1.35, frame="dark")
        # Gangway bellows, half in each neighbour's gap.
        for side in (1, -1):
            a, b = sorted((side * half, side * (half + 0.09)))
            s.box((a, b), (-1.16, 1.16), (0.35, 2.95), "black")
        if name == "long":
            s.box((-2.7, -0.5), (-0.62, 0.62), (3.15, 3.42), "roofbox", 0.08)
            s.box((0.6, 2.7), (-0.62, 0.62), (3.15, 3.36), "roofbox", 0.08)
        else:
            for x in (-0.72, 0.72):
                s.wheel(x, 0.86, 0.33, 0.13, "dark", 14)
            s.both((-1.05, 1.05), (1.2, 1.335), (0.24, 0.78), "dark")
            pantograph(s, 0.0, 3.17, 4.35)
        out.append(s.finish())
    cab = Section("cab")
    lean = rake(1.0, 3.17, 1.35, 1.9)
    tuck = lambda k: (lambda z: k * lean(z) - (0.18 * k if z < 0.5 else 0))
    cab.hull(
        levels,
        [(-1.9, 1, None), (0.2, 1, None), (0.75, 0.995, tuck(0.12)), (1.2, 0.965, tuck(0.4)), (1.55, 0.89, tuck(0.7)), (1.78, 0.77, tuck(0.92)), (1.9, 0.62, tuck(1.0))],
        paint=lambda x, j: ("grey" if j < 3 else "glass" if j < 5 else None) if x > 1.0 else ("glass" if j == 4 and x > 0.7 else None),
        front=lambda j: "grey" if j < 3 else "glass" if j < 6 else "dark",
    )
    cab.both((-0.9, -0.8), (1.27, 1.324), (1.16, 2.52), "black")
    cab.both((0.62, 0.86), (1.33, 1.5), (1.75, 2.15), "dark")
    for y in (0.84, -0.84):
        cab.box((1.56, 1.80), (y - 0.16, y + 0.16), (0.72, 0.86), "light_head")
    for x in (-0.95, 0.45):
        cab.wheel(x, 0.86, 0.33, 0.13, "dark", 14)
    out.append(cab.finish())
    return out


def pantograph(s, x, z0, z1):
    mid = (z0 + z1) / 2
    s.box((x - 0.5, x + 0.5), (-0.5, 0.5), (z0, z0 + 0.1), "roofbox")
    for y in (0.35, -0.35):
        for a, b in (((x + 0.35, z0 + 0.1), (x - 0.55, mid)), ((x - 0.55, mid), (x + 0.25, z1))):
            t = 0.03
            s.face([(a[0], y - t, a[1]), (b[0], y - t, b[1]), (b[0], y + t, b[1]), (a[0], y + t, a[1])], "dark")
            s.face([(a[0], y + t, a[1]), (b[0], y + t, b[1]), (b[0], y - t, b[1]), (a[0], y - t, a[1])], "dark")
            s.face([(a[0], y, a[1] - t), (b[0], y, b[1] - t), (b[0], y, b[1] + t), (a[0], y, a[1] + t)], "dark")
            s.face([(a[0], y, a[1] + t), (b[0], y, b[1] + t), (b[0], y, b[1] - t), (a[0], y, a[1] - t)], "dark")
    s.box((x + 0.15, x + 0.38), (-0.8, 0.8), (z1, z1 + 0.05), "dark")


def cp3400():
    # Silver body, black window band, yellow ends and doors with a red arc, dark roof.
    levels = [
        (0.55, 1.36, "cpnavy"), (0.95, 1.50, "silver"), (1.95, 1.54, "glass"), (2.95, 1.53, "silver"), (3.35, 1.46, "cpnavy"),
        (3.68, 1.22, "cpnavy"), (3.86, 0.82, "cpnavy"), (3.90, 0.4, "cpnavy"),
    ]
    out = []

    def fittings(s, doors, x0, x1):
        glazing(s, x0, x1, 1.532, (1.95, 2.95), 1.7, "silver", 0.22)
        for x in doors:
            s.both((x - 1.25, x + 1.25), (1.46, 1.549), (0.97, 3.30), "cpyellow")
            s.both((x - 1.12, x - 0.80), (1.50, 1.555), (0.99, 2.9), "cpred")
            door(s, x + 0.1, 1.552, (0.99, 3.12), 1.4, frame="cpyellow")

    mid = Section("mid")
    mid.hull(levels, [(-8.15, 0.97, None), (-8.0, 1, None), (8.0, 1, None), (8.15, 0.97, None)], front=lambda j: "black", back=lambda j: "black")
    fittings(mid, (-4.1, 4.1), -7.8, 7.8)
    for x in (-5.9, 5.9):
        mid.bogie(x)
    mid.box((-5.5, -1.5), (-0.9, 0.9), (3.86, 4.14), "roofbox", 0.12)
    mid.box((1.5, 5.5), (-0.9, 0.9), (3.86, 4.14), "roofbox", 0.12)
    out.append(mid.finish())

    cab = Section("cab")
    lean = rake(1.7, 3.9, 1.25, 1.5)
    k = lambda f: (lambda z: f * lean(z))
    cab.hull(
        levels,
        [(-8.3, 0.97, None), (-8.15, 1, None), (6.0, 1, None), (7.0, 0.995, k(0.25)), (7.7, 0.97, k(0.65)), (8.1, 0.92, k(0.9)), (8.3, 0.85, k(1.0))],
        paint=lambda x, j: ("cpyellow" if j in (1, 3) or (j == 2 and x > 7.4) else None) if x > 6.0 else None,
        front=lambda j: {0: "cpnavy", 1: "cpyellow", 2: "glass", 3: "glass", 4: "black"}.get(j),
        back=lambda j: "black",
    )
    fittings(cab, (-3.6, 2.4), -8.0, 5.8)
    cab.box((8.24, 8.36), (-0.95, 0.95), (1.55, 1.98), "black")
    cab.box((8.28, 8.42), (-0.62, 0.62), (0.62, 1.12), "under")
    for y in (1.02, -1.02):
        cab.box((8.22, 8.36), (y - 0.18, y + 0.18), (1.32, 1.56), "light_head")
    for x in (-6.0, 5.4):
        cab.bogie(x)
    cab.box((-5.0, 0.5), (-0.9, 0.9), (3.86, 4.14), "roofbox", 0.12)
    pantograph(cab, 2.6, 3.90, 5.1)
    out.append(cab.finish())
    return out


def alfa():
    # Silver with a black window band edged in lime; a long low nose.
    levels = [
        (0.42, 1.20, "dark"), (0.85, 1.38, "silver"), (1.75, 1.45, "lime"), (1.83, 1.45, "glass"), (2.62, 1.42, "lime"), (2.70, 1.415, "silver"),
        (3.20, 1.30, "silver"), (3.52, 1.04, "silver"), (3.70, 0.62, "silver"), (3.73, 0.3, "silver"),
    ]
    out = []
    mid = Section("mid")
    mid.hull(levels, [(-12.8, 0.97, None), (-12.65, 1, None), (12.65, 1, None), (12.8, 0.97, None)], front=lambda j: "black", back=lambda j: "black")
    glazing(mid, -11.0, 11.0, 1.44, (1.83, 2.62), 1.85, "black", 0.3)
    for x in (-11.8, 11.8):
        door(mid, x, 1.44, (0.9, 2.95), 0.85, frame="silver", leaves=1)
    for x in (-9.2, 9.2):
        mid.bogie(x)
    mid.box((-4, 1), (-0.7, 0.7), (3.70, 3.90), "grey", 0.12)
    mid.both((-6.8, 6.8), (1.2, 1.37), (0.44, 0.84), "dark")
    out.append(mid.finish())
    cab = Section("cab")
    # The nose: narrower and lower towards the tip.
    nose = rake(0.7, 3.73, 4.6, 1.15)
    k = lambda f: (lambda z: f * nose(z))
    cab.hull(
        levels,
        [(-13.65, 0.97, None), (-13.5, 1, None), (8.6, 1, None), (9.8, 0.99, k(0.10)), (11.0, 0.96, k(0.34)), (12.0, 0.9, k(0.60)), (12.8, 0.80, k(0.82)), (13.35, 0.66, k(0.95)), (13.65, 0.48, k(1.0))],
        paint=lambda x, j: ("glass" if 4 <= j <= 7 and 10.2 < x < 12.6 else "silver" if j in (2, 3, 4) and x > 11.6 else None),
        front=lambda j: "dark" if j == 0 else "glass" if j in (6, 7) else "silver",
        back=lambda j: "black",
    )
    glazing(cab, -12.0, 8.2, 1.44, (1.83, 2.62), 1.85, "black", 0.3)
    door(cab, 7.0, 1.44, (0.9, 2.95), 0.85, frame="silver", leaves=1)
    for y in (0.62, -0.62):
        cab.box((12.75, 13.05), (y - 0.16, y + 0.16), (1.28, 1.42), "light_head")
    for x in (-9.6, 8.4):
        cab.bogie(x)
    cab.both((-7.2, 6.0), (1.2, 1.37), (0.44, 0.84), "dark")
    pantograph(cab, -8.0, 3.73, 5.0)
    out.append(cab.finish())
    return out


def intercidades():
    out = []
    # Siemens 5600: grey body between red cabs, slanted ends.
    levels = [
        (0.95, 1.40, "dark"), (1.25, 1.50, "grey"), (2.35, 1.50, "grey"), (3.05, 1.44, "grey"), (3.55, 1.30, "steel"), (3.85, 1.05, "steel"), (3.88, 0.5, "steel"),
    ]
    loco = Section("loco")
    lean = lambda f: (lambda z: -f * (0.25 * max(0, 1.7 - z) + 1.05 * max(0, (z - 2.0) / 1.88)))
    aft = lambda f: (lambda z: -lean(f)(z))
    ends = [(9.0, 0.985, 0.55), (9.4, 0.95, 0.9), (9.55, 0.90, 1.0)]
    loco.hull(
        levels,
        [(-x, w, aft(f)) for x, w, f in reversed(ends)] + [(-8.0, 1, None), (-6.6, 1, None), (6.6, 1, None), (8.0, 1, None)] + [(x, w, lean(f)) for x, w, f in ends],
        paint=lambda x, j: "red" if abs(x) > 6.6 and j > 0 else None,
        front=lambda j: {0: "dark", 2: "glass", 3: "red"}.get(j, "red"),
        back=lambda j: {0: "dark", 2: "glass", 3: "red"}.get(j, "red"),
    )
    loco.both((7.35, 8.15), (1.42, 1.512), (2.35, 3.0), "glass")
    loco.both((-8.15, -7.35), (1.42, 1.512), (2.35, 3.0), "glass")
    loco.both((-6.2, 6.2), (1.40, 1.508), (2.75, 3.02), "dark")
    for x in (6.0, -6.0):
        loco.bogie(x, 0.57, 0.95)
    loco.box((-2.6, 2.6), (-1.15, 1.15), (0.35, 0.95), "under")
    for e in (1, -1):
        for y in (0.95, -0.95):
            a, b = sorted((e * 9.42, e * 9.60))
            loco.box((a, b), (y - 0.16, y + 0.16), (1.50, 1.68), "light_head" if e > 0 else "light_tail")
            a, b = sorted((e * 9.3, e * 9.8))
            loco.box((a, b), (y - 0.18, y + 0.18), (0.95, 1.2), "under")
    pantograph(loco, 5.2, 3.88, 5.1)
    loco.box((-5, 3), (-0.7, 0.7), (3.86, 4.05), "steel", 0.1)
    out.append(loco.finish())
    levels = [
        (0.80, 1.36, "dark"), (1.10, 1.42, "silver"), (1.95, 1.42, "lime"), (2.03, 1.42, "glass"), (2.95, 1.41, "silver"),
        (3.35, 1.32, "grey"), (3.85, 0.95, "grey"), (4.02, 0.5, "grey"),
    ]
    coach = Section("coach")
    coach.hull(levels, [(-13.05, 0.97, None), (-12.9, 1, None), (12.9, 1, None), (13.05, 0.97, None)], front=lambda j: "black", back=lambda j: "black")
    glazing(coach, -11.0, 11.0, 1.41, (2.03, 2.95), 2.0, "black", 0.35)
    for x in (-12.0, 12.0):
        door(coach, x, 1.412, (1.12, 3.15), 0.85, frame="silver", leaves=1)
    for x in (-9.2, 9.2):
        coach.bogie(x)
    coach.box((-5.5, 5.5), (-1.2, 1.2), (0.45, 0.82), "under")
    out.append(coach.finish())
    return out


def tram():
    """The two-axle-truck Brill 28 cars of lines 1, 18 and 22: ochre below, cream above, a lantern roof and a trolley pole."""
    s = Section("body")
    levels = [
        (0.62, 1.10, "tramochre"), (0.95, 1.18, "tramochre"), (1.62, 1.20, "tramcream"), (1.72, 1.20, "glass"), (2.56, 1.19, "tramcream"),
        (2.86, 1.20, "tramroof"), (2.98, 1.02, "tramroof"), (3.06, 0.70, "tramroof"), (3.08, 0.40, "tramroof"),
    ]
    # Platforms at both ends, rounded and a little narrower than the saloon.
    ends = [(3.55, 1.0), (4.15, 0.93), (4.45, 0.80), (4.62, 0.60), (4.70, 0.42)]
    stations = [(-x, w, None) for x, w in reversed(ends)] + [(x, w, None) for x, w in ends]
    s.hull(levels, stations)
    # Saloon windows between cream posts, each with a wooden sash.
    glazing(s, -3.0, 3.0, 1.205, (1.72, 2.56), 0.75, "tramcream", 0.13)
    s.both((-3.0, 3.0), (1.17, 1.212), (2.26, 2.31), "tramwood")
    s.both((-3.05, 3.05), (1.17, 1.222), (1.60, 1.68), "tramwood")
    s.both((-3.05, 3.05), (1.15, 1.212), (0.92, 0.96), "tramcream")
    for x in (3.35, -3.35):
        s.both((x - 0.42, x + 0.42), (1.14, 1.222), (0.66, 2.62), "tramwood")
        for a, b in ((x - 0.34, x - 0.03), (x + 0.03, x + 0.34)):
            s.both((a, b), (1.2, 1.232), (1.62, 2.50), "glass")
        s.both((x - 0.40, x + 0.40), (1.02, 1.36), (0.36, 0.42), "under")  # step
        for d in (-0.40, 0.36):
            s.both((x + d, x + d + 0.04), (1.02, 1.36), (0.36, 0.70), "under")
    for e in (1, -1):
        def ahead(x, y, z, mat):
            s.box(tuple(sorted((e * x[0], e * x[1]))), y, z, mat)
        # Posts between the three front windows.
        for y in (0.50, -0.50):
            ahead((4.55, 4.72), (y - 0.05, y + 0.05), (1.62, 2.60), "tramcream")
        for y in (1.08, -1.08):
            ahead((4.16, 4.24), (y - 0.05, y + 0.05), (1.62, 2.60), "tramcream")
        ahead((4.55, 4.80), (-0.16, 0.16), (1.12, 1.44), "brass")
        ahead((4.78, 4.83), (-0.12, 0.12), (1.16, 1.40), "light_head" if e > 0 else "steel")
        for y in (0.62, -0.62):
            ahead((4.50, 4.64), (y - 0.05, y + 0.05), (1.06, 1.16), "light_tail")
        ahead((4.60, 4.74), (-0.62, 0.62), (2.60, 2.84), "black")  # board; the map writes the text
        ahead((4.40, 4.84), (-0.55, 0.55), (0.52, 0.66), "steel")  # bumper
        ahead((4.05, 4.62), (-0.95, 0.95), (0.20, 0.32), "under")  # lifeguard
        for y in (0.85, -0.85):
            ahead((4.05, 4.12), (y - 0.03, y + 0.03), (0.30, 0.66), "under")
    # Lantern roof with its small windows, and an overhanging hood at each end.
    s.box((-3.5, 3.5), (-0.56, 0.56), (3.04, 3.30), "tramcream")
    s.both((-3.3, 3.3), (0.55, 0.57), (3.11, 3.24), "glass")
    s.box((-3.75, 3.75), (-0.66, 0.66), (3.30, 3.38), "tramroof", 0.06)
    for k in range(9):
        x = -3.3 + 6.6 * k / 8
        s.both((x - 0.05, x + 0.05), (0.55, 0.578), (3.08, 3.28), "tramcream")
    # Truck.
    s.box((-1.9, 1.9), (-0.62, 0.62), (0.42, 0.66), "under")
    s.both((-1.85, 1.85), (0.80, 0.90), (0.34, 0.52), "under")
    for x in (-1.15, 1.15):
        s.wheel(x, 0.78, 0.40, 0.11, "dark", 14)
        s.both((x - 0.18, x + 0.18), (0.88, 0.98), (0.28, 0.58), "dark")
    # Trolley pole, trailing up and back to the wire.
    s.box((-0.25, 0.25), (-0.22, 0.22), (3.38, 3.52), "dark")
    a, b, t = (0.1, 3.5), (-4.2, 5.5), 0.035
    around = [(-t, 0), (0, -t), (t, 0), (0, t)]
    for (y0, z0), (y1, z1) in zip(around, around[1:] + around[:1]):
        s.face([(a[0], y0, a[1] + z0), (b[0], y0, b[1] + z0), (b[0], y1, b[1] + z1), (a[0], y1, a[1] + z1)], "dark")
    return [s.finish()]


def traveller():
    return build_traveller(material)


def alien():
    return build_alien(material)


def dragon():
    return build_dragon(material)


BUILDERS = {f.__name__: f for f in (bus, citybus, unirbus, articulated, doubledecker, ecity, zhongtong, mini, metrobus, tram, eurotram, cp3400, alfa, intercidades, traveller, alien, dragon)}


def preview(objects, folder, name):
    """A quick side-and-front picture, for checking by eye."""
    offset = 0.0
    if name in ("traveller", "alien", "dragon"):
        return portrait(folder, name)
    for o in sorted(objects, key=lambda o: o.name):
        o.location.x = offset - o.dimensions.x / 2
        offset -= o.dimensions.x + 1.0
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_cavity = True
    scene.render.resolution_x, scene.render.resolution_y = 1300, 420
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = min(-offset, 34) * 0.95 + 1.5
    cam.data.clip_end = 500
    a, b = math.radians(-38), math.radians(20)
    centre = (max(offset, -34) / 2, 0, 1.8)
    d = (math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b))
    cam.location = [centre[i] + d[i] * 120 for i in range(3)]
    cam.rotation_euler = (math.pi / 2 - b, 0, a + math.pi / 2)
    scene.render.filepath = os.path.join(folder, name + ".png")
    bpy.ops.render.render(write_still=True)


def portrait(folder, name):
    """A picture of an Avatar from in front, for checking by eye, and for its card in the menu."""
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = scene.render.resolution_y = 480
    scene.render.film_transparent = True
    scene.view_settings.view_transform = "Standard"
    world = scene.world = bpy.data.worlds.new("world")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.9, 0.95, 1, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.75
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2.6
    sun.rotation_euler = (0.7, 0.25, 1.0)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    high = {"traveller": 1.9, "alien": 1.4, "dragon": 1.75}[name]
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = high * 1.12
    a, b = math.radians(24), math.radians(8)
    cam.location = [math.cos(b) * math.cos(a) * 20, math.cos(b) * math.sin(a) * 20, high / 2 + math.sin(b) * 20]
    cam.rotation_euler = (math.pi / 2 - b, 0, a + math.pi / 2)
    scene.render.filepath = os.path.join(folder, name + ".png")
    bpy.ops.render.render(write_still=True)


def main():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    folder = None
    if "--preview" in args:
        i = args.index("--preview")
        folder = args[i + 1]
        del args[i:i + 2]
    target = os.path.join(ROOT, "public", "models")
    os.makedirs(target, exist_ok=True)
    for name in args or BUILDERS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        objects = BUILDERS[name]()
        for o in objects:
            for part in (o, *o.children_recursive):
                part.select_set(True)
        bpy.ops.export_scene.gltf(filepath=os.path.join(target, name + ".glb"), export_format="GLB", use_selection=True, export_yup=True, export_apply=False)
        print("BUILT", name, [(o.name, len(o.data.polygons), tuple(round(d, 2) for d in o.dimensions)) for o in objects])
        if folder:
            preview(objects, folder, name)


main()
