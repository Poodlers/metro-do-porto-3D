import { distance, type Path } from '../shared/geo.ts';
import type { Day, LonLat, Network, Trip } from '../shared/types.ts';

/** When a trip's Vehicle appears at its first stop and leaves the map from its last, in seconds after midnight. */
export interface Stay {
  from: number;
  until: number;
  /** The trip it made before this one, when it stood waiting in between. */
  after?: Trip;
}

/** Seconds a Vehicle is shown at its first stop before leaving and at its last after arriving, whatever else goes on there. */
export const LINGER = 45;
/** Seconds before leaving that a Vehicle pulls up at its first stop, if there is room. */
const READY = 180;
/** Shortest and longest turn round, in seconds. A Vehicle idle for longer goes to the depot. */
const [TURN, IDLE] = [60, 40 * 60];
/** Seconds a stop is taken before an arrival, before one calling there on its way leaves, and after any departure. */
const [PULLING_IN, CALLING, PULLING_OUT] = [40, 60, 30];
/** Metres between the places of two Vehicles that would touch, on the same track. */
const TOUCHING = 40;
/** They run by the timetable alone, from fixed ends. Buses are Live, and which train makes which trip is anyone's guess. */
const TURNING: Network[] = ['metro', 'metrobus', 'tram'];

interface Call {
  trip: Trip;
  time: number;
  kind: 'in' | 'out' | 'through';
  /** The other half of the turn round. */
  pair?: Call;
}

/** Works out how long Vehicles wait at the ends of their lines, never two in the same place. */
export function stays(day: Day, paths: Path[]): Map<Trip, Stay> {
  const out = new Map<Trip, Stay>();
  /** Calls by the places where trips begin and end; one place for all those on the same track. */
  const berths: { at: LonLat; path: Path; calls: Call[] }[] = [];
  const berth = (path: Path, at: LonLat) => {
    let b = berths.find((x) => distance(x.at, at) < TOUCHING && (x.path.near(at, 2) || path.near(x.at, 2)));
    if (!b) berths.push((b = { at, path, calls: [] }));
    return b;
  };
  const ends = day.patterns.map((p) => {
    if (!TURNING.includes(p.network)) return null;
    const path = paths[p.shape];
    const last = p.stops.length - 1;
    const line = p.line === 'Bx' ? 'B' : p.line;
    const place = (i: number) => ({ berth: berth(path, path.at(p.at[i])), station: `${p.network} ${line} ${day.stops[p.stops[i]].name}` });
    return { first: place(0), last: place(last) };
  });
  const stations = new Map<string, Call[]>();
  const trips: Trip[][] = [];
  for (const trip of day.trips) {
    const e = ends[trip.pattern];
    if (!e) continue;
    (trips[trip.pattern] ??= []).push(trip);
    const [dep, arr] = [trip.dep[0], trip.arr[trip.arr.length - 1]];
    out.set(trip, { from: dep - LINGER, until: arr + LINGER });
    for (const [end, call] of [[e.first, { trip, time: dep, kind: 'out' }], [e.last, { trip, time: arr, kind: 'in' }]] as const) {
      end.berth.calls.push(call);
      stations.set(end.station, [...(stations.get(end.station) ?? []), call]);
    }
  }

  // Those that end their trip on another line's way must not stand in it either.
  day.patterns.forEach((p, i) => {
    if (!TURNING.includes(p.network)) return;
    const path = paths[p.shape];
    for (const b of berths)
      for (let k = 1; k < p.stops.length - 1; k++) {
        if (distance(path.at(p.at[k]), b.at) > TOUCHING || !path.near(b.at, 2)) continue;
        for (const trip of trips[i] ?? []) b.calls.push({ trip, time: trip.dep[k], kind: 'through' });
        break;
      }
  });

  // The last one in is the first out again, as it stands in the way of the others.
  for (const calls of stations.values()) {
    const waiting: Call[] = [];
    for (const c of calls.sort((a, b) => a.time - b.time)) {
      if (c.kind === 'in') {
        waiting.push(c);
        continue;
      }
      const i = waiting.map((w) => c.time - w.time >= TURN).lastIndexOf(true);
      if (i < 0 || c.time - waiting[i].time > IDLE) continue;
      [c.pair] = waiting.splice(i, 1);
      c.pair.pair = c;
    }
  }

  const linger = (c: Call) => (c.pair ? Math.min(LINGER, Math.abs(c.time - c.pair.time) / 2) : LINGER);
  const neighbours = new Map<Call, { before?: Call; next?: Call }>();
  for (const { calls } of berths) {
    // Of two in the same minute, the one that waits there lets the other go first.
    calls.sort((a, b) => a.time - b.time || +(a.kind === 'out') - +(b.kind === 'out'));
    calls.forEach((c, i) => neighbours.set(c, { before: calls[i - 1], next: calls[i + 1] }));
  }
  /** When the one before is gone, or has at least had its time. */
  const free = (before?: Call) => (!before ? -Infinity : before.time + (before.kind === 'in' ? linger(before) : PULLING_OUT));
  const pulls = new Map<Call, number>();
  /** When a place must be clear for the next one, if that is not one setting off from there. */
  const taken = (next?: Call) => (!next ? Infinity : next.time - (next.kind === 'through' ? CALLING : PULLING_IN));
  for (const [c, { before }] of neighbours) {
    if (c.kind !== 'out') continue;
    const latest = c.time - linger(c);
    const { pair } = c;
    let from = c.time - READY;
    // Already there, with nobody in between.
    if (pair && before === pair) from = pair.time + linger(pair);
    // Moved over early, to make way at the other platform.
    else if (pair && before?.kind !== 'in') from = Math.min(from, taken(neighbours.get(pair)!.next));
    if (pair) from = Math.max(from, pair.time + linger(pair));
    pulls.set(c, Math.min(latest, Math.max(from, free(before))));
  }
  for (const [c, { next }] of neighbours) {
    if (c.kind === 'through') continue;
    const stay = out.get(c.trip)!;
    if (c.kind === 'out') {
      stay.from = pulls.get(c)!;
      if (c.pair) stay.after = c.pair.trip;
      continue;
    }
    const least = c.time + linger(c);
    const room = next?.kind === 'out' ? pulls.get(next)! : taken(next);
    stay.until = c.pair ? Math.max(least, Math.min(pulls.get(c.pair)!, room)) : least;
  }
  return out;
}
