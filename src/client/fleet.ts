import { busType } from '../shared/buses.ts';
import { tripName } from '../planner/journey.ts';
import { bearing, distance, inTunnel, Path } from '../shared/geo.ts';
import { LiveBus, locate } from '../shared/live.ts';
import { motionAt, timeAt, type Motion } from '../shared/motion.ts';
import { dig, standing } from './ground.ts';
import { LINGER, stays, type Stay } from './termini.ts';
import { isBus, type BusReport, type Day, type Live, type LonLat, type Model, type Network, type Pattern, type TrainReport, type Trip } from '../shared/types.ts';

export interface Vehicle {
  key: string;
  network: Network;
  pattern: Pattern;
  /** What it looks like. */
  model: Model;
  path: Path;
  trip: Trip;
  /** Its own place in the timetable, seconds after midnight; subtract from a stop's time for how long it will take. */
  clock: number;
  /** The moment it was placed for, seconds after midnight. */
  now: number;
  motion: Motion;
  live: boolean;
  /** Seconds since its last report, when Live. */
  age?: number;
  /** Seconds late, when known; negative is early. */
  late?: number;
  /** Fleet number, when Live. */
  fleetNumber?: string;
  /** The name of the trip it reports, when a Live bus. */
  reported?: string;
  /** A Live bus running a trip the timetable does not know, so that `trip` is only the most similar one. */
  guessed?: boolean;
  /** Its key on the trip before, when it turned round and waited for this one. */
  before?: string;
  at: LonLat;
}

/** Something due at a stop. */
export interface Arrival {
  line: string;
  color: string;
  headsign: string;
  /** Seconds from now. */
  in: number;
  live: boolean;
  /** The trip: from the timetable, or by the name STCP gives it. */
  trip: Trip | string;
}

type BusNetwork = 'stcp' | 'unir';

interface LiveEntry {
  network: BusNetwork;
  bus: LiveBus;
  /** Is this the very trip it is running, so that its lateness means something? */
  exact: boolean;
  report: BusReport;
  time: number;
}

/** Seconds after which a silent bus is dropped. */
const SILENT = 300;
/** Fastest a change in a train's delay is worked in, in seconds per second. */
const DELAY_RATE = 0.5;
/** Seconds early or late beyond which the timetable, not the bus, must be wrong. */
const ABSURD = 45 * 60;
const DAY = 86400;

/**
 * A trip's name without the part that may differ between the live feed and the timetable: the calendar in STCP's
 * "205_0_2|355|D6|T16|N7", and the edition in UNIR's "[FR6KW][1H6XC]4300:8027:0:2:2430".
 */
export const tripKey = (id: string) => {
  if (id.startsWith('[')) return id.replace(/^\[\w+\]/, '');
  const p = id.split('|');
  return p.length >= 5 ? [p[0], p[p.length - 2], p[p.length - 1]].join('|') : id;
};

/**
 * STCP's "205_0_2|355|D6|T16|N7" is the seventh trip of duty 16 on line 205. One bus works a duty from start to end,
 * though it may be swapped at a break.
 */
function duty(id: string): { name: string; turn: number } | null {
  const m = /^([^_|]+)_.*\|(T\w+)\|N(\d+)$/.exec(id);
  return m && { name: `${m[1]}|${m[2]}`, turn: +m[3] };
}
/** How many trips ahead a bus is trusted to be the one that comes. */
const TURNS_AHEAD = 2;

/** The Vehicle that will make an arrival, if it is about. `before` means it still has an earlier trip to finish. */
export function carrier({ trip }: Pick<Arrival, 'trip'>, vehicles: Vehicle[]): { vehicle: Vehicle; before: boolean } | null {
  const name = typeof trip === 'string' ? trip : trip.id;
  const own = vehicles.find((v) => (typeof trip === 'string' ? v.reported !== undefined && v.network === 'stcp' && tripKey(v.reported) === tripKey(name) : v.trip === trip && !v.guessed));
  if (own) return { vehicle: own, before: false };
  const due = duty(name);
  if (!due) return null;
  let best: { vehicle: Vehicle; turn: number } | null = null;
  for (const vehicle of vehicles) {
    const now = vehicle.network === 'stcp' && vehicle.reported ? duty(vehicle.reported) : null;
    if (now?.name === due.name && now.turn < due.turn && due.turn - now.turn <= TURNS_AHEAD && now.turn > (best?.turn ?? -1)) best = { vehicle, turn: now.turn };
  }
  return best && { vehicle: best.vehicle, before: true };
}

