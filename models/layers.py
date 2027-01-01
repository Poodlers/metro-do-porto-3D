"""Writes GLBs, and tells faces that lie on top of each other apart.

  python models/layers.py public/models/FILE.glb ...

Where two faces share a plane, a graphics card cannot tell which is in front and flickers between both. Of such faces the one built later
is to be seen: a roof goes on after the walls with their lid. Each face gets a layer, higher than those of all it lies on, and keeps it as
what its colour lacks to be opaque: 255 is layer 0, 254 is layer 1. src/client/landmarks.ts draws higher layers a little nearer.
Called by itself it does this to models that are there already. Needs numpy only, which Blender has too.
"""
import collections
import gzip
import json
import os
import struct
import sys

import numpy as np

# Metres between faces that are still taken to share a plane, and the square metres they have to share.
GAP, LEAST = 0.012, 0.03
CELL = 6.0
MOST = 60
ROW = np.dtype([("p", "<u2", 4), ("n", "i1", 4), ("c", "u1", 4)])


def shared(a, b):
    """How much of triangle `b` is within `a`, both flat."""
    turned = lambda t: t if (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) > 0 else t[::-1]
    a, out = turned(a), turned(b)
    for i in range(3):
        (x, y), (u, v) = a[i], a[(i + 1) % 3]
        far = [(u - x) * (q - y) - (v - y) * (p - x) for p, q in out]
        last, out = out, []
        for k, (p, q) in enumerate(last):
            if (far[k] >= 0) != (far[k - 1] >= 0):
                f = far[k - 1] / (far[k - 1] - far[k])
                out.append((last[k - 1][0] + (p - last[k - 1][0]) * f, last[k - 1][1] + (q - last[k - 1][1]) * f))
            if far[k] >= 0:
                out.append((p, q))
        if len(out) < 3:
            return 0
    return abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(out, out[1:] + out[:1]))) / 2


def stacked(at, color, lit):
    """Pairs of faces that lie on each other and look different, the earlier one first. `at` has three corners for each, and `lit` is
    which way it faces for the light."""
    normal = np.cross(at[:, 1] - at[:, 0], at[:, 2] - at[:, 0])
    size = np.linalg.norm(normal, axis=1)
    normal /= np.maximum(size, 1e-9)[:, None]
    # Either side of a plane is the same plane.
    lead = np.take_along_axis(normal, np.argmax(np.abs(normal) > 0.3, 1)[:, None], 1)
    turn = np.where(lead < 0, -1, 1)
    normal *= turn
    lit = lit * turn
    low, high, middle = at.min(1), at.max(1), at.mean(1)
    cells = collections.defaultdict(list)
    for i in np.flatnonzero(size > 2 * LEAST):
        a, b = np.floor(low[i] / CELL).astype(int), np.floor(high[i] / CELL).astype(int)
        # Twice, since a direction may be at the edge between two.
        ways = {(0, *np.round(normal[i] * 12).astype(int)), (1, *np.floor(normal[i] * 12 + 0.25).astype(int))}
        for x in range(a[0], b[0] + 1):
            for y in range(a[1], b[1] + 1):
                for z in range(a[2], b[2] + 1):
                    for way in ways:
                        cells[x, y, z, way].append(i)
    seen = set()
    for group in cells.values():
        group = np.array(group)
        for k, i in enumerate(group[:-1]):
            rest = group[k + 1:]
            near = (np.abs(normal[rest] @ normal[i]) > 0.9995) & (np.abs((middle[rest] - middle[i]) @ normal[i]) < GAP)
            near &= np.all(low[rest] < high[i] + 0.01, axis=1) & np.all(high[rest] > low[i] - 0.01, axis=1)
            for j in rest[near]:
                if (i, j) in seen:
                    continue
                seen.add((i, j))
                if np.abs(color[i] - color[j]).max() < 3 and np.abs(lit[i] - lit[j]).max() < 0.05:
                    continue
                main = int(np.argmax(np.abs(normal[i])))
                flat = [q for q in range(3) if q != main]
                if shared(at[i][:, flat].tolist(), at[j][:, flat].tolist()) / abs(normal[i][main]) > LEAST:
                    yield i, j


