"""The four bridges up the river from the Ponte Luís I: Infante, Maria Pia, São João and Freixo.

  blender --background --factory-startup --python models/upriver.py -- [--land] [--only NAME] [--preview DIR [view ...]]

Our own models. Where they stand comes from OpenStreetMap and src/client/spans.json, and the rest from photographs and the published
sizes. Run models/hill_east.py first: their piers stand on that ground. In metres from the middle of each bridge: along it towards
Gaia (+X), to the left of that (+Y), and up from the quays.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import terrain  # noqa: E402
from masonry import model, rod  # noqa: E402
from ponte_luis import beam, steps  # noqa: E402
from sculpt import rng  # noqa: E402

terrain.use("hill-east.json")
with open(os.path.join(terrain.ROOT, "src", "client", "spans.json"), encoding="utf8") as f:
    SPANS = json.load(f)
ORIGIN = terrain.HILL["at"]
KX = 111320 * math.cos(math.radians(ORIGIN[1]))
CONCRETE, PALE, SHADE, ROAD, PATH, PAINT, STEEL = "#e2e0d9", "#eceae4", "#c2c0b9", "#9b9da0", "#cfccc4", "#f3f2ee", "#c8ccce"
IRON, DARK, STONE, RUST, WOOD, BALLAST, RAIL, GREEN = "#8b9aa8", "#6f7f8d", "#b9a98c", "#8a6b55", "#8d7a66", "#a39d94", "#d0d3d5", "#2c7a55"


class Deck:
    """Where a bridge is, and boxes and strips that follow its deck."""

    def __init__(self, name):
        b = SPANS[name]
        self.turn, self.high, self.crest, (self.a, self.b), self.half = math.radians(b["turned"]), b["high"], b.get("crest", 0), b["ends"], b["half"]
        self.known = b.get("middle", [[self.a, 0], [self.b, 0]])
        # Wheels touch the road at the height that the map knows, so the deck below it lies a little lower.
        self.sunk = 0.3 if name in ("infante", "freixo") else 0
        self.at = (b["at"][0] - ORIGIN[0]) * KX, (b["at"][1] - ORIGIN[1]) * 111200

    def mid(self, x):
        for (a, p), (b, q) in zip(self.known, self.known[1:]):
            if x <= b:
                return p + (q - p) * max(0, (x - a) / (b - a))
        return self.known[-1][1]

    def top(self, x):
        return self.high - self.sunk + self.crest * (1 - (2 * (x - self.a) / (self.b - self.a) - 1) ** 2)

    def ground(self, x, y=0.0):
        y += self.mid(x)
        c, s = math.cos(self.turn), math.sin(self.turn)
        return terrain.ground(self.at[0] + x * c - y * s, self.at[1] + x * s + y * c)

    def strip(self, s, xs, right, left, up, hue, tone=1.0, under=False):
        """A band along the deck. `right`, `left` and `up`, from the road, may depend on x."""
        f = lambda v: v if callable(v) else (lambda x: v)
        right, left, up = f(right), f(left), f(up)
        s.hue = hue
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            p = [(x, self.mid(x) + side(x), self.top(x) + up(x)) for x, side in ((a, right), (b, right), (b, left), (a, left))]
            s.face(p[::-1] if under else p, tone * (1 + 0.012 * (i % 2)))

    def side(self, s, xs, y, low, high, hue, tone=1.0, lean=0.0):
        """An upright face along the deck that looks away from its middle. Its foot leans inwards by `lean`."""
        f = lambda v: v if callable(v) else (lambda x: v)
        low, high = f(low), f(high)
        s.hue = hue
        e = 1 if y > 0 else -1
        for i, (a, b) in enumerate(zip(xs, xs[1:])):
            p = [(a, self.mid(a) + y - e * lean, self.top(a) + low(a)), (b, self.mid(b) + y - e * lean, self.top(b) + low(b)), (b, self.mid(b) + y, self.top(b) + high(b)), (a, self.mid(a) + y, self.top(a) + high(a))]
            s.face(p[::-1] if e > 0 else p, tone * (1 + 0.012 * (i % 2)))

    def girder(self, s, xs, half, deep, foot, hue, slab=0.5):
        """A hollow beam below a wider slab: `half` the width of the slab and `foot` that of the beam's bottom."""
        for e in (-1, 1):
            self.side(s, xs, e * half, -slab, 0.25, hue, 1.03)
            self.side(s, xs, e * (foot + 1.1), lambda x: -deep(x), -slab - 0.5, hue, 0.97, 1.1)
            inner, outer = sorted((e * (foot + 1.1), e * half))
            s.hue = hue
            for a, b in zip(xs, xs[1:]):
                up = lambda x, y: self.top(x) - (slab if abs(y) == half else slab + 0.5)
                s.face([(x, self.mid(x) + y, up(x, y)) for x, y in ((a, outer), (b, outer), (b, inner), (a, inner))], 0.88)
        self.strip(s, xs, -foot, foot, lambda x: -deep(x), hue, 0.84, True)

    def railing(self, s, xs, y, hue=PAINT, high=1.05):
        for e in (-1, 1):
            edge = lambda x, up: (x, self.mid(x) + e * y, self.top(x) + up)
            for a, b in zip(xs, xs[1:]):
                beam(s, edge(a, high), edge(b, high), 0.12)
                beam(s, edge(a, high * 0.55), edge(b, high * 0.55), 0.07)
                beam(s, edge(a, 0), edge(a, high), 0.12)


