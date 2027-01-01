"""The Ponte da Arrábida, by Edgar Cardoso, and the steep banks it stands on.

  blender --background --factory-startup --python models/arrabida.py -- [--preview DIR [view ...]]

Our own model. The outline comes from OpenStreetMap, the rest from photographs and the published sizes: an arch of 270 m that rises
52 m, of two hollow ribs braced with crosses, under a deck 70 m over the river. Run models/hill_arrabida.py first: everything stands
on that ground. In metres from the middle of the bridge: along it towards Gaia (+X), to the left of that (+Y), and up from the quays.
"""
import json
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import terrain  # noqa: E402
from masonry import figure, model, rod, Side  # noqa: E402
from sculpt import rng  # noqa: E402

terrain.use("hill-arrabida.json")
with open(os.path.join(terrain.ROOT, "src", "client", "arrabida.json"), encoding="utf8") as f:
    BRIDGE = json.load(f)
TURN, HIGH, END, HALF = math.radians(BRIDGE["turned"]), BRIDGE["high"], BRIDGE["ends"][1], BRIDGE["half"]
CONCRETE, PALE, SHADE, ROAD, PATH, PAINT, STEEL, BRONZE, HOLES = "#dad8d0", "#e8e6df", "#bdbbb3", "#9b9da0", "#cfccc4", "#f3f2ee", "#c8ccce", "#4a5a4e", "#8f9190"
ROCK, ROCK2, MOSS = "#a3957f", "#8d8270", "#7f8a63"
SPAN, FOOT, RISE = 135.0, 5.0, 52.0
RIBS = ((3.2, 11.2), (-11.2, -3.2))
UNDER = HIGH - 2.7
# Columns on the arch, and those on land, which leave room for the roads that pass below.
ON_ARCH, ON_LAND = (19.3, 38.6, 57.9, 77.1, 96.4, 115.7), (154, 173, 192, 210)
LAST = {1: 228, -1: 233}
# Free places on the slopes, away from houses and roads. What stands at each is made up.
TREES = """198,-184 222,-202 -219,-129 -166,-111 -163,-59 -163,-193 216,162 -184,247 222,94 241,-274 337,-267 206,-286 228,-213 -206,102 276,145 169,35 -283,-219
265,-113 -170,35 286,253 191,-61 -206,144 293,135 211,153 161,64 -280,-44 -161,308 179,38 194,48 280,-120 197,-20 182,-145 343,180 311,159 270,-129
-291,-288 219,-185 -132,282 230,-226 -200,254 241,177 -209,-77 -206,-119 239,-308 205,179 174,-53 199,144 -153,-75 192,-109 283,-161 -174,327 218,-220
-132,242 216,-111 185,92 332,153 237,86 224,-151 191,109 261,-129 207,-302 254,-205 278,-26 -163,-149 181,110 303,-159 212,-121 -164,47 321,-25
178,-32 -163,61 258,-239 177,77 155,-48 -177,209 -210,134 229,-255 -167,-207 256,-117 245,102 244,-297 295,-247 287,-41 165,55 184,-117 170,-107
251,-232 271,-34 192,-159 254,108 153,-81 -189,-314 287,-146 165,21 302,-45 226,-268 274,-149 -257,-212 -218,-156 194,191 -146,-139 -150,-126 -256,48
182,-158 -281,-280 -134,-24 -159,282 192,80 304,-20 180,58 292,73 174,-79 -167,81 251,-283 -202,113 230,183 -152,-195 287,-256 -208,92 296,-33
-138,-65 223,-141 181,101 184,-184 182,-129 -169,314 271,29 185,-266 347,167 -138,293 197,-205 198,-144 181,-198 -143,-73 188,65 199,-281 146,-43
-199,-103 163,129 194,-245 -158,-118 270,-229 283,-54 -166,-91 198,125 174,46 149,24 227,168 -158,86 355,185 150,52 157,-96 182,-85 233,98 301,160
226,72 -142,145 190,-197 -146,28 189,126 144,72 304,149 188,179 339,172 227,-175 -199,-113 179,163 153,99 -171,126 202,-253 191,26 -188,225 211,-314
332,-33 256,44 -201,126 271,-238 261,130 184,-76 206,200 183,-208 159,-149 -185,308 258,-84 232,-165 327,103 166,142 216,37 -134,270 317,-259 250,-57
273,-76 219,-253 -182,-298 -139,-39 -147,-30 -219,-248 -157,-90 290,-232 -171,-282 263,-138 -142,-51 152,34 166,-93 176,-238 -166,133 187,-227
203,-269 260,-227 186,-281 161,-168 220,-239 177,145 264,-50 166,-69 219,79 -144,43 218,179 -177,224 204,-26 166,84 196,-78 -179,319 179,-107 278,-262
-169,-256 190,-140 -210,-87 186,-24 -127,98 200,-51 204,-168 261,-263 292,-155 -169,-34 -169,-218 294,149 191,-172 168,-22 165,-30 196,-37 -165,22
218,-273 174,-224 205,170 312,145 -125,260 -145,88 -153,-217 -214,-138 262,33 292,-170 -159,-41 -270,-49 -220,-145 -179,-225 -156,-169 -179,239
-170,55 275,46 -301,-238 282,-225 -125,272 -187,164 179,29 -207,-99 142,-28 -196,143 183,-95 -159,-128 191,-301 343,158 -167,100 166,107 -147,55
-131,65 194,168 179,128 301,138 271,-55 283,133 258,-97 155,-26 193,157 159,-40 178,-168 302,-260 229,157 241,164 -157,-184 -150,-48 -160,34 265,47
244,-288 326,172 -159,72 257,-45 165,-136 193,-258 317,-240 -139,-105 -149,79 239,-249 -169,-70 162,-201 164,43 -153,-205 -143,279 -277,-55 255,-31
338,-22 169,120 -154,-107 156,-69 327,91 -157,99 -132,81 -166,111 167,75 312,-249 -157,-250 -129,-172 217,68 -144,-119 186,150 162,-119 234,-181
163,-158 -182,-234 272,125 -275,-217 326,-261 159,-59 -163,292 197,-228 152,77 274,58 -180,194 -202,-62 -168,-102 196,-325 159,111 -187,-227 313,-37
-150,70 -145,299 304,-250 270,38 162,-176 227,87 -242,-194 -230,-252 263,-25 175,68 -201,-47 187,-317 -157,142 271,138 -209,-110 -143,136"""
ROCKS = """-167,-262 -137,23 -145,279 213,-125 289,134 148,76 140,31 -131,258 -132,274 -183,-312 235,-197 -139,58 276,50 -166,-208 -147,143 156,-48 260,-88
-142,-42 177,143 -139,263 263,131 234,99 174,-195 157,97 -133,240 175,-157 -146,168 -148,-133 163,-126 338,169 149,41 157,-91 227,-176 168,-138
316,160 -151,-213 -176,-287 265,-36 173,-130 -140,-70 -147,288 -139,46 346,163 198,-304 -151,24 152,-76 157,48 169,130 163,-169 308,153 151,28 207,-23
-151,-122 181,-270 168,139 176,-237 -144,-77 146,48 -157,105 -157,-196 177,-248 143,43 -173,301 146,33 240,110 149,-39 180,-203 -209,117 266,-81
-147,-36 203,-51 -153,-165 -200,151 143,58 174,135 -142,26 -128,265 -146,-51 190,-262 -149,-60 182,-221 198,-105 -157,286 161,-148 152,92 229,-170
-143,83 -203,127 171,-146 -143,64 276,61 -156,-189 160,-163 -133,-168 -151,65 199,-294 266,-25 223,85 166,-186 261,-49 172,122 -169,-282 166,-116
279,141 158,-109 -148,57 260,46 -136,-25 278,245 -134,-133 171,-221 193,-275 183,-280 227,-163 215,-77 -127,100 145,22 -151,76 260,29 188,-224 193,178
173,149 -135,66 266,32 191,-296 -150,-185 -159,-165 -171,-21 -140,94 -160,29 -149,150 295,150 154,-83 162,108 -125,252 -161,97 158,-65 164,81 179,-164
201,-324 -150,87 196,-77 -142,-56 193,-268 -146,44 260,-99 271,40 -187,218 327,161 154,-60 -144,-122 -149,-220 -190,-330 -150,-96 -255,-49 -249,42
185,-208 215,-108 155,71 -148,-109 200,182 -147,-153 147,-26 -158,-237 -154,-174 280,130 186,-291 156,-22 193,-286 264,-129 -134,-45 -135,79 -135,-105
-149,133 199,-315 -249,-21 -143,-90 256,-36 -166,62 -201,145 276,68 -143,-235 -153,48 202,-62 -140,-146 -247,48 190,171 191,-302 157,112 177,157
-151,38 151,85 187,161 -195,158 241,101 -144,-24 159,-102 163,-193 179,-187 -191,195 157,78 213,-117 267,-123 227,-182 213,-91 222,-157 -146,-142
254,-30 -163,-250 -139,286 265,-58 -137,-126 212,-134 -152,-24 175,-227 274,135 -162,295 167,-156 254,35 167,-202 246,109 -147,-195 219,-167 316,149
-146,160 171,104 174,-179 -170,-272 -207,108 159,-135"""


