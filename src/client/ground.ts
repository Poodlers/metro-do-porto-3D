import { Path } from '../shared/geo.ts';
import type { LonLat, Network } from '../shared/types.ts';
import BRIDGE from './bridge.json';
import ARRABIDA from './arrabida.json';
import HILL from './hill.json';
import HEIGHTS_OF_ARRABIDA from './hill-arrabida.json';

/** The map is flat, but for the hills at both ends of the Ponte Luís I and the Ponte da Arrábida. This is how high things stand, in metres. */

/** How far have the hills and the bridges risen, from 0 to 1? And are their models there? Until then everything stays flat, as neither looks right without the other. */
export const risen = { hill: 0, bridge: 0, ready: false };

const RAD = Math.PI / 180;
const NORTH = 111_200;
const EAST = 111_320 * Math.cos(BRIDGE.at[1] * RAD);
type Hill = typeof HILL;
const HILLS: Hill[] = [HILL, HEIGHTS_OF_ARRABIDA];

/** Metres east and north of a place. */
const metres = ([lon, lat]: LonLat, at: number[] = BRIDGE.at): [number, number] => [(lon - at[0]) * EAST, (lat - at[1]) * NORTH];

const boxes = HILLS.map(({ at, from, size, step }) => [
  at[0] + from[0] / EAST, at[1] + from[1] / NORTH,
  at[0] + (from[0] + (size[0] - 1) * step) / EAST, at[1] + (from[1] + (size[1] - 1) * step) / NORTH,
]);
/** West, south, east and north of all hills. */
export const HILL_BOX = [Math.min, Math.min, Math.max, Math.max].map((most, i) => most(...boxes.map((b) => b[i]))) as [number, number, number, number];

/** May a hill be in view? `size` is how many metres of ground the screen spans where the camera looks.
 * The map's own bounds are of no use for this once the horizon is in view. */
export function facesHill(center: LonLat, bearing: number, pitch: number, size: number): boolean {
  return HILLS.some((hill) => faces(hill, center, bearing, pitch, size));
}

function faces({ at, from, size: [wide, tall], step }: Hill, center: LonLat, bearing: number, pitch: number, size: number): boolean {
  const [x, y] = metres(center, at);
  const [east, north] = [from[0] + ((wide - 1) * step) / 2 - x, from[1] + ((tall - 1) * step) / 2 - y];
  const [sin, cos] = [Math.sin(bearing * RAD), Math.cos(bearing * RAD)];
  const [ahead, aside] = [east * sin + north * cos, Math.abs(east * cos - north * sin)];
  const [across, up] = [(wide * step) / 2, (tall * step) / 2];
  const deep = Math.abs(sin) * across + Math.abs(cos) * up;
  const broad = Math.abs(cos) * across + Math.abs(sin) * up;
  return ahead > -size - deep && ahead < (pitch > 60 ? 5000 : size * 3) + deep && aside < size + Math.max(0, ahead) + broad;
}

/** How high the hills are at a place. 0 beside them. */
export const hillAt = (p: LonLat): number => heightOn(HILLS[0], p) || heightOn(HILLS[1], p);