/** What will make a Trip: the very Vehicle, if it is about, or else what usually does. */
export function predict(trip: Pick<Trip, 'id' | 'dep'>, pattern: Pattern, vehicles: Vehicle[]): { model: Model; fleetNumber?: string; vehicle?: Vehicle } {
  const own = vehicles.find((v) => v.pattern.network === pattern.network && v.trip.id === trip.id && v.trip.dep[0] === trip.dep[0] && !v.guessed);
  const vehicle = own ?? (pattern.network === 'stcp' ? carrier({ trip: trip.id }, vehicles)?.vehicle : undefined);
  return vehicle ? { model: vehicle.model, vehicle, ...(vehicle.fleetNumber && { fleetNumber: vehicle.fleetNumber }) } : { model: pattern.model };
}

/** The trip starting closest to a time, if any does within six hours. */
const nearest = (trips: Trip[] | undefined, time: number): Trip | undefined => {
  const away = (t: Trip) => Math.abs(t.dep[0] - time);
  return trips?.filter((t) => away(t) < DAY / 4).sort((a, b) => away(a) - away(b))[0];
};

/** The company running a UNIR line: "[1H6XC]" of "[1H6XC]ln:8027:0". */
const company = (line: string) => /^\[\w+\]/.exec(line)?.[0] ?? '';

/** What a line is called on a badge. */
export const badgeText = (p: Pattern) => (isBus(p.network) ? p.name : p.line);

const keyOf = (p: Pattern, t: Trip) => `${p.network}:${t.id}:${(t.dep[0] + DAY) % DAY}`;

/** Every Vehicle on the map at a given moment, from the timetable and whatever is Live. */
export class Fleet {
  readonly paths: Path[];
  private buses = new Map<string, LiveEntry>();
  private delays = new Map<string, { shown: number; wanted: number; time: number }>();
  private byLine = new Map<string, number[]>();
  private byPattern: Trip[][];
  private byKey = new Map<string, Trip[]>();
  private byRoute = new Map<string, Trip[]>();
  /** STCP's trips by duty, and by their turn in it. */
  private byDuty = new Map<string, Trip[]>();
  /** CP trips by name; around midnight yesterday's and today's share one. */
  private trains = new Map<string, Trip[]>();
  private stays: Map<Trip, Stay>;
  private active: Trip[] = [];
  private scanned = NaN;
  private stcpLive = false;
  /** UNIR companies heard from; the buses of any other keep to the timetable. */
  private unirLive = new Set<string>();
  private last = NaN;

  constructor(readonly day: Day) {
    this.paths = day.shapes.map((s) => new Path(s.pts));
    for (const p of day.patterns) dig(this.paths[p.shape], day.shapes[p.shape].tunnels, p.network);
    this.stays = stays(day, this.paths);
    this.byPattern = day.patterns.map(() => []);
    day.patterns.forEach((p, i) => {
      const key = `${p.network}:${p.line}`;
      this.byLine.set(key, [...(this.byLine.get(key) ?? []), i]);
    });
    for (const t of day.trips) {
      this.byPattern[t.pattern].push(t);
      const { network } = day.patterns[t.pattern];
      if (network === 'cp') this.trains.set(t.id, [...(this.trains.get(t.id) ?? []), t]);
      if (!isBus(network)) continue;
      const due = network === 'stcp' && duty(t.id);
      if (due) this.byDuty.set(`${due.name}|${due.turn}`, [...(this.byDuty.get(`${due.name}|${due.turn}`) ?? []), t]);
      for (const [index, key] of [[this.byKey, tripKey(t.id)], [this.byRoute, t.id.split('|')[0]]] as const) {
        const list = index.get(key);
        if (list) list.push(t);
        else index.set(key, [t]);
      }
    }
  }

  /** Takes in live reports. `now` is seconds after midnight of the day shown; `epoch` the same moment in milliseconds. */
  report(live: Live | null, now: number, epoch: number): void {
    this.stcpLive = !!live?.stcp.ok;
    this.unirLive = new Set(live?.unir.ok ? live.unir.reports.map((r) => company(r.line)) : []);
    this.takeBuses('stcp', live, now, epoch);
    this.takeBuses('unir', live, now, epoch);
    this.takeTrains(live, now);
    this.scanned = NaN;
  }

