import { Path } from '../shared/geo.ts';
import type { LonLat, Network } from '../shared/types.ts';
import BRIDGE from './bridge.json';
import ARRABIDA from './arrabida.json';
import HEIGHT_OF_CLERIGOS from './hill-clerigos.json';
import HILL from './hill.json';
import HEIGHTS_OF_ARRABIDA from './hill-arrabida.json';
import HEIGHT_OF_BATALHA from './hill-batalha.json';
import HEIGHTS_UP_THE_RIVER from './hill-east.json';
import HEIGHT_OF_TRINDADE from './hill-trindade.json';
import UP_THE_RIVER from './spans.json';

/** The map is flat, but for the hills at both ends of the bridges over the Douro. This is how high things stand, in metres. */

/** How far have the hills and the bridges risen, from 0 to 1? And are their models there? Until then everything stays flat, as neither looks right without the other. */
export const risen: { hill: number; bridge: number; ready: boolean; /** While a hall of Trindade is shown, how high its model stands, and with it all that is inside. */ hall: number | null } = { hill: 0, bridge: 0, ready: false, hall: null };

const RAD = Math.PI / 180;
const NORTH = 111_200;
const EAST = 111_320 * Math.cos(BRIDGE.at[1] * RAD);
type Hill = typeof HILL;
const HILLS: Hill[] = [HILL, HEIGHTS_OF_ARRABIDA, HEIGHTS_UP_THE_RIVER, HEIGHT_OF_BATALHA, HEIGHT_OF_CLERIGOS, HEIGHT_OF_TRINDADE];

/** A bridge whose deck is high over the river, other than the Ponte Luís I. */
interface Span {
  at: number[];
  /** Degrees counter-clockwise from east to the way towards Gaia. */
  turned: number;
  /** How high its deck is at both ends, and how much higher in the middle. */
  high: number;
  crest?: number;
  /** Metres from `at` towards Gaia. */
  ends: number[];
  /** Half as wide as it is. */
  half: number;
  /** Does it carry trains, and not a road? */
  rail?: boolean;
  /** How far to the left the middle of its deck is, for some places along it, if it bends. */
  middle?: number[][];
}
export const SPANS: Record<string, Span> = { arrabida: ARRABIDA, ...UP_THE_RIVER };
/** Those with trains or traffic on them. None runs over the Ponte Maria Pia any more. */
const BUSY = Object.entries(SPANS).filter(([name]) => name !== 'maria-pia').map(([, s]) => s);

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

/** How high the hills are at a place. 0 beside them. Where two meet, the higher one counts. */
export const hillAt = (p: LonLat): number => Math.max(...HILLS.map((hill) => heightOn(hill, p)));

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

type Crossing = { span: Span; on: [number, number] };
const crossings = new WeakMap<Path, Crossing[]>();

/** The high bridges that a path crosses, and its stretches over them in metres along it. Roads pass under the decks too, even those that then lead up to them, so a place alone does not tell. */
function crossed(path: Path): Crossing[] {
  let all = crossings.get(path);
  if (!all) crossings.set(path, (all = BUSY.flatMap((span) => {
    const on = across(path, span.at as LonLat, span.half, span.ends);
    return on ? [{ span, on }] : [];
  })));
  return all;
}

/** The stretch of a path over one of the high bridges. */
export const overSpan = (path: Path, name: string): [number, number] | null => crossed(path).find((c) => c.span === SPANS[name])?.on ?? null;

/** The stretches of a road's path on the bridges that carry roads. */
export const overWater = (path: Path): [number, number][] =>
  [...crossed(path).filter((c) => !c.span.rail).map((c) => c.on), across(path, BRIDGE.at as LonLat, LOWER.aside, [-LOWER.along, LOWER.along])].filter((r) => r !== null);

/** The stretches of a railway that do not lie on the ground: on bridges, and in tunnels that `dig` made. */
export const overOnRails = (path: Path): [number, number][] => [...dug(path), overDeck(path), ...crossed(path).filter((c) => c.span.rail).map((c) => c.on)].filter((r) => r !== null);

/** How high a deck is, from 0 at one of its ends to 1 at the other. */
const rise = ({ high, crest = 0 }: Span, f: number) => high + crest * (1 - (2 * f - 1) ** 2);
/** How high the deck of a bridge is so many metres from its middle towards Gaia. */
export const levelOf = (name: string, along: number): number => rise(SPANS[name], (along - SPANS[name].ends[0]) / (SPANS[name].ends[1] - SPANS[name].ends[0]));

