import { readFileSync } from 'node:fs';
import { addDays, isHoliday } from '../shared/dates.ts';
import { distance, Path, placeStops } from '../shared/geo.ts';
import { calmName, COLORS, plain } from '../shared/names.ts';
import type { Day, LonLat, Model, Network, Pattern, Shape, Stop, Trip } from '../shared/types.ts';
import { guaranteedOn } from './cpstrike.ts';
import { areaOf, calendarOf, servicesOn, usableDate, type Gtfs, type GtfsTrip } from './gtfs.ts';
import { platformOf, Rails, type Platforms } from './rails.ts';
import { Streets } from './streets.ts';
import { OPERATORS } from './strikenews.ts';
import { strikeOn } from './strikes.ts';
import { ONLY_BY_HAND, strikeFrom, type Strikes } from './strikewatch.ts';
import { tramRuns, tramService, type TramRun } from './trams.ts';
import { lighten, Track, tunnelsAlong, type Way } from './track.ts';

const DAY = 86400;
const load = (file: string) => JSON.parse(readFileSync(new URL(`../../data/osm/${file}`, import.meta.url), 'utf8'));

interface Placed {
  shape: Shape;
  at: number[];
  visible?: [number, number];
  /** Which of the trip's stops are kept, when only part of the trip is on the map. */
  keep?: [number, number];
}

interface Made {
  info: Omit<Pattern, 'shape' | 'at' | 'visible' | 'stops'>;
  stops: Stop[];
  placed: Placed;
}

/** A route worked out: its Pattern, but for the index of its shape. */
interface Laid {
  info: Omit<Pattern, 'shape'>;
  shape: Shape;
  stops: Stop[];
  keep?: [number, number];
}
/** Routes worked out so far, by timetable. Most run on many days. */
type LaidRoutes = WeakMap<Gtfs['shapes'], Map<string, Laid | null>>;

/** Collects patterns and trips from several timetables into one Day. */
class Builder {
  readonly day: Day;
  private patterns = new Map<string, { index: number; keep?: [number, number] } | null>();

  constructor(date: string, private laid: LaidRoutes) {
    this.day = { date, stops: {}, shapes: [], patterns: [], trips: [], notices: [] };
  }

  /** Adds a trip whose times are already relative to this day. `place` is asked once per distinct route. */
  add(key: string, trip: Omit<Trip, 'pattern'>, make: () => Made | null, from?: Gtfs['shapes']): void {
    let known = this.patterns.get(key);
    if (known === undefined) {
      let laid = from && this.laid.get(from)?.get(key);
      if (laid === undefined) {
        laid = lay(make());
        if (from) this.laid.set(from, (this.laid.get(from) ?? new Map()).set(key, laid));
      }
      known = null;
      if (laid) {
        for (const s of laid.stops) this.day.stops[s.id] = s;
        const { at, stops, visible, ...info } = laid.info;
        const index = this.day.patterns.push({ ...info, shape: this.day.shapes.push(laid.shape) - 1, stops, at, visible }) - 1;
        known = { index, keep: laid.keep };
      }
      this.patterns.set(key, known);
    }
    if (!known) return;
    const [a, b] = known.keep ?? [0, trip.arr.length - 1];
    const arr = trip.arr.slice(a, b + 1);
    const dep = trip.dep.slice(a, b + 1);
    const { at, network } = this.day.patterns[known.index];
    ease(arr, dep, at, TOO_FAST[network]);
    this.day.trips.push({ ...trip, pattern: known.index, arr, dep });
  }
}

function lay(made: Made | null): Laid | null {
  if (!made) return null;
  const { info, placed } = made;
  const [a, b] = placed.keep ?? [0, made.stops.length - 1];
  const stops = made.stops.slice(a, b + 1);
  const { shape, at } = lighten(placed.shape, placed.at, 0.7);
  return {
    info: { ...info, stops: stops.map((s) => s.id), at: at.map((m) => +m.toFixed(1)), visible: placed.visible ?? [0, new Path(shape.pts).length] },
    shape,
    stops,
    keep: placed.keep,
  };
}

/** Metres per second no trip can average between two stops. */
const TOO_FAST: Record<Network, number> = { stcp: 18, unir: 28, metrobus: 18, tram: 14, metro: 45, cp: 45 };