  private takeBuses(network: BusNetwork, live: Live | null, now: number, epoch: number): void {
    const feed = live?.[network];
    if (!feed?.ok) for (const [key, b] of this.buses) if (b.network === network) this.buses.delete(key);
    for (const r of feed?.reports ?? []) {
      const key = `${network}:${r.id}`;
      const time = now - (epoch - r.time) / 1000;
      const known = this.buses.get(key);
      if (known && known.report.time === r.time) continue;
      const same = known && known.report.trip === r.trip && known.report.line === r.line && known.report.direction === r.direction && known.report.start === r.start;
      if (same && known.bus.report(r, time, now)) {
        known.report = r;
        known.time = time;
        continue;
      }
      const found = this.match(network, r, time);
      if (found?.bus.report(r, time, now)) this.buses.set(key, { ...found, network, report: r, time });
      else this.buses.delete(key);
    }
  }

  private takeTrains(live: Live | null, now: number): void {
    const heard = new Set<string>();
    if (live?.cp.ok)
      for (const r of live.cp.reports) {
        heard.add(r.trip);
        const d = this.delays.get(r.trip);
        const wanted = this.lateNow(r, now);
        if (!d || Math.abs(d.shown - wanted) > 240) this.delays.set(r.trip, { shown: wanted, wanted, time: r.time });
        else Object.assign(d, { wanted, time: r.time });
      }
    for (const trip of this.delays.keys()) if (!heard.has(trip)) this.delays.delete(trip);
  }

  /** How late a train is at the stop it is heading for, or at its last once it is there. */
  private lateNow(r: TrainReport, now: number): number {
    const trip = r.stops && nearest(this.trains.get(r.trip), now);
    let late = r.delay;
    if (!trip) return late;
    for (const [k, stop] of this.day.patterns[trip.pattern].stops.entries()) {
      const there = r.stops![stop.replace(/^cp:/, '')];
      if (there === undefined) continue;
      late = there;
      if (trip.dep[k] + there >= now) break;
    }
    return late;
  }

  /** Finds the timetabled trip a bus is running, or the most similar one. */
  private match(network: BusNetwork, r: BusReport, time: number): { bus: LiveBus; exact: boolean } | null {
    // The same trip name may belong to another time of day on another kind of day, so a start time decides if there is one.
    const exact = r.start === undefined ? nearest(this.byKey.get(tripKey(r.trip)), time) : this.starting(r, time);
    if (exact) {
      const path = this.paths[this.day.patterns[exact.pattern].shape];
      if (locate(path, r) !== null) return { bus: new LiveBus(exact, this.day.patterns[exact.pattern], path), exact: true };
    }
    const own = this.byLine.get(`${network}:${r.line}`);
    // A line the STCP timetable does not know may be a metroBus.
    const patterns = own ?? (network === 'stcp' ? this.byLine.get('metrobus:metroBus') : undefined) ?? [];
    const prefix = r.trip.split('|')[0];
    let best: { trip: Trip; pattern: Pattern; path: Path } | null = null;
    let least = Infinity;
    for (const i of patterns) {
      const pattern = this.day.patterns[i];
      const path = this.paths[pattern.shape];
      const m = locate(path, r);
      if (m === null) continue;
      if (!own && Math.abs(path.project(r.at).off) > 25) continue;
      const share = m / path.length;
      for (const trip of this.byPattern[i]) {
        const id = trip.id.split('|')[0];
        // UNIR names a trip by calendar, line, variant, direction and start time.
        const wrong = !own ? 0 : network === 'unir' ? (id.split(':')[3] === r.trip.split(':')[3] ? 0 : 1e6) : id === prefix ? 0 : id.startsWith(`${r.line}_${r.direction}_`) ? 1e5 : 1e6;
        const end = trip.arr[trip.arr.length - 1];
        const cost = wrong + Math.abs(trip.dep[0] + (end - trip.dep[0]) * share - time);
        if (cost < least) [best, least] = [{ trip, pattern, path }, cost];
      }
    }
    return best && { bus: new LiveBus(best.trip, best.pattern, best.path), exact: false };
  }

