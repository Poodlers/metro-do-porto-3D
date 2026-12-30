import { distance, Path } from '../shared/geo.ts';
import { standsOf } from '../shared/stands.ts';
import type { Day, LonLat, Network, Pattern, Stop, Trip } from '../shared/types.ts';
import { tripName, type Journey, type Leg, type RideLeg, type Spot } from './journey.ts';
import type { Snap, Walk, Walks } from './walking.ts';

export interface Question {
  from: LonLat;
  to: LonLat;
  /** Seconds after midnight: when to leave, or by when to arrive. */
  at: number;
  arriveBy?: boolean;
  /** The stops that were picked themselves as Origin and Destination, by id: the Journey starts and ends right there. */
  fromStop?: string;
  toStop?: string;
  without?: Network[];
  /** Seconds late, by `tripName`. */
  late?: Record<string, number>;
}

const DAY = 86400;
/** Metres per second on foot. */
const PACE = 1.3;
/** Seconds kept in hand to catch something. */
const MARGIN = 60;
/** Longest wait at the first stop: leave later instead. */
const FIRST_WAIT = 180;
/** Walks to and from stops go no further than this, unless there is nothing nearer. */
const REACHES = [300, 600, 1000, 2000];
const FURTHER = [4000];
/** Longest walk from one stop to another. */
const CHANGE = 800;
const RIDES = 5;
const MOST = 5;
/** Seconds of walking all the way worth offering when it is not the quickest, and needing nothing beside it when it is. */
const ON_FOOT = 30 * 60;
/** How many times to look for ways on other lines, and seconds they may take longer. */
const WIDER = 2;
const NEARLY = 15 * 60;
/** Stops of one name this near to each other, in metres, are one to whoever picks it. */
const SAME_STOP = 400;
/** Getting off this near to where one got on before, in metres, is going round in a circle. */
const BACK_AGAIN = 200;
/** Seconds that a further transfer has to save. */
const PER_TRANSFER = 180;

interface Line {
  day: number;
  shift: number;
  pattern: Pattern;
  stops: number[];
  /** The stops inside the Coverage Area. */
  first: number;
  last: number;
  trips: Trip[];
}

interface Node {
  stop: Stop;
  at: LonLat;
  lines: [line: number, k: number][];
  snap?: Snap | null;
  /** Stops within CHANGE, and metres to them. */
  near?: [number, number][];
}

/** How a stop was reached on some ride: with which Trip, got on at which of its stops. */
interface Ride {
  line: number;
  trip: Trip;
  on: number;
  off: number;
}

/** What the search knows after each number of rides. */
interface Round {
  /** When each stop is reached by riding, and how. */
  rode: Map<number, { time: number; ride: Ride }>;
  /** When each stop can be boarded at, and which stop was walked from: -1 for the Origin. */
  ready: Map<number, { time: number; from: number }>;
}

export class Planner {
  private nodes: Node[] = [];
  private lines: Line[] = [];
  private cells = new Map<string, number[]>();
  private days: Day[];

  constructor(day: Day, private walks: Walks, next?: Day) {
    this.days = next ? [day, next] : [day];
    const index = new Map<string, number>();
    const known = new Set(day.trips.map(tripName));
    this.days.forEach((d, n) => {
      const stands = standsOf(d, d.shapes.map((s) => new Path(s.pts)));
      for (const stop of Object.values(d.stops)) {
        if (index.has(stop.id)) continue;
        const at = stands.get(stop.id)?.at ?? stop.at;
        const i = this.nodes.push({ stop, at, lines: [] }) - 1;
        index.set(stop.id, i);
        const cell = cellOf(at).join();
        this.cells.set(cell, [...(this.cells.get(cell) ?? []), i]);
      }
      const trips: Trip[][] = d.patterns.map(() => []);
      // The next day's file starts with what is still running from this day.
      for (const t of d.trips) if (!n || !known.has(tripName({ id: t.id, dep: [t.dep[0] + DAY] }))) trips[t.pattern].push(t);
      d.patterns.forEach((pattern, p) => {
        const inside = pattern.at.map((m) => m >= pattern.visible[0] - 100 && m <= pattern.visible[1] + 100);
        const line: Line = {
          day: n, shift: n * DAY, pattern, stops: pattern.stops.map((s) => index.get(s)!), first: inside.indexOf(true), last: inside.lastIndexOf(true),
          trips: trips[p].sort((a, b) => a.dep[0] - b.dep[0]),
        };
        if (!line.trips.length || line.first < 0) return;
        const i = this.lines.push(line) - 1;
        for (let k = line.first; k < line.last; k++) this.nodes[line.stops[k]].lines.push([i, k]);
      });
    });
  }