/** Some timetables give neighbouring stops the same time. Leaves earlier where that would mean an impossible speed. */
function ease(arr: number[], dep: number[], at: number[], tooFast: number): void {
  for (let i = at.length - 1; i > 0; i--) {
    const d = at[i] - at[i - 1];
    if (d <= tooFast * (arr[i] - dep[i - 1])) continue;
    dep[i - 1] = arr[i] - Math.round(d / 10);
    arr[i - 1] = Math.min(arr[i - 1], dep[i - 1]);
  }
}

/** Yesterday's trips due in this long before midnight are kept, since they may be running late. */
const LATE = 2 * 3600;

/** Trips that replace a timetable's own on a day. Those of the lines in `normal` still run. */
export interface Instead {
  trips: GtfsTrip[];
  normal: string[];
}

/** Every trip of a timetable that may run at some point during `date`, those from the day before included. */
export function tripsOn(g: Gtfs, date: string, instead?: (date: string) => Instead | undefined): { trip: GtfsTrip; shift: number; reused: string | null }[] {
  const out: { trip: GtfsTrip; shift: number; reused: string | null }[] = [];
  for (const shift of [0, DAY]) {
    const wanted = addDays(date, shift ? -1 : 0);
    const used = usableDate(g, wanted);
    const services = used ? servicesOn(g, used) : new Set<string>();
    const special = instead?.(wanted);
    const usual = g.trips.filter((t) => services.has(t.service) && (!special || special.normal.includes(t.route)));
    for (const trip of [...usual, ...(special?.trips ?? [])]) {
      if (shift && trip.arr[trip.arr.length - 1] <= DAY - LATE) continue;
      out.push({ trip, shift, reused: special || used === wanted ? null : used });
    }
  }
  return out;
}

const shifted = (t: GtfsTrip, headsign: string, shift: number): Omit<Trip, 'pattern'> => ({
  id: t.id,
  headsign,
  arr: t.arr.map((x) => x - shift),
  dep: t.dep.map((x) => x - shift),
});

/** `variant` tells apart trips with the same stops that still take different tracks. */
function addGtfs(b: Builder, network: Network, label: string, g: Gtfs, make: (t: GtfsTrip, stops: Stop[]) => Made | null, { variant, instead }: { variant?: (t: GtfsTrip) => string; instead?: (date: string) => Instead | undefined } = {}): void {
  // CP writes destinations without accents. Where one is a stop, use the stop's own name.
  const names = new Map([...g.stops.values()].map((s) => [plain(s.name), s.name]));
  const destination = (h: string) => (network === 'stcp' ? calmName(h) : network === 'unir' ? h : (names.get(plain(h)) ?? h));
  let reused: string | null = null;
  for (const { trip, shift, reused: r } of tripsOn(g, b.day.date, instead)) {
    if (!shift) reused ??= r;
    b.add([network, trip.route, trip.shape, ...trip.stops, ...(variant ? [variant(trip)] : [])].join('|'), shifted(trip, destination(trip.headsign), shift), () => {
      const stops = trip.stops.map((id): Stop => {
        const s = g.stops.get(id)!;
        return { id: `${network}:${id.replace(/^prg:(\w+):/, '$1-')}`, name: s.name, network, at: s.at };
      });
      return make(trip, stops);
    }, g.shapes);
  }
  if (reused) b.day.notices.push({ kind: 'reused', timetable: label, date: b.day.date, used: reused });
}

// ---------- Metro ----------

interface OsmMetro {
  ways: { id: number; tunnel: boolean; pts: LonLat[] }[];
  relations: { ref: string; ways: number[]; stops: LonLat[] }[];
}

/** Line E trips that only go as far as Trindade use platform 3, a track of its own that ends in buffers: its ways, the last one ending there. */
const TRINDADE = 'Trindade';
const PLATFORM_3 = [198514008, 286786967, 349671235];
/** It joins the track of trains coming in, which these ways lead out along, as far as the tunnel. */
const [YARD_OUT, TUNNEL_IN, TUNNEL_OUT] = [198514005, 33140620, 332568555];
/** Metres from those buffers to the middle of the platform. */
const FROM_BUFFERS = 35;

/** Traces Metro routes along real track, using the track mapped for that line and direction. */
export class MetroTracer {
  private tracks = new Map<string, Track>();
  private buffers: LonLat;
  /** Where trains from platform 3 cross to the track going out. The map shows no crossover for 1.7 km, so this one, just inside the tunnel, is made up. */
  private crossover: Way;

