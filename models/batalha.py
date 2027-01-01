"""The Praça da Batalha, with the Teatro Nacional São João, the Cinema Batalha, its palace and the stairs up from São Bento station.

  blender --background --factory-startup --python models/batalha.py -- [--preview DIR [view ...]]

Our own model. The outlines come from OpenStreetMap, by way of src/client/batalha.json, and the ground from models/hill_batalha.py. The
theatre, the cinema, the palace, the monument and the Moov hotel follow photographs; the other fronts are a likeness. The church of Santo
Ildefonso is in models/catarina.py. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from catarina import IRON, LEAD, SHOP, WHITE, house, level, lifted, pane, parasol, rail, roofed, table  # noqa: E402
from masonry import DARK, GRANITE, PALE, arch, balusters, figure, lay, letters, model, prism, rod, sides, tube, urn, wider  # noqa: E402
from people import shopper  # noqa: E402
from sculpt import rng  # noqa: E402
from slopes import ground, seen, settled  # noqa: E402
from terrain import ROOT, tree  # noqa: E402

with open(os.path.join(ROOT, "src", "client", "batalha.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
# Where its model starts from.
HERE = DATA["start"]
STONE, ROSE, BRONZE, RED, GLASS = "#c9bda3", "#b5606a", "#3c4742", "#b8323a", "#57707c"


def on(x, y, up=0.0):
    return Vector((x, y, ground(x, y) + up))


def theatre(s, h):
    """The Teatro Nacional São João, by José Marques da Silva, of 1920."""
    ring, top = h["ring"], 20.4
    prism(s, ring, -9, top, STONE, lid=False)
    lay(s, ring, top - 0.2, LEAD)
    (west, _), (east, _), (front, wide), (back, _) = (sides(s, ring)[k] for k in (3, 1, 2, 0))
    for w, long in sides(s, ring):
        w.box(0, 0, long + 0.3, 0.9, 0, 0.35, STONE, 0.93)
        for z in (1.6, 2.4, 3.2, 4.0, 4.8):
            w.box(0, z, long, 0.06, 0, 0.03, STONE, 0.8)
        w.box(0, 5.7, long + 0.3, 0.45, 0, 0.35, STONE, 1.04)
        w.box(0, 14.9, long + 0.3, 0.4, 0, 0.3, STONE, 1.04)
        w.box(0, 17.4, long + 1.2, 0.35, 0, 0.7, STONE)
        w.box(0, 17.75, long + 2.0, 0.45, 0, 1.15, STONE, 1.05)
        w.box(0, 18.2, long, 2.0, -0.5, 0.1, STONE)
        w.box(0, 20.1, long + 0.3, 0.3, -0.6, 0.25, STONE, 1.05)
        for k in range(int(long / 1.0)):
            w.box((k + 0.5) * long / int(long / 1.0) - long / 2, 17.1, 0.35, 0.3, 0.3, 0.75, STONE, 0.9)

    def bay(w, u):
        """A tall window under an arch, with a balcony of its own."""
        w.slab(arch(u, 6.6, 3.5, 7.9), 0.02, 0.1, PALE)
        w.opening(u, 6.7, 1.9, 2.9, False, 0.35, 0.25, WHITE, "#6f2f3a", 2, base=0.1)
        w.slab([(u - 1.5, 9.85), (u + 1.5, 9.85), (u, 10.6)], 0.1, 0.5, WHITE)
        w.slab(arch(u, 10.75, 2.7, 3.1), 0.1, 0.16, "#6b6f9e")
        for e in (-0.5, 0.5):
            w.box(u + e, 10.8, 0.07, 2.6, 0.16, 0.2, "#4b3540")
        w.box(u, 11.9, 2.6, 0.07, 0.16, 0.2, "#4b3540")
        w.bow(u, 12.4, 1.75, 0.42, 0.05, 0.4, STONE, flat=1, n=12)
        w.box(u, 13.9, 0.7, 0.9, 0.1, 0.6, STONE, 1.05)

    for w in (front, east, west):
        main = w is front
        at = [0] if main else [(-1 if w is west else 1) * (30.5 - 5.2)]
        for m in at:
            for u in ((-5.2, 0, 5.2) if main else (m,)):
                bay(w, u)
        if main:
            # Columns in the gaps, and heads of the giants who carry the cornice.
            for u in (-8.3, -7.5, -2.95, -2.25, 2.25, 2.95, 7.5, 8.3):
                p = w(u, 0, 0.55)
                s.hue = STONE
                s.round([(0.42, 6.4), (0.42, 6.8), (0.33, 7.0), (0.28, 13.7), (0.45, 14.1), (0.45, 14.9)], 9, (p.x, p.y), 2)
            for e in (-1, 1):
                w.box(e * (wide / 2 - 1.0), 6.2, 2.0, 8.7, 0, 0.25, STONE, 1.03)
                for z in range(9):
                    w.box(e * (wide / 2 - 1.0), 7.0 + z * 0.9, 2.05, 0.06, 0.25, 0.28, STONE, 0.8)
            # Pain, Hatred, Kindness and Love, by Diogo de Macedo and others.
            for u in (-7.9, -2.6, 2.6, 7.9):
                for e in (-0.55, 0.55):
                    p = w(u + e, 0, 0.35)
                    s.hue = PALE
                    s.round([(0.5, 15.35), (0.55, 15.8), (0.32, 16.4), (0.24, 16.6), (0.22, 16.95), (0.03, 17.1)], 8, (p.x, p.y), 2)
            for u in (-5.2, 0, 5.2):
                w.box(u, 15.9, 1.9, 0.55, 0.05, 0.1, DARK)
            for u in (-4.6, 0, 4.6):
                w.opening(u, 0.15, 2.0, 4.1, False, 0.3, 0.2, STONE, "#4a1f28", 2, base=0.05)
            for u, hue in ((-2.3, "#d98a2b"), (2.3, "#3b76ae")):
                w.box(u, 1.5, 1.2, 1.9, 0.05, 0.12, hue)
                w.box(u, 2.5, 0.8, 0.5, 0.12, 0.14, WHITE)
            rail(w, 0, 6.2, 17.6, 1.3)
            for u in (-8, -2.6, 2.6, 8):
                w.slab([(u - 0.35, 5.0), (u + 0.35, 5.0), (u + 0.45, 6.0), (u - 0.45, 6.0)], 0, 1.1, STONE, 1.03)
            w.box(0, 18.35, 17.5, 1.5, 0.1, 0.25, STONE, 0.95)
            letters(s, "TEATRO NACIONAL S. JOÃO", 1.0, lambda x, y: w(x, 18.62 + y, 0.34), "#e0b64a")
            for e in (-1, 1):
                # Arms between two figures on the corners.
                u = e * (wide / 2 - 1.5)
                w.box(u, 20.3, 2.6, 0.8, -1.6, 0.2, STONE)
                w.crest(u, 22.2, 0.75, -0.3, 1.25)
                for f in (-1, 1):
                    figure(w, u + f * 0.95, 21.0, 1.9, -0.5)
            for u in (-2.2, 0, 2.2):
                p = w(u, 20.3, -0.8)
                rod(s, p, p + Vector((0, 0, 4.2)), 0.05, WHITE, 4)
            p = w(0, 23.4, -0.8)
            for a, b, hue in ((0, 0.6, "#2f7a43"), (0.6, 1.5, "#c33a34")):
                s.hue = hue
                s.face([p + w.along * a, p + w.along * b, p + w.along * b + Vector((0, 0, 1)), p + w.along * a + Vector((0, 0, 1))])
            continue
        rail(w, at[0], 6.2, 4.4, 1.2)
        w.opening(at[0], 0.15, 1.8, 3.8, False, 0.3, 0.2, STONE, "#4a1f28", 2, base=0.05)
        # Panels of rose plaster with masks along the sides.
        sign = -1 if w is west else 1
        for i in range(7):
            u = sign * (17.5 - 6.9 * i)
            w.box(u, 6.4, 5.0, 8.3, 0.02, 0.06, ROSE)
            for e in (-1.25, 1.25):
                pane(w, u + e, 6.7, 1.3, 2.9, STONE, out=0.02, fill="#6b4650")
                pane(w, u + e, 11.2, 1.2, 1.9, STONE, out=0.02)
            rail(w, u, 6.4, 4.6, 0.8)
            w.disc(u, 10.5, 0.55, 0.06, 0.4, STONE, 9, dome=0.2)
            pane(w, u, 1.2, 1.4, 2.4, STONE)
            for e in (-1, 1):
                w.box(u + e * 3.0, 6.2, 0.85, 8.7, 0, 0.28, STONE, 1.03)
    # The tower over the stage, and the roof of the hall.
    mid = lambda u, d: tuple(front(u, 0, -d))[:2]
    hall = [mid(-9, 52), mid(9, 52), mid(9, 6), mid(-9, 6)]
    hall = hall if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(hall, hall[1:] + hall[:1])) > 0 else hall[::-1]
    prism(s, hall, top - 0.5, top + 1.5, ROSE, lid=False)
    roofed(s, hall, top + 1.5, "#8d8f8d", 2.6)
    stage = [mid(-10.5, 57), mid(10.5, 57), mid(10.5, 40), mid(-10.5, 40)]
    stage = stage if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(stage, stage[1:] + stage[:1])) > 0 else stage[::-1]
    prism(s, stage, top - 0.5, top + 6.5, ROSE, lid=False)
    for w, long in sides(s, stage):
        w.box(0, top + 6.1, long + 0.8, 0.6, 0, 0.5, STONE)
        for u in (-long / 2 + 0.5, long / 2 - 0.5):
            w.box(u, top, 1.0, 6.2, 0, 0.15, STONE)
    roofed(s, stage, top + 6.7, "#8d8f8d", 2.0)


def offset(path, by):
    """A line beside a line, to its right."""
    out = []
    for i, p in enumerate(path):
        a, b = path[max(0, i - 1)], path[min(len(path) - 1, i + 1)]
        way = (b - a).normalized()
        out.append(p + Vector((way.y, -way.x, 0)) * by)
    return out


def ribbon(s, path, z0, z1, d0, d1, hue, tone=1.0, rise=0.0):
    """A band along a curved front, standing out from `d0` to `d1`."""
    up = lambda z: Vector((0, 0, z))
    near, far = offset(path, d0), offset(path, d1)
    n = len(path) - 1
    s.hue = hue
    for i in range(n):
        a, b = far[i], far[i + 1]
        lift = lambda k: rise * math.sin(math.pi * min(1, max(0, k / n)))
        s.face([a + up(z0), b + up(z0), b + up(z1 + lift(i + 1)), a + up(z1 + lift(i))], tone)
        if abs(d1 - d0) > 0.03:
            s.face([a + up(z1 + lift(i)), b + up(z1 + lift(i + 1)), near[i + 1] + up(z1 + lift(i + 1)), near[i] + up(z1 + lift(i))], tone)
            s.face([near[i] + up(z0), near[i + 1] + up(z0), b + up(z0), a + up(z0)], tone * 0.8)
    for k, flip in ((0, False), (-1, True)):
        f = [near[k] + up(z0), far[k] + up(z0), far[k] + up(z1), near[k] + up(z1)]
        s.face(f[::-1] if flip else f, tone)


def bent(*pts, n=5):
    """A curve through the first and the last of three places, pulled to the middle one."""
    a, b, c = (Vector((*p, 0)) for p in pts)
    return [tuple((a * (1 - t) ** 2 + b * 2 * t * (1 - t) + c * t * t).xy) for t in (i / n for i in range(n + 1))]


# The letters of the cinema, drawn after a photograph: their outline, and then the holes in them. Each is 1 high.
LETTERS = {
    "B": ([(0, 0.02), (0, 1), *bent((0.24, 1), (0.44, 1), (0.445, 0.83)), *bent((0.43, 0.75), (0.41, 0.66), (0.335, 0.415), n=3), *bent((0.45, 0.415), (0.6, 0.41), (0.6, 0.215)), *bent((0.6, 0.2), (0.59, 0), (0.44, 0)), (0.02, 0)],
          [(0.13, 0.855), *bent((0.24, 0.855), (0.325, 0.85), (0.3, 0.73), n=4), (0.165, 0.44), (0.13, 0.44)], [(0.145, 0.25), *bent((0.4, 0.25), (0.47, 0.25), (0.465, 0.2), n=3), *bent((0.465, 0.2), (0.46, 0.155), (0.4, 0.155), n=3), (0.145, 0.155)]),
    "A": ([(0, 0), (0.215, 0.975), (0.235, 1), (0.325, 1), (0.345, 0.975), (0.56, 0), (0.435, 0), (0.395, 0.15), (0.17, 0.15), (0.13, 0)], [(0.28, 0.67), (0.365, 0.285), (0.195, 0.285)]),
    "T": ([(0, 1), (0.58, 1), (0.58, 0.865), (0.352, 0.865), (0.352, 0), (0.228, 0), (0.228, 0.865), (0, 0.865)],),
    "L": ([(0, 0), (0, 1), (0.118, 1), (0.118, 0.135), (0.6, 0.135), (0.6, 0)],),
    "H": ([(0, 0), (0, 1), (0.125, 1), (0.125, 0.375), (0.455, 0.375), (0.455, 1), (0.58, 1), (0.58, 0), (0.455, 0), (0.455, 0.245), (0.125, 0.245), (0.125, 0)],),
}


def sign(s, base, out, front, low, high):
    """BATALHA from top to bottom: letters of bronze with white tubes of neon around their edges, held clear of the wall.
    `front` is where they can be read from."""
    import bpy
    bronze, tube_, up = "#a87646", "#f6fcff", Vector((0, 0, 1))
    size = (high - low) / 8.67
    spot = lambda u, z, d=0.0: base + out * u + up * z + front * d
    # The ladder on the wall, and the mast.
    rod(s, spot(0.05, low), spot(0.05, high), 0.025, IRON, 4)
    n = round((high - low) / 0.36)
    for i in range(n + 1):
        z = low + (high - low) * i / n
        rod(s, spot(0, z), spot(0.36, z), 0.018, IRON, 4)
    s.hue = bronze
    p = spot(0.43, low)
    s.box(p, (0.17, 0.14, high - low), math.atan2(out.y, out.x))
    for k, letter in enumerate("BATALHA"):
        foot = high - size - 1.279 * size * k
        place = lambda x, y, d: spot(0.66 + x * size, foot + y * size, d)
        for z in (0.12, 0.86):
            reach = {"A": 0.05 if z < 0.5 else 0.23, "T": 0.25 if z < 0.5 else 0.05}.get(letter, 0.05)
            rod(s, spot(0.5, foot + z * size), place(reach, z, 0), 0.022, IRON, 4)
        curve = bpy.data.curves.new("letter", "CURVE")
        curve.dimensions, curve.fill_mode = "2D", "BOTH"
        for ring in LETTERS[letter]:
            line = curve.splines.new("POLY")
            line.points.add(len(ring) - 1)
            for q, (x, y) in zip(line.points, ring):
                q.co = (x, y, 0, 1)
            line.use_cyclic_u = True
        o = bpy.data.objects.new("letter", curve)
        mesh = o.to_mesh()
        for q in mesh.polygons:
            for d in (0.07, -0.07):
                s.hue = bronze
                f = [place(*mesh.vertices[i].co.xy, d) for i in q.vertices]
                n_ = (f[1] - f[0]).cross(f[2] - f[0])
                s.face(f if n_.dot(front) * d > 0 else f[::-1])
        o.to_mesh_clear()
        bpy.data.objects.remove(o)
        for ring in LETTERS[letter]:
            for a, b in zip(ring, ring[1:] + ring[:1]):
                s.hue = bronze
                s.face([place(*a, 0.07), place(*b, 0.07), place(*b, -0.07), place(*a, -0.07)], 0.85)
                for d in (0.085, -0.085):
                    rod(s, place(*a, d), place(*b, d), 0.021, tube_, 3)


def cinema(s, h):
    """The Cinema Batalha, by Artur Andrade, of 1947: glass and white walls that turn the corner in a curve."""
    ring, top = h["ring"], 14.6
    start, turn, end = Vector((*ring[0], 0)), Vector((-61.9, -217.3, 0)), Vector((*ring[4], 0))
    a, b = turn + (start - turn).normalized() * 6.5, turn + (end - turn).normalized() * 6.5
    bend = [a * (1 - t) ** 2 + turn * 2 * t * (1 - t) + b * t * t for t in (i / 10 for i in range(11))]
    path = [start, start + (a - start) * 0.5] + bend + [b + (end - b) * k / 8 for k in range(1, 9)]
    body = [tuple(p.xy) for p in path] + ring[5:]
    prism(s, body, -6, top - 0.3, WHITE, lid=False)
    lay(s, body, top - 0.35, LEAD)
    marble = "#8b8880"
    ribbon(s, path, -6, 4.3, 0, 0.05, marble)
    long = [0.0]
    for p, q in zip(path, path[1:]):
        long.append(long[-1] + (q - p).length)
    whole, bent = long[-1], long[12]

    def at(m, d=0.0):
        i = min(len(path) - 2, max(k for k, l in enumerate(long) if l <= max(0, m) + 1e-6))
        way = (path[i + 1] - path[i]).normalized()
        # Turned evenly along the curve.
        out = Vector((0, 0, 0))
        for k, w in ((i, 1 - (m - long[i]) / (long[i + 1] - long[i])), (i + 1, (m - long[i]) / (long[i + 1] - long[i]))):
            a, b = path[max(0, k - 1)], path[min(len(path) - 1, k + 1)]
            out += Vector(((b - a).normalized().y, -(b - a).normalized().x, 0)) * w
        return path[i] + way * (m - long[i]) + out.normalized() * d, way

    def sheet(m0, m1, z0, z1, d, hue, tone=1.0, every=1.0):
        """A piece of the front. How high it reaches may change along it."""
        f = [z if callable(z) else (lambda m, z=z: z) for z in (z0, z1)]
        n = max(1, round((m1 - m0) / every))
        for i in range(n):
            u, v = m0 + (m1 - m0) * i / n, m0 + (m1 - m0) * (i + 1) / n
            (p, _), (q, _) = at(u, d), at(v, d)
            s.hue = hue
            s.face([p + Vector((0, 0, f[0](u))), q + Vector((0, 0, f[0](v))), q + Vector((0, 0, f[1](v))), p + Vector((0, 0, f[1](u)))], tone)

    def post(m, z0, z1, d0, d1, wide, hue, tone=1.0):
        p, way = at(m, (d0 + d1) / 2)
        s.hue = hue
        s.box((p.x, p.y, z0), (wide, d1 - d0, z1 - z0), math.atan2(way.y, way.x), tone)

    lit, warm = "#fff3cf", "#f2c56b"
    # On the ground: marble, doors between pillars in the middle of the front, and cases with the programme all the way round.
    for k in range(4):
        m = 6.2 + 3.1 * k
        sheet(m, m + 2.5, 0.1, 3.5, 0.08, "#b0824a" if k == 0 else "#57483a")
        for e in (0.65, 1.25, 1.85):
            post(m + e, 0.1, 3.5, 0.08, 0.16, 0.08, "#8d3a2e" if k == 0 else "#d6c9a8")
        sheet(m, m + 2.5, 2.7, 3.5, 0.1, warm)
        post(m, 0, 4.2, 0, 0.5, 0.7, marble, 1.1)
    post(18.6, 0, 4.2, 0, 0.5, 0.7, marble, 1.1)
    for m0, m1 in ((1.0, 5.2), (19.6, whole - 1.2)):
        sheet(m0, m1, 0.95, 3.05, 0.1, lit)
        m = m0 + 0.2
        while m < m1 - 1.0:
            wide = min(rng.choice((1.3, 1.3, 1.9, 2.6)), m1 - 0.2 - m)
            sheet(m, m + wide, 1.15, 2.85, 0.14, rng.choice(("#34323a", "#5a4b45", "#2c4450", "#8c3b3b", "#c9b48a", "#6b6f78", "#3e3550")), every=0.7)
            sheet(m + wide * 0.15, m + wide * 0.6, 1.5, 2.5, 0.16, rng.choice(("#d9cdbb", "#a98a72", "#8fa3ad", "#e3b24a")), every=0.7)
            m += wide + 0.18
    # The canopy, thin, with warm bulbs in rows under its edge.
    ribbon(s, path, 4.3, 4.6, 0, 2.6, "#d9d7d0")
    ribbon(s, path, 4.6, 4.75, 0, 2.2, WHITE)
    for k in range(int(whole / 0.75)):
        for d in (2.35, 1.5):
            p, way = at(0.4 + 0.75 * k, d)
            s.hue = lit
            s.box((p.x, p.y, 4.14), (0.2, 0.2, 0.17), math.atan2(way.y, way.x))
    # The white wall, in one piece around the corner, and highest there.
    hump = lambda m, top, more: top + more * math.exp(-((m - bent + 4.5) / 9) ** 2)
    edge = lambda m: hump(m, 14.6, 1.5)
    window, relief, strip = (6.0, bent + 0.6), (bent + 1.5, bent + 6.6), (bent + 7.3, whole - 1.8)
    above = lambda m: 11.4 + 1.9 * min(1, max(0, (m - window[0]) / (window[1] - window[0] - 2))) ** 1.7
    wall = 1.3
    sheet(0, whole, 4.7, 6.1, wall, WHITE, 0.98)
    sheet(0, window[0], 6.1, edge, wall, WHITE)
    sheet(*window, above, edge, wall, WHITE, every=0.7)
    sheet(window[1], strip[0], 6.1, edge, wall, WHITE)
    sheet(*strip, 11.7, edge, wall, WHITE)
    sheet(strip[1], whole, 6.1, edge, wall, WHITE)
    n = round(whole)
    for i in range(n):
        u, v = whole * i / n, whole * (i + 1) / n
        up = lambda m, d: at(m, d)[0] + Vector((0, 0, edge(m)))
        s.hue = WHITE
        s.face([up(u, wall), up(v, wall), up(v, -0.3), up(u, -0.3)], 1.03)
        s.face([up(v, -0.3), up(u, -0.3), at(u, -0.3)[0] + Vector((0, 0, top - 0.4)), at(v, -0.3)[0] + Vector((0, 0, top - 0.4))], 0.95)
    for m in (0, whole):
        a, b = at(m, 0)[0], at(m, wall)[0]
        s.face([a + Vector((0, 0, 4.7)), b + Vector((0, 0, 4.7)), b + Vector((0, 0, edge(m))), a + Vector((0, 0, edge(m)))], 0.94)
    # Glass from floor to ceiling in the foyer, behind deep dark bars, in a frame of light.
    rows = 9
    n = round((window[1] - window[0]) / 1.3)
    for i in range(n):
        u, v = window[0] + (window[1] - window[0]) * i / n, window[0] + (window[1] - window[0]) * (i + 1) / n
        for k in range(rows):
            z = lambda m, k=k: 6.1 + (above(m) - 6.1) * k / rows
            sheet(u, v, z, lambda m, k=k: 6.1 + (above(m) - 6.1) * (k + 1) / rows, 0.35, rng.choice(("#4f9a97", "#5aa6a0", "#468d8c", "#62ada4", "#8fb59a")), rng.uniform(0.9, 1.08), every=1.3)
            sheet(u, v, lambda m, z=z: z(m) - 0.05, lambda m, z=z: z(m) + 0.05, 0.42, "#39443f", every=1.3)
        post(u, 6.1, above(u), 0.35, 1.05, 0.2, WHITE)
    sheet(*window, lambda m: above(m) - 0.28, above, 1.2, lit, every=0.7)
    for m in window:
        post(m, 6.1, above(m), 0.35, 1.34, 0.3, lit if m == window[0] else WHITE)
    sheet(window[0] - 0.35, window[1] + 0.2, 5.95, 6.15, wall + 0.06, "#ffffff")
    # Fins over a strip of glass along the square.
    sheet(*strip, 6.1, 11.7, 0.45, GLASS)
    sheet(*strip, 11.4, 11.7, 1.1, lit)
    n = round((strip[1] - strip[0]) / 0.95)
    for i in range(n + 1):
        post(strip[0] + (strip[1] - strip[0]) * i / n, 6.1, 11.7, 0.45, 1.25, 0.2, WHITE)
    # The relief by Américo Braga, higher than all of them: people at work and at play, one over the other.
    sheet(*relief, 5.7, 13.9, wall + 0.06, "#cfcabd")
    for i in range(5):
        for k in range(4):
            m, z = relief[0] + 0.7 + 1.22 * k + rng.uniform(-0.15, 0.15), 5.8 + 1.58 * i + rng.uniform(-0.1, 0.1)
            p, way = at(m, wall + 0.12)
            lean = rng.uniform(-0.28, 0.28)
            for (u0, z0), (u1, z1), r in (((-0.24, 0), (lean * 0.5, 0.8), 0.17), ((0.26, 0), (lean * 0.5, 0.8), 0.17), ((lean * 0.5, 0.75), (lean, 1.35), 0.29), ((lean, 1.3), (lean + rng.choice((-0.6, 0.6)), 1.3 + rng.uniform(-0.3, 0.5)), 0.12)):
                rod(s, p + way * u0 + Vector((0, 0, z + z0)), p + way * u1 + Vector((0, 0, z + z1)), r, "#efeadd", 5, rng.uniform(0.86, 1.02))
            q = p + way * lean * 1.1
            s.hue = "#efeadd"
            s.round([(0.05, z + 1.38), (0.19, z + 1.5), (0.17, z + 1.7), (0.02, z + 1.8)], 6, (q.x, q.y), 2)
    # What is on, two floors high.
    sheet(0.9, 5.2, 6.0, 12.6, wall + 0.08, "#3a3138")
    sheet(1.4, 4.7, 8.6, 12.1, wall + 0.11, "#6d5358")
    sheet(2.2, 3.9, 8.6, 11.2, wall + 0.13, "#c9a893")
    sheet(2.5, 3.5, 10.4, 11.9, wall + 0.14, "#dcc0aa")
    for k in range(6):
        sheet(1.4, rng.uniform(3.2, 4.6), 8.1 - 0.3 * k, 8.25 - 0.3 * k, wall + 0.12, "#e9e2d8")
    # Its name on a mast at each end of the front. It is one row of letters, so that it is the wrong way round from behind.
    for m in (0.22, whole - 0.22):
        base, way = at(m, wall)
        out = (at(m, wall + 1)[0] - base).normalized()
        sign(s, base, out, -way, 4.95, 14.45)
    # The hall for the films, set back behind a rail, with round windows. Its roof climbs to the corner.
    inner = [p for p in offset(path, -4.6)[1:-1]]
    cross = [Vector((-26.5, -236.0, 0)), Vector((-33.5, -221.5, 0))]
    block = inner + cross
    tall = [top + 3.6 + 2.6 * min(1, i / 9) for i in range(len(inner))] + [top + 6.2, top + 3.6]
    for i in range(len(block)):
        j = (i + 1) % len(block)
        s.hue = WHITE
        s.face([block[i] + Vector((0, 0, top - 0.5)), block[j] + Vector((0, 0, top - 0.5)), block[j] + Vector((0, 0, tall[j])), block[i] + Vector((0, 0, tall[i]))], 0.98)
    mid = sum(block, Vector((0, 0, 0))) / len(block) + Vector((0, 0, sum(tall) / len(tall)))
    for i in range(len(block)):
        j = (i + 1) % len(block)
        s.hue = "#dcdcd6"
        s.face([block[i] + Vector((0, 0, tall[i])), block[j] + Vector((0, 0, tall[j])), mid])
    first, way = inner[0], (inner[1] - inner[0]).normalized()
    out = Vector((way.y, -way.x, 0))
    reach = (inner[1] - inner[0]).length
    for k in range(5):
        q = first + way * (reach * (k + 0.5) / 5)
        for r, d, hue in ((0.55, 0.05, "#c9c7c0"), (0.4, 0.09, DARK)):
            s.hue = hue
            s.face([q + out * d + way * r * math.cos(t) + Vector((0, 0, top + 2.5 + r * math.sin(t))) for t in (2 * math.pi * i / 12 for i in range(12))])
    line = [at(m, 0.5)[0] + Vector((0, 0, edge(m) + 0.55)) for m in (whole * i / 24 for i in range(25))]
    tube(s, line, 0.035, IRON, 4)
    for p in line[::2]:
        rod(s, p - Vector((0, 0, 0.55)), p, 0.03, IRON, 4)


def palace(s, h):
    """The Palácio da Batalha, a hotel now: red walls in granite, with the arms of a family and a roof of slate."""
    ring = [p for i, p in enumerate(h["ring"]) if i != 11]
    top, red = 15.6, "#b23a35"
    prism(s, ring, -5, top, red, lid=False)
    walls = sides(s, ring)
    for k in (10, 0, 9):
        w, long = walls[k]
        w.box(0, -3, long, 7.3, 0, 0.12, PALE, 0.95)
        w.box(0, 4.3, long + 0.2, 0.3, 0, 0.3, PALE)
        w.box(0, top - 0.7, long + 0.5, 0.7, 0, 0.75, PALE)
        n = 13 if k == 10 else 7
        step = long / n
        for i in range(n):
            u = (i + 0.5 - n / 2) * step
            big = k == 10 and i == n // 2
            w.opening(u, 0.15 if i % 2 == 0 or big else 1.2, 1.5, 3.1 if i % 2 == 0 or big else 2.0, big, 0.22, 0.14, PALE, GLASS if not big else DARK, 0 if big else 2, base=0.12)
            pane(w, u, 5.0, 1.4, 3.3, PALE)
            rail(w, u, 5.0, 2.1 if not big else 3.0, 0.7)
            if i % 2:
                w.disc(u, 9.9, 0.62, 0, 0.14, PALE, 12, tall=0.75)
                w.disc(u, 9.9, 0.42, 0.14, 0.17, GLASS, 12, tall=0.75)
            else:
                pane(w, u, 9.5, 1.3, 0.85, PALE, bars=False)
            pane(w, u, 11.9, 1.3, 2.3, PALE)
        for e in ([-long / 2 + 0.35, long / 2 - 0.35] + ([-step * 1.5 - 0.0, step * 1.5] if k == 10 else [])):
            w.box(e, 4.5, 0.6, top - 5.2, 0, 0.16, PALE)
        if k == 10:
            w.crest(0, 9.9, 1.05, 0.1, 1.35)
            w.slab([(-4.4, top), (4.4, top), (0, top + 2.4)], -0.5, 0.5, PALE)
            w.slab([(-3.0, top + 0.3), (3.0, top + 0.3), (0, top + 1.9)], 0.5, 0.54, red)
            w.disc(0, top + 0.95, 0.45, 0.54, 0.66, PALE, 12)
    high = wider(ring, -1.7)
    balusters(s, wider(ring, -0.15), top, 0.9, 0.9, PALE)
    s.hue = "#59666c"
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        a, b = wider(ring, -0.6), high
        s.face([(*a[i], top), (*a[j], top), (*b[j], top + 4.6), (*b[i], top + 4.6)], 1 + 0.03 * (i % 2))
    lay(s, high, top + 4.6, LEAD)
    for k in (10, 0):
        w, long = walls[k]
        n = 12 if k == 10 else 6
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            if k == 10 and abs(u) < 2.5:
                continue
            w.box(u, top + 0.9, 1.9, 2.7, -2.4, -0.75, "#4b565b")
            w.box(u, top + 1.1, 1.5, 2.2, -0.75, -0.7, "#a9bcc4")


def moov(s, h):
    """The Moov hotel, in the cinema Águia d'Ouro that was: a white front full of ornaments."""
    ring = h["ring"]
    prism(s, ring, -4, 13.0, "#d9d6cc", lid=False)
    lay(s, ring, 13.0, LEAD)
    w, long = sides(s, ring)[0]
    white = "#f3f0e6"
    w.box(0, -3, long, 16.6, 0, 0.15, white)
    for u in (-5.3, 0, 5.3):
        w.slab(arch(u, 0.1, 3.7, 4.2), 0.15, 0.2, SHOP)
        w.bow(u, 2.5, 1.9, 0.4, 0.15, 0.5, white, flat=1, n=12)
        for e in (-0.95, 0.95):
            w.opening(u + e, 5.9, 1.25, 3.0, True, 0.2, 0.18, white, GLASS, 2, base=0.16)
            w.opening(u + e, 10.0, 1.25, 1.9, False, 0.2, 0.18, white, GLASS, 2, base=0.16)
        rail(w, u, 5.7, 4.3, 0.9)
        w.disc(u, 9.55, 0.45, 0.15, 0.45, PALE, 10, dome=0.2)
        w.slab([(u - 2.2, 13.6)] + [(u + 2.2, 13.6)] + [(u + 2.2 * math.cos(t), 13.6 + 1.7 * math.sin(t)) for t in (math.pi * i / 10 for i in range(1, 10))], -0.5, 0.35, white)
        w.crest(u, 14.3, 0.55, 0.35)
    for u in (-long / 2 + 0.5, -2.65, 2.65, long / 2 - 0.5):
        w.box(u, 0, 0.8, 13.4, 0.15, 0.42, white, 1.03)
        p = w(u, 0, 0.1)
        urn(s, (p.x, p.y), 13.9, 1.5, 1.1, white)
    w.box(0, 5.1, long, 0.35, 0.15, 0.6, white)
    w.box(0, 13.3, long + 0.3, 0.5, 0.1, 0.9, white)
    letters(s, "MOOV HOTEL", 0.55, lambda x, y: w(x, 4.45 + y, 0.56), "#2d6ba3")