def ground(x, y):
    return terrain.ground(x * math.cos(TURN) - y * math.sin(TURN), x * math.sin(TURN) + y * math.cos(TURN))


def block(s, x, y, long, wide, low, high, hue=CONCRETE, tone=1.0):
    """A box open at neither end, from `low` to `high`."""
    a, b, c, d = (x - long / 2, x + long / 2, y - wide / 2, y + wide / 2)
    s.hue = hue
    foot, top = [(a, c), (b, c), (b, d), (a, d)], high
    for p, q in zip(foot, foot[1:] + foot[:1]):
        s.face([(*p, low), (*q, low), (*q, top), (*p, top)], tone)
    s.face([(*p, top) for p in foot], tone)
    s.face([(*p, low) for p in foot][::-1], tone * 0.85)


def below(x):
    return FOOT + RISE * (1 - (abs(x) / SPAN) ** 2.06)


def above(x):
    return below(x) + 3.2 + 1.6 * (abs(x) / SPAN) ** 2


def arch(s):
    n = 54
    xs = [-SPAN + 2 * SPAN * i / n for i in range(n + 1)]
    for k, (a, b) in enumerate(zip(xs, xs[1:])):
        for y0, y1 in RIBS:
            tone = 1 + rng.uniform(-0.02, 0.02)
            s.hue = CONCRETE
            s.face([(a, y0, above(a)), (b, y0, above(b)), (b, y1, above(b)), (a, y1, above(a))], tone * 1.03)
            s.face([(a, y1, below(a)), (b, y1, below(b)), (b, y0, below(b)), (a, y0, below(a))], tone * 0.9)
            s.face([(a, y0, below(a)), (b, y0, below(b)), (b, y0, above(b)), (a, y0, above(a))], tone)
            s.face([(a, y1, above(a)), (b, y1, above(b)), (b, y1, below(b)), (a, y1, below(a))], tone)
    # Crosses between the ribs, above and below.
    m = 30
    at = [-SPAN + 2 * SPAN * i / m for i in range(m + 1)]
    for a, b in zip(at, at[1:]):
        for z in (lambda x: below(x) + 0.5, lambda x: above(x) - 0.5):
            for e in (-1, 1):
                rod(s, (a, 3.3 * e, z(a)), (b, -3.3 * e, z(b)), 0.34, SHADE, 4)
            rod(s, (b, -3.3, z(b)), (b, 3.3, z(b)), 0.34, SHADE, 4)
    # What it springs from.
    for e in (-1, 1):
        s.hue = SHADE
        for y0, y1 in ((2.4, 12.0), (-12.0, -2.4)):
            block(s, e * (SPAN + 1.5), (y0 + y1) / 2, 11, y1 - y0, -2, FOOT + 1.5, SHADE)
        block(s, e * (SPAN + 2.5), 0, 9, 24, -2, 2.2, SHADE)


