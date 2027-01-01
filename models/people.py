"""People on foot, for the models of streets and markets."""
import math

from mathutils import Vector

from masonry import rod
from sculpt import rng


def shopper(s, p, turn):
    shirt, legs = rng.choice(("#3f6a94", "#b5473f", "#e3ddd0", "#5c7f5a", "#d9a441", "#6d5a86")), rng.choice(("#39465a", "#4c4640", "#7a7466"))
    c, d = Vector((math.cos(turn), math.sin(turn), 0)), Vector((-math.sin(turn), math.cos(turn), 0))
    up = lambda z: p + Vector((0, 0, z))
    for e in (-0.11, 0.11):
        rod(s, up(0) + d * e + c * e * 1.6, up(0.85) + d * e, 0.1, legs, 5)
    rod(s, up(0.8), up(1.45), 0.2, shirt, 7, tip=0.22)
    for e in (-0.27, 0.27):
        rod(s, up(1.4) + d * e, up(0.85) + d * e * 1.15 + c * 0.14, 0.07, shirt, 4)
    s.hue = rng.choice(("#d9a47c", "#c98f66", "#8a5d3e"))
    s.round([(r, p.z + z) for r, z in ((0.05, 1.45), (0.13, 1.55), (0.14, 1.68), (0.09, 1.8), (0.02, 1.83))], 7, (p.x, p.y), 2)
    s.hue = rng.choice(("#3a2a20", "#6b4a2c", "#8d8780"))
    s.round([(r, p.z + z) for r, z in ((0.15, 1.68), (0.14, 1.78), (0.04, 1.87))], 7, tuple(p - c * 0.02)[:2], 2)