  constructor(private osm: OsmMetro = load('metro.json')) {
    const way = (id: number) => osm.ways.find((w) => w.id === id)!.pts;
    this.buffers = way(PLATFORM_3[2]).at(-1)!;
    const from = way(TUNNEL_IN).at(-2)!;
    // The way out starts at the station too, and this is far enough on for a gentle bend.
    const to = way(TUNNEL_OUT).find((p, i, all) => distance(all[0], p) > distance(all[0], from) + 25)!;
    this.crossover = { id: -1, tunnel: true, pts: [from, to] };
  }

  /** How well a mapped route serves these stops in this order. */
  private fit(relation: OsmMetro['relations'][number], stops: LonLat[]): number {
    let score = 0;
    let previous = -1;
    for (const s of stops) {
      let best = 300;
      let index = -1;
      relation.stops.forEach((r, i) => {
        const d = distance(r, s);
        if (d < best) [best, index] = [d, i];
      });
      if (index < 0) score -= 1;
      else {
        if (previous >= 0) score += index > previous ? 1 : -2;
        previous = index;
      }
    }
    return score;
  }

  /** `turns` says whether the trip starts or ends on platform 3 of Trindade. */
  trace(line: string, stops: LonLat[], turns?: 'start' | 'end'): { shape: Shape; at: number[] } {
    const ranked = this.osm.relations
      .map((r, i) => ({ i, score: this.fit(r, stops) + (r.ref === line ? 0.5 : 0) }))
      .sort((a, b) => b.score - a.score);
    const chosen = ranked[0].i;
    const key = `${chosen} ${turns}`;
    let track = this.tracks.get(key);
    if (!track) {
      const own = new Set([...this.osm.relations[chosen].ways, ...(turns ? PLATFORM_3 : []), ...(turns === 'start' ? [YARD_OUT, TUNNEL_IN, this.crossover.id] : [])]);
      const ways: Way[] = turns === 'start' ? [...this.osm.ways, this.crossover] : this.osm.ways;
      track = new Track(ways.map((w): Way => ({ ...w, cost: own.has(w.id) ? 1 : 12 })));
      this.tracks.set(key, track);
    }
    if (!turns) return track.trace(stops, 200);
    const last = stops.length - 1;
    const traced = track.trace(stops.map((s, i) => (i === (turns === 'start' ? 0 : last) ? this.buffers : s)), 200);
    if (turns === 'start') traced.at[0] += FROM_BUFFERS;
    else traced.at[last] -= FROM_BUFFERS;
    return traced;
  }
}

const METRO_NAMES: Record<string, string> = { Bx: 'B expresso' };

function addMetro(b: Builder, g: Gtfs, tracer: MetroTracer, strikes: Strikes): void {
  addGtfs(b, 'metro', 'Metro', g, (t, stops) => {
    const route = g.routes.get(t.route)!;
    const turns = route.name !== 'E' ? undefined : stops[0].name === TRINDADE ? 'start' : stops[stops.length - 1].name === TRINDADE ? 'end' : undefined;
    return {
      info: { line: route.name, name: `Line ${METRO_NAMES[route.name] ?? route.name}`, color: route.color, network: 'metro', model: 'eurotram' },
      stops,
      placed: tracer.trace(route.name, stops.map((s) => s.at), turns),
    };
  }, { instead: (date) => strikeOn(g, date, strikes.metro) });
}

// ---------- STCP ----------

function addStcp(b: Builder, g: Gtfs, onStreets: (pts: LonLat[]) => Shape): void {
  addGtfs(b, 'stcp', 'STCP', g, (t, stops) => {
    const route = g.routes.get(t.route)!;
    const pts = g.shapes.get(t.shape);
    if (!pts || pts.length < 2) return null;
    const shape = onStreets(pts);
    for (const s of stops) s.name = calmName(s.name);
    return {
      info: { line: t.route, name: route.name, color: route.color || COLORS.stcp, network: 'stcp', model: 'bus' },
      stops,
      placed: { shape, at: placeStops(new Path(shape.pts), stops.map((s) => s.at)) },
    };
  });
}

// ---------- UNIR ----------

/** Each area is run by a company with a calendar of its own. Area 6 is a river crossing by boat, and left out. */
const UNIR_AREAS = [['ut1', 'UNIR'], ['ut2', 'UNIR'], ['ut3', 'UNIR'], ['ut4', 'UNIR (Gaia/Espinho)'], ['ut5', 'UNIR']];

