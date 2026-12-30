import { readFileSync } from 'node:fs';
import type { Gtfs, GtfsTrip } from './gtfs.ts';

/**
 * Metro strike days, which Metro do Porto publishes as documents and never in its timetable file.
 * They are written into data/metro-strikes.json by hand: a day names a timetable, and a timetable has the
 * trips of each line and direction, as times at each of its stops. Times before 04:00 are after midnight.
 */
interface Timetable {
  notice: { en: string; pt: string };
  /** Routes that run as on any other day. */
  normal: string[];
  lines: { route: string; headsign: string; stops: string[]; trips: string[] }[];
}

export interface Strike {
  notice: Timetable['notice'];
  normal: string[];
  trips: GtfsTrip[];
}

const { days, timetables } = JSON.parse(readFileSync(new URL('../../data/metro-strikes.json', import.meta.url), 'utf8')) as {
  days: Record<string, string>;
  timetables: Record<string, Timetable>;
};

const HOUR = 3600;
const seconds = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return (h < 4 ? h + 24 : h) * HOUR + m * 60;
};

/** What the metro runs on a strike day, or undefined on any other day. */
export function strikeOn(g: Gtfs, date: string): Strike | undefined {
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