  plan(q: Question): Journey[] {
    const search = new Search(this.nodes, this.lines, this.days, q, (at, most) => this.around(at, most), (i) => this.near(i), this.walks, this.picked(q.fromStop), this.picked(q.toStop));
    if (!q.arriveBy) return search.widen((s) => s.leaving(q.at));
    // The later one leaves, the later one arrives, so close in on the last moment that still works.
    const inTime = (t: number) => search.leaving(t).filter((j) => j.end <= q.at);
    let lo = q.at - 4 * 3600;
    let hi = q.at;
    if (!inTime(lo).length) return [];
    while (hi - lo > 60) {
      const mid = Math.round((lo + hi) / 2);
      if (search.soonest(mid) <= q.at) lo = mid;
      else hi = mid;
    }
    return search.widen((s) => [lo, lo - 8 * 60, lo - 20 * 60].flatMap((t) => s.leaving(t)).filter((j) => j.end <= q.at));
  }

  /** A stop that was picked, with the others of its name around it, such as the one across the street. */
  private picked(id?: string): Set<number> {
    const one = id === undefined ? undefined : this.nodes.find((n) => n.stop.id === id);
    if (!one) return new Set();
    return new Set(this.nodes.flatMap((n, i) => (n.stop.network === one.stop.network && n.stop.name === one.stop.name && distance(n.at, one.at) <= SAME_STOP ? [i] : [])));
  }

  private snap(i: number): Snap | null {
    const node = this.nodes[i];
    return (node.snap ??= node.snap === null ? null : this.walks.snap(node.at));
  }

  /** Every stop within a walk of some metres. */
  private around(at: LonLat | Snap, most: number, snap = Array.isArray(at) ? this.walks.snap(at) : at): [number, number][] {
    if (!snap) return [];
    const reach = this.walks.from(snap, most);
    const [cx, cy] = cellOf(snap.at);
    const out: [number, number][] = [];
    const n = Math.ceil(most / 800);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (const s of this.cells.get(`${cx + i},${cy + j}`) ?? []) {
          if (distance(this.nodes[s].at, snap.at) > most) continue;
          const to = this.snap(s);
          const metres = to ? reach.to(to) : Infinity;
          if (metres <= most) out.push([s, metres]);
        }
    return out;
  }

  private near(i: number): [number, number][] {
    const node = this.nodes[i];
    if (!node.near) {
      const snap = this.snap(i);
      node.near = snap ? this.around(snap, CHANGE).filter(([s]) => s !== i) : [];
    }
    return node.near;
  }
}

/** Cells of about 800 m and up. */
const cellOf = ([lon, lat]: LonLat) => [Math.floor(lon / 0.01), Math.floor(lat / 0.0075)];

/** One question being answered. */
class Search {
  private without: Set<Network>;
  private access: [number, number][] = [];
  private egress = new Map<number, number>();
  private onFoot: Walk | null;
  private late: Record<string, number>;
  private reaches: number[];
  /** Lines not to ride, by index. */
  private avoid = new Set<number>();