def king(s):
    """Dom Pedro V, by Teixeira Lopes the elder, of 1866."""
    x, y = -44.5, -274.6
    z = ground(x, y)
    s.hue = PALE
    eight = lambda r, h: [(x + r * math.cos(math.pi * (i + 0.5) / 4), y + r * math.sin(math.pi * (i + 0.5) / 4), z + h) for i in range(8)]
    s.loft([eight(3.3, -0.6), eight(3.3, 0.35)], 1, tones=0.02)
    s.loft([eight(2.3, 0.3), eight(2.3, 0.9), eight(2.05, 1.05), eight(2.0, 1.9), eight(1.6, 2.15), eight(1.45, 3.0), eight(1.3, 3.15), eight(1.1, 6.3), eight(1.45, 6.55), eight(1.45, 6.8), eight(0.9, 7.0), eight(0.75, 7.6)], 1, tones=0.02)
    for i in range(4):
        # The arms of the king, of his house and of the city at its foot.
        a = math.pi * i / 2 + 0.47
        p = Vector((x + 1.55 * math.cos(a), y + 1.55 * math.sin(a), 0))
        s.round([(0.1, z + 2.1), (0.5, z + 2.5), (0.5, z + 3.1), (0.28, z + 3.5), (0.3, z + 3.7), (0.05, z + 3.85)], 8, (p.x, p.y), 2)
    corners = [Vector(p) for p in eight(3.1, 0.35)]
    for a, b in zip(corners, corners[1:] + corners[:1]):
        s.hue = PALE
        s.box(a, (0.36, 0.36, 1.25), 0.3)
        for u in (0.25, 1.05):
            rod(s, a + Vector((0, 0, u)), b + Vector((0, 0, u)), 0.04, "#2f4a42", 4)
        for k in range(1, 9):
            p = a + (b - a) * k / 9
            rod(s, p, p + Vector((0, 0, 1.05)), 0.025, "#2f4a42", 3)
    # He looks to the theatre, with his hat in one hand and the other on his sword.
    c = Vector((-38, -30, 0)).normalized()
    d = Vector((-c.y, c.x, 0))
    o = Vector((x, y, z + 7.6))
    up = lambda h: o + Vector((0, 0, h))
    for e in (-0.17, 0.17):
        rod(s, up(0) + d * e * 1.3, up(1.35) + d * e, 0.15, BRONZE, 6, tip=0.19)
    rod(s, up(1.0), up(1.5), 0.42, BRONZE, 9, tip=0.33)
    rod(s, up(1.5), up(2.25), 0.33, BRONZE, 9, tip=0.38)
    for e, foot in ((1, up(1.25) + d * 0.62 + c * 0.1), (-1, up(1.15) - d * 0.55 + c * 0.2)):
        rod(s, up(2.2) + d * e * 0.4, foot, 0.12, BRONZE, 5)
        s.hue = BRONZE
    rod(s, up(1.25) + d * 0.62 + c * 0.1, up(0.02) + d * 0.66 + c * 0.1, 0.035, BRONZE, 4)
    rod(s, up(1.15) - d * 0.55 + c * 0.2, up(0.75) - d * 0.55 + c * 0.25, 0.2, BRONZE, 6, tip=0.1)
    q = up(0)
    s.hue = BRONZE
    s.round([(0.1, q.z + 2.25), (0.2, q.z + 2.45), (0.21, q.z + 2.65), (0.13, q.z + 2.85), (0.03, q.z + 2.9)], 9, (q.x, q.y), 2)


