import type { RideLeg } from '../planner/journey.ts';
import { Path } from './geo.ts';
import type { Day, LonLat, Pattern } from './types.ts';

/**
 * The inside of Trindade, the one station where changing lines means changing floors: line D stops two floors down, the
 * others upstairs, and between them lies a hall with the validators. After OpenStreetMap's floor plan of it, and photos.
 * Places are in metres east and north of its middle, and up from line D's platforms.
 */
export type Place = [east: number, north: number, up: number];
export type PlatformId = 'D1' | 'D2' | '1' | '2' | '3';

const MIDDLE: LonLat = [-8.6093, 41.1522];
const [EAST, NORTH] = [83_730, 111_195];
export const lonLat = ([x, y]: readonly number[]): LonLat => [MIDDLE[0] + x / EAST, MIDDLE[1] + y / NORTH];
export const metres = (p: LonLat): [number, number] => [(p[0] - MIDDLE[0]) * EAST, (p[1] - MIDDLE[1]) * NORTH];

/** Metres from one floor to the next. */
export const FLOOR = 5.4;
const TOP = FLOOR * 2;

/** One of the things side by side in a flight: steps, or an escalator that goes up or down. Metres left of its middle, on the way up. */
export interface Lane {
  kind: 'steps' | 'up' | 'down';
  left: number;
  wide: number;
}
/** A flight of stairs, `half` of it on either side of its middle. */
export interface Flight {
  foot: Place;
  top: Place;
  half: number;
  lanes: Lane[];
}
const steps = (wide: number, left = 0): Lane => ({ kind: 'steps', left, wide });
const escalator = (kind: 'up' | 'down', left: number): Lane => ({ kind, left, wide: 1 });
/**
 * Between line D and the hall: `D1north`, `D1south`, `D2north` and `D2south`. Between the hall and the street: `main`, by the entrance from
 * the square, for line D and the way out; `south` and `north`, at either end of the hole between platforms 2 and 3; and
 * `one`, the escalators that are the only way to and from platform 1.
 */
export const FLIGHTS = {
  D1north: { foot: [-24.1, 36.3, 0], top: [-24.1, 22.5, FLOOR], half: 2, lanes: [steps(3.7)] },
  D1south: { foot: [-24.1, -0.4, 0], top: [-24.1, 9, FLOOR], half: 2, lanes: [steps(2.5, 0.65), escalator('up', -1.35)] },
  D2north: { foot: [-42, 36.6, 0], top: [-42, 22.5, FLOOR], half: 2, lanes: [steps(3.7)] },
  D2south: { foot: [-42, 3.2, 0], top: [-42, 17.3, FLOOR], half: 2, lanes: [steps(3.7)] },
  main: { foot: [-17.5, 9, FLOOR], top: [-14.4, -2.1, TOP], half: 2.95, lanes: [steps(2.4, 1.65), escalator('down', -0.4), escalator('up', -2.1)] },
  south: { foot: [-1.7, 19.6, FLOOR], top: [-0.5, 10.1, TOP], half: 1.5, lanes: [steps(2.7)] },
  north: { foot: [-1.5, 24.5, FLOOR], top: [-2.9, 34, TOP], half: 1.5, lanes: [steps(2.7)] },
  one: { foot: [13.5, 19.1, FLOOR], top: [14.9, 9.5, TOP], half: 1.7, lanes: [escalator('down', 0.8), escalator('up', -0.8)] },
} satisfies Record<string, Flight>;
type FlightId = keyof typeof FLIGHTS;

/** The place on a flight, `f` of the way up and `left` of its middle. */
export function onFlight({ foot, top }: Flight, f: number, left = 0): Place {
  const [dx, dy] = [top[0] - foot[0], top[1] - foot[1]];
  const long = Math.hypot(dx, dy);
  return [foot[0] + dx * f - (dy / long) * left, foot[1] + dy * f + (dx / long) * left, foot[2] + (top[2] - foot[2]) * f];
}
/** Up or down a flight, by its escalator if one goes that way, with a step on either side of it. */
function climb(id: FlightId, up: boolean): Place[] {
  const f: Flight = FLIGHTS[id];
  const { left } = f.lanes.find((l) => l.kind === (up ? 'up' : 'down')) ?? f.lanes.find((l) => l.kind === 'steps')!;
  const beyond = 1.2 / Math.hypot(f.top[0] - f.foot[0], f.top[1] - f.foot[1]);
  const flat = (at: number, [, , z]: Place): Place => { const [x, y] = onFlight(f, at, left); return [x, y, z]; };
  const way = [flat(-beyond, f.foot), onFlight(f, 0, left), onFlight(f, 1, left), flat(1 + beyond, f.top)];
  return up ? way : way.reverse();
}