function addUnir(b: Builder, g: Gtfs): void {
  for (const [area, label] of UNIR_AREAS) {
    const own = (service: string) => areaOf(service) === area;
    const part: Gtfs = { ...g, trips: g.trips.filter((t) => own(t.service)), ...calendarOf(g, own) };
    if (!part.trips.length) continue;
    addGtfs(b, 'unir', label, part, (t, stops) => {
      const route = g.routes.get(t.route)!;
      // Unlike STCP's, these drawings already follow the streets.
      const pts = g.shapes.get(t.shape);
      if (!pts || pts.length < 2) return null;
      return {
        info: { line: t.route, name: route.name, color: route.color || COLORS.unir, network: 'unir', model: 'unirbus' },
        stops,
        placed: { shape: { pts, tunnels: [] }, at: placeStops(new Path(pts), stops.map((s) => s.at)) },
      };
    });
  }
}

// ---------- CP ----------

const CAMPANHA: LonLat = [-8.584835, 41.148719];
/** Cut-off Stations. `unless` names a station that means the train is not on the line being cut. */
const CUTS: { name: string; at?: LonLat; unless?: string }[] = [
  { name: 'Nine' },
  { name: 'Ovar' },
  { name: 'Marco de Canaveses' },
  { name: 'Lousado', unless: 'Nine' },
];
const CP_NAMES: Record<string, [string, Model, string]> = {
  AP: ['Alfa Pendular', 'alfa', '#b3202c'],
  IC: ['Intercidades', 'intercidades', '#2b6ca8'],
  IR: ['InterRegional', 'cp3400', '#4a7d3a'],
  R: ['Regional', 'cp3400', '#4a7d3a'],
  U: ['Urbano', 'cp3400', '#1f9e55'],
};

/** The part of a CP route inside the Coverage Area, or null when it never comes near Porto. */
function coverage(path: Path, cuts: { at: LonLat; name: string; unless?: string }[]): [number, number] | null {
  const core = path.project(CAMPANHA);
  const near = cuts.map((c) => ({ ...c, p: path.project(c.at) })).filter((c) => c.p.off < 400);
  const passes = (name: string) => near.some((c) => c.name === name);
  let from = 0;
  let to = path.length;
  let cut = false;
  for (const c of near) {
    if (c.unless && passes(c.unless)) continue;
    cut = true;
    if (c.p.m > core.m + 300) to = Math.min(to, c.p.m);
    else if (c.p.m < core.m - 300) from = Math.max(from, c.p.m);
    else return null; // The Cut-off Station is as close to Porto as this train gets.
  }
  if (core.off > 1000 && !cut) return null;
  return to - from > 1000 ? [from, to] : null;
}

/** Which platform each train has, and the tracks that lead there. */
interface Stations {
  rails: Rails;
  platforms: Platforms;
}

function addCp(b: Builder, g: Gtfs, tunnels: LonLat[][], { rails, platforms }: Stations, instead: (date: string) => Instead | undefined): void {
  const cuts = CUTS.map((c) => {
    const stop = [...g.stops.values()].find((s) => plain(s.name) === plain(c.name) || plain(s.name) === plain(c.name).replace('canaveses', 'canavezes'));
    return { ...c, at: stop?.at };
  }).filter((c): c is typeof c & { at: LonLat } => !!c.at);
  if (cuts.length < CUTS.length) b.day.notices.push({ kind: 'cut-off' });
  const calls = (t: GtfsTrip) => {
    const ends = [t.stops[0], t.stops[t.stops.length - 1]].map((s) => s.split('_')[1]).join('>');
    return t.stops.map((s, i) => ({ station: s.replace(/^(\d+_\d+)_.*$/, '$1'), platform: platformOf(platforms, t.id.split('_')[0], ends, s, t.arr[i]) }));
  };
  addGtfs(b, 'cp', 'CP', g, (t, all) => {
    // Platforms such as 94_2006_4 belong to one station.
    const stops = all.map((s) => ({ ...s, id: s.id.replace(/^(cp:\d+_\d+)_.*$/, '$1') }));
    const drawn = upTo(new Path(g.shapes.get(t.shape) ?? stops.map((s) => s.at)), stops);
    if (!coverage(drawn, cuts)) return null;
    const { pts, at } = onPlatforms(rails, drawn, placeStops(drawn, stops.map((s) => s.at)), calls(t));
    const path = new Path(pts);
    const visible = coverage(path, cuts)!;
    // Keep one stop beyond each end, so trains arrive at the edge at the right speed.
    let a = 0;
    let z = at.length - 1;
    while (a < z - 1 && at[a + 1] <= visible[0]) a++;
    while (z > a + 1 && at[z - 1] >= visible[1]) z--;
    const start = Math.min(at[a], visible[0]);
    const end = Math.max(at[z], visible[1]);
    const cropped = path.slice(start, end);
    const [name, model, color] = CP_NAMES[g.routes.get(t.route)?.name ?? ''] ?? CP_NAMES.R;
    return {
      info: { line: g.routes.get(t.route)?.name || 'R', name, color, network: 'cp', model },
      stops,
      placed: {
        shape: { pts: cropped, tunnels: tunnelsAlong(new Path(cropped), tunnels) },
        at: at.slice(a, z + 1).map((m) => m - start),
        visible: [visible[0] - start, visible[1] - start],
        keep: [a, z],
      },
    };
  }, { variant: (t) => calls(t).map((c) => c.platform ?? '').join(), instead });
}

