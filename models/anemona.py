"""The Anémona ("She Changes"), Janet Echelman's net over the roundabout of Praça da Cidade do Salvador in Matosinhos.

  blender --background --factory-startup --python models/anemona.py -- [--preview DIR [view ...]]

Our own model, after photographs; the roundabout comes from OpenStreetMap. Metres, +X east and +Y north of the middle of
the roundabout. The object `net` is drawn see-through and sways in the wind, see src/client/landmarks.ts.
"""
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from masonry import model, rod, tube  # noqa: E402

RED, WHITE, PINK, STEEL, GRASS, KERB = "#d2322b", "#f6efe8", "#e58c80", "#a9afb3", "#8fb36a", "#d6d2c8"
# The ring hangs askew, higher towards the sea in the south.
TILT, HIGH, WIDE = math.radians(13), 26.0, 21.5
UP = -75
AROUND = 96
# From the ring inwards: metres from the middle and below the ring, and the colours of the band down to there.
NET = [(21.5, 0, RED), (21.2, -2, RED), (20.6, -4, WHITE), (19.6, -5.7, RED), (18.2, -6.8, RED), (16.9, -7.2, WHITE), (16.4, -8.8, RED), (15.3, -10.5, RED),
       (13.8, -11.4, WHITE), (12.5, -11.7, RED), (11.9, -13.4, RED), (10.6, -14.7, WHITE), (8.8, -15.1, RED), (6.8, -14.2, WHITE), (5, -12.2, RED), (3.4, -9.4, WHITE), (2, -6.2, RED), (0.9, -3, RED), (0.35, -0.6, RED)]
MASTS = [(200, 43, 46, False), (95, 44, 40, True), (320, 42, 40, True)]


def hung(angle, r, down):
    """A place on the net: `down` is straight down, whatever the tilt."""
    a = math.radians(angle)
    x, y = r * math.cos(a), r * math.sin(a)
    u = math.radians(UP)
    return Vector((x, y, HIGH + down + math.tan(TILT) * (x * math.cos(u) + y * math.sin(u))))


def net(s):
    for k, ((r0, d0, _), (r1, d1, hue)) in enumerate(zip(NET, NET[1:])):
        for i in range(AROUND):
            # Each tier ends in scallops.
            def at(j, r, d, n):
                edge = 1 if 2 < n < 15 else 0.4
                wave = abs(math.sin(math.radians(360 * j / AROUND) * 8 + (n // 4) * 0.4))
                return hung(360 * j / AROUND, r - 0.45 * edge * (1 - wave), d + 0.75 * edge * (1 - wave) * (r / 20))
            s.hue = PINK if (i // 6) % 4 == 3 and hue == WHITE else hue
            s.face([at(i, r0, d0, k), at(i + 1, r0, d0, k), at(i + 1, r1, d1, k + 1), at(i, r1, d1, k + 1)], 1 - 0.1 * (i % 2))


def steel(s):
    ring = [hung(360 * i / 60, WIDE, 0) for i in range(60)]
    tube(s, ring, 0.3, RED, 6, closed=True)
    node = hung(0, 0, 0)
    rod(s, node - Vector((0, 0, 1)), node + Vector((0, 0, 0.9)), 0.5, "#5b2a28", 8)
    for i in range(20):
        rod(s, hung(18 * i, WIDE, 0), node, 0.05, "#9a6a62", 3)
    for angle, far, high, painted in MASTS:
        a = math.radians(angle)
        foot = Vector((far * math.cos(a), far * math.sin(a), 0))
        lean = Vector((math.cos(a), math.sin(a), 0)) * 3.2
        cuts = [0, 0.7, 0.77, 0.84, 0.91, 1] if painted else [0, 1]
        for k, (p, q) in enumerate(zip(cuts, cuts[1:])):
            r = lambda t: 0.75 - 0.42 * t
            rod(s, foot + lean * p + Vector((0, 0, high * p)), foot + lean * q + Vector((0, 0, high * q)), r(p), (WHITE if k % 2 == 0 and k else RED) if painted and k else STEEL, 10, tip=r(q))
        top = foot + lean + Vector((0, 0, high - 0.5))
        for off in (-38, -14, 14, 38):
            rod(s, top, hung(angle + off, WIDE, 0), 0.07, "#8e9498", 3)
        for off in (-0.28, 0.28):
            rod(s, top, (foot.x * 1.28 - foot.y * off, foot.y * 1.28 + foot.x * off, 0), 0.07, "#8e9498", 3)
        s.hue = KERB
        s.round([(1.6, 0), (1.5, 0.7)], 12, (foot.x, foot.y), 3)


def island(s):
    s.hue = KERB
    s.round([(30.6, 0), (30.6, 0.35), (30, 0.35)], 64, lid=False)
    s.hue = GRASS
    s.round([(30, 0.3), (24, 0.9), (15, 1.7), (7, 2.1), (0.5, 2.2)], 64, tones=0.03)


model("anemona", {"anemona": lambda s: (steel(s), island(s)), "net": net}, {
    "south": ((30, -95, 9), (0, 0, 19), 42, (1100, 800)), "air": ((-75, -85, 75), (0, 0, 15), 38, (1100, 800)), "under": ((18, -40, 2), (0, 0, 22), 62, (900, 800)),
}, soft=0.3)