  /** The trip on the reported route that starts at the reported time. After midnight that may be yesterday's 24:10. */
  private starting(r: BusReport, time: number): Trip | undefined {
    if (r.start === undefined) return undefined;
    const same = (t: Trip) => Math.abs(((((t.dep[0] - r.start!) % DAY) + DAY + 60) % DAY) - 60) < 60;
    return nearest(this.byRoute.get(r.trip.split('|')[0])?.filter(same), time);
  }

  private stay(t: Trip): Stay {
    return this.stays.get(t) ?? { from: t.dep[0] - LINGER, until: t.arr[t.arr.length - 1] + LINGER };
  }

  /** Moves everything to `now` and returns every Vehicle inside the Coverage Area. */
  update(now: number, epoch: number): Vehicle[] {
    const dt = now - this.last;
    this.last = now;
    const out: Vehicle[] = [];
    let metrobusLive = false;
    for (const [key, t] of this.buses) {
      const age = now - t.time;
      if (age > SILENT) {
        this.buses.delete(key);
        continue;
      }
      const { bus } = t;
      bus.advance(now);
      const motion = bus.motion();
      if (bus.pattern.network === 'metrobus') metrobusLive = true;
      const late = t.exact ? bus.lateness(now) : undefined;
      out.push(this.vehicle(`live:${key}`, bus.trip, bus.pattern, bus.path, motion, bus.time, { live: true, age, reported: t.report.trip, guessed: !t.exact, fleetNumber: t.report.id.replace(/^\[\w+\]/, ''), ...(late !== undefined && Math.abs(late) < ABSURD && { late }) }));
    }
    for (const d of this.delays.values()) {
      const step = dt > 0 && dt < 30 ? DELAY_RATE * dt : Infinity;
      d.shown += Math.max(-step, Math.min(step, d.wanted - d.shown));
    }
    // Which trips are running changes slowly; look every few seconds.
    if (!(Math.abs(now - this.scanned) < 5)) {
      this.scanned = now;
      this.active = this.day.trips.filter((t) => {
        const late = this.delays.get(t.id)?.shown ?? 0;
        const { from, until } = this.stay(t);
        return from + late - 6 <= now && until + late + 6 >= now;
      });
    }
    for (const trip of this.active) {
      const pattern = this.day.patterns[trip.pattern];
      if (pattern.network === 'stcp' && this.stcpLive) continue;
      if (pattern.network === 'unir' && this.unirLive.has(company(pattern.line))) continue;
      if (pattern.network === 'metrobus' && metrobusLive) continue;
      const delay = this.delays.get(trip.id);
      const clock = now - (delay?.shown ?? 0);
      const { from, until, after } = this.stay(trip);
      if (clock < from || clock >= until) continue;
      const motion = motionAt(trip, pattern, clock);
      if (motion.m < pattern.visible[0] || motion.m > pattern.visible[1]) continue;
      const path = this.paths[pattern.shape];
      out.push(
        this.vehicle(keyOf(pattern, trip), trip, pattern, path, motion, clock, {
          live: !!delay,
          ...(after && { before: keyOf(this.day.patterns[after.pattern], after) }),
          ...(delay && { age: (epoch - delay.time) / 1000, late: delay.shown }),
        }),
      );
    }
    return out;
  }

  private vehicle(key: string, trip: Trip, pattern: Pattern, path: Path, motion: Motion, clock: number, rest: Pick<Vehicle, 'live' | 'before' | 'age' | 'late' | 'fleetNumber' | 'reported' | 'guessed'>): Vehicle {
    const type = pattern.network === 'stcp' && rest.fleetNumber ? busType(rest.fleetNumber) : null;
    return { key, network: pattern.network, pattern, model: type?.model ?? pattern.model, path, trip, clock, now: this.last, motion, at: path.at(motion.m), ...rest };
  }

