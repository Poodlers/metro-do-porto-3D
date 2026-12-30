"""What the models of landmarks share: stone, colours, a compact GLB and pictures to check them by."""
import gzip
import json
import math
import os
import random
import struct

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

rng = random.Random(1809)


def linear(h):
    return Vector([(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))])


class Stone:
    """Granite, a face at a time, each block in a slightly different tone."""

    def __init__(self):
        self.verts, self.faces, self.tones, self.hues = [], [], [], []
        # The colour of the faces to come, for models of several materials.
        self.hue = None

    def face(self, pts, tone=1.0):
        i = len(self.verts)
        self.verts += [Vector(p) for p in pts]
        self.faces.append(tuple(range(i, i + len(pts))))
        self.tones.append(tone)
        self.hues.append(self.hue)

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
        if self.hue:
            attr = mesh.attributes.new("hue", "FLOAT_VECTOR", "FACE")
            attr.data.foreach_set("vector", [c for h in self.hues for c in linear(h)])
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


def paint(shades):
    """Colours every corner. `shades` lists objects, each with a function that takes a place, its normal and how much
    of the sky it sees, and returns a colour. The tone and hue of a face are multiplied into it."""
    everything = bmesh.new()
    for o, _ in shades:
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

    for o, shade_of in shades:
        mesh = o.data
        tone, hue = mesh.attributes.get("tone"), mesh.attributes.get("hue")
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
            if hue:
                shade = hue.data[poly.index].vector * shade
            for i in poly.loop_indices:
                n, v = normals[i], corners[i]
                key = (v, round(n[0], 1), round(n[1], 1), round(n[2], 1))
                if key not in known:
                    n, p = Vector(n), places[v]
                    known[key] = shade_of(p, n, open_sky(p, n))
                colors[i, :3] = known[key] * shade
        color.data.foreach_set("color", np.minimum(colors, 1).ravel())
        mesh.color_attributes.active_color = color
        for name in ("tone", "hue"):
            if name in mesh.attributes:
                mesh.attributes.remove(mesh.attributes[name])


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


def preview(folder, views, only=()):
    """Pictures to compare with photographs: all `views`, or `only` some. Each is where from, where to, how wide and its size."""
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
    for name, (at, to, angle, size) in views.items():
        if only and name not in only:
            continue
        cam.location = at
        cam.rotation_euler = (Vector(to) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
        cam.data.angle = math.radians(angle)
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = os.path.join(folder, name + ".png")
        bpy.ops.render.render(write_still=True)
