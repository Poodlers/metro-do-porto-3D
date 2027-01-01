"""Bakes the height of the Clérigos, the Praça dos Leões and the Cordoaria into src/client/hill-clerigos.json.

python models/hill_clerigos.py   (needs numpy and Pillow)

In Porto the land rises 20 m from the Praça da Liberdade to the Praça dos Leões. Here it rises 13.5, in the scale of the other hills, as
even slopes, because land measured from space has the houses in it. Where it drops to the river it follows the open Terrain Tiles
(Mapzen, on AWS), and to the west and the north it sinks into the flat map. Metres east and north of 41.1475, -8.6064."""
import json
import math
import os

import numpy as np

from hill import KX, KY, ROOT, edge, measured, smooth
from hill_arrabida import blur

AT = [-8.6064, 41.1475]
STEP, WEST, SOUTH, WIDE, TALL = 10.0, -1310, -620, 86, 106
# From the Rua do Almada in the east up the Rua dos Clérigos.
CLIMB = [(-1400, 13.5), (-720, 13.5), (-680, 12.7), (-612, 10.8), (-592, 9.5), (-512, 1.5), (-494, 0), (-400, 0)]
# The church with its tower stands level, and so do the squares around the university.
LEVEL = [
    ([(-694, -221), (-612, -192), (-604, -184), (-622, -166), (-686, -190)], 11.3, 14),
    ([(-765, -166), (-745, -75), (-742, -32), (-850, -24), (-846, -110), (-826, -156)], 13.5, 20),
]


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    land = blur(measured(AT[0] + x / KX, AT[1] + y / KY), 5)
    high = blur(np.interp(x, *zip(*CLIMB)), 1)
    for ring, level, soft in LEVEL:
        within, near = edge(x, y, ring)
        near = np.where(within, 1, 1 - smooth(near / soft))
        high = high * (1 - near) + level * near
    south = smooth((-235 - y) / 90)
    high *= 1 - south + south * np.clip((land - 62) / 26, 0, 1)
    gentle = lambda t: (np.clip(t, 0, 1) + smooth(t)) / 2
    high *= gentle((x + 1290) / 400) * gentle((410 - y) / 340) * smooth((y + 615) / 120)
    grid = np.round(np.clip(high, 0, None) * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill-clerigos.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