  /** Seconds late of each Trip whose Vehicle is heard from, by `tripName`: the one it is on, and those it makes next. */
  lateness(now: number): Record<string, number> {
    const out: Record<string, number> = {};
    const after: Record<string, number> = {};
    for (const { bus, exact } of this.buses.values()) {
      const late = exact ? bus.lateness(now) : undefined;
      if (late === undefined || Math.abs(late) >= ABSURD) continue;
      out[tripName(bus.trip)] = Math.round(late);
      const own = bus.pattern.network === 'stcp' && duty(bus.trip.id);
      if (!own) continue;
      let free = bus.trip.arr[bus.trip.arr.length - 1] + late;
      for (let ahead = 1; ahead <= TURNS_AHEAD; ahead++) {
        const next = this.byDuty.get(`${own.name}|${own.turn + ahead}`)?.filter((t) => t.dep[0] >= bus.trip.arr[bus.trip.arr.length - 1] - 60).sort((a, b) => a.dep[0] - b.dep[0])[0];
        if (!next) break;
        // Its break makes up for what it can.
        const then = Math.max(0, free - next.dep[0]);
        after[tripName(next)] = Math.round(then);
        free = next.arr[next.arr.length - 1] + then;
      }
    }
    for (const [id, { shown }] of this.delays) {
      const trip = nearest(this.trains.get(id), now);
      if (trip) out[tripName(trip)] = Math.round(shown);
    }
    return { ...after, ...out };
  }

  /** Is a place along this shape underground? */
  underground(pattern: Pattern, m: number): boolean {
    return inTunnel(this.day.shapes[pattern.shape].tunnels, m);
  }

  /** The next departures from a stop, from the timetable and known delays. */
  departures(stop: string, now: number, count: number): Arrival[] {
    const out: Arrival[] = [];
    this.eachDeparture(new Set([stop]), now, (_, a) => out.push(a));
    return out.sort((a, b) => a.in - b.in).slice(0, count);
  }

  /** The very next departure from each of many stops, looked up in one go. Stops without one are left out. */
  nextDepartures(stops: string[], now: number): Map<string, Arrival> {
    const next = new Map<string, Arrival>();
    this.eachDeparture(new Set(stops), now, (stop, a) => {
      if (a.in < (next.get(stop)?.in ?? Infinity)) next.set(stop, a);
    });
    return next;
  }

  /** The lines that call at each of these stops. */
  linesAt(stops: string[]): Map<string, Pick<Arrival, 'line' | 'color'>[]> {
    const wanted = new Set(stops);
    const found = new Map<string, Map<string, string>>();
    for (const p of this.day.patterns) {
      for (const s of p.stops) {
        if (!wanted.has(s)) continue;
        if (!found.has(s)) found.set(s, new Map());
        found.get(s)!.set(badgeText(p), p.color);
      }
    }
    const order = (a: { line: string }, b: { line: string }) => a.line.localeCompare(b.line, 'en', { numeric: true });
    return new Map([...found].map(([s, lines]) => [s, [...lines].map(([line, color]) => ({ line, color })).sort(order)]));
  }

  private eachDeparture(stops: Set<string>, now: number, found: (stop: string, a: Arrival) => void): void {
    /** Where Live buses are in their own trips. */
    const clocks = new Map([...this.buses.values()].filter((b) => b.exact).map(({ bus }) => [bus.trip, bus.time]));
    this.day.patterns.forEach((p, i) => {
      p.stops.forEach((s, k) => {
        if (!stops.has(s) || k === p.stops.length - 1) return;
        if (p.at[k] < p.visible[0] - 100 || p.at[k] > p.visible[1] + 100) return;
        for (const t of this.byPattern[i]) {
          const delay = this.delays.get(t.id);
          const clock = clocks.get(t) ?? now - (delay?.shown ?? 0);
          const wait = t.dep[k] - clock;
          if (wait >= 0 && wait < 3 * 3600) found(s, { line: badgeText(p), color: p.color, headsign: t.headsign, in: wait, live: !!delay || clocks.has(t), trip: t });
        }
      });
    });
  }
}

/** Where a Vehicle is between two stops, for the panels. */
export interface Progress {
  from: string;
  to: string;
  /** 0 to 1. */
  share: number;
  /** Metres to the next stop. */
  left: number;
  /** Seconds to the next stop. */
  wait: number;
  atStop: boolean;
  /** Stops still to come, soonest first, starting with the one it is at. */
  ahead: { id: string; name: string; in: number }[];
}