# The square between the tram and the houses: its two edges, from north to south.
WEST = [(-71.5, -221), (-76.5, -234), (-66, -256), (-55, -278), (-50, -291)]
EAST_ = [(-65.5, -219.5), (-62.4, -221), (-50.5, -242), (-37, -269), (-27.5, -287.5)]


def along(line, t):
    line = [Vector((*p, 0)) for p in line]
    long = [(b - a).length for a, b in zip(line, line[1:])]
    m = t * sum(long)
    for (a, b), l in zip(zip(line, line[1:]), long):
        if m <= l or b is line[-1]:
            return a + (b - a) * min(1, m / l)
        m -= l


def patch(s, a, b, n, m, hues, up=0.17):
    """Slabs between two lines, over the slope."""
    at = lambda i, j: (lambda p: on(p.x, p.y, up))(along(a, i / n).lerp(along(b, i / n), j / m))
    for i in range(n):
        for j in range(m):
            s.hue = hues(i, j)
            s.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], rng.uniform(0.97, 1.03))


def facing_up(s, since):
    """Turns what lies flat so that it can be seen from above."""
    for k in range(since, len(s.faces)):
        a, b, c = (s.verts[i] for i in s.faces[k][:3])
        if (b - a).cross(c - a).z < 0:
            s.faces[k] = s.faces[k][::-1]


