"""The boats on the Douro. Each lies with its middle at a place, and its bow along `turn`."""
import math

from mathutils import Vector

from masonry import letters, rod
from sculpt import rng

WOOD, TAR, SAIL = "#7c5232", "#332a24", "#efe6d2"


def frame(x, y, turn, z=0.0):
    c, s = math.cos(turn), math.sin(turn)
    return lambda a, b, h: Vector((x + a * c - b * s, y + a * s + b * c, z + h))


def rabelo(s, x, y, turn, house="", hue="#1d1d1f", sail=True, long=19.0, casks=True):
    """A rabelo: it brought the wine down the river in casks, steered with a long oar from a platform. Now each has the name of a port house on its sail."""
    at = frame(x, y, turn)
    n = 14
    ribs = []
    for i in range(n + 1):
        t = i / n
        a = (t - 0.5) * long
        wide = 2.25 * math.sin(math.pi * min(1, max(0, 0.06 + 0.9 * t))) ** 0.62
        low = -0.3 + 2.1 * max(0, t - 0.78) ** 1.3 * 3.2 + 1.3 * max(0, 0.16 - t) * 3
        top = 0.95 + 5.4 * max(0, t - 0.66) ** 1.7 + 4.0 * max(0, 0.2 - t) ** 1.5
        ribs.append((a, max(0.06, wide), low, top))
    for (a, w, lo, hi), (b, v, lo2, hi2) in zip(ribs, ribs[1:]):
        for e in (-1, 1):
            for z0, z1, y0, y1, tint in ((0, 0.55, 0.62, 0.9, TAR), (0.55, 1, 0.9, 1, WOOD)):
                f = [at(a, e * w * y0, lo + (hi - lo) * z0), at(b, e * v * y0, lo2 + (hi2 - lo2) * z0), at(b, e * v * y1, lo2 + (hi2 - lo2) * z1), at(a, e * w * y1, lo + (hi - lo) * z1)]
                s.hue = tint
                s.face(f if e < 0 else f[::-1], rng.uniform(0.94, 1.05))
            f = [at(a, e * w, hi), at(b, e * v, hi2), at(b, e * v * 0.9, hi2), at(a, e * w * 0.9, hi)]
            s.hue = "#96683f"
            s.face(f if e < 0 else f[::-1], 1.1)
            f = [at(a, e * w * 0.9, hi), at(b, e * v * 0.9, hi2), at(b, e * v * 0.85, 0.35), at(a, e * w * 0.85, 0.35)]
            s.hue = WOOD
            s.face(f if e < 0 else f[::-1], 0.75)
        s.hue = "#a77b50"
        s.face([at(a, -w * 0.87, 0.36), at(b, -v * 0.87, 0.36), at(b, v * 0.87, 0.36), at(a, w * 0.87, 0.36)], rng.uniform(0.9, 1.05))
    # The platform from which it is steered, and the long oar.
    for a in (-5.6, -3.4):
        for b in (-1.1, 1.1):
            rod(s, at(a, b, 0.3), at(a, b, 2.5), 0.07, WOOD, 5)
    p = at(-4.5, 0, 2.5)
    s.hue = "#96683f"
    s.box(tuple(p), (2.8, 2.6, 0.14), turn)
    rod(s, at(-2.8, 0, 3.5), at(-13.2, 0, -0.1), 0.09, WOOD, 5)
    if casks:
        for i in range(5):
            for b, h in ((-0.95, 0.85), (0.0, 0.85), (0.95, 0.85), (-0.48, 1.6), (0.48, 1.6)):
                a = -1.5 + i * 1.35
                barrel(s, at(a, b, h), turn, 0.43, 1.2)
    rod(s, at(1.2, 0, 0.3), at(1.2, 0, 10.5), 0.13, WOOD, 6, tip=0.07)
    rod(s, at(1.2, -3.2, 9.0), at(1.2, 3.2, 9.0), 0.07, WOOD, 5)
    for b in (-2.0, 2.0):
        rod(s, at(1.2, 0, 10.2), at(-3.4, b, 1.0), 0.025, TAR, 3)
    if not sail:
        for k in range(7):
            p = at(1.2, -2.8 + k * 0.93, 8.75)
            s.hue = SAIL
            s.box(tuple(p), (0.35, 0.9, 0.35), turn)
        return
    m = 6
    belly = lambda u, v: at(1.3 + 0.9 * math.sin(math.pi * v) * (1 - 0.4 * (2 * u - 1) ** 2), (u - 0.5) * (6.2 - 0.7 * v), 9.0 - 6.2 * v)
    for i in range(m):
        for j in range(m):
            f = [belly(i / m, (j + 1) / m), belly((i + 1) / m, (j + 1) / m), belly((i + 1) / m, j / m), belly(i / m, j / m)]
            s.hue = SAIL
            s.face(f, 1)
            s.face([p - (at(0.03, 0, 0) - at(0, 0, 0)) for p in f[::-1]], 0.95)
    if house:
        size = min(1.1, 5.6 / len(house))
        for front in (1, -1):
            letters(s, house, size, lambda a, b: belly(0.5 + front * a / 6.0, 0.44 - b / 6.2) + (at(front * 0.06, 0, 0) - at(0, 0, 0)), hue)


