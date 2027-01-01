"""The Rua de Santa Catarina, from the church of Santo Ildefonso past the Café Majestic to the Capela das Almas.

  blender --background --factory-startup --python models/catarina.py -- [--preview DIR [view ...]]

Our own model. The outlines and floors of all the houses come from OpenStreetMap, by way of src/client/catarina.json. The two churches,
the Majestic, the Palladium, the Casa Inglesa, the Grande Hotel and the Via Catarina follow photographs; the other fronts are a likeness
of what stands in the street, and so are the scenes on the tiles. Metres east and north of 41.1475, -8.6064.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import terrain  # noqa: E402
from masonry import DARK, GRANITE, PALE, Side, arch, figure, lay, letters, model, prism, rod, sides, tube, urn, wider  # noqa: E402
from people import shopper  # noqa: E402
from sculpt import rng  # noqa: E402

with open(os.path.join(terrain.ROOT, "src", "client", "catarina.json"), encoding="utf8") as f:
    DATA = json.load(f)
HOUSES = [{**h, "ring": [tuple(p) for p in h["ring"]]} for h in DATA["houses"]]
AT = terrain.HILL["at"]
EAST, NORTH = (DATA["at"][0] - AT[0]) * 111320 * math.cos(math.radians(AT[1])), (DATA["at"][1] - AT[1]) * 111200
HILLS = []
for name in ("hill.json", "hill-east.json"):
    terrain.use(name)
    HILLS.append(terrain.HILL)

WHITE, CREAM, PANE, SHOP, IRON, TILE, LEAD, WOOD = "#f0ece2", "#e9dfc8", "#5d6d76", "#39424a", "#33403e", "#b9603f", "#9aa1a5", "#7a3626"
# Plaster, granite and glazed tiles, as along the street.
WALLS = ("#ece7db", "#ece7db", "#ded4bf", "#c9bda6", "#b9ae9c", "#8fb3c9", "#7fa8c4", "#8dbfb0", "#dcc27e", "#c98873", "#cfd8d6", "#e3c9a8", "#a9bfa0")
SIGNS = ("#26323c", "#b5303a", "#1f5b8c", "#2f6b4c", "#e0b23c", "#f2efe8", "#3a3a3c", "#7c3f6e", "#d9663a")
BLUES = ("#274b9f", "#3f68b8", "#6d90cf", "#a3bce2", "#d8e3f1", "#eef2f6")
# The middle of the street, from south to north.
LINE = [Vector((*p, 0)) for p in ((-59.7, -146.3), (-37.5, -65.3), (-34.1, -52.9), (-21.6, -10), (-4.7, 54), (5.9, 90.9), (9.6, 104.7), (49.9, 247.4), (54, 262.2), (73.2, 334.7))]


def ground(x, y):
    high = 0.0
    for hill in HILLS:
        w, h = hill["size"]
        terrain.HILL = hill
        a, b = (x + EAST - hill["from"][0]) / hill["step"], (y + NORTH - hill["from"][1]) / hill["step"]
        if 0 <= a < w - 1 and 0 <= b < h - 1:
            high = max(high, terrain.ground(x + EAST, y + NORTH))
    return high


def street(m, aside=0.0, up=0.0):
    """A place so many metres up the street, and to the left of its middle."""
    for a, b in zip(LINE, LINE[1:]):
        long = (b - a).length
        if m <= long or b is LINE[-1]:
            way = (b - a) / long
            p = a + way * m + Vector((-way.y, way.x, 0)) * aside
            return Vector((p.x, p.y, ground(p.x, p.y) + up))
        m -= long


def heading(m):
    d = street(m + 0.5) - street(m - 0.5)
    return math.atan2(d.y, d.x)


def pane(side, u, z, w, h, trim=PALE, arched=False, bars=True, out=0.0, fill=PANE):
    """A window in few faces: there are thousands."""
    shape = lambda e: [p for i, p in enumerate(arch(u, z - e * 0.6, w + 2 * e, h + 1.6 * e, arched)) if not arched or i < 2 or i % 2 == 0]
    side.slab(shape(0.17), out + 0.05, out + 0.06, trim)
    side.slab(shape(0), out + 0.08, out + 0.09, fill, 1 + rng.uniform(-0.14, 0.14))
    if bars:
        side.box(u, z, 0.08, h * 0.96, out + 0.1, out + 0.11, WHITE)
        side.box(u, z + h * 0.66, w, 0.08, out + 0.1, out + 0.11, WHITE)


def rail(side, u, z, long, out=0.55):
    s = side.stone
    side.box(u, z - 0.2, long, 0.2, 0, out + 0.1, GRANITE)
    s.hue = IRON
    for a, b in ((0.82, 0.92), (0.08, 0.14)):
        s.face([side(u - long / 2, z + a, out), side(u + long / 2, z + a, out), side(u + long / 2, z + b, out), side(u - long / 2, z + b, out)])
    n = max(3, round(long / 0.34))
    for i in range(n + 1):
        x = u - long / 2 + long * i / n
        s.face([side(x - 0.03, z, out), side(x + 0.03, z, out), side(x + 0.03, z + 0.85, out), side(x - 0.03, z + 0.85, out)])


def awning(side, u, z, wide, hue, deep=1.3):
    s = side.stone
    p = [side(u - wide / 2, z, 0.1), side(u + wide / 2, z, 0.1), side(u + wide / 2, z - 0.7, deep), side(u - wide / 2, z - 0.7, deep)]
    s.hue = hue
    s.face(p[::-1])
    s.face([p[3] - Vector((0, 0, 0.25)), p[2] - Vector((0, 0, 0.25)), p[2], p[3]], 0.93)
    s.face([q - Vector((0, 0, 0.04)) for q in p], 0.78)


def roofed(s, ring, z, hue=TILE, rise=1.7):
    edge = wider(ring, 0.35)
    if len(ring) > 7:
        prism(s, ring, z, z + 0.7, PALE, lid=False)
        return lay(s, ring, z + 0.45, LEAD, 0.95)
    thin = min(long for _, long in sides(s, ring))
    inner = wider(ring, -min(2.4, max(0.8, thin * 0.36)))
    s.hue = hue
    for i in range(len(ring)):
        j = (i + 1) % len(ring)
        s.face([(*edge[i], z), (*edge[j], z), (*inner[j], z + rise), (*inner[i], z + rise)], 1 + 0.05 * (i % 2))
    lay(s, inner, z + rise, hue, 0.95)


def tiled(side, u0, u1, z0, z1, wide=2.9, tall=4.4):
    """Glazed tiles in blue and white: scenes in frames, with saints, garlands and scrolls. Made up, but like those of 1929 from afar."""
    dark, blue, mid, light, pale, white = BLUES
    n, m = max(1, round((u1 - u0) / wide)), max(1, round((z1 - z0) / tall))
    w, h = (u1 - u0) / n, (z1 - z0) / m
    side.slab([(u0, z0), (u1, z0), (u1, z1), (u0, z1)], 0.02, 0.03, mid)
    for i in range(n):
        for j in range(m):
            # Everything in a panel is drawn as if it were 1 wide and 1.5 high.
            a, b, k = u0 + (i + 0.5) * w, z0 + j * h, h / 1.5
            at = lambda pts: [(a + x * w, b + z * k) for x, z in pts]
            d = [0.035]

            def draw(pts, hue, tone=1.0):
                d[0] += 0.003
                side.stone.hue = hue
                side.stone.face([side(u, z, d[0]) for u, z in at(pts)], tone)

            box = lambda x0, z0, x1, z1: [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
            oval = lambda x, z, r, q, c=10: [(x + r * math.cos(2 * math.pi * t / c), z + q * math.sin(2 * math.pi * t / c)) for t in range(c)]
            draw(box(-0.485, 0.02, 0.485, 1.48), pale)
            # The foot of it, with scrolls.
            draw(box(-0.45, 0.04, 0.45, 0.27), blue)
            for x in (-0.3, 0, 0.3):
                draw(oval(x, 0.155, 0.12, 0.085, 8), pale)
                draw(oval(x, 0.155, 0.06, 0.045, 6), dark)
            # Pillars at both sides, with a vase on each.
            for e in (-1, 1):
                x = e * 0.43
                draw(box(x - 0.045, 0.3, x + 0.045, 1.02), mid)
                for z in range(5):
                    draw(oval(x, 0.38 + z * 0.14, 0.032, 0.045, 6), white if z % 2 else dark)
                draw([(x - 0.04, 1.04), (x + 0.04, 1.04), (x + 0.055, 1.13), (x, 1.2), (x - 0.055, 1.13)], blue)
            # The scene, under an arch.
            arched = [(-0.36, 0.32), (0.36, 0.32), (0.36, 0.9), (0.25, 1.0), (0.12, 1.05), (-0.12, 1.05), (-0.25, 1.0), (-0.36, 0.9)]
            draw([(x * 1.08, z + (0.02 if z > 0.5 else -0.015)) for x, z in arched], dark)
            draw(arched, white)
            hills = [rng.uniform(0.5, 0.78) for _ in range(5)]
            draw([(-0.35, 0.34), (0.35, 0.34)] + [(0.35 - 0.175 * q, hills[q]) for q in range(5)], light)
            draw([(-0.35, 0.33), (0.35, 0.33), (0.35, rng.uniform(0.38, 0.5)), (0, rng.uniform(0.38, 0.46)), (-0.35, rng.uniform(0.38, 0.5))], mid)
            crowd = rng.choice((2, 3, 3, 4))
            for c in range(crowd):
                x, high = -0.25 + 0.5 * (c + 0.5) / crowd + rng.uniform(-0.03, 0.03), rng.uniform(0.3, 0.46)
                z, r = 0.36 + rng.uniform(0, 0.04), 0.055
                draw([(x - r * 1.35, z), (x + r * 1.35, z), (x + r * 0.9, z + high * 0.7), (x + r * 0.3, z + high * 0.84), (x - r * 0.3, z + high * 0.84), (x - r * 0.9, z + high * 0.7)], (dark, blue, dark, mid)[c])
                draw(oval(x, z + high * 0.93, r * 0.75, r * 0.9, 7), pale)
                draw([(x - r * 0.1, z + 0.02), (x + r * 0.5, z + 0.02), (x + r * 0.3, z + high * 0.66)], light)
            draw(oval(rng.uniform(-0.2, 0.2), 0.93, 0.09, 0.045, 8), light)
            # A scroll with a picture above it, and garlands.
            draw(oval(0, 1.26, 0.2, 0.17, 12), dark)
            draw(oval(0, 1.26, 0.155, 0.13, 12), white)
            draw([(-0.06, 1.16), (0.06, 1.16), (0.035, 1.28), (-0.035, 1.28)], blue)
            draw(oval(0, 1.31, 0.032, 0.035, 6), mid)
            for e in (-1, 1):
                low = [(e * (0.19 + 0.26 * q / 5), 1.38 - 0.13 * math.sin(math.pi * q / 5)) for q in range(6)]
                band = low + [(x, z - 0.05 * math.sin(math.pi * q / 5) - 0.012) for q, (x, z) in reversed(list(enumerate(low)))]
                draw(band if e < 0 else band[::-1], blue)
            draw(box(-0.45, 1.43, 0.45, 1.465), blue)


def house(s, h, hue=None, floor=3.35, shop=4.3, roof=TILE):
    ring, floors = h["ring"], (h["floors"] or 4) - 1
    hue = hue or rng.choice(WALLS)
    trim = rng.choice((PALE, PALE, GRANITE, WHITE))
    z0 = min(ground(*p) for p in ring)
    top = z0 + shop + floors * floor
    prism(s, ring, z0 - 1.5, top, hue, lid=False)
    walls = sides(s, ring)
    style, rails, sign = rng.random(), {f for f in range(floors) if rng.random() < 0.55}, rng.choice(SIGNS)
    for k in h["front"]:
        side, long = walls[k]
        side.box(0, top - 0.45, long + 0.3, 0.45, 0, 0.45, trim)
        side.box(0, z0 + shop - 0.2, long, 0.22, 0, 0.22, trim)
        if long < 1.9:
            continue
        # The shop, with its name over the window.
        side.box(0, z0, long - 0.1, shop - 0.3, 0, 0.04, trim, 0.97)
        side.box(0, z0 + 0.15, long - 0.9, 2.75, 0.05, 0.07, SHOP, 1 + rng.uniform(-0.15, 0.4))
        side.box(0, z0 + 3.05, long - 0.7, 0.7, 0.05, 0.22, sign)
        side.box(0, z0 + 3.28, (long - 0.7) * rng.uniform(0.3, 0.55), 0.24, 0.23, 0.24, WHITE if sign != "#f2efe8" else DARK)
        doors = max(1, round(long / 2.4))
        for i in range(1, doors):
            side.box(-long / 2 + long * i / doors, z0, 0.3, 3.0, 0.05, 0.16, trim)
        if rng.random() < 0.3:
            awning(side, 0, z0 + 3.1, long - 0.8, rng.choice(("#b5303a", "#2f6b4c", "#e9e2d0", "#27496d", "#c9803a")))
        n = max(1, round(long / 2.3))
        step = long / n
        for f in range(floors):
            z = z0 + shop + f * floor + 0.35
            whole = f in rails and rng.random() < 0.6
            for i in range(n):
                u = (i + 0.5 - n / 2) * step
                pane(side, u, z, min(1.25, step * 0.56), 2.4, trim, style < 0.3 or (style < 0.5 and f == floors - 1))
                if f in rails and not whole:
                    rail(side, u, z, step * 0.8)
            if whole:
                rail(side, 0, z, long - 0.5)
        if style > 0.6:
            for e in (-1, 1):
                side.box(e * (long / 2 - 0.22), z0 + shop, 0.42, top - z0 - shop - 0.4, 0, 0.14, trim)
    for k in h["side"]:
        side, long = walls[k]
        n = int(long / 3.6)
        for f in range(floors + 1):
            for i in range(n):
                pane(side, (i + 0.5 - n / 2) * long / n, z0 + 1.1 + f * floor, 1.15, 1.7, trim, bars=False)
    roofed(s, ring, top, roof)
    return z0, top, walls


def houses(s):
    for h in HOUSES:
        if h.get("name") is None:
            house(s, h)


def parasol(s, p, hue=WHITE, r=1.7, high=2.5):
    rod(s, p, p + Vector((0, 0, high + 0.3)), 0.05, WHITE, 5)
    s.hue = hue
    s.round([(r, p.z + high - 0.35), (r, p.z + high - 0.2), (0.05, p.z + high + 0.45)], 4, (p.x, p.y), 1, lid=False, tones=0.02)


def table(s, p):
    s.hue = WHITE
    s.round([(0.38, p.z + 0.7), (0.38, p.z + 0.75)], 10, (p.x, p.y), 1)
    rod(s, p, p + Vector((0, 0, 0.7)), 0.05, IRON, 4)
    for i in range(3):
        a = 2 * math.pi * i / 3 + rng.uniform(0, 1)
        q = p + Vector((math.cos(a), math.sin(a), 0)) * 0.72
        s.hue = "#2f5a48"
        s.box((q.x, q.y, p.z + 0.42), (0.38, 0.38, 0.05), a)
        for e in (-0.14, 0.14):
            rod(s, q + Vector((e, e, 0)), q + Vector((e, e, 0.42)), 0.025, IRON, 3)
        b = q + Vector((math.cos(a), math.sin(a), 0)) * 0.18
        s.box((b.x, b.y, p.z + 0.46), (0.05, 0.36, 0.42), a)


def longest(h, s):
    walls = sides(s, h["ring"])
    return max((walls[k] for k in h["front"]), key=lambda w: w[1])


def majestic(s, h):
    """The Café Majestic, by João Queiroz, of 1921: marble and mahogany, with two cherubs and a garland around its name."""
    stone, red = "#eadfc6", "#7d2f22"
    a, b = (-25.4, -39.6), (-23.0, -30.9)
    ring = h["ring"]
    z0 = 0.0
    top = 19.4
    prism(s, ring, -1, top, "#f1eee8", lid=False)
    a, b = Vector((*b, 0)), Vector((*a, 0))
    out = Vector((b - a)).normalized()
    w = Side(s, tuple((a + b) / 2)[:2], (out.y, -out.x))
    long = (b - a).length
    # Four floors of a white house over the café.
    for f in range(3):
        z = 7.9 + f * 3.55
        for i in range(4):
            u = (i - 1.5) * 1.95
            pane(w, u, z, 1.15, 2.5, "#dcd6ca", f != 1 or i in (0, 3), fill="#8b3a3a" if (i + f) % 3 == 0 else PANE)
        if f == 1:
            rail(w, 0, z, long - 1)
        else:
            for u in (-1.95, 1.95):
                rail(w, u, z, 3.2, 0.7)
        w.box(0, z + 2.9, long, 0.18, 0, 0.2, PALE)
    w.box(0, top - 0.5, long + 0.3, 0.5, 0, 0.6, PALE)
    for u in (-2.2, 2.2):
        w.slab(arch(u, top, 2.6, 2.4), -1.2, 0.1, "#f1eee8")
        pane(w, u, top + 0.4, 1.2, 1.5, PALE, True, out=0.1)
    roofed(s, ring, top, "#d08a3c", 2.4)
    # The front of the café.
    w.box(0, z0, long - 0.2, 7.0, 0, 0.3, stone)
    w.box(0, 6.5, long, 0.5, 0.3, 0.75, stone, 1.04)
    w.box(0, 3.72, long - 0.6, 0.35, 0.3, 0.55, stone, 1.04)
    for u, wide in ((-3.05, 1.95), (0, 3.2), (3.05, 1.95)):
        w.box(u, 0.1, wide, 3.6, 0.3, 0.34, red)
        n = 4 if wide > 3 else 2
        for i in range(n):
            x = u + (i + 0.5 - n / 2) * wide / n
            w.box(x, 0.85, wide / n - 0.2, 2.65, 0.34, 0.37, "#2c2a2c")
            w.box(x, 2.75, wide / n - 0.2, 0.08, 0.37, 0.4, red)
            tube(s, [w(x - 0.25, 1.15, 0.45), w(x, 1.0, 0.5), w(x + 0.25, 1.15, 0.45)], 0.03, "#d9b75a", 4)
    for u in (-4.15, -1.85, 1.85, 4.15):
        p = w(u, 0, 0.5)
        s.hue = stone
        s.round([(0.34, 0), (0.34, 0.9), (0.24, 1.0), (0.21, 3.2), (0.33, 3.4), (0.36, 3.75)], 10, (p.x, p.y), 2)
    # Oval windows at both sides of a great one with the name.
    for u in (-3.05, 3.05):
        w.disc(u, 5.15, 1.15, 0.3, 0.5, stone, 18, tall=0.75)
        w.disc(u, 5.15, 0.98, 0.5, 0.54, "#4a2f2a", 18, tall=0.72)
        for k in (-0.5, 0, 0.5):
            w.box(u + k, 4.55, 0.05, 1.2, 0.54, 0.57, "#9a6a52")
    fan = [(1.75 * math.cos(math.pi * i / 14), 4.25 + 1.55 * math.sin(math.pi * i / 14)) for i in range(15)]
    w.slab(fan, 0.5, 0.56, "#2b2326")
    w.bow(0, 4.25, 1.75, 0.34, 0.3, 0.85, stone, flat=0.89, n=14)
    letters(s, "MAJESTIC", 0.42, lambda x, y: w(x, 4.95 + y, 0.6), "#e8c65a")
    letters(s, "CAFÉ", 0.34, lambda x, y: w(x, 4.45 + y, 0.6), "#e8c65a")
    for e in (-1, 1):
        figure(w, e * 1.95, 4.05, 1.5, 0.75)
        tube(s, [w(e * (1.7 - 1.7 * t), 4.15 - 0.34 * math.sin(math.pi * t), 0.85) for t in (0, 0.25, 0.5, 0.75, 1)], 0.09, stone, 5)
        urn(s, tuple(w(e * 4.15, 0, 0.5))[:2], 7.0, 0.9, 1.2, stone)
    w.crest(0, 7.5, 0.8, 0.5, 1.1)
    w.slab([(-1.9, 6.9), (1.9, 6.9), (1.1, 7.6), (0.6, 8.5), (-0.6, 8.5), (-1.1, 7.6)], 0.2, 0.55, stone)
    for u in (-2.6, 2.6):
        p = w(u, 0, 2.9)
        parasol(s, p, "#f6f2e8", 2.0)
        for e, d in ((-1.1, 2.2), (1.1, 2.2), (-1.1, 3.7), (1.1, 3.7)):
            table(s, w(u + e, 0, d))
    waiter = w(0.2, 0, 2.2)
    shopper(s, waiter, 2.6)


def hotel(s, h):
    """The Grande Hotel do Porto, of 1880."""
    z0, top, walls = house(s, {**h, "floors": 4, "front": [], "side": []}, "#e0b548", 3.9, 5.0)
    w, long = longest(h, s)
    w.box(0, z0, long, top - z0, 0, 0.06, "#cbbfae")
    n = 7
    for f in range(3):
        z = z0 + 5.3 + f * 3.9
        w.box(0, z + 2.9, long, 0.55, 0.06, 0.1, "#a8483c")
        for i in range(n):
            u = (i - 3) * long / n
            pane(w, u, z, 1.15, 2.6, WHITE, out=0.07)
            if i != 3:
                rail(w, u, z, 1.75)
        rail(w, 0, z, 3.2, 1.0)
    for i in range(n):
        w.opening((i - 3) * long / n, z0 + 0.1, 1.5, 3.9, True, 0.2, 0.16, PALE, SHOP, base=0.07)
    w.box(0, top - 0.5, long + 0.4, 0.5, 0, 0.7, PALE)
    for i in range(n):
        if i != 3:
            w.box((i - 3) * long / n, top, 1.5, 2.0, -1.6, -0.1, WHITE)
            pane(w, (i - 3) * long / n, top + 0.3, 0.9, 1.3, PALE, out=-0.1)
    # A little tower in the middle, with the flag.
    w.box(0, top, 3.6, 4.6, -3.4, 0.25, "#cbbfae")
    pane(w, 0, top + 0.6, 1.3, 2.6, WHITE, True, out=0.25)
    w.box(0, top + 4.3, 4.2, 0.4, -3.7, 0.6, PALE)
    c = w(0, 0, -1.6)
    s.hue = "#55606a"
    s.round([(2.1, top + 4.7), (2.0, top + 5.6), (1.5, top + 6.7), (0.7, top + 7.4), (0.1, top + 7.6)], 12, (c.x, c.y), 2)
    p = Vector((c.x, c.y, top + 7.5))
    rod(s, p, p + Vector((0, 0, 3.4)), 0.05, WHITE, 4)
    for a, b, hue in ((0, 0.7, "#2f7a43"), (0.7, 1.7, "#c33a34")):
        s.hue = hue
        s.face([p + w.along * a + Vector((0, 0, 2.2)), p + w.along * b + Vector((0, 0, 2.2)), p + w.along * b + Vector((0, 0, 3.3)), p + w.along * a + Vector((0, 0, 3.3))])
    # A roof of glass and iron over the door.
    s.hue = "#a9c0c2"
    shape = [(-2.0, 0.1), (-1.8, 1.3), (-0.8, 2.0), (0.8, 2.0), (1.8, 1.3), (2.0, 0.1)]
    s.face([w(u, z0 + 4.3 - d * 0.18, d) for u, d in shape])
    tube(s, [w(u, z0 + 4.3 - d * 0.18, d) for u, d in shape], 0.06, IRON, 4)
    letters(s, "GRANDE HOTEL DO PORTO", 0.4, lambda x, y: w(x, z0 + 8.29 + y, 0.12), WHITE)


def palladium(s, h):
    """The Edifício Palladium, by José Marques da Silva, of 1914: once the Armazéns Nascimento, now a shop of books and music."""
    ring = h["ring"]
    hue, top = "#efeee9", 24.0
    prism(s, ring, -1, top, hue, lid=False)
    walls = sides(s, ring)
    for k in h["front"] + h["side"]:
        w, long = walls[k]
        if long < 1:
            continue
        n = max(1, round(long / 3.4))
        step = long / n
        w.box(0, 0, long, 4.4, 0, 0.1, "#d9c27a")
        w.box(0, 4.3, long + 0.3, 0.35, 0, 1.2 if long > 5 else 0.6, "#4a4f52")
        for z, out in ((16.6, 0.4), (21.2, 0.6), (top - 0.3, 0.3)):
            w.box(0, z, long + out, 0.4, 0, out, hue, 1.03)
        for i in range(n):
            u = (i + 0.5 - n / 2) * step
            wide = step * 0.72
            w.box(u, 0.1, wide, 3.2, 0.1, 0.14, SHOP, 1.2)
            w.box(u, 3.4, wide, 0.75, 0.1, 0.2, "#2b2f33")
            if step > 2.6:
                letters(s, "fnac", 0.5, lambda x, y: w(u + x, 3.55 + y, 0.22), "#e8b63a")
            # Glass over three floors, and arches above that.
            w.box(u, 5.0, wide, 11.2, 0, 0.1, "#dcdcd6")
            for f in range(3):
                for e in (-1, 0, 1):
                    w.box(u + e * wide * 0.32, 5.3 + f * 3.75, wide * 0.27, 3.0, 0.1, 0.13, "#5c7387", 1 + 0.06 * e)
            pane(w, u, 17.3, wide * 0.85, 3.3, WHITE, True, fill="#4f6478")
            pane(w, u, 21.9, wide * 0.6, 1.3, WHITE)
            for e in (-1, 1):
                w.box(u + e * step * 0.45, 4.7, step * 0.1, 16.5, 0, 0.3, hue, 1.03)
    lay(s, ring, top, LEAD)
    for k in h["front"]:
        w, long = walls[k]
        if long > 12:
            # The round gable over the middle, and the banners.
            w.slab(arch(0, top - 2.5, 7.4, 6.6), -1.5, 0.5, hue, 1.02)
            pane(w, 0, top - 2.0, 4.6, 4.6, WHITE, True, out=0.5, fill="#4f6478")
            w.crest(0, top + 4.0, 0.7, 0.5)
            for e, colour in ((-5.5, "#2b2f33"), (5.5, "#d9a52f")):
                w.box(e, 9.5, 0.12, 6.5, 0.4, 1.5, colour)
            # The clock with the figures that come out on the hour.
            w.box(0, 9.6, 3.0, 3.6, 0.15, 0.9, "#223c44")
            w.box(0, 11.3, 1.8, 1.8, 0.9, 1.0, "#e9dfae")
            w.box(0, 11.45, 1.5, 1.5, 1.0, 1.04, "#1f6b57")
            for k2 in range(12):
                a = math.pi * k2 / 6
                w.box(0.6 * math.cos(a), 12.15 + 0.6 * math.sin(a), 0.1, 0.1, 1.04, 1.07, "#f0d763")
            for a, r in ((1.2, 0.4), (-0.4, 0.55)):
                rod(s, w(0, 12.2, 1.1), w(r * math.cos(a), 12.2 + r * math.sin(a), 1.1), 0.04, "#f0d763", 4)
            for u, colour in ((-0.9, "#6d2f3c"), (-0.3, "#c9803a"), (0.35, "#b5303a"), (0.95, "#2f4b7c")):
                p = w(u, 0, 1.0)
                s.hue = colour
                s.round([(0.2, 9.75), (0.22, 10.3), (0.12, 10.65), (0.02, 10.7)], 7, (p.x, p.y), 2)
                s.hue = "#d9a47c"
                s.round([(0.05, 10.65), (0.13, 10.8), (0.1, 10.98), (0.01, 11.02)], 7, (p.x, p.y), 2)


def inglesa(s, h):
    """The Casa Inglesa, red, on the corner across from it."""
    z0, top, walls = house(s, {**h, "floors": 5, "front": [], "side": []}, "#b04a3e", 3.5, 4.6, "#8c4436")
    for k in range(len(h["ring"])):
        w, long = walls[k]
        if k not in h["front"] + h["side"]:
            continue
        w.box(0, top - 0.5, long + 0.3, 0.5, 0, 0.6, PALE)
        w.box(0, z0, long, 4.3, 0, 0.1, PALE)
        n = max(1, round(long / 2.4))
        for i in range(n):
            u = (i + 0.5 - n / 2) * long / n
            w.box(u, z0 + 0.1, long / n * 0.74, 3.3, 0.1, 0.14, SHOP)
            for f in range(4):
                pane(w, u, z0 + 5.0 + f * 3.5, min(1.3, long / n * 0.6), 2.5, WHITE, f == 3)
        for f in range(4):
            if long > 1.6:
                rail(w, 0, z0 + 5.0 + f * 3.5, long - 0.3)
            w.box(0, z0 + 8.1 + f * 3.5, long, 0.2, 0, 0.14, WHITE)


def via(s, h):
    """The front of the newspaper O Primeiro de Janeiro, kept before the shopping centre Via Catarina."""
    ring = h["ring"]
    prism(s, ring, -1, 15.5, "#cfcac0", lid=False)
    prism(s, ring, 15.5, 16.4, LEAD)
    a, b = Vector((40.9, 193.2, 0)), Vector((34.5, 167.7, 0))
    a, b = a + (b - a) * 0.02, b
    way = (b - a).normalized()
    w = Side(s, tuple((a + b) / 2)[:2], (way.y, -way.x))
    long = (b - a).length
    w.box(0, -0.5, long, 7.5, -3, 0.5, "#b9b0a0")
    w.box(0, 7.0, long, 7.4, -3, 0.35, WHITE)
    for z in (0.9, 1.9, 2.9, 3.9, 4.9, 5.9):
        w.box(0, z, long, 0.05, 0.5, 0.52, "#8f8778")
    n = 7
    for i in range(n):
        u = (i - 3) * long / (n + 0.4)
        w.opening(u, 0.1, 2.3, 4.5, True, 0.35, 0.25, GRANITE, DARK if i != 3 else "#d9c489", base=0.5)
        w.opening(u, 7.9, 1.5, 3.3, False, 0.3, 0.2, GRANITE, PANE, 2, base=0.35)
        w.opening(u, 12.1, 1.4, 1.2, False, 0.2, 0.15, GRANITE, PANE, 2, base=0.35)
        if i not in (2, 3, 4):
            rail(w, u, 7.7, 2.4, 1.1)
    rail(w, 0, 7.7, 9.4, 1.6)
    w.box(0, 7.0, long + 0.4, 0.45, 0.35, 0.8, GRANITE)
    w.box(0, 14.2, long + 0.6, 0.6, -3, 1.0, GRANITE)
    w.slab([(-7.5, 14.8), (7.5, 14.8), (0, 17.8)], -1, 0.6, GRANITE)
    w.slab([(-5.4, 15.2), (5.4, 15.2), (0, 17.1)], 0.6, 0.64, PALE)
    w.crest(0, 15.95, 0.55, 0.64)
    for e in (-1, 1):
        w.box(e * (long / 2 - 0.5), 0, 1.0, 14.2, 0.5, 0.75, GRANITE)
        for u in (e * 8.2, e * 11.5):
            p = w(u, 0, 0.2)
            urn(s, (p.x, p.y), 14.8, 1.8, 1.4)
        for u in range(9):
            w.box(e * (7.9 + 0.55 * u), 14.8, 0.25, 0.8, 0.1, 0.4, PALE)
        w.box(e * 10.1, 15.6, 5.0, 0.2, 0.05, 0.5, GRANITE)
    letters(s, "VIA CATARINA", 0.95, lambda x, y: w(x, 5.75 + y, 0.62), "#d9b75a")
    # Umbrellas of every colour hang before it, as one of the works of art did that it likes to wear.
    for i in range(13):
        for j in range(2):
            p = w(-long / 2 + 1.5 + (long - 3) * i / 12, 11.55 - j * 4.35 + 0.25 * math.sin(i * 2.1), 1.4)
            if j == 0:
                s.hue = ("#d8483f", "#e9a53a", "#3f8fc4", "#57a66a", "#8d5aa6")[(i + j) % 5]
                s.round([(0.62, p.z), (0.5, p.z + 0.2), (0.03, p.z + 0.36)], 8, (p.x, p.y), 1, lid=False, tones=0.02)
                rod(s, p - Vector((0, 0, 0.35)), p + Vector((0, 0, 0.45)), 0.025, DARK, 3)


def side_of(s, a, b):
    """The wall from a to b, which has the street on its right."""
    way = (Vector(b) - Vector(a)).normalized()
    return Side(s, ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), (way.y, -way.x)), math.dist(a, b)


def chapel(s, h):
    """The Capela das Almas: 15,947 tiles of 1929 by Eduardo Leite, with the lives of Saint Francis and Saint Catherine."""
    north, south, back, far = (61.4, 269.1), (58.0, 256.9), (82.7, 249.8), (85.0, 257.6)
    a = (59.55, 262.5)
    ring = [south, back, far, a]
    eave = 10.2
    prism(s, ring, -1, eave, WHITE, lid=False)
    tower = [a, (64.5, 261.2), (66.0, 266.8), north][::-1]
    tower = tower if sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(tower, tower[1:] + tower[:1])) > 0 else tower[::-1]
    prism(s, tower, -1, 15.4, WHITE, lid=False)
    # The long side on the Rua de Fernandes Tomás.
    w, long = side_of(s, south, back)
    w.box(0, -0.5, long, 1.7, 0, 0.14, GRANITE)
    for u, wide in ((-long / 2 + 0.45, 0.9), (long * 0.2, 0.7), (long / 2 - 0.4, 0.8)):
        w.box(u, 0, wide, eave - 0.3, 0, 0.22, GRANITE)
    w.box(0, eave - 0.45, long + 0.3, 0.45, 0, 0.5, GRANITE)
    tiled(w, -long / 2 + 0.95, long * 0.2 - 0.4, 1.25, eave - 0.5)
    tiled(w, long * 0.2 + 0.4, long / 2 - 0.85, 1.25, eave - 0.5)
    for u in (-long * 0.27, -long * 0.02, long * 0.33):
        w.opening(u, 6.5, 1.3, 2.0, False, 0.22, 0.14, GRANITE, DARK, 3, base=0.22)
    w.opening(long * 0.4, 2.6, 1.1, 2.0, False, 0.2, 0.14, GRANITE, DARK, 3, base=0.22)
    # The roof, with its gable to the street.
    f = [Vector((*p, eave)) for p in ring]
    ridge = (f[0] + f[3]) / 2 + Vector((0, 0, 3.0)), (f[1] + f[2]) / 2 + Vector((0, 0, 3.0))
    s.hue = TILE
    s.face([f[0], f[1], ridge[1], ridge[0]])
    s.face([f[2], f[3], ridge[0], ridge[1]], 0.95)
    s.hue = WHITE
    s.face([f[1], f[2], ridge[1]])
    # The front.
    w, long = side_of(s, a, south)
    w.box(0, -0.5, long, 1.9, 0, 0.2, GRANITE)
    for e in (-1, 1):
        w.box(e * (long / 2 - 0.45), 0, 0.9, eave, 0, 0.3, GRANITE)
    tiled(w, -long / 2 + 0.9, long / 2 - 0.9, 1.4, eave - 0.6, 1.9)
    w.box(0, eave - 0.6, long + 0.4, 0.6, 0, 0.55, GRANITE)
    w.slab([(-long / 2, eave), (long / 2, eave), (0, eave + 3.1)], -0.6, 0.02, WHITE)
    w.slab([(-long / 2 + 1.6, eave + 0.1), (long / 2 - 1.6, eave + 0.1), (0, eave + 2.5)], 0.02, 0.05, BLUES[2])
    w.slab([(-long / 2 + 2.4, eave + 0.25), (long / 2 - 2.4, eave + 0.25), (0, eave + 2.1)], 0.05, 0.07, BLUES[4])
    for p, q in (((-long / 2 - 0.3, eave), (0, eave + 3.2)), ((0, eave + 3.2), (long / 2 + 0.3, eave))):
        w.slab([p, q, (q[0], q[1] + 0.5), (p[0], p[1] + 0.5)], -0.6, 0.6, GRANITE)
    w.crest(0, eave + 1.15, 0.62, 0.1, 1.2)
    w.opening(0, 0.1, 1.75, 3.5, False, 0.35, 0.3, GRANITE, "#2c463c", base=0.22)
    w.bow(0, 3.9, 1.35, 0.4, 0.05, 0.75, GRANITE, math.pi * 0.16, math.pi * 0.84, 0.6, 8)
    w.opening(0, 5.5, 1.5, 2.7, False, 0.3, 0.25, GRANITE, DARK, 4, base=0.22)
    w.bow(0, 8.2, 1.15, 0.35, 0.05, 0.6, GRANITE, math.pi * 0.14, math.pi * 0.86, 0.6, 8)
    cross = w(0, eave + 3.7, -0.1)
    rod(s, cross, cross + Vector((0, 0, 1.9)), 0.12, PALE, 5)
    rod(s, cross + Vector((0, 0, 1.25)) - w.along * 0.6, cross + Vector((0, 0, 1.25)) + w.along * 0.6, 0.11, PALE, 5)
    for u in (long / 2 - 0.4,):
        p = w(u, 0, -0.2)
        s.hue = GRANITE
        s.box((p.x, p.y, eave), (0.9, 0.9, 0.9), 0.28)
        urn(s, (p.x, p.y), eave + 0.9, 2.1, 1.1)
    # The bell tower.
    for k, (w, long) in enumerate(sides(s, tower)):
        street_side = w.out.x < -0.8
        for e in (-1, 1):
            w.box(e * (long / 2 - 0.35), 0, 0.7, 15.0, 0, 0.26, GRANITE)
        w.box(0, eave - 0.6, long + 0.3, 0.6, 0, 0.45, GRANITE)
        w.box(0, 14.8, long + 0.8, 0.6, 0, 0.7, GRANITE)
        if street_side:
            w.box(0, -0.5, long, 1.9, 0, 0.2, GRANITE)
            tiled(w, -long / 2 + 0.7, long / 2 - 0.7, 1.4, eave - 0.6, 1.9)
            w.opening(0, 0.1, 1.2, 2.8, False, 0.25, 0.2, GRANITE, DARK, base=0.22)
            w.opening(0, 6.1, 1.0, 0.6, False, 0.2, 0.15, GRANITE, DARK, base=0.22)
        if w.out.y < 0.7:
            tiled(w, -long / 2 + 0.7, long / 2 - 0.7, eave + 0.1, 14.7, 2.6)
        w.opening(0, 11.1, 1.35, 2.7, True, 0.25, 0.2, GRANITE, DARK, base=0.22)
        p = w(0, 0, 0.3)
        s.hue = "#8a7445"
        s.round([(0.42, 12.0), (0.34, 12.3), (0.24, 12.8), (0.05, 12.95)], 9, (p.x, p.y), 2)
        for i in range(7):
            w.box((i - 3) * long / 7.5, 15.4, 0.26, 0.7, 0.1, 0.36, PALE)
        w.box(0, 16.1, long + 0.3, 0.2, 0, 0.5, GRANITE)
    c = sum((Vector((*p, 0)) for p in tower), Vector()) / 4
    for p in tower:
        q = c + (Vector((*p, 0)) - c) * 0.98
        urn(s, (q.x, q.y), 16.2, 1.5, 1.1)
    lay(s, tower, 15.5, PALE)
    s.hue = WHITE
    s.round([(2.1, 15.5), (1.9, 16.6), (1.2, 17.5), (0.85, 18.6), (0.55, 19.2), (0.08, 20.6)], 8, (c.x, c.y), 2)
    rod(s, (c.x, c.y, 20.4), (c.x, c.y, 21.7), 0.06, DARK, 4)


def church(s, h):
    """The church of Santo Ildefonso, of 1739, with 11,000 tiles by Jorge Colaço, of 1932."""
    left, right = (-30.1, -150.8), (-17.8, -160.6)
    base, eave = 2.4, 16.0
    w, long = side_of(s, left, right)
    # Its red walls start behind the front, so as not to shimmer through it.
    ring = [tuple((Vector((*p, 0)) - w.out * (1 if p in (left, right) else 0)).xy) for p in h["ring"]]
    prism(s, ring, -1, base + 11.2, "#a8503f", lid=False)
    prism(s, ring, base + 10.7, base + 11.3, GRANITE)
    inner = [tuple(w(u, 0, d))[:2] for u, d in ((-5.9, -5), (5.9, -5), (5.9, -33), (-5.9, -33))][::-1]
    a, b, c, d = (Vector((*p, base + 11.2)) for p in inner)
    up = Vector((0, 0, 3.6))
    s.hue = TILE
    for face in ([a, b, (b + c) / 2 + up, (a + d) / 2 + up], [c, d, (a + d) / 2 + up, (b + c) / 2 + up], [b, c, (b + c) / 2 + up], [d, a, (a + d) / 2 + up]):
        s.face(face)
    # Its steps.
    for i in range(12):
        z = base * (12 - i) / 12
        w.box(0, -0.5, long - 1 + 0.5 * i, z + 0.5, 0, 2.6 + 0.42 * i, PALE, 1 - 0.03 * (i % 2))
    for e in (-1, 1):
        p = w(e * 6.6, 0, 2.3)
        s.hue = GRANITE
        s.box((p.x, p.y, base), (0.8, 0.8, 1.5), 0.67)
        urn(s, (p.x, p.y), base + 1.5, 1.3, 1.3)
    for e in (-1, 1):
        for i in range(8):
            rod(s, w(e * (2.2 + 0.52 * i), base, 2.4), w(e * (2.2 + 0.52 * i), base + 1.3, 2.4), 0.035, "#3f6a58", 3)
        rod(s, w(e * 2.0, base + 1.25, 2.4), w(e * 6.3, base + 1.25, 2.4), 0.05, "#3f6a58", 4)
    # The front: a middle between two towers.
    w.box(0, 0, long, eave, -4.8, 0, WHITE)
    for u in (-long / 2 + 0.5, -3.15, 3.15, long / 2 - 0.5):
        w.box(u, base, 1.15, eave - base - 0.8, 0, 0.4, GRANITE)
        w.box(u, base, 1.4, 1.6, 0, 0.5, GRANITE)
        w.box(u, eave - 1.5, 1.4, 0.7, 0, 0.55, GRANITE)
    w.box(0, base, long, 1.1, 0, 0.3, GRANITE)
    for e in (-1, 1):
        u0, u1 = sorted((e * 3.75, e * (long / 2 - 1.1)))
        tiled(w, u0, u1, base + 1.1, eave - 0.9, 2.6)
        tiled(w, min(e * 1.3, e * 2.55), max(e * 1.3, e * 2.55), base + 1.1, eave - 0.9, 1.3, 3.1)
        m = (u0 + u1) / 2
        for z in (base + 2.1, eave - 4.0):
            w.opening(m, z, 0.95, 1.3, False, 0.25, 0.2, GRANITE, DARK, 3, base=0.22)
            w.slab([(m - 0.95, z + 1.75), (m + 0.95, z + 1.75), (m, z + 2.35)], 0.05, 0.5, GRANITE)
    w.opening(0, base + 0.1, 2.2, 4.3, False, 0.45, 0.45, GRANITE, "#8c3528", base=0.22)
    w.slab([(-2.3, base + 5.1), (2.3, base + 5.1), (0, base + 6.5)], 0.05, 0.95, GRANITE)
    w.opening(0, base + 6.9, 1.8, 4.2, False, 0.3, 0.25, GRANITE, "#40555c", base=0.22)
    w.box(0, base + 7.4, 0.2, 3.2, 0.25, 0.33, GRANITE)
    w.box(0, base + 9.3, 1.1, 0.2, 0.25, 0.33, GRANITE)
    w.slab([(-1.7, base + 11.4), (1.7, base + 11.4), (0, base + 12.4)], 0.05, 0.6, GRANITE)
    w.box(0, eave - 0.8, long + 0.5, 0.8, -4.8, 0.8, GRANITE)
    # Saint Ildefonso in his niche between the bells.
    w.slab([(-3.2, eave), (3.2, eave), (2.4, eave + 1.5), (1.5, eave + 2.2), (1.5, eave + 4.4), (0, eave + 5.3), (-1.5, eave + 4.4), (-1.5, eave + 2.2), (-2.4, eave + 1.5)], -1.4, 0.3, GRANITE)
    w.slab(arch(0, eave + 1.0, 1.3, 3.0), 0.3, 0.34, WHITE)
    figure(w, 0, eave + 1.1, 2.2, 0.5)
    p = w(0, eave + 5.2, -0.5)
    rod(s, p, p + Vector((0, 0, 1.8)), 0.09, PALE, 5)
    rod(s, p + Vector((0, 0, 1.2)) - w.along * 0.5, p + Vector((0, 0, 1.2)) + w.along * 0.5, 0.08, PALE, 5)
    for e in (-1, 1):
        mid = w(e * (long / 2 - 2.35), 0, -2.35)
        q = [mid + w.along * a * 2.3 + w.out * b * 2.3 for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        box = [(p.x, p.y) for p in q]
        box = box if sum(p[0] * r[1] - r[0] * p[1] for p, r in zip(box, box[1:] + box[:1])) > 0 else box[::-1]
        prism(s, box, eave, eave + 6.4, WHITE)
        for t, wide in sides(s, box):
            for f in (-1, 1):
                t.box(f * (wide / 2 - 0.4), eave, 0.8, 6.0, 0, 0.2, GRANITE)
            tiled(t, -wide / 2 + 0.8, wide / 2 - 0.8, eave + 0.2, eave + 5.9, 2.6, 5)
            t.opening(0, eave + 1.3, 1.25, 3.2, True, 0.3, 0.2, GRANITE, DARK, base=0.22)
            b = t(0, 0, 0.3)
            s.hue = "#8a7445"
            s.round([(0.42, eave + 2.3), (0.34, eave + 2.6), (0.22, eave + 3.1), (0.04, eave + 3.25)], 9, (b.x, b.y), 2)
            t.box(0, eave + 5.9, wide + 0.8, 0.6, 0, 0.65, GRANITE)
            for i in range(6):
                t.box((i - 2.5) * 0.72, eave + 6.5, 0.28, 0.65, 0.05, 0.35, PALE)
            t.box(0, eave + 7.15, wide, 0.18, 0, 0.45, GRANITE)
        for p in box:
            urn(s, p, eave + 7.2, 1.7, 1.1)
        s.hue = PALE
        s.round([(1.9, eave + 6.5), (1.85, eave + 7.5), (1.2, eave + 8.5), (0.9, eave + 9.3), (1.05, eave + 9.5), (0.35, eave + 10.5), (0.06, eave + 11.6)], 8, (mid.x, mid.y), 2)
        rod(s, (mid.x, mid.y, eave + 11.4), (mid.x, mid.y, eave + 13.2), 0.05, DARK, 4)
        s.hue = DARK
        top = Vector((mid.x, mid.y, eave + 12.6))
        s.face([top, top + w.along * 0.8 + Vector((0, 0, 0.1)), top + w.along * 0.8 + Vector((0, 0, 0.45)), top + Vector((0, 0, 0.5))])


def paving(s):
    """Portuguese pavement: white limestone with waves of black basalt along both sides, and setts between them."""
    for start, end in ((97, 236), (257, 411)):
        n = round((end - start) / 2.0)
        for i in range(n):
            a, b = start + (end - start) * i / n, start + (end - start) * (i + 1) / n
            s.hue = "#c3beb4"
            s.face([street(a, -2.1, 0.07), street(b, -2.1, 0.07), street(b, 2.1, 0.07), street(a, 2.1, 0.07)], rng.uniform(0.97, 1.03))
            for e in (-1, 1):
                near, far = sorted((e * 2.1, e * 7.6))
                s.hue = "#ece8de"
                s.face([street(a, near, 0.08), street(b, near, 0.08), street(b, far, 0.08), street(a, far, 0.08)], rng.uniform(0.98, 1.02))
                s.hue = "#7d7b78"
                near, far = sorted((e * 2.1, e * 2.3))
                s.face([street(a, near, 0.1), street(b, near, 0.1), street(b, far, 0.1), street(a, far, 0.1)])
        m = round((end - start) / 0.62)
        for i in range(m):
            a, b = start + (end - start) * i / m, start + (end - start) * (i + 1) / m
            for e in (-1, 1):
                for mirror in (-1, 1):
                    f = lambda x: e * 3.65 + mirror * 0.85 * math.sin(x * 2 * math.pi / 5.0)
                    thick = lambda x: 0.09 + 0.15 * abs(math.sin(x * 2 * math.pi / 5.0))
                    s.hue = "#5d5c5b"
                    s.face([street(a, f(a) - thick(a), 0.1), street(b, f(b) - thick(b), 0.1), street(b, f(b) + thick(b), 0.1), street(a, f(a) + thick(a), 0.1)])


def lamp(s, m, aside):
    p = street(m, aside)
    rod(s, p, p + Vector((0, 0, 1.0)), 0.15, IRON, 8, tip=0.1)
    rod(s, p + Vector((0, 0, 1)), p + Vector((0, 0, 5.2)), 0.08, IRON, 6)
    s.hue = "#f6edcf"
    s.round([(0.16, p.z + 5.2), (0.24, p.z + 5.3), (0.24, p.z + 6.1), (0.14, p.z + 6.2)], 8, (p.x, p.y), 2)
    s.hue = IRON
    s.round([(0.3, p.z + 6.15), (0.3, p.z + 6.25), (0.05, p.z + 6.45)], 8, (p.x, p.y), 2)


def chestnuts(s, m, aside):
    """A cart that sells roast chestnuts, and its smoke."""
    p, turn = street(m, aside), heading(m)
    s.hue = "#b5303a"
    s.box((p.x, p.y, p.z + 0.55), (1.5, 0.85, 0.5), turn)
    s.hue = "#e9e2d0"
    s.box((p.x, p.y, p.z + 1.05), (1.6, 0.95, 0.06), turn)
    across = Vector((-math.sin(turn), math.cos(turn), 0))
    for e in (-1, 1):
        q = p + across * e * 0.47
        rod(s, q + Vector((0, 0, 0.36)) - across * 0.04, q + Vector((0, 0, 0.36)) + across * 0.04, 0.36, IRON, 12)
    s.hue = "#8f9396"
    s.round([(0.26, p.z + 1.1), (0.3, p.z + 1.45), (0.1, p.z + 1.6), (0.1, p.z + 2.1)], 9, (p.x, p.y), 2)
    s.hue = "#e7e6e2"
    for i in range(5):
        r, z = 0.16 + 0.09 * i, p.z + 2.3 + 0.48 * i
        s.round([(r * 0.5, z - r), (r, z - r * 0.3), (r * 0.9, z + r * 0.5), (r * 0.3, z + r)], 7, (p.x + 0.13 * i, p.y + 0.06 * i), 2, tones=0.03)
    shopper(s, p - across * 0.95, turn + math.pi / 2)
    for d in (-0.6, 0.4):
        shopper(s, p + across * 1.2 + Vector((math.cos(turn), math.sin(turn), 0)) * d, turn - math.pi / 2)


def musician(s, m, aside):
    """Somebody who plays the guitar, with the case open for coins."""
    p, turn = street(m, aside), heading(m) - math.copysign(math.pi / 2, aside)
    shopper(s, p, turn)
    c, d = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    q = p + c * 0.26 + Vector((0, 0, 1.05))
    s.hue = "#b9803f"
    for o, r in ((-0.18, 0.2), (0.06, 0.15)):
        ring = [q + d * (o + r * math.cos(a)) + Vector((0, 0, r * math.sin(a))) for a in (2 * math.pi * i / 10 for i in range(10))]
        s.face([v + c * 0.05 for v in ring])
        s.face(ring[::-1])
    rod(s, q + d * 0.15 + c * 0.03, q + d * 0.78 + c * 0.03 + Vector((0, 0, 0.2)), 0.03, "#5a3a24", 4)
    k = p + c * 1.3
    s.hue = "#2b2a2c"
    s.box((k.x, k.y, k.z), (0.5, 1.2, 0.12), turn)
    s.hue = "#a8434a"
    s.box((k.x, k.y, k.z + 0.12), (0.4, 1.05, 0.02), turn)


def life(s):
    for m in range(104, 410, 26):
        if not 234 < m < 259:
            lamp(s, m, 2.6 if (m // 26) % 2 else -2.6)
    for m, aside in ((160, 1.2), (290, -1.0), (392, 1.1)):
        chestnuts(s, m, aside)
    for m, aside in ((141, 3.9), (276, 3.9), (345, -4.2)):
        musician(s, m, aside)
        for k in range(4):
            p = street(m - 1.8 + 1.2 * k, aside - math.copysign(3.4 + 0.3 * (k % 2), aside))
            shopper(s, p, heading(m) + math.copysign(math.pi / 2, aside))
    for m, aside in ((185, -2.9), (214, 2.9), (305, 2.9), (366, -2.9)):
        p, turn = street(m, aside), heading(m)
        s.hue = WOOD
        s.box((p.x, p.y, p.z + 0.42), (1.9, 0.5, 0.08), turn)
        for e in (-0.75, 0.75):
            s.hue = IRON
            s.box((p.x + e * math.cos(turn), p.y + e * math.sin(turn), p.z), (0.1, 0.45, 0.42), turn)
    for _ in range(105):
        m = rng.uniform(98, 412)
        if 236 < m < 257:
            continue
        shopper(s, street(m, rng.uniform(-4.0, 4.0), 0.08), heading(m) + rng.choice((0, math.pi)) + rng.uniform(-0.3, 0.3))


SPECIAL = {"majestic": majestic, "hotel": hotel, "palladium": palladium, "inglesa": inglesa, "via": via, "chapel": chapel, "church": church}


def landmarks(s):
    for h in HOUSES:
        if h.get("name"):
            SPECIAL[h["name"]](s, h)


eye = lambda m, aside, up: tuple(street(m, aside, up))
model("catarina", {"houses": houses, "landmarks": landmarks, "street": lambda s: (paving(s), life(s))}, {
    "majestic": (eye(112, 3.5, 2.6), (-22, -35, 5), 72, (1000, 850)), "chapel": ((47.5, 246.5, 6), (63, 258.5, 9), 78, (1100, 850)), "church": ((-48, -186, 8), (-22, -152, 12), 52, (900, 900)),
    "along": (eye(128, 0, 6), eye(200, 0, 4), 62, (1000, 850)), "palladium": ((-17, -61, 9), (-46, -63, 12.5), 72, (900, 900)), "via": (eye(335, 4, 7), (38, 180, 8), 74, (1100, 800)), "hotel": (eye(198, -3.5, 7), (-13.5, 46.5, 10), 84, (900, 900)),
    "chapelside": ((68, 238, 24), (68, 256, 8), 56, (1000, 800)), "front": ((49, 263.5, 5), (60, 262.5, 9), 80, (800, 900)),
    "air": ((-130, -60, 150), (5, 50, 0), 60, (1300, 900)),
}, soft=0.42)