/** How high the deck is that a Vehicle is on, being `m` metres along its path, or null if it is on the ground. Buses cross the Ponte Luís I on its lower deck, which is level with the quays. */
export function deckUnder({ network, path }: { network: Network; path?: Path }, p: LonLat, m?: number): number | null {
  if (!risen.bridge) return null;
  if (network === 'metro') return deckAt(p);
  if (!path || m === undefined) return null;
  const c = crossed(path).find(({ span, on }) => !!span.rail === (network === 'cp') && m >= on[0] && m <= on[1]);
  return c ? rise(c.span, (m - c.on[0]) / (c.on[1] - c.on[0])) : null;
}

const bores = new WeakMap<Path, [number, number][]>();
/** Makes a railway run straight through its tunnels, whatever hill is over them. The metro only does so below Trindade: its tunnels are long, and go under hills that start and end elsewhere. */
export function dig(path: Path, tunnels: [number, number][], network: Network = 'cp'): Path {
  if (network === 'cp' || network === 'metro') bores.set(path, network === 'cp' ? tunnels : tunnels.flatMap((t) => belowTrindade(path, t)));
  return path;
}

const [WEST, SOUTH, EASTERN, NORTHERN] = boxes[HILLS.indexOf(HEIGHT_OF_TRINDADE)];
/** The stretch of a tunnel under that hill, if any. */
function belowTrindade(path: Path, [from, to]: [number, number]): [number, number][] {
  const under = (m: number) => (([x, y]) => x > WEST && x < EASTERN && y > SOUTH && y < NORTHERN)(path.at(m));
  const places = Array.from({ length: Math.ceil((to - from) / 10) + 1 }, (_, i) => Math.min(to, from + i * 10)).filter(under);
  return places.length > 1 ? [[places[0], places[places.length - 1]]] : [];
}
/** The stretches of a path in tunnels that `dig` made, in metres along it. */
export const dug = (path: Path): [number, number][] => bores.get(path) ?? [];

/** How high the rails are in a tunnel under a hill, at its full height: even between the two ends. Null outside. */
export function boreAt(path: Path, m: number): number | null {
  const bore = dug(path).find(([a, b]) => m >= a && m <= b);
  if (!bore) return null;
  const [a, b] = bore;
  const [from, to] = bore.map((m) => hillAt(path.at(m)));
  return b > a ? from + ((to - from) * (m - a)) / (b - a) : from;
}

/** How high a Vehicle stands at a place, `m` metres along its path. */
export function standing(v: { network: Network; path?: Path }, p: LonLat, m?: number): number {
  if (risen.hall !== null && (v.network === 'metro' || v.network === 'cp')) return risen.hall;
  const bore = risen.hill && v.path && m !== undefined ? boreAt(v.path, m) : null;
  if (bore !== null) return bore * risen.hill;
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

/** A route over a high bridge, in metres towards Gaia and to the left of the middle of the bridge. Empty if it does not cross there. */
export function onSpan(name: string, pts: LonLat[]): [number, number][] {
  const path = new Path(pts);
  const on = overSpan(path, name);
  const { at, turned, crest } = SPANS[name];
  const [cos, sin] = [Math.cos(turned * RAD), Math.sin(turned * RAD)];
  // Close together where the deck is curved, so as not to cut through it.
  const line = !on ? [] : crest ? Array.from({ length: Math.ceil((on[1] - on[0]) / 8) + 1 }, (_, i) => path.at(Math.min(on[1], on[0] + i * 8))) : path.slice(...on);
  return line.map((p) => {
    const [x, y] = metres(p, at);
    return [x * cos + y * sin, y * cos - x * sin];
  });
}

/** The outlines of the high bridges on the ground, with some room around them. */
export const spanRings = (): LonLat[][] => Object.values(SPANS).map(({ at, turned, ends, half, middle }) => {
  const [cos, sin] = [Math.cos(turned * RAD), Math.sin(turned * RAD)];
  const line = middle ?? ends.map((x) => [x, 0]);
  const edge = (side: number) => line.map(([x, y], i) => [x + (i ? (i === line.length - 1 ? 6 : 0) : -6), y + side * (half + 5)]);
  const right = edge(-1);
  return [...right, ...edge(1).reverse(), right[0]].map(([x, y]) => [at[0] + (x * cos - y * sin) / EAST, at[1] + (x * sin + y * cos) / NORTH]);
});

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
