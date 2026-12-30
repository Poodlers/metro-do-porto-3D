import { unzipSync } from 'fflate';
import { addDays, isHoliday, isNationalHoliday } from '../shared/dates.ts';
import type { LonLat } from '../shared/types.ts';
import { readCsv } from './csv.ts';

export interface GtfsTrip {
  id: string;
  route: string;
  service: string;
  headsign: string;
  shape: string;
  stops: string[];
  arr: number[];
  dep: number[];
}

export interface Gtfs {
  routes: Map<string, { name: string; color: string }>;
  stops: Map<string, { name: string; at: LonLat }>;
  shapes: Map<string, LonLat[]>;
  trips: GtfsTrip[];
  calendar: { service: string; days: boolean[]; from: string; to: string }[];
  /** date -> service -> runs that day? */
  exceptions: Map<string, Map<string, boolean>>;
}

const seconds = (s: string): number => {
  const [h, m, sec] = s.split(':');
  return s.trim() === '' ? NaN : +h * 3600 + +m * 60 + +(sec ?? 0);
};

/** Fills gaps in a list of times by spreading them evenly. */
function fill(times: number[]): void {
  let known = 0;
  for (let i = 1; i < times.length; i++) {
    if (Number.isNaN(times[i])) continue;
    for (let j = known + 1; j < i; j++) times[j] = times[known] + ((times[i] - times[known]) * (j - known)) / (i - known);
    known = i;
  }
}

/** The part of a timetable that says when its services run. */
export type Calendar = Pick<Gtfs, 'calendar' | 'exceptions'>;

export const calendarOf = (g: Calendar, own: (service: string) => boolean): Calendar => ({
  calendar: g.calendar.filter((c) => own(c.service)),
  exceptions: new Map([...g.exceptions].map(([date, services]) => [date, new Map([...services].filter(([s]) => own(s)))])),
});

/** UNIR's timetable joins those of several companies, each with a calendar of its own: ut1:..., ut2:... */
export const areaOf = (service: string) => /^ut\d+(?=:)/.exec(service)?.[0] ?? '';

/** The services whose trips are needed to show a date: that day's and those of the night before. */
function neededOn(g: Calendar, date: string): Set<string> {
  const all = new Set([...g.calendar.map((c) => c.service), ...[...g.exceptions.values()].flatMap((d) => [...d.keys()])]);
  const needed = new Set<string>();
  for (const area of new Set([...all].map(areaOf))) {
    const own = calendarOf(g, (s) => areaOf(s) === area);
    for (const wanted of [date, addDays(date, -1)]) {
      const used = usableDate(own, wanted);
      if (used) for (const s of servicesOn(own, used)) needed.add(s);
    }
  }
  return needed;
}

/** Reads a timetable. Given a date, only the trips needed to show it, which takes far less memory. */
export function parseGtfs(zip: Uint8Array, date?: string): Gtfs {
  // One file at a time, as unpacked they are large.
  const read = (name: string, columns: string[], row: (values: string[]) => void) => {
    const [bytes] = Object.values(unzipSync(zip, { filter: (f) => f.name === name || f.name.endsWith(`/${name}`) }));
    if (bytes) readCsv(bytes, columns, row);
  };
  const g: Gtfs = { routes: new Map(), stops: new Map(), shapes: new Map(), trips: [], calendar: [], exceptions: new Map() };
  const week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  read('calendar.txt', ['service_id', 'start_date', 'end_date', ...week], ([service, from, to, ...days]) =>
    g.calendar.push({ service, from, to, days: days.map((d) => d === '1') }),
  );
  read('calendar_dates.txt', ['date', 'service_id', 'exception_type'], ([date, service, type]) => {
    let d = g.exceptions.get(date);
    if (!d) g.exceptions.set(date, (d = new Map()));
    d.set(service, type === '1');
  });
  read('routes.txt', ['route_id', 'route_short_name', 'route_color'], ([id, name, color]) =>
    g.routes.set(id, { name, color: color ? `#${color}` : '' }),
  );
  // Text cut from a file keeps all of its piece in memory, so ids are always taken from where they first appeared.
  const stopIds = new Map<string, string>();
  read('stops.txt', ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], ([id, name, lat, lon]) => {
    g.stops.set(id, { name, at: [+lon, +lat] });
    stopIds.set(id, id);
  });

  const needed = date ? neededOn(g, date) : null;
  const trips = new Map<string, GtfsTrip & { seq: number[] }>();
  const shapes = new Map<string, { seq: number[]; pts: LonLat[] }>();
  read('trips.txt', ['trip_id', 'route_id', 'service_id', 'trip_headsign', 'shape_id'], ([id, route, service, headsign, shape]) => {
    if (needed && !needed.has(service)) return;
    trips.set(id, { id, route, service, headsign, shape, stops: [], arr: [], dep: [], seq: [] });
    if (!shapes.has(shape)) shapes.set(shape, { seq: [], pts: [] });
  });
  read('stop_times.txt', ['trip_id', 'stop_sequence', 'stop_id', 'arrival_time', 'departure_time'], ([id, seq, stop, arr, dep]) => {
    const t = trips.get(id);
    if (!t) return;
    t.seq.push(+seq);
    t.stops.push(stopIds.get(stop) ?? stop);
    const a = seconds(arr);
    const d = seconds(dep);
    t.arr.push(Number.isNaN(a) ? d : a);
    t.dep.push(Number.isNaN(d) ? a : d);
  });
  for (const { seq, ...t } of trips.values()) {
    if (t.stops.length < 2) continue;
    const by = sorting(seq);
    if (by) {
      t.stops = by.map((i) => t.stops[i]);
      t.arr = by.map((i) => t.arr[i]);
      t.dep = by.map((i) => t.dep[i]);
    }
    fill(t.arr);
    fill(t.dep);
    g.trips.push(t);
  }
  read('shapes.txt', ['shape_id', 'shape_pt_sequence', 'shape_pt_lat', 'shape_pt_lon'], ([id, seq, lat, lon]) => {
    const s = shapes.get(id);
    if (!s) return;
    s.seq.push(+seq);
    s.pts.push([+lon, +lat]);
  });
  for (const [id, { seq, pts }] of shapes) if (pts.length) g.shapes.set(id, sorting(seq)?.map((i) => pts[i]) ?? pts);
  if (!g.trips.length || !g.stops.size) throw new Error('timetable has no trips');
  return g;
}