type Flat = [east: number, north: number];
type Block = [Flat, Flat, Flat, Flat];
const rect = (x0: number, y0: number, x1: number, y1: number): Block => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const hole = (f: Flight): Block => ([[0, f.half], [1, f.half], [1, -f.half], [0, -f.half]] as const).map(([p, left]) => onFlight(f, p, left).slice(0, 2)) as Block;

/** The hall: its bridge over line D, the room with the stairs by the entrance, the gap between those to platforms 2 and 3, and the end with the shops. */
export const HALL = { west: -44, east: 23, south: 17.3, north: 22.5, back: 9, gap: [19.6, 24.5], room: [-22.1, -14.66], shops: 0.8, end: 28.5 } as const;
/** The shop for luggage, and the café. */
export const KIOSK = { x: [4, 17], y: [26, 28.5] } as const;
export const CAFE = { x: [3, 10.5], y: [14.6, 19.1] } as const;
/** The shop for tickets, over the foot of the stairs by the entrance. */
export const TICKETS = { x: [-21.5, -10.9], y: [9.6, 21] } as const;
/** Where one comes in from the square with the buses. */
export const ENTRANCE: Flat = [-14.7, -13.2];
/** What one must go round, on either floor. */
const BLOCKS: Record<number, Block[]> = {
  [FLOOR]: [
    rect(-80, -60, -26.1, HALL.south), rect(-80, HALL.north, -20, 90), rect(-20.5, HALL.gap[1], HALL.shops, 90), rect(-26.5, -60, -14.66, HALL.back),
    rect(-14.66, -60, CAFE.x[0], HALL.gap[0]), rect(CAFE.x[0] - 0.5, -60, 80, CAFE.y[1]), rect(KIOSK.x[0], KIOSK.y[0], KIOSK.x[1], 90),
  ],
  [TOP]: [hole(FLIGHTS.main), hole(FLIGHTS.south), hole(FLIGHTS.north), rect(TICKETS.x[0], TICKETS.y[0], TICKETS.x[1], 90), [[-6.1, 2.2], [-3, 2.2], [-12.8, 71], [-15.9, 71]]],
};
/** Metres he keeps from a corner. */
const ROOM_ROUND = 0.6;

/** Does the straight way between two places lead through a block? Along its side is not through it. */
function through(a: Flat, b: Flat, block: Block): boolean {
  let [from, to] = [0, 1];
  for (let i = 0; i < 4; i++) {
    const [p, q] = [block[i], block[(i + 1) % 4]];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    // Metres inside this side, which has the block on its left.
    const inside = ([x, y]: Flat) => ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / long - 0.05;
    const [s, e] = [inside(a), inside(b)];
    if (s <= 0 && e <= 0) return false;
    if (s < 0) from = Math.max(from, s / (s - e));
    else if (e < 0) to = Math.min(to, s / (s - e));
  }
  return from < to;
}
const turned = (block: Block): Block => {
  const area = block.reduce((sum, [x, y], i) => sum + x * block[(i + 1) % 4][1] - block[(i + 1) % 4][0] * y, 0);
  return area > 0 ? block : [...block].reverse() as Block;
};
/** The corners of the blocks on a floor at which he may turn. */
const CORNERS = Object.fromEntries([FLOOR, TOP].map((z) => {
  const blocks = (BLOCKS[z] = BLOCKS[z].map(turned));
  const corners = blocks.flatMap((block) => block.map(([x, y], i): Flat => {
    const away = ([px, py]: Flat): Flat => { const long = Math.hypot(x - px, y - py); return [(x - px) / long, (y - py) / long]; };
    const [p, q] = [away(block[(i + 3) % 4]), away(block[(i + 1) % 4])];
    return [x + (p[0] + q[0]) * ROOM_ROUND, y + (p[1] + q[1]) * ROOM_ROUND];
  }));
  return [z, corners.filter((c) => !blocks.some((b) => through(c, [c[0] + 0.01, c[1]], b)))];
}));