def wall(s, line, high, hue=GRANITE, thick=0.45):
    for a, b in zip(line, line[1:]):
        a, b = Vector((*a, 0)), Vector((*b, 0))
        long = (b - a).length
        if long < 0.3:
            continue
        n = max(1, round(long / 6))
        for i in range(n):
            p, q = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
            mid, low = (p + q) / 2, min(ground(*p.xy), ground(*q.xy))
            top = max(ground(*p.xy), ground(*q.xy)) + high
            s.hue = hue
            s.box((mid.x, mid.y, low - 0.8), (long / n + 0.2, thick, top - low + 0.8), math.atan2(b.y - a.y, b.x - a.x), rng.uniform(0.96, 1.04))


def square(s):
    since = len(s.faces)
    patch(s, WEST, EAST_, 30, 8, lambda i, j: "#b7b2a8" if j in (0, 7) else ("#d9d4c8" if (i + j) % 2 else "#cbc5b8"))
    # Before the theatre.
    patch(s, [(-100, -291.5), (-94.3, -293.2), (-71.9, -302.6)], [(-96, -283), (-91, -283.5), (-66, -294)], 12, 4, lambda i, j: "#dcd6c9" if (i + j) % 2 else "#cfc8b9")
    facing_up(s, since)
    king(s)
    for x, y in DATA["trees"]:
        tree(s, x, y, 5.6 if x > -40 or y > -230 else 6.4, ground=ground)
        p = on(x, y, 0.1)
        s.hue = "#7b6a55"
        s.box(p, (1.2, 1.2, 0.1))
    for x, y in DATA["benches"]:
        p, turn = on(x, y), math.radians(-62)
        s.hue = "#7a4f34"
        s.box((p.x, p.y, p.z + 0.5), (1.9, 0.5, 0.08), turn)
        s.box((p.x + 0.24 * math.sin(-turn), p.y + 0.24 * math.cos(turn), p.z + 0.6), (1.9, 0.07, 0.45), turn)
        for e in (-0.75, 0.75):
            s.hue = IRON
            s.box((p.x + e * math.cos(turn), p.y + e * math.sin(turn), p.z), (0.1, 0.45, 0.5), turn)
    # The fountain at the corner of the cinema, a low bowl.
    p = on(-68.3, -227)
    s.hue = PALE
    s.round([(2.3, p.z - 0.4), (2.5, p.z + 0.75), (2.15, p.z + 0.8), (2.0, p.z + 0.5)], 18, (p.x, p.y), 2, lid=False)
    lay(s, [(p.x + 2.1 * math.cos(2 * math.pi * i / 18), p.y + 2.1 * math.sin(2 * math.pi * i / 18)) for i in range(18)], p.z + 0.6, "#6fa3a8")
    for i in range(5):
        a = 2 * math.pi * i / 5
        tube(s, [(p.x + r * math.cos(a), p.y + r * math.sin(a), p.z + h) for r, h in ((0.05, 0.6), (0.2, 1.7), (0.6, 1.9), (1.1, 0.65))], 0.05, "#dcebee", 4)
    # Wooden huts of the craftsmen, under the trees.
    way = (Vector((-27.5, -287.5, 0)) - Vector((-62.4, -221, 0))).normalized()
    turn = math.atan2(way.y, way.x)
    off = Vector((way.y, -way.x, 0))
    for i in range(6):
        q = Vector((-61.0, -236.5, 0)) + way * (3.6 * i)
        p = on(q.x, q.y, 0.1)
        s.hue = "#8a5a36"
        s.box(p, (2.9, 1.8, 1.0), turn)
        for e in (-1.35, 1.35):
            s.box(p + way * e, (0.14, 1.8, 2.3), turn)
        s.box(p - off * 0.85, (2.9, 0.1, 2.3), turn, 0.85)
        for k in range(5):
            s.hue = rng.choice(("#b5303a", "#e0b23c", "#2f6f8c", "#4f8a5b", "#e9e2d0", "#c98f5a"))
            s.box(p + way * (-1.05 + 0.52 * k) + off * 0.3 + Vector((0, 0, 1)), (0.4, 0.6, rng.uniform(0.15, 0.4)), turn)
        roof = [p + way * a + off * b + Vector((0, 0, z)) for a, b, z in ((-1.7, 1.3, 2.25), (1.7, 1.3, 2.25), (1.7, 0, 3.0), (-1.7, 0, 3.0), (-1.7, -1.2, 2.25), (1.7, -1.2, 2.25))]
        s.hue = "#a8432f"
        for f in ((0, 1, 2, 3), (3, 2, 5, 4)):
            g = [roof[k] for k in f]
            s.face(g if (g[1] - g[0]).cross(g[2] - g[0]).z > 0 else g[::-1])
            s.face([v - Vector((0, 0, 0.06)) for v in (g[::-1] if (g[1] - g[0]).cross(g[2] - g[0]).z > 0 else g)], 0.8)
    # A terrace beside the theatre.
    for i in range(3):
        q = Vector((-90.5 + 7.2 * i, -286.2 - 2.9 * i, 0))
        parasol(s, on(q.x, q.y, 0.1), "#f4efe2", 1.9)
        for e in (-1.2, 1.2):
            table(s, on(q.x + e, q.y + 0.6 * e, 0.1))
    for x, y in ((-79, -240), (-69, -262), (-58, -284), (-46, -294), (-66, -184), (-80, -222)):
        p = on(x, y)
        rod(s, p, p + Vector((0, 0, 7)), 0.11, IRON, 6, tip=0.07)
        for e in (-1, 1):
            tube(s, [p + Vector((0, 0, 6.6)), p + Vector((e * 0.6, 0, 7.1)), p + Vector((e * 1.1, 0, 6.9))], 0.045, IRON, 4)
            s.hue = "#f6edcf"
            s.round([(0.1, p.z + 6.35), (0.26, p.z + 6.5), (0.24, p.z + 6.8), (0.06, p.z + 6.95)], 7, (p.x + e * 1.1, p.y), 2)
    # The walls of the terrace before the church, with its beds.
    for line in DATA["walls"]:
        wall(s, line, 0.75)