def column(s, x, y, low, high, foot, head, hue=CONCRETE, tone=1.0):
    """A pier that tapers from `foot` to `head`, each how long and wide it is."""
    s.hue = hue
    ring = lambda z, size: [(x + a * size[0] / 2, y + b * size[1] / 2, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    s.loft([ring(low, foot), ring(high, head)], 1, tones=0.015)


def lamps(s, d, every, y, lean, high=10.0, start=18):
    x = d.a + start
    while x < d.b - 10:
        for e in (-1, 1):
            p = (x, d.mid(x) + e * y, d.top(x))
            rod(s, p, (p[0], p[1], p[2] + high), 0.12, STEEL, 5, tip=0.07)
            rod(s, (p[0], p[1], p[2] + high), (p[0], p[1] - e * lean, p[2] + high + 0.5), 0.07, STEEL, 4)
            s.hue = STEEL
            s.box((p[0], p[1] - e * (lean + 0.4), p[2] + high + 0.4), (0.35, 1.0, 0.18))
        x += every


def dashes(s, d, y, up, every=12, long=4):
    x = d.a + 4
    while x < d.b - 6:
        d.strip(s, [x, x + long], y - 0.09, y + 0.09, up, PAINT)
        x += every


def infante(s):
    """By Adão da Fonseca, Fernández Ordóñez and others: an arch of 280 m, only a metre and a half thick, that rises 25 m and runs
    into the deck in its middle."""
    d = Deck("infante")
    xs = steps(d.a, d.b, 14.5)
    d.girder(s, xs, 10, lambda x: 4.5, 7.2, PALE)
    d.strip(s, xs, -10, 10, 0.25, PATH)
    d.strip(s, xs, -6.8, 6.8, 0.3, ROAD)
    for y in (-3.45, 3.45):
        dashes(s, d, y, 0.33)
    for y in (-0.16, 0.16, -6.6, 6.6):
        d.strip(s, xs, y - 0.06, y + 0.06, 0.33, PAINT)
    d.railing(s, steps(d.a, d.b, 3.6), 9.85, STEEL, 1.3)
    for e in (-1, 1):
        d.side(s, xs, e * 7.0, 0.25, 0.95, CONCRETE)
        d.side(s, xs, e * 6.99, 0.25, 0.95, CONCRETE)
        d.strip(s, xs, e * 7.0 - 0.12, e * 7.0 + 0.12, 0.95, CONCRETE)
    # Straight from one column to the next, as its middle is a polygon.
    joints = [-140, -105, -70, -35, 35, 70, 105, 140]
    under = {140: d.high - 33.5, 105: d.high - 20.6, 70: d.high - 11.4, 35: d.high - 5.9}
    wide = {140: 9.6, 105: 7.6, 70: 6.1, 35: 5.0}
    for a, b in zip(joints, joints[1:]):
        za, zb, wa, wb = under[abs(a)], under[abs(b)], wide[abs(a)], wide[abs(b)]
        s.hue = PALE
        n = 3
        for i in range(n):
            f, g = i / n, (i + 1) / n
            x0, x1 = a + (b - a) * f, a + (b - a) * g
            z0, z1, w0, w1 = za + (zb - za) * f, za + (zb - za) * g, wa + (wb - wa) * f, wa + (wb - wa) * g
            # Inside the deck there is no top to see.
            t = 1.5
            s.face([(x0, -w0, z0 + t), (x1, -w1, z1 + t), (x1, w1, z1 + t), (x0, w0, z0 + t)], 1.02)
            s.face([(x0, w0, z0), (x1, w1, z1), (x1, -w1, z1), (x0, -w0, z0)], 0.86)
            s.face([(x0, -w0, z0), (x1, -w1, z1), (x1, -w1, z1 + t), (x0, -w0, z0 + t)])
            s.face([(x0, w0, z0 + t), (x1, w1, z1 + t), (x1, w1, z1), (x0, w0, z0)])
    for e in (-1, 1):
        for x in (70, 105, 140):
            w = wide[x] * 2 - 0.6
            column(s, e * x, 0, under[x] + 1.2 if x < 140 else d.ground(e * x) - 3, d.high - 4.4, (1.8, w), (1.5, min(w, 13.5)), CONCRETE)
        # The feet of the arch in the rock, and the piers on land.
        low = d.ground(e * 143) - 6
        column(s, e * 143, 0, low, under[140] + 1.6, (11, 24), (8, 20.5), SHADE)
        column(s, e * 175, 0, d.ground(e * 175) - 3, d.high - 4.4, (1.8, 13.5), (1.6, 13.5), CONCRETE)
        column(s, e * 200, 0, d.high - 14, d.high - 0.6, (7, 20.2), (7, 20.2), CONCRETE)
    lamps(s, d, 35, 7.6, 1.6, 9)


def lattice(s, x, y, low, high, foot, head, floors, hue=IRON):
    """A pier of iron: four leaning legs with crosses between them. `foot` and `head` are half as long and wide as it is."""
    corner = lambda k, a, b: Vector((x + a * (foot[0] + (head[0] - foot[0]) * k), y + b * (foot[1] + (head[1] - foot[1]) * k), low + (high - low) * k))
    s.hue = hue
    for a in (-1, 1):
        for b in (-1, 1):
            beam(s, corner(0, a, b), corner(1, a, b), 0.55)
    for f in range(floors):
        k, l = f / floors, (f + 1) / floors
        for p, q in (((-1, -1), (1, -1)), ((1, -1), (1, 1)), ((1, 1), (-1, 1)), ((-1, 1), (-1, -1))):
            beam(s, corner(k, *p), corner(l, *q), 0.22)
            beam(s, corner(k, *q), corner(l, *p), 0.22)
            beam(s, corner(l, *p), corner(l, *q), 0.3)


def maria_pia(s):
    """By Gustave Eiffel and Théophile Seyrig: a crescent of 160 m that stands on two hinges, 3.9 m wide above and 15 m below."""
    d = Deck("maria-pia")
    deep = 3.6
    xs = steps(d.a, d.b, 4.0)
    d.strip(s, xs, -1.6, 1.6, 0.0, BALLAST)
    for a, b in zip(xs, xs[1:]):
        for m in (a + 1, a + 3):
            s.hue = WOOD
            s.box((m, 0, d.high + 0.02), (0.5, 2.9, 0.16))
    for y in (-0.84, 0.84):
        d.strip(s, xs, y - 0.06, y + 0.06, 0.34, RUST)
    for e in (-1, 1):
        # Paths at both sides of the track, with a railing.
        lo, hi = sorted((e * 1.6, e * 3.0))
        d.strip(s, xs, lo, hi, 0.1, DARK)
        for a, b in zip(xs, xs[1:]):
            s.hue = IRON
            edge = lambda x, up, y=2.25: (x, e * y, d.high + up)
            beam(s, edge(a, -0.2), edge(b, -0.2), 0.4, 0.5)
            beam(s, edge(a, -deep), edge(b, -deep), 0.45)
            beam(s, edge(a, -0.2), edge(a, -deep), 0.24)
            m = (a + b) / 2
            for p, q in ((a, m), (m, b)):
                beam(s, edge(p, -0.2), edge(q, -deep), 0.16)
                beam(s, edge(p, -deep), edge(q, -0.2), 0.16)
            beam(s, edge(a, 1.15, 2.95), edge(b, 1.15, 2.95), 0.1)
            beam(s, edge(a, 0.6, 2.95), edge(b, 0.6, 2.95), 0.06)
            beam(s, edge(a, 0, 2.95), edge(a, 1.15, 2.95), 0.1)
            if e > 0:
                beam(s, edge(a, -deep), (a, -2.25, d.high - deep), 0.22)
                beam(s, edge(a, -deep), (b, -2.25, d.high - deep), 0.16)
    # The crescent. Its two edges meet at the hinges.
    n, reach, foot = 26, 80.0, 5.5
    crown = d.high - deep - 0.5
    outer = lambda t: foot + 0.6 + (crown - foot - 0.6) * (1 - abs(t) ** 2.25)
    inner = lambda t: foot + (crown - 10 - foot) * (1 - abs(t) ** 2.0)
    wide = lambda z: 7.5 + (1.95 - 7.5) * ((z - foot) / (crown - foot)) ** 0.9 if z > foot else 7.5
    at = lambda i, e, curve: (lambda t: Vector((reach * t, e * wide(curve(t)), curve(t))))(-1 + 2 * i / n)
    s.hue = IRON
    for e in (-1, 1):
        for i in range(n):
            o, o2, u, u2 = at(i, e, outer), at(i + 1, e, outer), at(i, e, inner), at(i + 1, e, inner)
            beam(s, o, o2, 0.7, 0.8, 1.05)
            beam(s, u, u2, 0.7, 0.8, 1.05)
            if 0 < i:
                beam(s, o, u, 0.36)
            beam(s, o, u2, 0.3)
            beam(s, u, o2, 0.3)
    for i in range(n + 1):
        for curve in (outer, inner):
            a, b = at(i, -1, curve), at(i, 1, curve)
            beam(s, a, b, 0.32)
            if i < n:
                beam(s, a, at(i + 1, 1, curve), 0.22)
                beam(s, b, at(i + 1, -1, curve), 0.22)
    head = (0.9, 2.1)
    for e in (-1, 1):
        # On the arch, over its feet, and on the slopes.
        x = e * 53
        lattice(s, x, 0, outer(53 / reach) + 0.3, d.high - deep, (1.7, 3.4), head, 2)
        for x, size in ((86, (2.8, 7.2)), (117, (2.2, 5.0)), (150, (1.8, 3.8))):
            low = max(d.ground(e * x), 0) + 2.5 if x != 86 else max(6.0, d.ground(e * x) + 2)
            if d.high - deep - low < 5:
                continue
            column(s, e * x, 0, d.ground(e * x) - 4, low, (size[0] * 2 + 3.4, size[1] * 2 + 3.4), (size[0] * 2 + 1.6, size[1] * 2 + 1.6), STONE)
            lattice(s, e * x, 0, low, d.high - deep, size, head, max(2, round((d.high - deep - low) / 7)))
        # The stone that the hinges rest on slopes down to the river.
        s.hue = STONE
        a, b = e * 77.5, e * 90
        foot_ = [(a - e * 5, -9.5, -3), (b, -9.5, -3), (b, 9.5, -3), (a - e * 5, 9.5, -3)]
        mid = [(a, -9, foot - 0.5), (b, -9, foot + 0.5), (b, 9, foot + 0.5), (a, 9, foot - 0.5)]
        s.loft([foot_[::e], mid[::e]], 1, tones=0.05)
        column(s, e * (d.b - 3), 0, d.high - 14, d.high - 0.3, (8, 7), (8, 6.4), STONE)


def sao_joao(s):
    """By Edgar Cardoso: a beam of white concrete over two piers in the river, 250 m apart."""
    d = Deck("sao-joao")
    main, reach = 125.0, 250.0
    # Where it stands on land.
    porto = [-(reach + 60 * i) for i in range(4)]
    gaia = [reach + 60 * i for i in range(7)]

    def deep(x):
        t = abs(x)
        if t <= reach:
            f = abs(t - main) / main
            return 6.5 + 6.5 * max(0, 1 - f) ** 1.9
        return 6.5 - 1.5 * min(1, (t - reach) / 60)

    xs = sorted(set([round(x, 2) for x in steps(d.a, d.b, 12.0)] + [-main, main] + [e * main + k for e in (-1, 1) for k in (-16, -8, -4, 4, 8, 16)]))
    d.girder(s, xs, 6.4, deep, 3.3, PALE, 0.45)
    d.strip(s, xs, -6.4, 6.4, 0.2, PATH)
    for y in (-2.7, 2.7):
        d.strip(s, xs, y - 1.5, y + 1.5, 0.22, BALLAST)
        for r in (-0.84, 0.84):
            d.strip(s, xs, y + r - 0.07, y + r + 0.07, 0.3, RAIL)
    d.railing(s, steps(d.a, d.b, 4.0), 6.25, STEEL, 1.15)
    for e in (-1, 1):
        # They widen into the beam, and again towards the water.
        x, m = e * main, d.mid(e * main)
        low = d.high - deep(x)
        s.hue = PALE
        ring = lambda z, long, wide: [(x + long * a, m + wide * b, z) for a, b in ((-1, -0.55), (-0.6, -1), (0.6, -1), (1, -0.55), (1, 0.55), (0.6, 1), (-0.6, 1), (-1, 0.55))]
        s.loft([ring(-3, 5.4, 7.6), ring(1.2, 5.2, 7.4), ring(1.2, 4.2, 6.4), ring(8, 3.7, 5.6), ring(20, 3.1, 4.7), ring(low - 10, 2.9, 4.2), ring(low - 4, 3.3, 4.0), ring(low - 1, 5.0, 3.9), ring(low + 1.6, 8.5, 3.7), ring(low + 3.2, 12.5, 3.5)], 1, tones=0.012)
    for x in porto + gaia:
        z = d.ground(x)
        if d.a + 12 < x < d.b - 12 and d.high - deep(x) - z > 2:
            tall = d.high - deep(x) - z
            column(s, x, d.mid(x), z - 3, d.high - deep(x), (2.6 + tall * 0.03, 7.4 + tall * 0.05), (2.4, 6.6), CONCRETE)
    for x, e in ((d.a, 1), (d.b, -1)):
        column(s, x + e * 4, d.mid(x + e * 4), d.high - 14, d.high - 0.6, (9, 12.9), (9, 12.9), CONCRETE)
    # Masts for the wires over the tracks.
    s.hue = DARK
    for x in steps(d.a + 20, d.b - 20, 50):
        m = d.mid(x)
        for e in (-1, 1):
            beam(s, (x, m + e * 5.6, d.high), (x, m + e * 5.6, d.high + 7.6), 0.26)
            beam(s, (x, m + e * 5.6, d.high + 6.9), (x, m + e * 2.3, d.high + 6.3), 0.12)
            beam(s, (x, m + e * 5.6, d.high + 5.7), (x, m + e * 2.3, d.high + 5.9), 0.1)


def line(strips, up):
    def build(s):
        d = Deck("sao-joao")
        for right, left in strips:
            d.strip(s, steps(d.a, d.b, 12), right, left, up, GREEN)
    return build


def freixo(s):
    """By António Reis: two decks side by side, which grow deeper over the round piers. The longest of its eight spans is 150 m."""
    d = Deck("freixo")
    c = 42.0
    piers = [-340, c - 340, c - 265, c - 190, c - 75, c + 75, c + 190, c + 265, 345]

    def deep(x):
        a = max([p for p in piers if p <= x], default=d.a)
        b = min([p for p in piers if p > x], default=d.b)
        long, f = b - a, (x - a) / (b - a)
        most = 3.0 + max(0, long - 70) * 0.055
        near = max(1 - f if a > d.a else 0, f if b < d.b else 0)
        return 3.0 + (most - 3.0) * max(0, 2 * near - 1) ** 1.7

    xs = sorted(set([round(x, 2) for x in steps(d.a, d.b, 9.35)] + piers))
    for side in (-1, 1):
        # One deck for each way. They lie a little apart.
        own = Deck("freixo")
        own.known = [[own.a, side * 9.05], [own.b, side * 9.05]]
        own.girder(s, xs, 8.85, deep, 4.3, PALE)
        own.strip(s, xs, -8.85, 8.85, 0.25, PATH)
        own.strip(s, xs, -7.9, 7.9, 0.29, ROAD)
        for y in (-3.6, 0, 3.6):
            dashes(s, own, y, 0.32)
        for y in (-7.4, 7.4):
            own.strip(s, xs, y - 0.08, y + 0.08, 0.32, PAINT)
        for e in (-1, 1):
            for w in (8.05, 8.4):
                own.side(s, xs, e * w, 0.25, 1.05, CONCRETE)
            own.strip(s, xs, e * 8.22 - 0.18, e * 8.22 + 0.18, 1.05, CONCRETE)
        edge = lambda x, up: (x, side * 17.8, d.top(x) + up)
        s.hue = STEEL
        rails = steps(d.a, d.b, 4.7)
        for a, b in zip(rails, rails[1:]):
            beam(s, edge(a, 1.5), edge(b, 1.5), 0.12)
            beam(s, edge(a, 0.2), edge(a, 1.5), 0.12)
        for x in piers:
            s.hue = PALE
            low = max(d.ground(x, side * 9), -1)
            big = 2.2 if abs(x - c) < 200 else 1.6
            s.round([(big, low - 3), (big, d.top(x) - deep(x) + 0.3)], 14, (x, side * 9.05), 2, tones=0.012)
        for e, x in ((1, d.a), (-1, d.b)):
            column(s, x + e * 4, side * 9.05, d.high - 13, d.high - 0.4, (9, 17.6), (9, 17.6), CONCRETE)
    for x in piers:
        if d.ground(x) < 1.5:
            s.hue = SHADE
            s.loft([[(x + 4.2 * math.cos(t), (14.5 if abs(math.sin(t)) < 0.99 else 15.5) * math.sin(t) * (1 if abs(math.cos(t)) < 0.8 else 1), z) for t in (2 * math.pi * i / 16 for i in range(16))] for z in (-3, 1.4)], 2, tones=0.02)
    lamps(s, d, 37, 17.5, 2.0, 11, 24)
    # The signs over the road, one for each way.
    for x, side in ((-230, 1), (250, -1)):
        z = d.top(x)
        for y in (0.6, 17.4):
            rod(s, (x, side * y, z), (x, side * y, z + 7.6), 0.16, STEEL, 6)
        rod(s, (x, side * 0.6, z + 7.4), (x, side * 17.4, z + 7.4), 0.16, STEEL, 6)
        for y in (5, 11.5):
            s.hue = "#2b63a8"
            s.box((x, side * y, z + 5.9), (0.2, 4.6, 2.6))


def land(d):
    """The hills, only for the pictures."""
    def build(s):
        w, h = terrain.HILL["size"]
        step = terrain.HILL["step"]
        c, k = math.cos(d.turn), math.sin(d.turn)
        s.hue = "#a9b58c"
        spot = lambda i, j: (terrain.HILL["from"][0] + step * i - d.at[0], terrain.HILL["from"][1] + step * j - d.at[1], terrain.HILL["high"][j * w + i] / 10)
        for j in range(h - 1):
            for i in range(w - 1):
                p = [spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)]
                if math.hypot(*p[0][:2]) < 800:
                    s.face([(x * c + y * k, y * c - x * k, z - 0.1) for x, y, z in p])
    return build


SHOTS = lambda far, z: {"side": ((40, far, 18), (0, 0, z * 0.5), 52, (1400, 620)), "air": ((-far * 0.9, far * 0.7, z * 3.2), (20, 0, z * 0.4), 46, (1300, 800))}
BRIDGES = {
    "infante": ({"bridge": infante}, SHOTS(330, 58)),
    "maria-pia": ({"bridge": maria_pia}, {**SHOTS(290, 54), "near": ((-20, 120, 10), (55, 0, 30), 60, (1000, 800))}),
    "sao-joao": ({"bridge": sao_joao, "line-near": line(((-3.5, -1.9), (1.9, 3.5)), 0.27), "line-far": line(((-4.6, 4.6),), 0.5)}, SHOTS(460, 56)),
    "freixo": ({"bridge": freixo}, {**SHOTS(420, 28), "near": ((-70, 75, 9), (60, 0, 22), 60, (1100, 760))}),
}
only = sys.argv[sys.argv.index("--only") + 1] if "--only" in sys.argv else None
for name, (parts, views) in BRIDGES.items():
    if only in (None, name):
        model(name, {**parts, "land": land(Deck(name))} if "--land" in sys.argv else parts, {f"{name}-{k}": v for k, v in views.items()}, soft=0.42)
