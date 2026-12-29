import { strFromU8, unzipSync } from 'fflate';
import { addDays } from '../shared/dates.ts';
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
  routes: Map<string, { name: string; long: string; color: string }>;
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

export function parseGtfs(zip: Uint8Array): Gtfs {
  const files = unzipSync(zip);
  const text = (name: string) => {
    const key = Object.keys(files).find((f) => f === name || f.endsWith(`/${name}`));
    return key ? strFromU8(files[key]) : '';
  };
  const g: Gtfs = {
    routes: new Map(),
    stops: new Map(),
    shapes: new Map(),
    trips: [],
    calendar: [],
    exceptions: new Map(),
  };
  readCsv(text('routes.txt'), ['route_id', 'route_short_name', 'route_long_name', 'route_color'], ([id, name, long, color]) =>
    g.routes.set(id, { name, long, color: color ? `#${color}` : '' }),
  );
  readCsv(text('stops.txt'), ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], ([id, name, lat, lon]) =>
    g.stops.set(id, { name, at: [+lon, +lat] }),
  );
  const points = new Map<string, [number, LonLat][]>();
  readCsv(text('shapes.txt'), ['shape_id', 'shape_pt_sequence', 'shape_pt_lat', 'shape_pt_lon'], ([id, seq, lat, lon]) => {
    let list = points.get(id);
    if (!list) points.set(id, (list = []));
    list.push([+seq, [+lon, +lat]]);
  });
  for (const [id, list] of points) g.shapes.set(id, list.sort((a, b) => a[0] - b[0]).map((p) => p[1]));

  const trips = new Map<string, GtfsTrip>();
  readCsv(
    text('trips.txt'),
    ['trip_id', 'route_id', 'service_id', 'trip_headsign', 'shape_id'],
    ([id, route, service, headsign, shape]) => trips.set(id, { id, route, service, headsign, shape, stops: [], arr: [], dep: [] }),
  );
  const order = new Map<string, number>();
  const unsorted = new Set<string>();
  const seqs = new Map<string, number[]>();
  readCsv(
    text('stop_times.txt'),
    ['trip_id', 'stop_sequence', 'stop_id', 'arrival_time', 'departure_time'],
    ([id, seq, stop, arr, dep]) => {
      const t = trips.get(id);
      if (!t) return;
      if (+seq < (order.get(id) ?? -1)) unsorted.add(id);
      order.set(id, +seq);
      let s = seqs.get(id);
      if (!s) seqs.set(id, (s = []));
      s.push(+seq);
      t.stops.push(stop);
      const a = seconds(arr);
      const d = seconds(dep);
      t.arr.push(Number.isNaN(a) ? d : a);
      t.dep.push(Number.isNaN(d) ? a : d);
    },
  );
  for (const id of unsorted) {
    const t = trips.get(id)!;
    const s = seqs.get(id)!;
    const by = s.map((_, i) => i).sort((a, b) => s[a] - s[b]);
    t.stops = by.map((i) => t.stops[i]);
    t.arr = by.map((i) => t.arr[i]);
    t.dep = by.map((i) => t.dep[i]);
  }
  for (const t of trips.values()) {
    if (t.stops.length < 2) continue;
    fill(t.arr);
    fill(t.dep);
    g.trips.push(t);
  }
  const week = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  readCsv(text('calendar.txt'), ['service_id', 'start_date', 'end_date', ...week], ([service, from, to, ...days]) =>
    g.calendar.push({ service, from, to, days: days.map((d) => d === '1') }),
  );
  readCsv(text('calendar_dates.txt'), ['date', 'service_id', 'exception_type'], ([date, service, type]) => {
    let d = g.exceptions.get(date);
    if (!d) g.exceptions.set(date, (d = new Map()));
    d.set(service, type === '1');
  });
  if (!g.trips.length || !g.stops.size) throw new Error('timetable has no trips');
  return g;
}

export const compact = (date: string) => date.replaceAll('-', '');

/** Services running on a date (YYYY-MM-DD). */
export function servicesOn(g: Gtfs, date: string): Set<string> {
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
export function span(g: Gtfs): [string, string] {
  const from = [...g.calendar.map((c) => c.from), ...(g.calendar.length ? [] : g.exceptions.keys())].sort();
  const to = [...g.calendar.map((c) => c.to), ...(g.calendar.length ? [] : g.exceptions.keys())].sort();
  return [from[0] ?? '', to[to.length - 1] ?? ''];
}

/**
 * The date whose timetable to use: the date itself, or when the file does not cover it,
 * the nearest date with the same weekday that it does cover.
 */
export function usableDate(g: Gtfs, date: string): string | null {
  const [from, to] = span(g);
  const day = compact(date);
  if (day >= from && day <= to && servicesOn(g, date).size) return date;
  const step = day < from ? 7 : -7;
  const start = day < from || day > to ? date : addDays(date, -7);
  for (let i = 0, d = start; i < 120; i++, d = addDays(d, step)) {
    const c = compact(d);
    if (step < 0 ? c < from : c > to) break;
    if (c >= from && c <= to && servicesOn(g, d).size) return d;
  }
  // A short file may not hold that weekday at all: any day is better than none.
  for (let i = 0, d = `${to.slice(0, 4)}-${to.slice(4, 6)}-${to.slice(6)}`; i < 60; i++, d = addDays(d, -1))
    if (servicesOn(g, d).size) return d;
  return null;
}