function heightOn({ at: middle, from, size: [wide, tall], step, high }: Hill, p: LonLat): number {
  const [x, y] = metres(p, middle);
  const [a, b] = [(x - from[0]) / step, (y - from[1]) / step];
  if (!(a >= 0 && b >= 0 && a < wide - 1 && b < tall - 1)) return 0;
  const [i, j] = [Math.floor(a), Math.floor(b)];
  const [u, v] = [a - i, b - j];
  const at = (i: number, j: number) => high[j * wide + i] / 10;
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

const crossings = new WeakMap<Path, [number, number] | null>();

/** The stretch of a road's path over the Ponte da Arrábida, in metres along it. Roads pass under its deck too, even those that then lead up to it, so a place alone does not tell. */
export function overArrabida(path: Path): [number, number] | null {
  let on = crossings.get(path);
  if (on === undefined) crossings.set(path, (on = across(path, ARRABIDA.at as LonLat, ARRABIDA.half, ARRABIDA.ends)));
  return on;
}

/** The stretches of a road's path on the bridges that carry roads. */
export const overWater = (path: Path): [number, number][] =>
  [overArrabida(path), across(path, BRIDGE.at as LonLat, LOWER.aside, [-LOWER.along, LOWER.along])].filter((r) => r !== null);

/** How high the deck is that a Vehicle is on, being `m` metres along its path, or null if it is on the ground. Buses cross the Ponte Luís I on its lower deck, which is level with the quays. */
export function deckUnder({ network, path }: { network: Network; path?: Path }, p: LonLat, m?: number): number | null {
  if (!risen.bridge) return null;
  if (network === 'metro') return deckAt(p);
  const on = path && m !== undefined ? overArrabida(path) : null;
  return on && m! >= on[0] && m! <= on[1] ? ARRABIDA.high : null;
}

/** How high a Vehicle stands at a place, `m` metres along its path. */
export function standing(v: { network: Network; path?: Path }, p: LonLat, m?: number): number {
  const deck = deckUnder(v, p, m);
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

/** A route over the Ponte da Arrábida, in metres towards Gaia and to the left of the middle of the bridge. Empty if it does not cross there. */
export function onArrabida(pts: LonLat[]): [number, number][] {
  const path = new Path(pts);
  const on = overArrabida(path);
  const [cos, sin] = [Math.cos(ARRABIDA.turned * RAD), Math.sin(ARRABIDA.turned * RAD)];
  return (on ? path.slice(...on) : []).map((p) => {
    const [x, y] = metres(p, ARRABIDA.at);
    return [x * cos + y * sin, y * cos - x * sin];
  });
}

/** The outline of the Ponte da Arrábida on the ground, with some room around it. */
export function arrabidaRing(): LonLat[] {
  const [cos, sin] = [Math.cos(ARRABIDA.turned * RAD), Math.sin(ARRABIDA.turned * RAD)];
  const [from, to, side] = [ARRABIDA.ends[0] - 6, ARRABIDA.ends[1] + 6, ARRABIDA.half + 5];
  return [[from, -side], [to, -side], [to, side], [from, side], [from, -side]].map(([x, y]) => [ARRABIDA.at[0] + (x * cos - y * sin) / EAST, ARRABIDA.at[1] + (x * sin + y * cos) / NORTH]);
}

/** The stretch of a line that runs over the upper deck, in metres along it. */
export const overDeck = (path: Path): [number, number] | null => across(path, BRIDGE.at as LonLat, 6, BRIDGE.ends);

/** The stretch of a path over a bridge, in metres along it, if it comes within `reach` metres of the middle of that. */
function across(path: Path, middle: LonLat, reach: number, [from, to]: number[]): [number, number] | null {
  if (!path.near(middle, reach)) return null;
  const { m } = path.project(middle);
  const south = path.at(m + 40)[1] < path.at(m - 40)[1];
  const [a, b] = south ? [m + from, m + to] : [m - to, m - from];
  return [Math.max(0, a), Math.min(path.length, b)];
}

/** Pixels along a side of a tile of heights. */
export const DEM = 256;
/** What its colours stand for, in metres. In small steps, so that no spikes appear if a browser changes them a little. Up to 74 m. */
export const HEIGHTS = { encoding: 'custom', redFactor: 0.29, greenFactor: 0.29 / 256, blueFactor: 0, baseShift: 0 } as const;
/** The colours of a tile of heights. */
export function heights(z: number, x: number, y: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(DEM * DEM * 4);
  const all = 2 ** z;
  for (let j = 0; j < DEM; j++) {
    const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (j + 0.5) / DEM)) / all))) * 180) / Math.PI;
    for (let i = 0; i < DEM; i++) {
      const up = Math.round(hillAt([((x + (i + 0.5) / DEM) / all) * 360 - 180, lat]) / HEIGHTS.greenFactor);
      out.set([up >> 8, up & 255, 0, 255], (j * DEM + i) * 4);
    }
  }
  return out;
}