/** What lies between two places on one floor: the corners to turn at, on the shortest way round everything. */
function round(a: Place, b: Place): Place[] {
  const blocks = BLOCKS[a[2]] ?? [];
  const spots: Flat[] = [[a[0], a[1]], ...(CORNERS[a[2]] ?? []), [b[0], b[1]]];
  const last = spots.length - 1;
  const far = spots.map((_, i) => (i ? Infinity : 0));
  const before = spots.map(() => 0);
  const left = new Set(spots.keys());
  while (left.size) {
    const i = [...left].reduce((x, y) => (far[y] < far[x] ? y : x));
    left.delete(i);
    if (i === last || far[i] === Infinity) break;
    for (const k of left) {
      const d = far[i] + Math.hypot(spots[k][0] - spots[i][0], spots[k][1] - spots[i][1]);
      if (d < far[k] && !blocks.some((block) => through(spots[i], spots[k], block))) [far[k], before[k]] = [d, i];
    }
  }
  const way: Place[] = [];
  if (far[last] < Infinity) for (let i = before[last]; i; i = before[i]) way.unshift([...spots[i], a[2]]);
  return way;
}

/** Can one see all of someone in the hall from another place there, past its corners? True anywhere else. */
export function inSight(him: Place, from: Place): boolean {
  if (him[2] !== FLOOR || from[2] !== FLOOR) return true;
  const [dx, dy] = [him[0] - from[0], him[1] - from[1]];
  const half = 0.5 / (Math.hypot(dx, dy) || 1);
  return ![-half, 0, half].some((s) => BLOCKS[FLOOR].some((block) => through([from[0], from[1]], [him[0] - dy * s, him[1] + dx * s], block)));
}

/** From line D's platforms to the feet of their stairs, which are round a corner. */
const ROUND_D: Partial<Record<FlightId, Place[]>> = { D1north: [[-27.7, 37.5, 0]], D1south: [[-27.7, -1.6, 0]], D2north: [[-38.4, 37.8, 0]], D2south: [[-38.4, 2, 0]] };
/** The flights from each platform to the hall: for line D and the way out, and for platforms upstairs. */
const DOWN: Record<PlatformId, { deep: FlightId[]; near: FlightId[] }> = {
  D1: { deep: ['D1north', 'D1south'], near: ['D1north', 'D1south'] },
  D2: { deep: ['D2north', 'D2south'], near: ['D2north', 'D2south'] },
  1: { deep: ['one'], near: ['one'] },
  2: { deep: ['main'], near: ['south', 'north'] },
  3: { deep: ['main'], near: ['south', 'north'] },
};

/** All the places on the way, with the corners between those on one floor. */
function joined(pts: Place[]): Place[] {
  return pts.flatMap((p, i) => (i && pts[i - 1][2] === p[2] ? [...round(pts[i - 1], p), p] : [p]));
}
/** From a place upstairs or beside line D down or up to the hall. */
const toHall = (id: FlightId): Place[] => [...(ROUND_D[id] ?? []), ...climb(id, !!ROUND_D[id])];
const fromHall = (id: FlightId): Place[] => [...climb(id, !ROUND_D[id]), ...[...(ROUND_D[id] ?? [])].reverse()];

/** Posts with a reader for his card: beside the ways through the hall, and in a row behind the entrance. */
export const VALIDATORS: { at: Place; facing: number }[] = [
  { at: [-21.6, 10.7, FLOOR], facing: 180 }, { at: [-28.6, 17.6, FLOOR], facing: 0 }, { at: [-25.4, 21.9, FLOOR], facing: 180 }, { at: [0.7, 20.2, FLOOR], facing: 0 }, { at: [0.3, 23.9, FLOOR], facing: 180 }, { at: [11.2, 19.8, FLOOR], facing: 0 }, { at: [-4.3, 20.2, FLOOR], facing: 0 },
  ...[-9.2, -6.4, -3.6, -0.8, 2].map((x) => ({ at: [x, -5.2 + (x + 9.2) * 0.12, TOP] as Place, facing: 180 })),
];
/** How near he must pass one to use it. */
const REACH = 1.6;

