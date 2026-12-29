import type { Network, Pattern, Trip } from './types.ts';

interface Handling {
  /** Metres per second squared. */
  accel: number;
  brake: number;
  /** Below this cruising speed a Vehicle arrives early and waits, instead of crawling. */
  slowest: number;
  /** Seconds at a stop when the timetable gives none. */
  dwell: number;
}

const HANDLING: Record<Network, Handling> = {
  stcp: { accel: 1.1, brake: 1.3, slowest: 5, dwell: 12 },
  unir: { accel: 1.1, brake: 1.3, slowest: 5, dwell: 12 },
  metrobus: { accel: 1.0, brake: 1.2, slowest: 7, dwell: 18 },
  tram: { accel: 0.6, brake: 0.8, slowest: 3.5, dwell: 15 },
  metro: { accel: 0.8, brake: 0.95, slowest: 7, dwell: 20 },
  cp: { accel: 0.5, brake: 0.6, slowest: 9, dwell: 30 },
};

export interface Motion {
  /** Metres along the shape. */
  m: number;
  /** Metres per second. */
  speed: number;
  /** The stop it is waiting at, or else the next one. */
  stop: number;
  waiting: boolean;
}

/** Progress along one leg: speed up, cruise, slow down, covering `d` metres in at most `time` seconds. */
function leg(d: number, time: number, t: number, h: Handling): { m: number; speed: number } {
  if (d <= 0 || t <= 0) return { m: 0, speed: 0 };
  let { accel, brake } = h;
  let k = (1 / accel + 1 / brake) / 2;
  // A timetable too tight for normal handling still has to be kept: push harder.
  const push = (4 * k * d) / (time * time);
  if (push > 1) {
    accel *= push;
    brake *= push;
    k /= push;
  }
  let v = (time - Math.sqrt(Math.max(0, time * time - 4 * k * d))) / (2 * k);
  v = Math.max(v, Math.min(h.slowest, Math.sqrt(d / k)));
  const up = v / accel;
  const down = v / brake;
  const total = d / v + k * v;
  if (t >= total) return { m: d, speed: 0 };
  if (t < up) return { m: (accel * t * t) / 2, speed: accel * t };
  if (t > total - down) {
    const left = total - t;
    return { m: d - (brake * left * left) / 2, speed: brake * left };
  }
  return { m: (v * up) / 2 + v * (t - up), speed: v };
}

/** Where a trip is at time `t`, keeping to its timetable. */
export function motionAt(trip: Trip, pattern: Pattern, t: number): Motion {
  const { arr, dep } = trip;
  const { at, network } = pattern;
  const last = at.length - 1;
  const h = HANDLING[network];
  if (t <= dep[0]) return { m: at[0], speed: 0, stop: 0, waiting: true };
  let lo = 0;
  let hi = last;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dep[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  if (lo >= last) return { m: at[last], speed: 0, stop: last, waiting: true };
  const next = lo + 1;
  const time = dep[next] - dep[lo];
  const given = dep[next] - arr[next];
  const dwell = next === last ? 0 : given > 0 ? given : Math.min(h.dwell, time * 0.35);
  const run = next === last ? arr[next] - dep[lo] : time - dwell;
  const d = at[next] - at[lo];
  const { m, speed } = leg(d, Math.max(run, 1), t - dep[lo], h);
  const waiting = m >= d;
  return { m: at[lo] + m, speed, stop: next, waiting };
}

/**
 * The trip time at which a trip is `m` metres along. While it waits at a stop there are many:
 * `leaving` picks the last, otherwise the first.
 */
export function timeAt(trip: Trip, pattern: Pattern, m: number, leaving = false): number {
  const last = pattern.at.length - 1;
  let lo = trip.dep[0];
  let hi = Math.max(trip.arr[last], trip.dep[last]);
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    const at = motionAt(trip, pattern, mid).m;
    if (at < m || (leaving && at <= m)) lo = mid;
    else hi = mid;
  }
  return leaving ? lo : hi;
}
