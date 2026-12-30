import type { RideLeg } from '../planner/journey.ts';
import { Path } from './geo.ts';
import type { LonLat } from './types.ts';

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

/** A flight of stairs with an escalator beside it. */
export interface Flight {
  foot: Place;
  top: Place;
}
/** How wide a flight is with its escalator, and how far left of its middle the stairs themselves are, on the way up. */
export const WIDE = 4;
export const LANE = 0.65;
export const FLIGHTS = {
  D1north: { foot: [-24.1, 36.3, 0], top: [-24.1, 22.5, FLOOR] },
  D1south: { foot: [-24.1, -0.4, 0], top: [-24.1, 17.3, FLOOR] },
  D2: { foot: [-42, 36.6, 0], top: [-42, 22.5, FLOOR] },
  1: { foot: [13.3, 17.3, FLOOR], top: [14.6, 8.5, TOP] },
  2: { foot: [-1.3, 17.3, FLOOR], top: [-0.4, 8.5, TOP] },
  3: { foot: [-14.6, 3, FLOOR], top: [-11.2, -8.9, TOP] },
} satisfies Record<string, Flight>;
/** The hall: from west to east, and its south and north walls. */
export const HALL = { west: -44, east: 23, south: 17.3, north: 22.5 };
const ALONG = (HALL.south + HALL.north) / 2;
/** Where validators stand in a row across the hall, and how far from its middle each is. */
export const VALIDATORS = { rows: [-21.4, 5], off: [-2, -0.85, 0.85, 2] };

/** The place of the stairs in the middle of the steps, `f` of the way up. */
export function onFlight({ foot, top }: Flight, f: number, left = LANE): Place {
  const [dx, dy] = [top[0] - foot[0], top[1] - foot[1]];
  const long = Math.hypot(dx, dy);
  return [foot[0] + dx * f - (dy / long) * left, foot[1] + dy * f + (dx / long) * left, foot[2] + (top[2] - foot[2]) * f];
}
const climb = (f: Flight): Place[] => [onFlight(f, 0), onFlight(f, 1)];

/** The ways from each platform to the middle of the hall. */
const WAYS: Record<PlatformId, Place[][]> = {
  D1: [
    [[-27.7, 37.9, 0], [-24.7, 37.9, 0], ...climb(FLIGHTS.D1north), [-24.7, ALONG, FLOOR]],
    [[-27.7, -2, 0], [-24.7, -2, 0], ...climb(FLIGHTS.D1south), [-24.7, ALONG, FLOOR]],
  ],
  D2: [[[-38.4, 38.2, 0], [-41.4, 38.2, 0], ...climb(FLIGHTS.D2), [-41.4, ALONG, FLOOR]]],
  1: [[[14.6, 6.4, TOP], ...climb(FLIGHTS[1]).reverse(), [13.9, ALONG, FLOOR]]],
  2: [[[1.4, 6.6, TOP], ...climb(FLIGHTS[2]).reverse(), [-0.7, ALONG, FLOOR]]],
  3: [[[-8.6, 6, TOP], [-7.8, -6, TOP], [-10.2, -10.4, TOP], ...climb(FLIGHTS[3]).reverse(), [-18, HALL.south, FLOOR], [-18, ALONG, FLOOR]]],
};
/** Round the end of platform 3's track, on the same floor. */
const ROUND: Place[] = [[0.5, 0, TOP], [-1.5, -1.2, TOP], [-5.5, -1.2, TOP], [-8.4, 2, TOP]];

/** Which platform one end of a ride is at, if that is in Trindade. */
export function platformAt(leg: RideLeg, end: 'on' | 'off'): PlatformId | null {
  const { pattern, stops, shape } = leg;
  const k = leg[end];
  if (pattern.network !== 'metro' || stops[k]?.name !== 'Trindade' || shape.pts.length < 2) return null;
  const path = new Path(shape.pts);
  const m = pattern.at[k];
  const [, before] = metres(path.at(Math.max(0, m - 8)));
  const [, after] = metres(path.at(Math.min(path.length, m + 8)));
  const north = after > before;
  if (pattern.line === 'D') return north ? 'D1' : 'D2';
  const [x, y] = metres(path.at(m));
  // All three tracks lean to the west alike.
  return x + 0.15 * (y - 9) < 2 ? '3' : north ? '1' : '2';
}

export const floorOf = (p: PlatformId) => (p.startsWith('D') ? 0 : TOP);
/** Whether one waits to the east of a platform's track. */
export const eastOf = (p: PlatformId) => p === 'D1' || p === '1';
/** Where on a platform it is best to get on or off, to be near the stairs. */
export const doorBy = (p: PlatformId): LonLat => lonLat({ D1: [-27.7, 0], D2: [-38.4, 24], 1: [12.4, 3], 2: [3, 6], 3: [-9, 20] }[p]);

/** A walk through the station. */
export class Way {
  private cum = [0];
  /** Metres along at which he holds his card to a validator. */
  readonly scan: number | null = null;
  /** Metres along at which he starts and ends coming up to the upper floor, if he does. */
  readonly climb: [foot: number, top: number] | null = null;

  constructor(readonly pts: Place[]) {
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      const from = this.cum[i - 1];
      this.cum.push(from + Math.hypot(b[0] - a[0], b[1] - a[1]));
      // He must validate again before the next ride.
      if (this.scan === null && a[2] === FLOOR && b[2] === FLOOR) {
        const rows = VALIDATORS.rows.filter((x) => (x - a[0]) * (x - b[0]) < 0).map((x) => from + Math.abs(x - a[0]));
        if (rows.length) this.scan = Math.min(...rows) - 0.45;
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

/** The way from a place on one platform to a place on another. */
export function wayAcross(from: PlatformId, start: LonLat, to: PlatformId, end: LonLat): Way {
  const a: Place = [...metres(start), floorOf(from)];
  const b: Place = [...metres(end), floorOf(to)];
  if (from === to) return new Way([a, b]);
  if (from === '2' && to === '3') return new Way([a, ...ROUND, b]);
  if (from === '3' && to === '2') return new Way([a, ...[...ROUND].reverse(), b]);
  const ways = WAYS[from].flatMap((up) => WAYS[to].map((down) => new Way([a, ...up, ...[...down].reverse(), b])));
  return ways.reduce((x, y) => (y.length < x.length ? y : x));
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