def layers(parts):
    """The layer of each face of each part."""
    at = np.concatenate([(rows["p"][:, :3] / 65535 * size + low)[faces] for _, rows, faces, low, size in parts])
    color = np.concatenate([rows["c"][:, :3].astype(float)[faces].mean(1) for _, rows, faces, _, _ in parts])
    lit = np.concatenate([rows["n"][:, :3].astype(float)[faces].mean(1) / 127 for _, rows, faces, _, _ in parts])
    out = np.zeros(len(at), int)
    pairs = sorted(stacked(at, color, lit), key=lambda p: (p[1], p[0]))
    for i, j in pairs:
        out[j] = max(out[j], min(MOST, out[i] + 1))
    print("LAYERS", len(pairs), "pairs, highest", out.max(initial=0))
    return np.split(out, np.cumsum([len(p[2]) for p in parts])[:-1])


def write(path, parts):
    """Writes a GLB with short numbers (KHR_mesh_quantization). A part has a name, rows of ROW, faces, where it starts and its size."""
    blob, views, accessors, meshes, nodes = bytearray(), [], [], [], []

    def add(data, target, kind, component, **more):
        while len(blob) % 4:
            blob.append(0)
        stride = {"byteStride": data.strides[0]} if target == 34962 else {}
        views.append({"buffer": 0, "byteOffset": len(blob), "byteLength": data.nbytes, "target": target, **stride})
        blob.extend(data.tobytes())
        accessors.append({"bufferView": len(views) - 1, "componentType": component, "count": len(data), "type": kind, **more})
        return len(accessors) - 1

    for (name, rows, faces, low, size), layer in zip(parts, layers(parts)):
        row = rows[faces.reshape(-1)].copy()
        row["c"][:, 3] = 255 - np.repeat(layer, 3)
        rows, index = np.unique(row, return_inverse=True)
        # In the order they are drawn, which also packs better.
        order, first = np.unique(index, return_index=True)
        rank = np.empty(len(rows), np.int64)
        rank[order[np.argsort(first)]] = np.arange(len(order))
        rows, corners = rows[order[np.argsort(first)]], rank[index]
        short = len(rows) < 65536
        at = {
            "POSITION": add(rows["p"].copy(), 34962, "VEC3", 5123, normalized=True, min=[int(x) for x in rows["p"][:, :3].min(0)], max=[int(x) for x in rows["p"][:, :3].max(0)]),
            "NORMAL": add(rows["n"].copy(), 34962, "VEC3", 5120, normalized=True),
            "COLOR_0": add(rows["c"].copy(), 34962, "VEC4", 5121, normalized=True),
        }
        meshes.append({"name": name, "primitives": [{"attributes": at, "indices": add(corners.astype("<u2" if short else "<u4"), 34963, "SCALAR", 5123 if short else 5125)}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "translation": [float(x) for x in low], "scale": [size] * 3})
        print("BUILT", name, len(faces), "triangles", len(rows), "vertices")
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


def read(path):
    """The parts of a model that `write` has written."""
    with open(path, "rb") as f:
        data = f.read()
    long = struct.unpack("<I", data[12:16])[0]
    head, blob = json.loads(data[20:20 + long]), data[28 + long:]

    def get(i, kind):
        a = head["accessors"][i]
        return np.frombuffer(blob, kind, a["count"], head["bufferViews"][a["bufferView"]]["byteOffset"])

    parts = []
    for node in head["nodes"]:
        made = head["meshes"][node["mesh"]]["primitives"][0]
        at = made["attributes"]
        rows = np.zeros(head["accessors"][at["POSITION"]]["count"], ROW)
        for field, name, kind in (("p", "POSITION", "<u2"), ("n", "NORMAL", "i1"), ("c", "COLOR_0", "u1")):
            rows[field] = get(at[name], np.dtype((kind, 4)))
        faces = get(made["indices"], "<u2" if head["accessors"][made["indices"]]["componentType"] == 5123 else "<u4").reshape(-1, 3)
        parts.append((node["name"], rows, faces, np.array(node["translation"]), node["scale"][0]))
    return parts


if __name__ == "__main__":
    for file in sys.argv[1:]:
        print(file)
        write(file, read(file))
