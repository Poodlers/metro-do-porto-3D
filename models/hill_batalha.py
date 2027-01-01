"""Bakes the height of the Praça da Batalha and the streets that climb to it into src/client/hill-batalha.json.

python models/hill_batalha.py   (needs numpy and Pillow)

Heights come from the open Terrain Tiles (Mapzen, on AWS), in the same scale as in models/hill.py. In Porto the square is 27 m above the
station of São Bento and the whole centre lies high. As our map is flat to the north, the Rua de Santa Catarina brings the land down there,
in a slope that it does not have. Metres east and north of 41.1475, -8.6064, as in models/catarina.py."""
import json
import math
import os

import numpy as np

from hill import KX, KY, LEVEL, ROOT, edge, measured, smooth
from hill_arrabida import blur

AT = [-8.6064, 41.1475]
STEP, WEST, SOUTH, WIDE, TALL = 10.0, -400, -560, 66, 92
# The square is 95 m above the sea, and this high on our map.
SEA, HIGH, SCALE = 95, 30, 44 / 63
# How much of the height is left on the way north, and from where to where it grows from the west.
NORTH = [(-560, 1), (-160, 1), (-100, 0.87), (-53, 0.69), (0, 0.5), (54, 0.34), (90, 0.24), (130, 0.14), (200, 0.08), (260, 0.045), (335, 0)]
FOOT = [(-560, -400), (-170, -400), (-110, -310), (-60, -215), (20, -165), (90, -60), (130, -12), (340, 0)]
TOP = [(-560, -330), (-170, -210), (-110, -110), (-60, -40), (20, -12), (90, 6), (130, 14), (340, 50)]


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    land = blur(measured(AT[0] + x / KX, AT[1] + y / KY), 5)
    high = HIGH + SCALE * (land - SEA)
    high *= np.interp(y, *zip(*NORTH))
    foot, top = np.interp(y, *zip(*FOOT)), np.interp(y, *zip(*TOP))
    t = np.clip((x - foot) / (top - foot), 0, 1)
    high *= (t + smooth(t)) / 2
    # To the south and the east the other hills take over.
    high *= smooth((y + 555) / 165) * (1 - smooth((x - 110) / 130))
    # The station stays on its own level.
    (lon, lat), turn, ring, level, _ = LEVEL[0]
    turn, e, n = math.radians(turn), (lon - AT[0]) * KX, (lat - AT[1]) * KY
    ring = [(e + u * math.cos(turn) - v * math.sin(turn), n + u * math.sin(turn) + v * math.cos(turn)) for u, v in ((u if u < 100 else 164, v) for u, v in ring)]
    within, near = edge(x, y, ring)
    free = np.where(within, 0, smooth(near / 26))
    high = np.where(high > level, level + (high - level) * free, high) - 2 * (1 - free)
    # Steep above the mouths of its tunnels, so that there is a hill for the trains to go into.
    u, v = (x - e) * math.cos(turn) + (y - n) * math.sin(turn), -(x - e) * math.sin(turn) + (y - n) * math.cos(turn)
    over = smooth((u - 163) / 12) * (1 - smooth((u - 215) / 40)) * (1 - smooth((np.abs(v + 19) - 27) / 16))
    high = np.maximum(high, over * (level + 11.5))
    grid = np.round(np.clip(high, 0, None) * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill-batalha.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