/** Which platform one end of a ride is at, if that is in Trindade. */
export function platformAt(leg: RideLeg, end: 'on' | 'off'): PlatformId | null {
  const { pattern, stops, shape } = leg;
  return stops[leg[end]]?.name === 'Trindade' ? platformOf(pattern, shape.pts, pattern.at[leg[end]]) : null;
}
function platformOf(pattern: Pattern, pts: LonLat[], m: number): PlatformId | null {
  if (pattern.network !== 'metro' || pts.length < 2) return null;
  const path = new Path(pts);
  const [, before] = metres(path.at(Math.max(0, m - 8)));
  const [, after] = metres(path.at(Math.min(path.length, m + 8)));
  const north = after > before;
  if (pattern.line === 'D') return north ? 'D1' : 'D2';
  const [x, y] = metres(path.at(m));
  // All three tracks lean to the west alike.
  return x + 0.15 * (y - 9) < 2 ? '3' : north ? '1' : '2';
}

/** When metros leave from each platform on a day, and where to, soonest first. */
export function leavingFrom({ patterns, trips, stops, shapes }: Pick<Day, 'patterns' | 'trips' | 'stops' | 'shapes'>): Record<PlatformId, { at: number; to: string }[]> {
  const out: Record<PlatformId, { at: number; to: string }[]> = { D1: [], D2: [], 1: [], 2: [], 3: [] };
  const calls = patterns.map((p) => {
    const k = p.network === 'metro' ? p.stops.findIndex((s) => stops[s]?.name === 'Trindade') : -1;
    const from = k >= 0 && k < p.stops.length - 1 ? platformOf(p, shapes[p.shape].pts, p.at[k]) : null;
    return from && { k, from };
  });
  for (const t of trips) {
    const call = calls[t.pattern];
    if (call) out[call.from].push({ at: t.dep[call.k], to: t.headsign });
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.at - b.at);
  return out;
}

export const floorOf = (p: PlatformId) => (p.startsWith('D') ? 0 : TOP);
/** Whether one waits to the east of a platform's track. */
export const eastOf = (p: PlatformId) => p !== 'D2' && p !== '2';
/** Where on a platform it is best to get on or off, to be near the stairs. */
export const doorBy = (p: PlatformId): LonLat => lonLat({ D1: [-27.7, 0], D2: [-38.4, 24], 1: [12.6, 7], 2: [4, 7.5], 3: [-1.8, 7.5] }[p]);

/** A walk through the station. */
export class Way {
  private cum = [0];
  /** Metres along at which he holds his card to a validator. */
  readonly scan: number | null = null;
  /** Metres along at which he starts and ends coming up to the upper floor, if he does. */
  readonly climb: [foot: number, top: number] | null = null;

  /** `validates` if he must do so before his next ride. */
  constructor(readonly pts: Place[], validates = false) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const from = this.cum[i - 1];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      this.cum.push(from + long);
      if (validates && this.scan === null && a[2] === FLOOR && b[2] === FLOOR && long > 0.6) {
        const [ux, uy] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
        const passed = VALIDATORS.flatMap(({ at: [x, y, z] }) => {
          const [along, aside] = [(x - a[0]) * ux + (y - a[1]) * uy, Math.abs((x - a[0]) * uy - (y - a[1]) * ux)];
          return z === FLOOR && along > 0.5 && along < long && aside < REACH ? [from + along] : [];
        });
        if (passed.length) this.scan = Math.min(...passed) - 0.45;
      }
      if (a[2] === FLOOR && b[2] === TOP) this.climb = [from, this.cum[i]];
    }
  }

  get length(): number {
    return this.cum[this.cum.length - 1];
  }

  private part(m: number): number {
    let i = 0;
    while (i < this.pts.length - 2 && this.cum[i + 1] <= m) i++;
    return i;
  }

  /** Is this on the upper floor, or on the stairs to it? */
  upstairs(m: number): boolean {
    const i = this.part(m);
    return Math.max(this.pts[i][2], this.pts[i + 1][2]) > FLOOR;
  }

  /** Before its start and after its end it goes straight on. */
  at(m: number): Place {
    const i = this.part(m);
    const f = (m - this.cum[i]) / Math.max(0.01, this.cum[i + 1] - this.cum[i]);
    const [a, b] = [this.pts[i], this.pts[i + 1]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  }
}

