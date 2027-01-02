"""The cliff of Fontainhas: the ledge of the railway below Rua de Gomes Freire, with its high wall, and the mouth of the tunnel to São Bento
under the terrace of the Alameda das Fontainhas.

  blender --background --factory-startup --python models/fontainhas.py -- [--preview DIR [view ...]]

From photographs on Wikimedia Commons ("Túnel de São Bento (Fontainhas portal)") and outlines in OpenStreetMap. Run models/hill_east.py
first: everything stands on that ground. Metres east and north of the middle of the Ponte Luís I."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import terrain  # noqa: E402
from masonry import model, rod  # noqa: E402
from sculpt import rng  # noqa: E402

terrain.use("hill-east.json")
# As in models/hill_east.py, which cannot run in Blender: the edge of the high ground, and how high the ledge below it is.
FONTAINHAS = [(625, 302), (638, 301), (674, 300), (718, 297.5), (731.5, 294.5), (737.5, 308), (776, 291), (860, 255), (881, 246), (1000, 194), (1052, 171), (1122, 150)]
LEDGE = [(634, 56), (668, 47), (1200, 47)]
WALL, WALL2, WALL3, COPING, PALE, DARK = "#7d766a", "#8c8474", "#6c665c", "#a49b88", "#b3a78f", "#26282a"
PAVING, GRASS, RAIL, RUST, STEEL, ROCK, ROCK2, MOSS, IVY = "#e6e2da", "#cfdfc0", "#e8e9e6", "#8a5a41", "#6f7478", "#a3957f", "#8d8270", "#7f8a63", "#5f7d45"
PAINT = ["#4fb3b0", "#e9e6df", "#d8a63a", "#5577b8", "#c8565a"]
# The street over the wall, and the middle of the mouth with the way out of it.
TOP = 56.0
MOUTH, OUT = Vector((734.5, 301.3)), Vector((math.cos(math.radians(-23.4)), math.sin(math.radians(-23.4))))
SIDE = Vector((-OUT.y, OUT.x))
# The wall that holds the ledge up, and lower ones where the gardens of the Escarpa were.
SHELF = [(733, 296), (776, 277.5), (793, 270.5), (858, 241.5), (874, 236), (961, 198), (1004, 180), (1052, 158), (1119, 135)]
TERRACES = [[(700, 281), (725, 279), (752, 266), (770, 258)], [(648, 288), (689, 288), (712, 287)], [(686, 268), (712, 264), (746, 255)], [(790, 257), (812, 249), (845, 236)], [(880, 222), (905, 209), (932, 196)]]


def low(x):
    return float(np.interp(x, *zip(*LEDGE)))


def steps(line, every):
    out = []
    for a, b in zip(line, line[1:]):
        a, b = Vector(a), Vector(b)
        n = max(1, round((b - a).length / every))
        out += [(a + (b - a) * i / n, a + (b - a) * (i + 1) / n) for i in range(n)]
    return out


def block(s, a, b, wide, z, high, hue, tone=1.0, out=0.0):
    """A straight piece of wall from a to b, `out` metres to its right. Its two ends may be at other heights."""
    d = (b - a).normalized()
    n = Vector((d.y, -d.x))
    z, high = (z, z) if not isinstance(z, tuple) else z, (high, high) if not isinstance(high, tuple) else high
    p, q, r, t = a + n * (out + wide / 2), b + n * (out + wide / 2), b + n * (out - wide / 2), a + n * (out - wide / 2)
    s.hue = hue
    s.face([(*p, z[0]), (*q, z[1]), (*q, high[1]), (*p, high[0])], tone)
    s.face([(*r, z[1]), (*t, z[0]), (*t, high[0]), (*r, high[1])], tone)
    s.face([(*p, high[0]), (*q, high[1]), (*r, high[1]), (*t, high[0])], tone * 1.03)
    s.face([(*t, z[0]), (*p, z[0]), (*p, high[0]), (*t, high[0])], tone)
    s.face([(*q, z[1]), (*r, z[1]), (*r, high[1]), (*q, high[1])], tone)


def courses(s, a, b, z, high, face, tones):
    """Rows of large dark stones on the right side of a wall."""
    d = (b - a).normalized()
    n = Vector((d.y, -d.x)) * face
    rows = max(1, round((high - z) / 0.85))
    for k in range(rows):
        p, q = z + (high - z) * k / rows, z + (high - z) * (k + 1) / rows
        s.hue = rng.choice(tones)
        s.face([(*(a + n), p), (*(b + n), p), (*(b + n), q), (*(a + n), q)], rng.uniform(0.9, 1.08))


def street(x, y):
    """How high the ground was before the ledge: level along here, but for the slope down to the bank behind."""
    return max(TOP, terrain.ground(x, y)) if x < 1040 else terrain.ground(x, y)


def high_wall(s):
    """From the mouth of the tunnel eastwards, lower as the tracks come up to the street."""
    line = [p for p in FONTAINHAS if p[0] > 737]
    line = [(737.5, 308), *line[1:]]
    at = 0
    for a, b in steps(line, 3.0):
        z = low((a.x + b.x) / 2)
        if TOP - z < 0.6:
            break
        courses(s, a, b, z - 0.6, TOP + 0.1, 0, (WALL, WALL, WALL2, WALL3))
        block(s, a, b, 0.7, TOP + 0.05, TOP + 0.4, COPING, rng.uniform(0.95, 1.05), out=-0.15)
        # A light railing, all along the street.
        d = (b - a).normalized()
        n = Vector((-d.y, d.x)) * 0.2
        for up in (0.55, 1.35):
            rod(s, (*(a + n), TOP + up), (*(b + n), TOP + up), 0.05, RAIL, 4)
        for f in (0.0, 0.2, 0.4, 0.6, 0.8):
            p = a + (b - a) * f + n
            rod(s, (*p, TOP + 0.4), (*p, TOP + 1.35), 0.035, RAIL, 3)
        # Twin buttresses, black with age.
        at += (b - a).length
        if int(at / 42) != int((at - (b - a).length) / 42):
            for off in (-0.95, 0.95):
                m = a + d * off
                block(s, m - d * 0.6, m + d * 0.6, 1.0, z - 0.6, TOP - 0.2, WALL3, 0.82, out=0.5)
            block(s, a - d * 1.8, a + d * 1.8, 1.2, TOP - 0.5, TOP + 0.1, COPING, 0.85, out=0.55)
        elif rng.random() < 0.3:
            # People write on it, from the tracks.
            m, wide, tall = a + d * 1.5 + Vector((d.y, -d.x)) * 0.03, rng.uniform(1.0, 1.9), rng.uniform(0.8, 1.7)
            if tall < TOP - z - 0.5:
                s.hue = rng.choice(PAINT)
                s.face([(*(m - d * wide), z + 0.3), (*(m + d * wide), z + 0.3), (*(m + d * wide * 0.96), z + 0.3 + tall), (*(m - d * wide * 0.93), z + 0.2 + tall)])


def terraces(s):
    """The street and the Alameda, over the slope that the ground makes behind the wall."""
    line = [p for p in FONTAINHAS if p[0] != 731.5]
    line.insert(4, (731.5, 294.5))
    back = [(625, 329), (638, 328), (674, 327.5), (716, 327), (733, 330), (751, 333), (787, 317), (871, 281), (892, 272), (1011, 220), (1062, 197), (1130, 177)]
    for i in range(len(line) - 1):
        a, b, c, d = line[i], line[i + 1], back[i + 1], back[i]
        s.hue = PAVING
        for f in range(4):
            p = lambda u, v, g: u + (v - u) * g
            q = [(p(a[0], b[0], f / 4), p(a[1], b[1], f / 4)), (p(a[0], b[0], (f + 1) / 4), p(a[1], b[1], (f + 1) / 4)), (p(d[0], c[0], (f + 1) / 4), p(d[1], c[1], (f + 1) / 4)), (p(d[0], c[0], f / 4), p(d[1], c[1], f / 4))]
            mids = [((u[0] + v[0]) / 2, (u[1] + v[1]) / 2) for u, v in ((q[0], q[3]), (q[1], q[2]))]
            up = lambda p: max(TOP + 0.06, terrain.ground(*p) + 0.06)
            s.face([(*q[0], TOP + 0.06), (*q[1], TOP + 0.06), (*mids[1], up(mids[1])), (*mids[0], up(mids[0]))])
            s.face([(*mids[0], up(mids[0])), (*mids[1], up(mids[1])), (*q[2], terrain.ground(*q[2]) + 0.03), (*q[3], terrain.ground(*q[3]) + 0.03)])
    # Its granite wall stands on the rock, with a parapet.
    for a, b in steps([(625, 302), (638, 301), (674, 300), (718, 297.5), (731.5, 294.5)], 3.0):
        x = (a.x + b.x) / 2
        foot = min(low(x), terrain.ground(*((a + b) / 2 + Vector((0, -3.5))))) - 1.5
        courses(s, a, b, foot, TOP + 0.1, 0, (WALL2, PALE, COPING, WALL2))
        block(s, a, b, 0.6, TOP, TOP + 1.05, WALL2, rng.uniform(0.95, 1.05), out=-0.3)
        block(s, a, b, 0.8, TOP + 1.05, TOP + 1.25, COPING, out=-0.3)
    # Plane trees, in rows under which the market of Vandoma was held.
    for x, y in [(641, 312), (653, 309), (665, 312), (677, 309), (689, 311), (701, 308), (713, 310), (725, 306), (659, 321), (683, 322), (707, 320), *[(749 + 15 * i, 308.5 - 6.45 * i) for i in range(25)]]:
        terrain.tree(s, x, y, rng.uniform(7.5, 10.5), floor=street(x, y), ground=lambda *_: TOP)


def mouth(s, MOUTH=MOUTH, OUT=OUT):
    """A round arch for two tracks, in a front of granite between heavy piers."""
    SIDE = Vector((-OUT.y, OUT.x))
    z = low(MOUTH.x)
    at = lambda a, up, out=0.0: (*(MOUTH + SIDE * a + OUT * out), z + up)
    half, spring, top = 4.25, 3.1, TOP - z + 0.1
    left, right = -7.2, 7.2
    n = 14
    curve = [(half * math.cos(math.pi * i / n), spring + half * 0.86 * math.sin(math.pi * i / n)) for i in range(n + 1)]
    s.hue = WALL2
    for (a, p), (b, q) in zip(curve, curve[1:]):
        s.face([at(b, q), at(a, p), at(a, top), at(b, top)], rng.uniform(0.9, 1.06))
    for a, b in ((half, right), (left, -half)):
        for k in range(8):
            s.hue = rng.choice((WALL, WALL2, WALL2))
            p, q = -1 + (top + 1) * k / 8, -1 + (top + 1) * (k + 1) / 8
            s.face([at(b, p), at(a, p), at(a, q), at(b, q)], rng.uniform(0.9, 1.08))
    # The stones of the arch, and it goes in a little before it is dark.
    s.hue = COPING
    ring = [((half + 0.75) * math.cos(math.pi * i / n), spring + (half * 0.86 + 0.75) * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for i in range(n):
        s.face([at(*curve[i + 1], 0.12), at(*curve[i], 0.12), at(*ring[i], 0.12), at(*ring[i + 1], 0.12)], rng.uniform(0.92, 1.08))
        s.face([at(*ring[i + 1], 0.12), at(*ring[i], 0.12), at(*ring[i], 0), at(*ring[i + 1], 0)])
    inner = [(half, -0.6), *curve, (-half, -0.6)]
    s.hue = WALL3
    for (a, p), (b, q) in zip(inner, inner[1:]):
        s.face([at(a, p, 0.12), at(b, q, 0.12), at(b, q, -2.6), at(a, p, -2.6)], 0.6)
    s.hue = DARK
    s.face([at(a, p, -2.6) for a, p in inner], 0.5)
    for a in (left + 0.7, right - 0.7, -half - 1.3, half + 1.3):
        p = MOUTH + SIDE * a
        block(s, p - SIDE * 0.6, p + SIDE * 0.6, 0.9, z - 0.8, TOP - 0.3, COPING, 0.9, out=0)
    for out, wide, p, q in ((0.15, 1.1, TOP - 0.45, TOP + 0.1), (-0.1, 0.6, TOP + 0.1, TOP + 1.1), (-0.1, 0.85, TOP + 1.1, TOP + 1.3)):
        block(s, MOUTH + OUT * out + SIDE * (right + 0.2), MOUTH + OUT * out + SIDE * (left - 0.2), wide, p, q, COPING if wide > 0.7 else WALL2)


def bank_top(x):
    """How high the land is on the side of the river, which closes over the tracks at the next tunnel."""
    return float(np.interp(x, [985, 1050], [47.9, TOP]))


def seminario(s):
    """The next tunnel, under the Monte do Seminário, and the land between it and the river."""
    mouth(s, Vector((1119.5, 142.4)), Vector((-0.995, 0.1)))
    near = [p for p in SHELF if p[0] >= 961]
    near[0] = (985, 188)
    out = Vector((-0.38, -0.925))
    s.hue = GRASS
    for a, b in steps(near, 8.0):
        rows = [[(*(p + out * (37 * f)), (bank_top(p.x) + 0.05) * (1 - f) + (terrain.ground(*(p + out * 37)) + 0.05) * f if f > 0.5 else max(bank_top(p.x) + 0.05 - 0.02 * f, bank_top(p.x) * (1 - f) + terrain.ground(*(p + out * 37)) * f)) for f in (0, 0.25, 0.5, 0.75, 1)] for p in (a, b)]
        for (p, q), (u, v) in zip(zip(rows[0], rows[0][1:]), zip(rows[1], rows[1][1:])):
            s.face([p, q, v, u])
    # Over the tunnel the land goes on.
    edge = [Vector(p) for p in ((1119, 177), (1119, 150), (1119.5, 142), (1119, 135), (1105, 101))]
    for a, b in zip(edge, edge[1:]):
        c, d = b + Vector((42, 0)), a + Vector((42, 0))
        s.face([(*a, TOP + 0.05), (*b, TOP + 0.05), (*c, terrain.ground(*c) + 0.05), (*d, terrain.ground(*d) + 0.05)])


def shelf(s):
    for a, b in steps(SHELF, 3.0):
        x = (a.x + b.x) / 2
        m = (a + b) / 2
        if x > 985:
            # Here the land is higher than the tracks on this side too, and the wall holds that.
            courses(s, b, a, low(x) - 0.6, bank_top(x), 0, (PALE, WALL2, PALE, COPING))
            block(s, a, b, 0.55, bank_top(x) - 0.2, bank_top(x) + 0.85, PALE, rng.uniform(0.93, 1.05), out=0.25)
            continue
        foot = min(terrain.ground(m.x - 2, m.y - 6), low(x) - 2.5) - 1
        courses(s, a, b, foot, low(x) + 0.5, 0, (PALE, WALL2, PALE, COPING))
        block(s, a, b, 0.55, low(x) - 0.5, low(x) + 0.85, PALE, rng.uniform(0.93, 1.05), out=-0.25)
    for line in TERRACES:
        up = rng.uniform(2.2, 3.2)
        for a, b in steps(line, 3.0):
            za, zb = terrain.ground(*a), terrain.ground(*b)
            block(s, a, b, 0.8, (za - 3, zb - 3), (za + up * 0.5, zb + up * 0.5), PALE, rng.uniform(0.9, 1.06))
    # Masts of the overhead line, on the side of the river.
    for i in range(8):
        f = Vector((748, 295.5)) + OUT * (46 * i)
        z = low(f.x)
        rod(s, (*(f - SIDE * 4.2), z), (*(f - SIDE * 4.2), z + 7.2), 0.13, STEEL, 6)
        rod(s, (*(f - SIDE * 4.2), z + 6.5), (*(f + SIDE * 2.6), z + 6.5), 0.07, STEEL, 4)
        rod(s, (*(f - SIDE * 4.2), z + 7.1), (*(f + SIDE * 0.5), z + 6.5), 0.045, STEEL, 4)


def viaduct(s):
    """The Viaduto da Escarpa, a rusty footbridge from the street over the tracks."""
    a, b = Vector((866.5, 252.0)), Vector((857.5, 233.0))
    for off in (-1.15, 1.15):
        block(s, a, b, 0.2, TOP - 1.0, TOP + 0.25, RUST, out=off)
        n = Vector(((b - a).normalized().y, -(b - a).normalized().x)) * off
        rod(s, (*(a + n), TOP + 1.25), (*(b + n), TOP + 1.25), 0.06, RUST, 4)
        for k in range(11):
            p = a + (b - a) * k / 10 + n
            rod(s, (*p, TOP + 0.2), (*p, TOP + 1.25), 0.05, RUST, 4)
    block(s, a, b, 2.3, TOP - 0.1, TOP + 0.02, STEEL)
    ground = terrain.ground(*b)
    d = (b - a).normalized()
    block(s, b - d * 1.1, b + d * 1.1, 3.0, ground - 2, TOP - 0.1, PALE, 0.95)
    # Steps down to the path of the Escarpa.
    way = Vector((-OUT.x, -OUT.y))
    foot = terrain.ground(*(b + way * 13))
    for k in range(18):
        p = b + way * (1.5 + k * 0.72)
        z = TOP - 0.1 - (TOP - 0.1 - foot) * (k + 1) / 18
        block(s, p, p + way * 0.74, 1.8, min(z - 1.2, terrain.ground(*p) - 1), z, COPING, 1 - 0.04 * (k % 2))


def bank(s):
    """Rock and ivy where the cliff shows under the walls."""
    spots = [(690 + 3.6 * i + rng.uniform(-1.5, 1.5), None) for i in range(12)]
    for x, _ in spots:
        y = float(np.interp(x, [625, 674, 731], [297, 295.5, 289])) - rng.uniform(0.5, 4)
        boulder(s, x, y, rng.uniform(2.4, 4.0), rng.choice((ROCK, ROCK2, MOSS, IVY)))
    for a, b in steps(SHELF[:6], 7.5):
        m = (a + b) / 2
        boulder(s, m.x - rng.uniform(1, 4), m.y - rng.uniform(6, 10), rng.uniform(1.8, 3.6), rng.choice((ROCK, ROCK2, IVY, IVY, MOSS)))


def boulder(s, x, y, size, hue):
    z = terrain.ground(x, y)
    s.hue = hue
    turn = rng.uniform(0, 6)
    rings = [[(x + size * r * rng.uniform(0.8, 1.2) * math.cos(w + turn), y + size * r * rng.uniform(0.8, 1.2) * math.sin(w + turn), z + size * up * rng.uniform(0.85, 1.15)) for w in (2 * math.pi * i / 7 for i in range(7))] for up, r in ((-0.7, 1.1), (0.1, 0.9), (0.5, 0.45))]
    s.loft(rings, 1, tones=0.10)


model("fontainhas", {"walls": lambda s: (high_wall(s), shelf(s)), "mouth": lambda s: (mouth(s), seminario(s)), "terraces": terraces, "bridge": viaduct, "bank": bank}, {
    "mouth": ((790, 262, 60), (737, 303, 50), 55, (1000, 760)), "air": ((860, 130, 130), (790, 280, 48), 50, (1300, 860)), "along": ((722, 290, 62), (860, 240, 50), 62, (1100, 760)), "east": ((1030, 120, 85), (1110, 148, 50), 60, (1000, 760)),
}, soft=0.45)