  constructor(
    private nodes: Node[], private lines: Line[], private days: Day[], private q: Question,
    around: (at: LonLat, most: number) => [number, number][],
    private near: (i: number) => [number, number][],
    private walks: Walks,
    private fromStops: Set<number>,
    private toStops: Set<number>,
  ) {
    this.without = new Set(q.without);
    this.late = q.late ?? {};
    const useful = (list: [number, number][]) => list.filter(([i]) => !this.without.has(nodes[i].stop.network));
    const wide = (at: LonLat, right: Set<number>) => {
      const { found, most } = reached(at);
      return { most, found: useful([...right].map((i): [number, number] => [i, 0])).concat(found.filter(([i]) => !right.has(i))) };
    };
    const reached = (at: LonLat) => {
      for (const most of [REACHES[REACHES.length - 1], ...FURTHER]) {
        const found = useful(around(at, most));
        if (found.length) return { found, most };
      }
      return { found: [], most: 0 };
    };
    const [a, b] = [wide(q.from, fromStops), wide(q.to, toStops)];
    this.access = a.found;
    this.egress = new Map(b.found);
    this.reaches = [...new Set([...REACHES, a.most, b.most])].sort((x, y) => x - y);
    this.onFoot = walks.between(q.from, q.to, Infinity);
  }

  /** How late a Trip is, on the day asked about. */
  private delay(l: Line, t: Trip): number {
    return l.day ? 0 : (this.late[tripName(t)] ?? 0);
  }

  /** Rides from the Origin at a time, walking no further than some metres at a go. Each round allows one ride more. */
  private rounds(leave: number, walk: number): Round[] {
    const best = new Map<number, number>();
    let end = Infinity;
    let ready: Round['ready'] = new Map();
    for (const [i, metres] of this.access) if (metres <= walk) ready.set(i, { time: leave + metres / PACE, from: -1 });
    const out: Round[] = [{ rode: new Map(), ready }];
    for (let n = 0; n < RIDES && ready.size; n++) {
      // The first stop of each line at which one could get on.
      const lines = new Map<number, number>();
      for (const i of ready.keys())
        for (const [l, k] of this.nodes[i].lines) if (k < (lines.get(l) ?? Infinity)) lines.set(l, k);
      const rode: Round['rode'] = new Map();
      for (const [l, from] of lines) {
        const line = this.lines[l];
        if (this.avoid.has(l) || this.without.has(line.pattern.network)) continue;
        let trip: Trip | null = null;
        let on = 0;
        let shift = 0;
        for (let k = from; k <= line.last; k++) {
          const i = line.stops[k];
          if (trip) {
            const time = trip.arr[k] + shift;
            if (time < (best.get(i) ?? Infinity) && time < end) {
              best.set(i, time);
              rode.set(i, { time, ride: { line: l, trip, on, off: k } });
              const left = this.egress.get(i);
              if (left !== undefined && left <= walk) end = Math.min(end, time + left / PACE);
            }
          }
          const here = ready.get(i);
          if (!here || k === line.last || (trip && here.time + MARGIN > trip.dep[k] + shift)) continue;
          const next = this.catches(line, k, here.time + MARGIN);
          if (next && (!trip || next.dep[k] + line.shift + this.delay(line, next) < trip.dep[k] + shift)) {
            trip = next;
            on = k;
            shift = line.shift + this.delay(line, next);
          }
        }
      }
      ready = new Map();
      for (const [i, { time }] of rode) {
        if (time < (ready.get(i)?.time ?? Infinity)) ready.set(i, { time, from: i });
        if (time >= end || n === RIDES - 1) continue;
        for (const [to, metres] of this.near(i)) {
          const then = time + metres / PACE;
          if (metres <= walk && then < end && then < (best.get(to) ?? Infinity) && then < (ready.get(to)?.time ?? Infinity)) ready.set(to, { time: then, from: i });
        }
      }
      out.push({ rode, ready });
    }
    return out;
  }