def columns(s):
    for e in (-1, 1):
        for x in ON_ARCH:
            for y in (-10.0, -4.4, 4.4, 10.0):
                block(s, e * x, y, 1.3, 1.5, above(x) - 0.6, UNDER)
            block(s, e * x, 0, 1.5, 22.4, UNDER - 1.1, UNDER, PALE)
        for x in (*ON_LAND, LAST[e]):
            for y in (-10.0, -4.4, 4.4, 10.0):
                block(s, e * x, y, 1.5, 1.7, min(ground(e * x + d, y) for d in (-3, 3)) - 2, UNDER)
            block(s, e * x, 0, 1.7, 22.6, UNDER - 1.2, UNDER, PALE)
        # The great piers over the feet of the arch.
        for y in (-8.9, 8.9):
            block(s, e * (SPAN + 2.6), y, 4.6, 5.0, -2, UNDER, CONCRETE, 1.02)
            for d in (-1.9, 1.9):
                block(s, e * (SPAN + 2.6), y + d, 5.1, 0.7, FOOT, UNDER, PALE)
        block(s, e * (SPAN + 2.6), 0, 2.4, 14, UNDER - 4, UNDER, CONCRETE)
        # Where the deck comes to land.
        block(s, e * (END - 5), 0, 10, 2 * HALF - 0.6, 30, UNDER, CONCRETE, 0.97)
        for y in (-HALF + 0.3, HALF - 0.3):
            block(s, e * (END + 7), y, 15, 0.7, 42, HIGH - 0.1, CONCRETE, 0.95)