export function progress(v: Vehicle, day: Day): Progress {
  const { pattern: p, motion, trip } = v;
  const name = (i: number) => day.stops[p.stops[i]].name;
  const last = p.stops.length - 1;
  const atStop = motion.waiting;
  const next = atStop ? Math.min(motion.stop + 1, last) : motion.stop;
  const from = Math.max(0, next - 1);
  const span = p.at[next] - p.at[from];
  const left = Math.max(0, p.at[next] - motion.m);
  const first = atStop ? motion.stop : next;
  // When it will pull in, which is a little before the time it is due to leave.
  const until = (i: number) => Math.max(0, timeAt(trip, p, p.at[i]) - v.clock);
  const ahead: Progress['ahead'] = [];
  for (let i = first; i <= last; i++) {
    if (p.at[i] > p.visible[1] + 100) break;
    ahead.push({ id: p.stops[i], name: name(i), in: atStop && i === motion.stop ? 0 : until(i) });
  }
  const ended = atStop && motion.stop === last;
  return {
    from: name(from),
    to: name(next),
    share: ended ? 1 : span > 0 ? Math.min(1, Math.max(0, (motion.m - p.at[from]) / span)) : 0,
    left,
    wait: until(next),
    atStop,
    ahead,
  };
}

const backs = new WeakMap<Path, number[]>();

/** Where trains go back the way they came, in metres along a path, with its start and end. Those between São Bento and Aveiro do in Campanhã. */
function turnsBack(path: Path): number[] {
  let all = backs.get(path);
  if (!all) {
    const { cum, length } = path;
    all = [0, ...cum.slice(1, -1).filter((m) => {
      if (m < 15 || m > length - 15) return false;
      const here = path.at(m);
      return Math.abs(((bearing(here, path.at(m + 15)) - bearing(path.at(m - 15), here) + 540) % 360) - 180) > 150;
    }), length];
    backs.set(path, all);
  }
  return all;
}

/** A place on a path, extended straight past `start` and `end`. */
function onwards(path: Path, m: number, start: number, end: number): LonLat {
  if (m >= start && m <= end) return path.at(m);
  const [a, b, over] = m < start ? [path.at(start + 8), path.at(start), start - m] : [path.at(end - 8), path.at(end), m - end];
  return [b[0] + ((b[0] - a[0]) * over) / 8, b[1] + ((b[1] - a[1]) * over) / 8];
}

/** Metres before and behind an axle of a bus over which it takes a corner, and how much each place counts. */
const BEND: [number, number][] = [[-6, 1 / 9], [-3, 2 / 9], [0, 3 / 9], [3, 2 / 9], [6, 1 / 9]];

/**
 * Points a vehicle's front and back axles stand on, extended straight past the ends of the path. For one on rails `middle` is where its
 * middle is: where the path turns back it does not bend double, but stands on beyond, and what was its rear goes first from there.
 * Any other is a bus. Streets and roundabouts are mapped with few corners, which it rounds off.
 */
export function standOn(path: Path, m: number, middle?: number): LonLat {
  if (middle === undefined) {
    const at: LonLat = [0, 0];
    for (const [ahead, much] of BEND) {
      const p = onwards(path, m + ahead, 0, path.length);
      at[0] += p[0] * much;
      at[1] += p[1] * much;
    }
    return at;
  }
  const turns = turnsBack(path);
  const k = Math.min(turns.length - 2, Math.max(0, turns.filter((t) => t <= middle).length - 1));
  return onwards(path, m, turns[k], turns[k + 1]);
}

/**
 * Where the axles of a section stand and how high: `m` is the middle of the section along the path, `reach` how far the axles are from there,
 * and `aside` how far to the right of the path they are. Beside a climbing road the kerb may be much lower than its middle.
 */
export function axles(v: Vehicle, m: number, reach: number, aside: number): { front: LonLat; back: LonLat; highs: [front: number, back: number] } {
  const middle = isBus(v.network) ? undefined : v.motion.m;
  let [front, back] = [standOn(v.path, m + reach, middle), standOn(v.path, m - reach, middle)];
  if (aside) {
    const wide = Math.cos((front[1] * Math.PI) / 180);
    const [x, y] = [(front[0] - back[0]) * wide, front[1] - back[1]];
    const by = aside / (distance(back, front) || 1);
    const [dx, dy] = [(y * by) / wide, -x * by];
    [front, back] = [[front[0] + dx, front[1] + dy], [back[0] + dx, back[1] + dy]];
  }
  return { front, back, highs: [standing(v, front, m + reach), standing(v, back, m - reach)] };
}