  /** The first Trip of a line to leave its stop `k` at or after a time. */
  private catches(line: Line, k: number, time: number): Trip | null {
    let best: Trip | null = null;
    let soonest = Infinity;
    for (const t of line.trips) {
      const leaves = t.dep[k] + line.shift + this.delay(line, t);
      if (leaves >= time && leaves < soonest) [best, soonest] = [t, leaves];
    }
    return best;
  }

  /** The soonest one can arrive. */
  soonest(leave: number): number {
    let end = this.onFoot ? leave + this.onFoot.metres / PACE : Infinity;
    const walk = this.reaches[this.reaches.length - 1];
    for (const { rode } of this.rounds(leave, walk)) for (const [i, { time }] of rode) end = Math.min(end, time + (this.egress.get(i) ?? Infinity) / PACE);
    return end;
  }

  /** Every Journey worth a look when leaving at a time. */
  leaving(leave: number): Journey[] {
    const out = new Map<string, Journey>();
    if (this.onFoot) {
      const { metres, pts } = this.onFoot;
      const end = leave + Math.round(metres / PACE);
      const start = this.q.arriveBy ? this.q.at - (end - leave) : leave;
      if (start >= leave) out.set('walk', { id: 'walk', start, end: start + end - leave, metres, transfers: 0, legs: [{ kind: 'walk', start, end: start + end - leave, from: ORIGIN(this.q), to: DESTINATION(this.q), metres, pts }] });
    }
    for (const walk of this.reaches) {
      const rounds = this.rounds(leave, walk);
      rounds.forEach(({ rode }, n) => {
        let last = -1;
        let end = Infinity;
        for (const [i, { time }] of rode) {
          const metres = this.egress.get(i) ?? Infinity;
          if (metres <= walk && time + metres / PACE < end) [last, end] = [i, time + metres / PACE];
        }
        if (last < 0) return;
        const rides: Ride[] = [];
        for (let i = last, r = n; r > 0; r--) {
          const { ride } = rounds[r].rode.get(i)!;
          rides.unshift(ride);
          i = rounds[r - 1].ready.get(this.lines[ride.line].stops[ride.on])!.from;
        }
        const way = this.shorten(this.tighten(rides));
        const j = this.circles(way) ? null : this.write(leave, way);
        if (j && !out.has(j.id)) out.set(j.id, j);
      });
    }
    return [...out.values()];
  }

  /** Takes later Trips where they still catch the rest, for fewer and shorter waits. */
  private tighten(rides: Ride[]): Ride[] {
    const out = [...rides];
    for (let r = out.length - 2; r >= 0; r--) {
      const [ride, next] = [out[r], out[r + 1]];
      const line = this.lines[ride.line];
      const then = this.lines[next.line];
      const by = next.trip.dep[next.on] + then.shift + this.delay(then, next.trip) - MARGIN - this.change(line.stops[ride.off], then.stops[next.on]) / PACE;
      for (const trip of line.trips) {
        const shift = line.shift + this.delay(line, trip);
        const now = out[r].trip;
        if (trip.arr[ride.off] + shift <= by && trip.dep[ride.on] + shift > now.dep[ride.on] + line.shift + this.delay(line, now)) out[r] = { ...ride, trip };
      }
    }
    return out;
  }

  /** Moves each change to where it saves the most riding, so that nobody rides past a stop only to come back through it. */
  private shorten(rides: Ride[]): Ride[] {
    const out = rides.map((r) => ({ ...r }));
    for (let r = 0; r < out.length - 1; r++) {
      const [a, b] = [out[r], out[r + 1]];
      const [from, to] = [this.lines[a.line], this.lines[b.line]];
      const [late, then] = [from.shift + this.delay(from, a.trip), to.shift + this.delay(to, b.trip)];
      const usual = this.change(from.stops[a.off], to.stops[b.on]);
      let [best, off, on] = [0, a.off, b.on];
      for (let i = a.on + 1; i <= a.off; i++)
        for (let k = b.on; k < b.off; k++) {
          const metres = this.change(from.stops[i], to.stops[k]);
          if (metres > usual + 100 || a.trip.arr[i] + late + metres / PACE + MARGIN > b.trip.dep[k] + then) continue;
          const saved = a.trip.arr[a.off] - a.trip.arr[i] + b.trip.dep[k] - b.trip.dep[b.on] - (2 * (metres - usual)) / PACE;
          if (saved > best) [best, off, on] = [saved, i, k];
        }
      [a.off, b.on] = [off, on];
    }
    return out;
  }

