import { readFileSync } from 'node:fs';
import type { Gtfs, GtfsTrip } from './gtfs.ts';

/** Trips of one line in one direction with the same stops. */
export interface Line {
  route: string;
  headsign: string;
  stops: string[];
  /** The times of each trip at those stops, such as "06:04 06:06". Before 04:00 is after midnight. */
  trips: string[];
}

export interface StrikeTimetable {
  /** Anything worth adding to the warning. */
  notice?: { en: string; pt: string };
  /** Routes that run as on any other day. */
  normal: string[];
  lines: Line[];
}

/** Timetables for strike days: a day names one of them. */
export interface StrikeTimetables {
  days: Record<string, string>;
  timetables: Record<string, StrikeTimetable>;
}

/** Those written into data/metro-strikes.json by hand, for what Metro do Porto announces in words alone. */
export const BY_HAND = JSON.parse(readFileSync(new URL('../../data/metro-strikes.json', import.meta.url), 'utf8')) as StrikeTimetables;

const HOUR = 3600;
export const seconds = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (h < 4 ? h + 24 : h) * HOUR + m * 60;
};

export interface StrikeDay {
  notice?: StrikeTimetable['notice'];
  normal: string[];
  trips: GtfsTrip[];
}

/** What the metro runs on a strike day, or undefined if that day has no timetable of its own. */
export function strikeOn(g: Gtfs, date: string, { days, timetables }: StrikeTimetables = BY_HAND): StrikeDay | undefined {
  const name = days[date];
  if (!name) return undefined;
  const { notice, normal, lines } = timetables[name];
  // A newer timetable file may number its stops and lines anew. Better the usual trips than none at all.
  if (!lines.every((l) => g.routes.has(l.route) && l.stops.every((s) => g.stops.has(s)))) {
    console.log(`metro: the strike timetable of ${date} no longer fits the stops, so it is left out`);
    return undefined;
  }
  const trips = lines.flatMap(({ route, headsign, stops, trips }, line) =>
    trips.map((times, i): GtfsTrip => {
      const at = times.split(' ').map(seconds);
      return { id: `strike-${name}-${line}-${i}`, route, service: 'strike', headsign, shape: '', stops, arr: at, dep: at };
    }),
  );
  return { notice, normal, trips };
}