def towers(s):
    """The four towers with the lifts for people on foot."""
    for e in (-1, 1):
        for side in (-1, 1):
            x, y = e * 131, side * 16.4
            block(s, x, y, 5.4, 4.2, -2, HIGH + 12.5, PALE)
            block(s, x, y, 6.0, 4.8, HIGH + 12.5, HIGH + 13.1, CONCRETE)
            block(s, x, y, 7.4, 6.2, -2, 1.6, SHADE)
            # Small openings in rows all the way up, on the side of the river's banks and on that of the water.
            for out in ((0, side), (-e, 0)):
                face = Side(s, (x + out[0] * 2.7, y + out[1] * 2.1), out)
                across = 5 if out[1] else 4
                for i in range(44):
                    for j in range(across):
                        u, z = (j - (across - 1) / 2) * 0.8, 5 + i * 1.62
                        s.hue = HOLES
                        s.face([face(u - 0.2, z, 0.04), face(u + 0.2, z, 0.04), face(u + 0.2, z + 0.62, 0.04), face(u - 0.2, z + 0.62, 0.04)])
            # The roof over its door, and the bulge of the deck around it.
            block(s, x, side * 15.4, 15, 3.6, HIGH + 3.6, HIGH + 4.0, PALE)
            ring = [(x + 10.5 * math.cos(t), side * (HALF - 0.6 + 4.6 * max(0, math.sin(t)) ** 0.6)) for t in (math.pi * i / 12 for i in range(13))]
            s.hue = CONCRETE
            order = ring if side > 0 else ring[::-1]
            s.face([(*p, HIGH + 0.16) for p in order], 1.02)
            s.face([(*p, HIGH - 1.4) for p in order[::-1]], 0.85)
            for p, q in zip(order, order[1:]):
                s.face([(*p, HIGH - 1.4), (*q, HIGH - 1.4), (*q, HIGH + 1.15), (*p, HIGH + 1.15)][::1])
            # A figure of bronze on the side that faces the traffic.
            figure(Side(s, (x + e * 2.7, y), (e, 0)), 0, HIGH + 5.2, 5.0, 0.5)


