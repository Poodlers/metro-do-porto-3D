import { strToU8, zipSync } from 'fflate';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseGtfs, usableDate } from '../src/timetables/gtfs.ts';
import { tripsOn } from '../src/timetables/network.ts';
import { strikeOn } from '../src/timetables/strikes.ts';

const { days, timetables } = JSON.parse(readFileSync('data/metro-strikes.json', 'utf8'));
const LINES = ['A', 'B', 'Bexp', 'C', 'D', 'E', 'F'];
const week = 'monday,tuesday,wednesday,thursday,friday,saturday,sunday';

/** Every line runs once at noon each day until the end of the year, between made-up stops in a row. */
function feed(known = true) {
  const ids: string[] = [...new Set<string>(Object.values<any>(timetables).flatMap((t) => t.lines.flatMap((l: any) => l.stops)))];
  const files = {
    routes: ['route_id,route_short_name,route_color', ...LINES.map((l) => `${l},${l},000000`)],
    stops: ['stop_id,stop_name,stop_lat,stop_lon', ...ids.map((id, i) => `${known ? id : `new${id}`},Stop ${id},${41.15 + i / 5000},-8.6`)],
    calendar: [`service_id,${week},start_date,end_date`, 'S,1,1,1,1,1,1,1,20260907,20261231'],
    trips: ['trip_id,route_id,service_id,trip_headsign,shape_id', ...LINES.map((l) => `usual${l},${l},S,There,`)],
    stop_times: ['trip_id,stop_sequence,stop_id,arrival_time,departure_time', ...LINES.flatMap((l) => ids.slice(0, 2).map((id, i) => `usual${l},${i},${known ? id : `new${id}`},12:0${i * 5}:00,12:0${i * 5}:00`))],
  };
  return parseGtfs(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`${k}.txt`, strToU8(v.join('\n'))]))));
}

describe('Metro strike days', () => {
  const g = feed();

  it('have trips that only ever go forward in time', () => {
    for (const date of Object.keys(days))
      for (const t of strikeOn(g, date)!.trips) {
        expect(t.arr).toHaveLength(t.stops.length);
        t.arr.slice(1).forEach((x, i) => expect(x).toBeGreaterThanOrEqual(t.arr[i]));
      }
  });

  it('follow the numbers of trips Metro do Porto published', () => {
    const count = (date: string) => Object.fromEntries(LINES.map((l) => [l, strikeOn(g, date)!.trips.filter((t) => t.route === l).length]));
    expect(count('2027-01-04')).toEqual({ A: 149, B: 76, Bexp: 58, C: 127, D: 0, E: 75, F: 136 });
    expect(count('2027-01-02')).toEqual({ A: 205, B: 76, Bexp: 0, C: 76, D: 0, E: 74, F: 75 });
  });

  it('keep to the hours announced for New Year', () => {
    for (const [date, from, to] of [['2026-12-31', 6, 18], ['2027-01-01', 9, 20]] as const) {
      const { trips } = strikeOn(g, date)!;
      expect(Math.min(...trips.map((t) => t.arr[0]))).toBe(from * 3600);
      expect(Math.max(...trips.map((t) => t.arr.at(-1)!))).toBeLessThanOrEqual(to * 3600);
    }
  });

  it('replace the usual trips, but for the lines that run as normal', () => {
    const on = (date: string) => tripsOn(g, date, (d) => strikeOn(g, d)).filter((t) => !t.shift);
    const usual = (date: string) => on(date).filter((t) => t.trip.service === 'S').map((t) => t.trip.route);
    expect(usual('2026-12-30')).toEqual(LINES);
    expect(usual('2026-12-31')).toEqual([]);
    expect(usual('2027-01-05')).toEqual(['D']);
    expect(usual('2027-01-09')).toEqual(LINES);
    // The day has a timetable of its own, so there is nothing to say about a stand-in.
    expect(on('2027-01-05').every((t) => t.reused === null)).toBe(true);
    expect(on('2027-01-09').every((t) => t.reused === '2026-12-26')).toBe(true);
  });

  it('run past midnight into the next day', () => {
    const late = tripsOn(g, '2027-01-09', (d) => strikeOn(g, d)).filter((t) => t.shift && t.trip.service === 'strike');
    expect(late.length).toBeGreaterThan(0);
  });

  it('are left out when a newer timetable numbers its stops anew', () => expect(strikeOn(feed(false), '2027-01-05')).toBeUndefined());
});

it('does not give an ordinary day the timetable of a holiday', () => {
  const g = feed();
  expect(usableDate(g, '2027-01-08')).toBe('2026-12-18');
  expect(usableDate(g, '2027-01-01')).toBe('2026-12-25');
});