/** On a strike day a train may run only part of its line, and then the rest is cut off. */
function upTo(drawn: Path, stops: Stop[]): Path {
  const at = placeStops(drawn, stops.map((s) => s.at));
  const [from, to] = [at[0], at[at.length - 1]];
  return from < 1000 && drawn.length - to < 1000 ? drawn : new Path(drawn.slice(from, to));
}

function onPlatforms(rails: Rails, drawn: Path, at: number[], calls: { station: string; platform?: string }[]): { pts: LonLat[]; at: number[] } {
  try {
    return rails.route(drawn.pts, at, calls);
  } catch (e) {
    console.warn(`CP ${calls[0].station} to ${calls[calls.length - 1].station} stays on the line drawn: ${(e as Error).message}`);
    return { pts: drawn.pts, at };
  }
}

// ---------- metroBus ----------

interface OsmMetrobus {
  ways: { id: number; busway: boolean; oneway: boolean; pts: LonLat[] }[];
  stops: { name: string; at: LonLat }[];
}

/** Published stations, in order. */
const METROBUS_STATIONS = ['Casa da Música', 'Guerra Junqueiro', 'Bessa', 'Pinheiro Manso', 'Serralves', 'João de Barros', 'Império'];
const ANEMONA: LonLat[] = [
  [-8.6529, 41.1619],
  [-8.663, 41.16351],
  [-8.6782, 41.16625],
  [-8.6879, 41.1677],
];
const METROBUS_RIDE = 12 * 60;

export class MetrobusRoute {
  private track: Track;
  readonly stations: { name: string; at: LonLat }[];

  constructor(osm: OsmMetrobus = load('metrobus.json')) {
    this.track = new Track(osm.ways.map((w): Way => ({ ...w, cost: w.busway ? 0.3 : 1 })));
    this.stations = METROBUS_STATIONS.map((name) => {
      const platforms = osm.stops.filter((s) => s.name === name).map((s) => s.at);
      if (!platforms.length) throw new Error(`metroBus station ${name} is not mapped`);
      const mean = (i: 0 | 1) => platforms.reduce((sum, p) => sum + p[i], 0) / platforms.length;
      return { name, at: [mean(0), mean(1)] };
    });
  }

  outbound() {
    return this.track.trace(this.stations.map((s) => s.at), 60);
  }

  inbound() {
    return this.track.trace(this.stations.map((s) => s.at).reverse(), 60);
  }

  /** The section still being built. */
  underConstruction(): LonLat[] {
    return this.track.trace(ANEMONA, 80).shape.pts;
  }
}

/** Published service: 06:30 to 22:00, every 10 minutes at weekday peaks and every 15 otherwise. */
export function metrobusDepartures(date: string, holiday: boolean): number[] {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const workday = weekday >= 1 && weekday <= 5 && !holiday;
  const out: number[] = [];
  for (let t = 6.5 * 3600; t <= 22 * 3600; ) {
    out.push(t);
    const h = t / 3600;
    const peak = workday && ((h >= 7.5 && h < 10) || (h >= 17 && h < 19.5));
    t += (peak ? 10 : 15) * 60;
  }
  return out;
}