/** Metres behind him, up to `usual`, from where the camera sees him past the corners he turns. It comes nearer and falls back bit by bit. */
export function trailing(way: Way, m: number, usual: number): number {
  let back = usual;
  for (let k = Math.ceil((m - 4) * 4); k <= (m + 4) * 4; k++) {
    const at = k / 4;
    if (at < 0 || at > way.length) continue;
    let free = usual;
    while (free > 1.4 && !inSight(way.at(at), way.at(at - free))) free -= 0.1;
    back = Math.min(back, free + Math.abs(at - m) * 0.8);
  }
  return back;
}

const shortest = (ways: Way[]) => ways.reduce((x, y) => (y.length < x.length ? y : x));

/** The way from a place on one platform to a place on another. */
export function wayAcross(from: PlatformId, start: LonLat, to: PlatformId, end: LonLat): Way {
  const a: Place = [...metres(start), floorOf(from)];
  const b: Place = [...metres(end), floorOf(to)];
  // Platforms 2 and 3 are the two sides of one.
  if (from === to || (floorOf(from) && floorOf(to) && from !== '1' && to !== '1')) return new Way(joined([a, b]));
  const deep = !floorOf(from) || !floorOf(to) ? 'deep' : 'near';
  return shortest(DOWN[from][deep].flatMap((down) => DOWN[to][deep].map((up) => new Way(joined([a, ...toHall(down), ...fromHall(up), b]), true))));
}

/** The way out to the square with the buses. Only platforms 2 and 3 are on the same floor as the entrance without stairs in between. */
export function wayOut(from: PlatformId, start: LonLat): Way {
  const a: Place = [...metres(start), floorOf(from)];
  const out: Place = [...ENTRANCE, TOP];
  if (from === '2' || from === '3') return new Way(joined([a, out]));
  return shortest(DOWN[from].deep.map((id) => new Way(joined([a, ...toHall(id), ...climb('main', true), out]))));
}

/** Metres along a walk at which it leads through the entrance from the square, or null if it goes another way. */
export function byEntrance(pts: LonLat[]): number | null {
  if (pts.length < 2) return null;
  const p = new Path(pts).project(lonLat(ENTRANCE));
  return p.off < 5 ? p.m : null;
}

/** Seconds he holds his card to a validator. */
const SCAN = 0.9;
/** Seconds a walk through the station takes. */
export const lasting = (w: Way) => Math.min(13, Math.max(1.5, w.length / 8.5 + 0.6)) + (w.scan === null ? 0 : SCAN);

/** How far he has come `seconds` into it, and whether he is validating. */
export function progressOn(w: Way, seconds: number): { m: number; scanning: boolean } {
  const all = lasting(w);
  const eased = (p: number) => {
    const q = Math.min(1, Math.max(0, p));
    const ramp = 0.12;
    const top = 1 / (1 - ramp);
    return q < ramp ? (top * q * q) / (2 * ramp) : q > 1 - ramp ? 1 - (top * (1 - q) ** 2) / (2 * ramp) : top * (q - ramp / 2);
  };
  if (w.scan === null) return { m: w.length * eased(seconds / all), scanning: false };
  const first = (all - SCAN) * (w.scan / w.length);
  if (seconds < first) return { m: w.scan * eased(seconds / first), scanning: false };
  if (seconds < first + SCAN) return { m: w.scan, scanning: true };
  return { m: w.scan + (w.length - w.scan) * eased((seconds - first - SCAN) / (all - SCAN - first)), scanning: false };
}