def deck(s):
    top = HIGH + 0.02
    for y0, y1, z, hue in ((-10.9, -0.5, top, ROAD), (0.5, 10.9, top, ROAD), (-0.5, 0.5, top, PATH), (-HALF, -10.9, top + 0.14, PATH), (10.9, HALF, top + 0.14, PATH)):
        s.hue = hue
        n = 26
        for i in range(n):
            a, b = -END + 2 * END * i / n, -END + 2 * END * (i + 1) / n
            s.face([(a, y0, z), (b, y0, z), (b, y1, z), (a, y1, z)], 1 + 0.012 * (i % 2))
    s.hue = CONCRETE
    for e in (-1, 1):
        for low, high, y in ((UNDER + 1.1, top + 0.14, HALF), (UNDER, UNDER + 1.1, HALF - 1.7)):
            s.face([(-e * END, e * y, low), (e * END, e * y, low), (e * END, e * y, high), (-e * END, e * y, high)][::-1], 1.03 if y == HALF else 0.85)
        s.face([(-END, e * HALF, UNDER + 1.1), (END, e * HALF, UNDER + 1.1), (END, e * (HALF - 1.7), UNDER + 1.1), (-END, e * (HALF - 1.7), UNDER + 1.1)][::e], 0.85)
    s.face([(-END, HALF - 1.7, UNDER), (END, HALF - 1.7, UNDER), (END, 1.7 - HALF, UNDER), (-END, 1.7 - HALF, UNDER)], 0.85)
    # Beams along it, and across.
    for y in (-8.4, -4.2, 0, 4.2, 8.4):
        block(s, 0, y, 2 * END - 12, 0.7, UNDER - 0.9, UNDER, SHADE)
    # Lines on the road.
    s.hue = PAINT
    for e in (-1, 1):
        for y in (1.0, 10.5):
            s.face([(-END, e * y - 0.1, top + 0.03), (END, e * y - 0.1, top + 0.03), (END, e * y + 0.1, top + 0.03), (-END, e * y + 0.1, top + 0.03)])
        for y in (4.15, 7.35):
            for i in range(43):
                x = -END + 6 + i * 12
                s.face([(x, e * y - 0.1, top + 0.03), (x + 4, e * y - 0.1, top + 0.03), (x + 4, e * y + 0.1, top + 0.03), (x, e * y + 0.1, top + 0.03)])
        # A barrier beside the road, and a railing at the edge.
        block(s, 0, e * 11.1, 2 * END, 0.28, top, top + 0.75, CONCRETE)
        for z in (0.55, 1.05):
            block(s, 0, e * (HALF - 0.12), 2 * END, 0.1, top + z, top + z + 0.1, PAINT)
        for i in range(int(2 * END / 2.5)):
            block(s, -END + 1.2 + i * 2.5, e * (HALF - 0.12), 0.14, 0.14, top, top + 1.1, PAINT)
        # Lamps, which lean over the road.
        for i in range(17):
            x = -240 + 30 * i
            if abs(abs(x) - 131) < 9:
                continue
            rod(s, (x, e * 11.5, top), (x, e * 11.5, top + 10), 0.13, STEEL, 5, tip=0.08)
            rod(s, (x, e * 11.5, top + 10), (x, e * 9.3, top + 10.6), 0.08, STEEL, 4)
            block(s, x, e * 8.9, 0.35, 1.1, top + 10.5, top + 10.7, STEEL)
    block(s, 0, 0, 2 * END, 0.5, top, top + 0.85, CONCRETE)


def spots(text):
    return [tuple(map(float, p.split(","))) for p in text.split()]


def banks(s):
    for x, y in spots(ROCKS):
        size = rng.uniform(2.6, 5.0)
        z = ground(x, y)
        s.hue = rng.choice((ROCK, ROCK, ROCK2, MOSS))
        turn, flat = rng.uniform(0, 6), rng.uniform(0.7, 1.25)
        rings = [[(x + size * r * rng.uniform(0.8, 1.2) * math.cos(w + turn) * flat, y + size * r * rng.uniform(0.8, 1.2) * math.sin(w + turn), z + size * up * rng.uniform(0.85, 1.15)) for w in (2 * math.pi * i / 7 for i in range(7))] for up, r in ((-0.6, 1.1), (0.1, 1.0), (0.45, 0.66), (0.66, 0.22))]
        s.loft(rings, 1, tones=0.10)
    for x, y in spots(TREES):
        # Mostly tall and dark: eucalyptus, pines and oaks.
        terrain.tree(s, x, y, rng.uniform(6.5, 11), ground=ground)


def land(s):
    """The hill, only for the pictures."""
    w, h = terrain.HILL["size"]
    c, d = math.cos(TURN), math.sin(TURN)
    at = lambda i, j: (terrain.HILL["from"][0] + 10 * i, terrain.HILL["from"][1] + 10 * j, terrain.HILL["high"][j * w + i] / 10)
    s.hue = "#a9b58c"
    for j in range(30, h - 45):
        for i in range(0, w - 60):
            p = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)]
            s.face([(x * c + y * d, y * c - x * d, z - 0.1) for x, y, z in p])


parts = {"bridge": lambda s: (arch(s), columns(s), towers(s), deck(s)), "banks": banks}
if "--land" in sys.argv:
    parts["land"] = land
model("arrabida", parts, {
    "river": ((-60, 420, 14), (0, 0, 30), 50, (1300, 800)), "near": ((-20, 200, 8), (-105, 0, 40), 62, (1000, 850)), "air": ((-420, 330, 210), (0, 0, 30), 46, (1300, 850)), "deck": ((-215, 2, 72), (0, 0, 66), 65, (1100, 700)),
}, soft=0.42)