# The Rua da Madeira: it leaves the front of the station, and climbs beside its wall to the square. How high it is at each place, where it
# is more than the ground. Between the places marked with a number it has that many steps.
LANE = [
    (-312, -174, 17.6, 0), (-290, -174.5, 17.9, 0), (-270, -171, 18.2, 0), (-250, -167.5, 18.6, 0), (-229, -170, 19.0, 0), (-206, -179, 19.6, 0), (-190, -185.3, 20.0, 0), (-172.5, -187.2, 20.3, 0),
    (-168.5, -191, 20.5, 8), (-167, -195.5, 22.0, 0), (-163, -198, 22.1, 8), (-160, -199.6, 23.6, 0), (-158, -200.2, 23.7, 9), (-154.6, -200.9, 25.4, 0), (-134, -201, 27.4, 0), (-118, -213, 28.9, 0), (-103, -224.5, 30.0, 0), (-89, -228.8, 30.6, 0), (-82, -229, 30.8, 0)]


def lane(s):
    """Up from the station to the square."""
    half = lambda i: 2.0 if 7 <= i <= 13 else 2.7
    spots = [Vector((x, y, max(z, ground(x, y) + 0.16))) for x, y, z, _ in LANE]
    cross = []
    for i in range(len(spots)):
        a, b = spots[max(0, i - 1)], spots[min(len(spots) - 1, i + 1)]
        way = Vector((b.x - a.x, b.y - a.y, 0)).normalized()
        cross.append(Vector((-way.y, way.x, 0)))
    for i, (a, b) in enumerate(zip(spots, spots[1:])):
        steps = LANE[i][3]
        n = steps or max(1, round((b - a).length / 4))
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            p, q = a.lerp(b, t0), a.lerp(b, t1)
            if steps:
                p.z = q.z = a.z + (b.z - a.z) * t1
            l0, l1 = cross[i].lerp(cross[i + 1], t0).normalized() * (half(i) + (half(i + 1) - half(i)) * t0), cross[i].lerp(cross[i + 1], t1).normalized() * (half(i) + (half(i + 1) - half(i)) * t1)
            if not steps:
                # Between the places the ground may be higher.
                p.z, q.z = max(p.z, ground(*p.xy) + 0.16), max(q.z, ground(*q.xy) + 0.16)
            s.hue = "#d3ccbd" if steps else "#aaa59b"
            s.face([p - l0, q - l1, q + l1, p + l0], rng.uniform(0.95, 1.05))
            if steps:
                low = Vector((0, 0, (b.z - a.z) / n))
                s.hue = "#8f897d"
                s.face([p - low - l0, p - l0, p + l0, p - low + l0][::-1], 0.8)
            for e, l in ((-1, (l0, l1)), (1, (l0, l1))):
                # Walls that hold it up, and on the side of the station a parapet on them.
                u, v = p + l[0] * e, q + l[1] * e
                floor = min(ground(*u.xy), ground(*v.xy), 17.5) - 1.0 if e < 0 else min(ground(*u.xy), ground(*v.xy)) - 1.0
                s.hue = GRANITE
                f = [Vector((u.x, u.y, floor)), Vector((v.x, v.y, floor)), v, u]
                s.face(f if e < 0 else f[::-1], rng.uniform(0.93, 1.05))
                if e < 0 and i < 15:
                    way = math.atan2(v.y - u.y, v.x - u.x)
                    mid = (u + v) / 2
                    s.hue = PALE if not steps else GRANITE
                    s.box((mid.x, mid.y, min(u.z, v.z) - 0.2), ((Vector(v.xy) - Vector(u.xy)).length + 0.15, 0.35, 1.15 + abs(v.z - u.z)), way, rng.uniform(0.95, 1.04))
        if steps:
            # A handrail up each flight.
            for e in (0.15, 0.9):
                u, v = a + cross[i] * half(i) * e, b + cross[i + 1] * half(i + 1) * e
                for z in (0.95, 0.5):
                    rod(s, u + Vector((0, 0, z)), v + Vector((0, 0, z)), 0.035, IRON, 5)
                for t in (0, 0.5, 1):
                    p = u.lerp(v, t)
                    rod(s, p - Vector((0, 0, 0.1)), p + Vector((0, 0, 0.97)), 0.035, IRON, 5)
    # What is left there of the city's wall of the 14th century.
    for (x0, y0), (x1, y1), high in (((-163.5, -203.2), (-156.5, -204.2), 5.2), ((-172.5, -190.8), (-168.8, -194.6), 3.4)):
        a, b = Vector((x0, y0, 0)), Vector((x1, y1, 0))
        for k in range(4):
            p = a.lerp(b, (k + 0.5) / 4)
            z = ground(*p.xy)
            s.hue = "#9c9382"
            s.box((p.x, p.y, z - 1), ((b - a).length / 4, 1.5, high + 1 + (0.9 if k % 2 == 0 else 0) + 3.5), math.atan2(b.y - a.y, b.x - a.x), rng.uniform(0.9, 1.06))
    at = lambda i, t, e: (lambda a, b: a.lerp(b, t) + cross[i] * e)(spots[i], spots[i + 1])
    for i, t, e, turn in ((1, 0.5, 0.8, 0.1), (3, 0.3, -0.9, 3.2), (5, 0.6, 0.4, -0.2), (5, 0.75, -0.5, -0.2), (8, 0.55, -0.4, -1.2), (11, 0.1, 0.5, 2.6), (13, 0.4, 0.9, 0), (13, 0.7, -0.6, 3.1), (14, 0.5, 0.2, -0.7), (15, 0.5, 0.9, -0.6), (16, 0.4, -0.7, 2.8)):
        p = at(i, t, e)
        p.z = max(p.z, ground(*p.xy) + 0.16)
        shopper(s, p, turn)
    for i in (1, 3, 5, 7, 11, 14, 15, 16):
        p = at(i, 0.1, half(i) - 0.3)
        p.z = max(p.z, ground(*p.xy))
        rod(s, p, p + Vector((0, 0, 4.2)), 0.06, IRON, 5)
        s.hue = "#f6edcf"
        s.round([(0.12, p.z + 4.2), (0.24, p.z + 4.7), (0.1, p.z + 4.8)], 6, (p.x, p.y), 2)


