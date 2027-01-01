"""The ground in the east of the centre, where the hills of several files meet. Metres east and north of 41.1475, -8.6064."""
import math

import terrain
from mathutils import Vector

AT = (-8.6064, 41.1475)
HILLS = []
for name in ("hill.json", "hill-east.json", "hill-batalha.json", "hill-clerigos.json", "hill-trindade.json"):
    terrain.use(name)
    hill = terrain.HILL
    HILLS.append((hill, (AT[0] - hill["at"][0]) * 111320 * math.cos(math.radians(41.1398791)), (AT[1] - hill["at"][1]) * 111200))


def ground(x, y):
    high = 0.0
    for hill, east, north in HILLS:
        w, h = hill["size"]
        if 0 <= (x + east - hill["from"][0]) / hill["step"] < w - 1 and 0 <= (y + north - hill["from"][1]) / hill["step"] < h - 1:
            terrain.HILL = hill
            high = max(high, terrain.ground(x + east, y + north))
    return high


def settled(build, x=0.0, y=0.0):
    """Builds something, and then counts from the ground at a place: the map puts a model there, on top of its hill."""
    def built(s):
        build(s)
        by = Vector((x, y, ground(x, y)))
        s.verts = [v - by for v in s.verts]
    return built


def seen(views, x=0.0, y=0.0):
    """Cameras, given by how high they and what they look at are above the ground below them."""
    down = lambda p: (p[0] - x, p[1] - y, p[2] + ground(p[0], p[1]) - ground(x, y))
    return {name: (down(a), down(b), *rest) for name, (a, b, *rest) in views.items()}
