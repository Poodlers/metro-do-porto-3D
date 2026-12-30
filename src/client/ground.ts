import { Path } from '../shared/geo.ts';
import type { LonLat, Network } from '../shared/types.ts';
import BRIDGE from './bridge.json';
import HILL from './hill.json';

/** The map is flat, but for the hills at both ends of the Ponte Luís I. This is how high things stand, in metres. */

/** How far have the hills and the bridge risen, from 0 to 1? And is its model there? Until then everything stays flat, as neither looks right without the other. */
export const risen = { hill: 0, bridge: 0, ready: false };

const RAD = Math.PI / 180;
const NORTH = 111_200;
const EAST = 111_320 * Math.cos(BRIDGE.at[1] * RAD);
const [WIDE, TALL] = HILL.size;

const metres = ([lon, lat]: LonLat): [number, number] => [(lon - HILL.at[0]) * EAST, (lat - HILL.at[1]) * NORTH];

/** West, south, east and north of the hills. */
export const HILL_BOX = [
  HILL.at[0] + HILL.from[0] / EAST, HILL.at[1] + HILL.from[1] / NORTH,
  HILL.at[0] + (HILL.from[0] + (WIDE - 1) * HILL.step) / EAST, HILL.at[1] + (HILL.from[1] + (TALL - 1) * HILL.step) / NORTH,
] as const;

/** May the hill be in view? `size` is how many metres of ground the screen spans where the camera looks.
 * The map's own bounds are of no use for this once the horizon is in view. */
export function facesHill(center: LonLat, bearing: number, pitch: number, size: number): boolean {
  const [x, y] = metres(center);
  const [east, north] = [HILL.from[0] + ((WIDE - 1) * HILL.step) / 2 - x, HILL.from[1] + ((TALL - 1) * HILL.step) / 2 - y];
  const [sin, cos] = [Math.sin(bearing * RAD), Math.cos(bearing * RAD)];
  const [ahead, aside] = [east * sin + north * cos, Math.abs(east * cos - north * sin)];
  const [across, up] = [(WIDE * HILL.step) / 2, (TALL * HILL.step) / 2];
  const deep = Math.abs(sin) * across + Math.abs(cos) * up;
  const broad = Math.abs(cos) * across + Math.abs(sin) * up;
  return ahead > -size - deep && ahead < (pitch > 60 ? 5000 : size * 3) + deep && aside < size + Math.max(0, ahead) + broad;
}

/** How high the hill is at a place. 0 beside it. */
export function hillAt(p: LonLat): number {
  const [x, y] = metres(p);
  const [a, b] = [(x - HILL.from[0]) / HILL.step, (y - HILL.from[1]) / HILL.step];
  if (!(a >= 0 && b >= 0 && a < WIDE - 1 && b < TALL - 1)) return 0;
  const [i, j] = [Math.floor(a), Math.floor(b)];
  const [u, v] = [a - i, b - j];
  const at = (i: number, j: number) => HILL.high[j * WIDE + i] / 10;
  return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
}

/** How high the ground is now. */
export const ground = (p: LonLat): number => (risen.hill ? hillAt(p) * risen.hill : 0);

/** The upper deck so many metres from the middle of the bridge towards Gaia: how far to the left the middle of its tracks is, and how high. */
export function deck(along: number): { middle: number; high: number } {
  const k = Math.max(1, BRIDGE.middle.findIndex(([m]) => m >= along));
  const [[a, left], [b, right]] = [BRIDGE.middle[k - 1], BRIDGE.middle[k]];
  return { middle: left + ((right - left) * (along - a)) / (b - a), high: BRIDGE.high };
}

/** How high the rails on the upper deck of the bridge are at a place, or null beside it. */
export function deckAt(p: LonLat): number | null {
  const [x, y] = metres(p);
  const [cos, sin] = [Math.cos(BRIDGE.turned * RAD), Math.sin(BRIDGE.turned * RAD)];
  const along = x * cos + y * sin;
  const [from, to] = BRIDGE.ends;
  if (along < from || along > to) return null;
  const { middle, high } = deck(along);
  return Math.abs(y * cos - x * sin - middle) > 6 ? null : high;
}

/** How high a Vehicle stands at a place. Buses cross the river on the lower deck, which is level with the quays. */
export function standing({ network }: { network: Network }, p: LonLat): number {
  const deck = network === 'metro' && risen.bridge ? deckAt(p) : null;
  return deck === null ? ground(p) : Math.max(deck * risen.bridge, ground(p));
}

/** How far from the middle of the bridge its lower deck reaches: along it, and to the sides. */
const LOWER = { along: 95, aside: 5 };

/** The part of a route on the lower deck, in metres towards Gaia and to the left of the middle of the bridge. Empty if it does not cross there. */
export function onLowerDeck(pts: LonLat[]): [number, number][] {
  const [cos, sin] = [Math.cos(BRIDGE.turned * RAD), Math.sin(BRIDGE.turned * RAD)];
  const all = pts.map((p) => {
    const [x, y] = metres(p);
    return [x * cos + y * sin, y * cos - x * sin] as [number, number];
  });
  const out: [number, number][] = [];
  for (let i = 1; i < all.length; i++) {
    const [a, b] = [all[i - 1], all[i]];
    // From where to where this piece is over the deck, from 0 to 1.
    let [from, to] = [0, 1];
    for (const [k, reach] of [[0, LOWER.along], [1, LOWER.aside]] as const) {
      const d = b[k] - a[k];
      if (d === 0) {
        if (Math.abs(a[k]) > reach) to = -1;
        continue;
      }
      const [s, t] = [(-reach - a[k]) / d, (reach - a[k]) / d];
      from = Math.max(from, Math.min(s, t));
      to = Math.min(to, Math.max(s, t));
    }
    if (from >= to) continue;
    const at = (f: number): [number, number] => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    if (!out.length) out.push(at(from));
    out.push(at(to));
  }
  // Only what crosses the river: roads pass its ends too.
  return out.length && Math.abs(out[out.length - 1][0] - out[0][0]) > LOWER.along ? out : [];
}

/** The stretch of a line that runs over the upper deck, in metres along it. */
export function overDeck(path: Path): [number, number] | null {
  const middle = BRIDGE.at as LonLat;
  if (!path.near(middle, 6)) return null;
  const { m } = path.project(middle);
  const [from, to] = BRIDGE.ends;
  const south = path.at(m + 40)[1] < path.at(m - 40)[1];
  const [a, b] = south ? [m + from, m + to] : [m - to, m - from];
  return [Math.max(0, a), Math.min(path.length, b)];
}

/** Pixels along a side of a tile of heights. */
export const DEM = 256;
/** What its colours stand for, in metres. In small steps, so that no spikes appear if a browser changes them a little. */
export const HEIGHTS = { encoding: 'custom', redFactor: 1 / 4, greenFactor: 1 / 1024, blueFactor: 0, baseShift: 0 } as const;
/** The colours of a tile of heights. */
export function heights(z: number, x: number, y: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(DEM * DEM * 4);
  const all = 2 ** z;
  for (let j = 0; j < DEM; j++) {
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / DEM)) / all))) * 180) / Math.PI;
    for (let i = 0; i < DEM; i++) {
      const up = Math.round(hillAt([((x + (i + 0.5) / DEM) / all) * 360 - 180, lat]) * 1024);
      out.set([up >> 8, up & 255, 0, 255], (j * DEM + i) * 4);
    }
  }
  return out;
}