SPECIAL = {"theatre": theatre, "cinema": cinema, "palace": palace, "moov": moov}
TALL = 8


def houses(s):
    for h in HOUSES:
        if not h.get("name"):
            # The Quality Inn, pink with a terrace on every floor at the top.
            house(s, h, "#c9736b" if h["floors"] == TALL else None, 3.1 if h["floors"] == TALL else 3.35)


def landmarks(s):
    for h in HOUSES:
        if h.get("name"):
            lifted(s, {**h, "front": h["front"] or [10], "ring": h["ring"]}, SPECIAL[h["name"]])


if __name__ == "__main__":
    put = lambda build: settled(build, *HERE)
    model("batalha", {"houses": put(houses), "landmarks": put(landmarks), "square": put(square), "lane": put(lane)}, seen({
        "theatre": ((-62, -262, 5), (-84, -302, 9.5), 62, (1000, 850)), "cinema": ((-88, -218, 4.5), (-54, -226, 8), 62, (1100, 850)), "neon": ((-84, -196, 6), (-54, -216, 8.5), 62, (1200, 850)), "blade": ((-37.5, -195.5, 6.5), (-46.5, -203.5, 10.0), 52, (620, 1000)), "behind": ((-60, -207, 4), (-47, -205, 10), 62, (620, 1000)), "palace": ((-84, -284, 8), (-36, -268, 9), 62, (1100, 800)),
        "moov": ((-52, -186, 6), (-32, -196, 7.5), 74, (900, 850)), "king": ((-52, -284, 4), (-44.5, -274.6, 5), 60, (800, 850)), "lane": ((-196, -176, 12), (-160, -197, 4), 55, (1100, 800)),
        "stairs": ((-178, -182, 5), (-160, -199, 4), 62, (1000, 850)), "up": ((-330, -190, 30), (-150, -205, 5), 50, (1200, 800)), "side": ((-52, -345, 9), (-86, -328, 9), 72, (1000, 850)),
        "air": ((-70, -130, 75), (-66, -255, 0), 58, (1200, 950)), "west": ((-115, -215, 30), (-45, -255, 2), 62, (1200, 900)),
    }, *HERE), soft=0.42)