  /** Does it come back to where it already was? */
  private circles(rides: Ride[]): boolean {
    const place = ({ line }: Ride, k: number) => this.nodes[this.lines[line].stops[k]].at;
    return rides.some((a, i) => rides.slice(i + 1).some((b) => distance(place(a, a.on), place(b, b.off)) < BACK_AGAIN));
  }

  private change(a: number, b: number): number {
    return a === b ? 0 : (this.near(a).find(([i]) => i === b)?.[1] ?? Infinity);
  }

  private write(leave: number, rides: Ride[]): Journey | null {
    const spot = (i: number): Spot => ({ name: this.nodes[i].stop.name, at: this.nodes[i].at, stop: { id: this.nodes[i].stop.id, network: this.nodes[i].stop.network } });
    const legs: Leg[] = [];
    let here = ORIGIN(this.q);
    let time = leave;
    let [metres, transfers] = [0, rides.length - 1];
    const walkTo = (to: Spot, right = false): boolean => {
      if (right) return true;
      if (here.stop && here.stop.id === to.stop?.id) return true;
      const walk = this.walks.between(here.at, to.at, Infinity);
      if (!walk) return false;
      // A few steps across the platform.
      if (walk.metres < 15) return true;
      const end = time + Math.round(walk.metres / PACE);
      legs.push({ kind: 'walk', start: time, end, from: here, to, metres: walk.metres, pts: walk.pts });
      metres += walk.metres;
      time = end;
      return true;
    };
    for (const { line: l, trip, on, off } of rides) {
      const line = this.lines[l];
      const late = line.day ? undefined : this.late[tripName(trip)];
      const shift = line.shift + (late ?? 0);
      const board = spot(line.stops[on]);
      if (!walkTo(board, !legs.length && this.fromStops.has(line.stops[on]))) return null;
      const start = Math.round(trip.dep[on] + shift);
      if (!legs.some((x) => x.kind === 'ride')) {
        // Nobody sets out only to stand at the stop.
        const spare = Math.max(0, start - time - FIRST_WAIT);
        for (const x of legs) [x.start, x.end] = [x.start + spare, x.end + spare];
        time += spare;
      }
      if (start > time) legs.push({ kind: 'wait', start: time, end: start, at: board });
      const d = this.days[line.day];
      const ride: RideLeg = {
        kind: 'ride', start, end: Math.round(trip.arr[off] + shift), trip, pattern: line.pattern, shape: d.shapes[line.pattern.shape], on, off, shift,
        stops: line.pattern.stops.map((s, k) => ({ id: s, name: d.stops[s].name, at: this.nodes[line.stops[k]].at })), ...(late !== undefined && { late }),
      };
      legs.push(ride);
      time = ride.end;
      here = spot(line.stops[off]);
    }
    const last = rides[rides.length - 1];
    if (!walkTo(DESTINATION(this.q), this.toStops.has(this.lines[last.line].stops[last.off]))) return null;
    const id = rides.map((r) => `${this.lines[r.line].day}:${tripName(r.trip)}:${r.on}:${r.off}`).join('|');
    if (!legs.length) return null;
    return { id, legs, start: legs[0].start, end: time, metres: Math.round(metres), transfers };
  }

