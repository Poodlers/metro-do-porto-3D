"""Bakes the hill around the station of Trindade into src/client/hill-trindade.json.

python models/hill_trindade.py   (needs numpy)

The rails of lines A, B, C, E and F come out of one tunnel below the Rua de Gonçalo Cristóvão, which is 9 m above them, and go down into
another under the Rua da Trindade. As even slopes, in the scale of the other hills, because land measured from space has the houses in it:
the station is 16 m above the Praça da Liberdade in Porto, and a few metres above the flat map here. What falls too sharply for a hill,
such as the walls, is in models/trindade.py. Metres east and north of 41.1475, -8.6064."""
import json
import os

import numpy as np

from hill import ROOT, edge, smooth

AT = [-8.6064, 41.1475]
STEP, WEST, SOUTH, WIDE, TALL = 7.0, -680, 320, 115, 104
with open(os.path.join(ROOT, "src", "client", "trindade.json"), encoding="utf8") as f:
    DATA = json.load(f)
# How high the station is, and the streets around it, from south to north.
LEVEL, STREETS = DATA["level"], DATA["streets"]
# Where the station, its square and the rails lie, below the streets; and from where the rails go down.
STATION = [(-290, 659), (-290, 492), (-262, 470), (-232, 428), (-204, 430), (-202, 500), (-214, 526), (-233, 592), (-219, 659)]
CUTTING = [(-243, 506), (-236, 441), (-210, 441), (-216, 506)]


def main():
    x, y = np.meshgrid(WEST + STEP * np.arange(WIDE), SOUTH + STEP * np.arange(TALL))
    high = np.interp(y, *zip(*STREETS))
    # Higher to the east, as in Porto.
    high += 3 * smooth((x + 190) / 90) * smooth((y - 420) / 120) * (1 - smooth((y - 640) / 200))
    gentle = lambda t: (np.clip(t, 0, 1) + smooth(t)) / 2
    high *= gentle((x + 670) / 280) * gentle((115 - x) / 220)
    within, near = edge(x, y, STATION)
    near = np.where(within, 1, 1 - smooth(near / 9))
    high = high * (1 - near) + np.minimum(high, LEVEL) * near
    within, near = edge(x, y, CUTTING)
    near = np.where(within, 1, 1 - smooth(near / 9))
    rails = np.interp(y, (446, 504), (0, LEVEL))
    high = np.minimum(high, high * (1 - near) + rails * near)
    grid = np.round(np.clip(high, 0, None) * 10).astype(int)
    with open(os.path.join(ROOT, "src", "client", "hill-trindade.json"), "w", encoding="utf8") as f:
        json.dump({"at": AT, "step": STEP, "from": [WEST, SOUTH], "size": [WIDE, TALL], "high": grid.ravel().tolist()}, f, separators=(",", ":"))
    print("HIGHEST", grid.max() / 10)


if __name__ == "__main__":
    main()