/** The order that puts a sequence right, or null when it already is. */
function sorting(seq: number[]): number[] | null {
  if (seq.every((s, i) => !i || s >= seq[i - 1])) return null;
  return seq.map((_, i) => i).sort((a, b) => seq[a] - seq[b]);
}

const compact = (date: string) => date.replaceAll('-', '');

/** Services running on a date (YYYY-MM-DD). */
export function servicesOn(g: Calendar, date: string): Set<string> {
  const day = compact(date);
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  const on = new Set<string>();
  for (const c of g.calendar) if (c.days[weekday] && c.from <= day && day <= c.to) on.add(c.service);
  for (const [service, runs] of g.exceptions.get(day) ?? []) {
    if (runs) on.add(service);
    else on.delete(service);
  }
  return on;
}

/** The first and last dates (YYYYMMDD) the timetable says anything about. */
export function span(g: Calendar): [string, string] {
  const from = [...g.calendar.map((c) => c.from), ...(g.calendar.length ? [] : g.exceptions.keys())].sort();
  const to = [...g.calendar.map((c) => c.to), ...(g.calendar.length ? [] : g.exceptions.keys())].sort();
  return [from[0] ?? '', to[to.length - 1] ?? ''];
}

const same = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every((s) => b.has(s));

const isSunday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() === 0;

/** Whether a timetable gives a holiday the services of an ordinary day of that weekday, as STCP's once did for 1 January. */
function takenForOrdinary(g: Calendar, date: string): boolean {
  if (isSunday(date)) return false;
  const services = servicesOn(g, date);
  // Where every day is alike, there is no telling and nothing to put right.
  const sunday = addDays(date, -new Date(`${date}T12:00:00Z`).getUTCDay());
  if ([sunday, addDays(sunday, 7)].some((d) => same(services, servicesOn(g, d)))) return false;
  return [-7, 7, -14, 14, -21, 21].some((n) => !isHoliday(addDays(date, n)) && same(services, servicesOn(g, addDays(date, n))));
}

/** Whether a timetable goes out of its way to say that nothing runs on a date, by calling off each service due. */
function calledOff(g: Calendar, date: string): boolean {
  return !servicesOn(g, date).size && [...(g.exceptions.get(compact(date))?.values() ?? [])].some((runs) => !runs);
}

/** The holiday nearest to one the timetable does not have right, or failing that the nearest Sunday. */
function holidayLike(g: Calendar, date: string): string | null {
  const [from, to] = span(g);
  const near = (fits: (d: string) => boolean, reach: number) => {
    // A date long past or far off is looked for from the end of the timetable that is closest to it.
    const day = compact(date);
    const edge = day < from ? from : day > to ? to : day;
    const start = `${edge.slice(0, 4)}-${edge.slice(4, 6)}-${edge.slice(6)}`;
    for (let i = 0; i <= reach; i++)
      for (const d of [addDays(start, -i), addDays(start, i)]) {
        const c = compact(d);
        if (d !== date && c >= from && c <= to && fits(d) && servicesOn(g, d).size) return d;
      }
    return null;
  };
  // Some run more on a holiday in the week than on a Sunday, but one from another season is worse than a Sunday.
  return (isSunday(date) ? null : near((d) => isNationalHoliday(d) && !isSunday(d) && !takenForOrdinary(g, d), 35)) ?? near(isSunday, 60);
}

/**
 * The date whose timetable to use: the date itself, or when the file does not cover it, the nearest date with the same weekday
 * that it does cover. An ordinary day never gets the timetable of a holiday that way, nor a holiday that of an ordinary day.
 */
export function usableDate(g: Calendar, date: string): string | null {
  const [from, to] = span(g);
  const day = compact(date);
  const covered = day >= from && day <= to;
  if (isHoliday(date)) {
    // São João is a holiday in Porto but not in most places UNIR and CP go, so what a timetable says of it stands.
    const wrong = isNationalHoliday(date) && takenForOrdinary(g, date);
    if (covered && (servicesOn(g, date).size ? !wrong : calledOff(g, date))) return date;
    const instead = holidayLike(g, date);
    if (instead) return instead;
  }
  if (covered && servicesOn(g, date).size) return date;
  const alike = (d: string) => isHoliday(date) || !isHoliday(d);
  const step = day < from ? 7 : -7;
  const start = day < from || day > to ? date : addDays(date, -7);
  for (let i = 0, d = start; i < 120; i++, d = addDays(d, step)) {
    const c = compact(d);
    if (step < 0 ? c < from : c > to) break;
    if (c >= from && c <= to && alike(d) && servicesOn(g, d).size) return d;
  }
  // A short file may not hold that weekday at all: any day is better than none.
  for (let i = 0, d = `${to.slice(0, 4)}-${to.slice(4, 6)}-${to.slice(6)}`; i < 60; i++, d = addDays(d, -1))
    if (servicesOn(g, d).size) return d;
  return null;
}