  /**
   * The best Journeys, and then others on other lines while those are nearly as good. A line that goes between the same
   * stops as one already offered is no different.
   */
  widen(find: (s: Search) => Journey[]): Journey[] {
    const out = this.best(find(this));
    if (!out.length) return out;
    const took = (j: Journey) => j.end - j.start;
    const time = (j: Journey) => this.time(j);
    if (this.onFootOnly(out[0])) return [out[0]];
    for (let tries = 0, last = out; tries < WIDER && out.length < MOST && last.length; tries++) {
      for (const j of last) for (const l of j.legs) if (l.kind === 'ride') this.shun(l);
      last = this.best(find(this)).filter((j) => j.legs.some((l) => l.kind === 'ride') && !out.some((o) => o.id === j.id));
      const [first, short] = [Math.min(...out.map(time)), Math.min(...out.map(took))];
      out.push(...last.filter((j) => time(j) - first <= NEARLY && took(j) <= Math.max(short * 1.6, short + 600)));
    }
    this.avoid.clear();
    const first = this.quickest(out);
    return [first, ...thrifty(out).filter((j) => j !== first).slice(0, MOST - 1).sort((a, b) => time(a) - time(b))];
  }

  /** What makes one Journey quicker than another: when it arrives, or how long before the time asked for it has to leave. */
  private time(j: Journey): number {
    return this.q.arriveBy ? this.q.at - j.start : j.end;
  }

  /** The quickest; of those that show the same minute, the easiest. Nothing on foot loses to something slower. */
  private quickest(all: Journey[]): Journey {
    const least = Math.min(...all.map((j) => this.time(j)));
    const foot = all.find((j) => j.id === 'walk');
    if (foot && this.time(foot) <= least) return foot;
    const same = all.filter((j) => Math.floor(this.time(j) / 60) === Math.floor(least / 60));
    return same.reduce((a, b) => (this.cost(b) < this.cost(a) ? b : a));
  }

  private cost(j: Journey): number {
    return this.time(j) + PER_TRANSFER * j.transfers + (j.metres / PACE) * 0.5;
  }

  /** Is walking the quickest, and short enough to need nothing beside it? */
  private onFootOnly(j: Journey): boolean {
    return j.id === 'walk' && j.end - j.start < ON_FOOT;
  }

  private shun(l: RideLeg): void {
    const [on, off] = [l.stops[l.on].id, l.stops[l.off].id];
    this.lines.forEach(({ pattern }, i) => {
      const k = pattern.stops.indexOf(on);
      if (k >= 0 && pattern.stops.indexOf(off, k + 1) > 0) this.avoid.add(i);
    });
  }

  /** The quickest, and the few others that are each better than the rest at something: time, transfers or walking. */
  best(all: Journey[]): Journey[] {
    if (!all.length) return [];
    const time = (j: Journey) => this.time(j);
    const beats = (a: Journey, b: Journey) =>
      a.transfers <= b.transfers && a.metres <= b.metres + 80 && time(a) <= time(b) + PER_TRANSFER * (b.transfers - a.transfers) + Math.max(0, b.metres - a.metres) * 0.2;
    const first = this.quickest(all);
    const out: Journey[] = [first];
    if (this.onFootOnly(first)) return out;
    const sorted = thrifty(all).filter((j) => j !== first && (j.id !== 'walk' || j.end - j.start < ON_FOOT)).sort((a, b) => this.cost(a) - this.cost(b));
    const quickest = time(first);
    for (const j of sorted) {
      // Far later than the quickest is no use, however easy.
      if (time(j) - quickest > Math.max(30 * 60, (j.end - j.start) * 0.6)) continue;
      if (!out.some((o) => beats(o, j))) out.push(j);
    }
    return out.slice(0, MOST);
  }
}

/** Leaves out Journeys that set off much earlier than another only to arrive a little sooner: that is time spent for nothing. */
const thrifty = (all: Journey[]) =>
  all.filter((j) => !all.some((o) => o.transfers <= j.transfers && o.end > j.end && o.end - j.end <= 600 && o.start - j.start >= 3 * (o.end - j.end)));

const ORIGIN = (q: Question): Spot => ({ name: '', at: q.from });
const DESTINATION = (q: Question): Spot => ({ name: '', at: q.to });