function addMetrobus(b: Builder, route: MetrobusRoute, holiday: boolean): void {
  const stops = route.stations.map((s, i): Stop => ({ id: `metrobus:${i}`, name: s.name, network: 'metrobus', at: s.at }));
  const directions = [
    { key: 'out', stops, placed: route.outbound() },
    { key: 'in', stops: [...stops].reverse(), placed: route.inbound() },
  ];
  for (const d of directions) {
    const { placed } = d;
    const total = placed.at[placed.at.length - 1];
    for (const start of metrobusDepartures(b.day.date, holiday)) {
      const times = placed.at.map((m) => Math.round(start + (METROBUS_RIDE * m) / total));
      b.add(
        `metrobus|${d.key}`,
        { id: `metrobus-${d.key}-${start}`, headsign: d.stops[d.stops.length - 1].name, arr: times, dep: times },
        () => ({ info: { line: 'metroBus', name: 'metroBus', color: COLORS.metrobus, network: 'metrobus', model: 'metrobus' }, stops: d.stops, placed }),
      );
    }
  }
}

// ---------- historic trams ----------

function addTrams(b: Builder, runs: TramRun[]): void {
  for (const { line, to, stops, placed } of runs) {
    const total = placed.at[placed.at.length - 1];
    const { starts, ride } = tramService(line, to, b.day.date);
    for (const start of starts) {
      const times = placed.at.map((m) => Math.round(start + (ride * m) / total));
      b.add(
        `tram|${line}|${to}`,
        { id: `tram-${line}-${plain(to).replace(/ /g, '-')}-${start}`, headsign: to, arr: times, dep: times },
        () => ({ info: { line, name: line, color: COLORS.tram, network: 'tram', model: 'tram' }, stops, placed }),
      );
    }
  }
}

// ---------- everything ----------

export interface Sources {
  metro?: Gtfs;
  stcp?: Gtfs;
  unir?: Gtfs;
  cp?: Gtfs;
}

export class NetworkBuilder {
  private metrobus = new MetrobusRoute();
  private trams = tramRuns(load('trams.json'));
  private tunnels: LonLat[][] = load('cp-tunnels.json');
  private stations: Stations = { rails: new Rails(load('rails.json')), platforms: load('../platforms.json') };
  private streets: Streets | null = null;
  private laid: LaidRoutes = new WeakMap();
  /** Drawn lines put on the streets. Several routes may share one. */
  private snapped = new WeakMap<LonLat[], Shape>();
  readonly construction = this.metrobus.underConstruction();

  build(date: string, sources: Sources, strikes: Strikes = ONLY_BY_HAND): Day {
    const b = new Builder(date, this.laid);
    const add = (g: Gtfs | undefined, timetable: string, put: (g: Gtfs) => void) => (g ? put(g) : b.day.notices.push({ kind: 'missing', timetable }));
    // A ruling stands even if the strike is then called off, so it only counts while one is announced.
    const cpOn = (on: string) => (sources.cp && strikes.announced.cp.includes(on) ? guaranteedOn(sources.cp, on, strikes.cp) : undefined);
    for (const network of OPERATORS) {
      if (!strikes.announced[network].includes(date)) continue;
      // STCP and UNIR publish nothing of what they run on a strike day.
      const own = network === 'metro' && sources.metro ? strikeOn(sources.metro, date, strikes.metro) : network === 'cp' ? cpOn(date) : undefined;
      b.day.notices.push({ kind: 'strike', network, timetable: !!own, days: strikeFrom(strikes.announced[network], date), ...(own?.notice && { text: own.notice }) });
    }
    add(sources.metro, 'Metro', (g) => addMetro(b, g, new MetroTracer(), strikes));
    addMetrobus(b, this.metrobus, isHoliday(date));
    addTrams(b, this.trams);
    add(sources.cp, 'CP', (g) => addCp(b, g, this.tunnels, this.stations, cpOn));
    add(sources.stcp, 'STCP', (g) => addStcp(b, g, (pts) => this.onStreets(pts)));
    add(sources.unir, 'UNIR', (g) => addUnir(b, g));
    return b.day;
  }

  private onStreets(pts: LonLat[]): Shape {
    let shape = this.snapped.get(pts);
    if (!shape) {
      this.streets ??= new Streets(load('roads.json'));
      this.snapped.set(pts, (shape = this.streets.match(pts)));
    }
    return shape;
  }
}