def barrel(s, at, turn, r, long):
    along = Vector((math.cos(turn), math.sin(turn), 0))
    side, up = Vector((-along.y, along.x, 0)), Vector((0, 0, 1))
    n = 9
    ring = lambda a, q: [at + along * a + (side * math.cos(2 * math.pi * k / n) + up * math.sin(2 * math.pi * k / n)) * q for k in range(n)]
    rings = [ring(-long / 2, r * 0.82), ring(-long / 6, r), ring(long / 6, r), ring(long / 2, r * 0.82)]
    for i, (p, q) in enumerate(zip(rings, rings[1:])):
        s.hue = "#8d6138" if i != 1 else "#a2733f"
        for k in range(n):
            s.face([p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]][::-1], rng.uniform(0.94, 1.05))
    s.hue = "#b98c58"
    s.face(rings[0])
    s.face(rings[-1][::-1])


def cruiser(s, x, y, turn, long=42.0, decks=2, trim="#27568f"):
    """One of the white boats that take visitors under the six bridges."""
    at = frame(x, y, turn)
    n, half = 12, 3.9
    edge = []
    for i in range(n + 1):
        t = i / n
        edge.append(((t - 0.5) * long, half * (1 if t < 0.72 else math.sqrt(max(0.0, 1 - ((t - 0.72) / 0.285) ** 2))) * (0.9 if i == 0 else 1)))
    ring = [(a, -b) for a, b in edge] + [(a, b) for a, b in edge[::-1]]
    def slab(r, lo, hi, hue, tone=1.0):
        s.hue = hue
        for (a, b), (c, d) in zip(r, r[1:] + r[:1]):
            if math.dist((a, b), (c, d)) > 0.01:
                s.face([at(a, b, lo), at(c, d, lo), at(c, d, hi), at(a, b, hi)], tone)
        s.face([at(a, b, hi) for a, b in r], tone)
    slab([(a, b * 0.9) for a, b in ring], -0.3, 0.5, trim)
    slab(ring, 0.5, 1.5, "#f4f3ef")
    for k in range(decks):
        z = 1.5 + 2.7 * k
        r = [(-long * 0.44, -half * 0.86), (long * (0.26 - 0.08 * k), -half * 0.86), (long * (0.33 - 0.08 * k), 0), (long * (0.26 - 0.08 * k), half * 0.86), (-long * 0.44, half * 0.86)]
        slab(r, z, z + 0.8, "#f4f3ef")
        slab([(a * 0.995, b * 0.97) for a, b in r], z + 0.8, z + 2.1, "#3c5463")
        slab([(a * 1.015, b * 1.04) for a, b in r], z + 2.1, z + 2.5, "#f7f6f2")
        for i in range(12):
            a = -long * 0.42 + i * long * 0.66 / 12
            for b in (-1, 1):
                s.hue = "#f4f3ef"
                s.box(tuple(at(a, b * half * 0.845, z + 0.8)), (0.22, 0.12, 1.3), turn)
    z = 1.5 + 2.7 * decks - 0.2
    for i in range(16):
        a = -long * 0.42 + i * long * 0.5 / 15
        for b in (-1, 1):
            rod(s, at(a, b * half * 0.84, z), at(a, b * half * 0.84, z + 1.0), 0.03, "#d8dadb", 3)
    for b in (-1, 1):
        rod(s, at(-long * 0.42, b * half * 0.84, z + 1.0), at(long * 0.08, b * half * 0.84, z + 1.0), 0.04, "#d8dadb", 4)
    p = at(long * 0.1, 0, z)
    s.hue = "#f4f3ef"
    s.box(tuple(p), (3.2, 3.4, 2.2), turn)
    rod(s, at(long * 0.07, 0, z + 2.2), at(long * 0.07, 0, z + 4.4), 0.05, "#c9cccd", 4)
