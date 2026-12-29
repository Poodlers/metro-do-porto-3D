import { zipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { parseGtfs } from '../src/timetables/gtfs.ts';
import { isHoliday, MetroTracer, metrobusDepartures, NetworkBuilder } from '../src/timetables/network.ts';
import { tramService } from '../src/timetables/trams.ts';
import { addDays } from '../src/shared/dates.ts';
import { distance, Path, turn, bearing } from '../src/shared/geo.ts';
import type { Day, LonLat } from '../src/shared/types.ts';

const zip = (files: Record<string, string>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [`${k}.txt`, strToU8(v)])));
const file = (rows: string[]) => rows.join('\r\n') + '\r\n';

const STATIONS: Record<string, [string, number, number]> = {
  BR: ['Braga', 41.5474, -8.4345], NI: ['Nine', 41.4697, -8.5447], FA: ['Famalicão', 41.4096, -8.5281], LO: ['Lousado', 41.3527, -8.5306],
  GU: ['Guimarães', 41.4353, -8.2946], CA: ['Porto Campanhã', 41.148719, -8.584835], ES: ['Espinho', 41.0062, -8.6438],
  OV: ['Ovar', 40.8636, -8.6286], AV: ['Aveiro', 40.6436, -8.6406], MA: ['Marco de Canaveses', 41.1903, -8.1626], RE: ['Régua', 41.1582, -7.7892],
  VI: ['Viana do Castelo', 41.6945, -8.8318], LX: ['Lisboa', 38.714, -9.1226], SE: ['Setúbal', 38.5308, -8.8846],
};

function cp(trips: [id: string, route: string, stops: string[]][], start = 36000) {
  const times = (i: number) => `${Math.floor((start + i * 1800) / 3600)}:${String(((start + i * 1800) % 3600) / 60).padStart(2, '0')}:00`;
  return parseGtfs(
    zip({
      routes: file(['route_id,route_short_name,route_long_name,route_color', 'U,U,,', 'AP,AP,,', 'IC,IC,,']),
      stops: file(['stop_id,stop_name,stop_lat,stop_lon', ...Object.entries(STATIONS).map(([k, [n, la, lo]]) => `${k},"${n}",${la},${lo}`)]),
      calendar: file(['service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', 'S,1,1,1,1,1,1,1,20261201,20270131']),
      calendar_dates: file(['service_id,date,exception_type', 'S,20261225,2']),
      shapes: file(['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', ...trips.flatMap(([id, , s]) => s.map((k, i) => `${id},${STATIONS[k][1]},${STATIONS[k][2]},${i}`))]),
      trips: file(['route_id,service_id,trip_id,trip_headsign,shape_id', ...trips.map(([id, r]) => `${r},S,${id},"To, somewhere",${id}`)]),
      stop_times: file(['trip_id,arrival_time,departure_time,stop_id,stop_sequence', ...trips.flatMap(([id, , s]) => s.map((k, i) => `${id},${times(i)},${times(i)},${k},${i}`))]),
    }),
  );
}

const builder = new NetworkBuilder();
const ends = (day: Day, id: string): string[] | null => {
  const t = day.trips.find((x) => x.id === id);
  if (!t) return null;
  const p = day.patterns[t.pattern];
  const path = new Path(day.shapes[p.shape].pts);
  return p.visible.map((m) => Object.values(STATIONS).map(([n, la, lo]) => ({ n, d: distance([lo, la], path.at(m)) })).sort((a, b) => a.d - b.d)[0].n);
};

describe('CP lines at the edge of the Coverage Area', () => {
  const day = builder.build('2026-12-29', {
    cp: cp([
      ['braga', 'U', ['CA', 'LO', 'FA', 'NI', 'BR']],
      ['guimaraes', 'U', ['CA', 'LO', 'GU']],
      ['aveiro', 'U', ['AV', 'OV', 'ES', 'CA']],
      ['douro', 'U', ['RE', 'MA', 'CA']],
      ['alfa', 'AP', ['BR', 'NI', 'CA', 'ES', 'OV', 'AV', 'LX']],
      ['minho', 'U', ['NI', 'VI']],
      ['south', 'U', ['LX', 'SE']],
      ['short', 'U', ['FA', 'NI', 'BR']],
    ]),
  });

  it.each([
    ['braga', ['Porto Campanhã', 'Nine']],
    ['guimaraes', ['Porto Campanhã', 'Lousado']],
    ['aveiro', ['Ovar', 'Porto Campanhã']],
    ['douro', ['Marco de Canaveses', 'Porto Campanhã']],
    ['alfa', ['Nine', 'Ovar']],
    ['short', ['Famalicão', 'Nine']],
    ['minho', null],
    ['south', null],
  ])('%s shows %j', (id, expected) => expect(ends(day, id)).toEqual(expected));

  it('picks the model from the service', () => {
    const model = (id: string) => day.patterns[day.trips.find((t) => t.id === id)!.pattern].model;
    expect([model('alfa'), model('braga')]).toEqual(['alfa', 'cp3400']);
  });

  it('keeps quoted commas in names', () => expect(day.trips.find((t) => t.id === 'braga')!.headsign).toBe('To, somewhere'));
});

describe('choosing the trips of a day', () => {
  const g = cp([['late', 'U', ['CA', 'LO', 'FA', 'NI']]], 23.5 * 3600);

  it("includes the previous day's trips that run past midnight", () => {
    const trips = builder.build('2026-12-29', { cp: g }).trips.filter((t) => t.id === 'late');
    expect(trips.map((t) => t.dep[0]).sort((a, b) => a - b)).toEqual([-1800, 84600]);
  });

  it('leaves out a day the timetable cancels', () => {
    const only = builder.build('2026-12-26', { cp: g }).trips.filter((t) => t.id === 'late');
    expect(only.map((t) => t.dep[0])).toContain(84600);
  });

  it('reuses the same weekday when the timetable has expired, and says so', () => {
    const day = builder.build('2027-02-09', { cp: g });
    expect(day.trips.some((t) => t.id === 'late')).toBe(true);
    expect(JSON.stringify(day.notices)).toContain('2027-01-26');
    expect(new Date('2027-01-26').getUTCDay()).toBe(new Date('2027-02-09').getUTCDay());
  });

  it('still shows the rest when a timetable is missing', () => {
    const day = builder.build('2026-12-29', {});
    expect(day.patterns.map((p) => p.network)).toEqual(['metrobus', 'metrobus', ...Array(6).fill('tram')]);
    expect(day.notices).toHaveLength(4);
  });
});

describe('Metro routes on real track', () => {
  const tracer = new MetroTracer();
  // Line D through Trindade, where the other lines' platforms are closer to the station's point.
  const d: LonLat[] = [[-8.598464, 41.1653], [-8.604272, 41.16112], [-8.609141, 41.15722], [-8.609299, 41.15228], [-8.610945, 41.14858], [-8.610815, 41.14494], [-8.608646, 41.13764]];

  it('never doubles back', () => {
    const { shape } = tracer.trace('D', d);
    for (let i = 2; i < shape.pts.length; i++)
      expect(turn(bearing(shape.pts[i - 2], shape.pts[i - 1]), bearing(shape.pts[i - 1], shape.pts[i]))).toBeLessThan(70);
  });

  it('is underground at Marquês and in the open on the Luiz I bridge', () => {
    const { shape, at } = tracer.trace('D', d);
    const under = (m: number) => shape.tunnels.some(([a, b]) => a <= m && m <= b);
    expect(under(at[1])).toBe(true);
    expect(under(new Path(shape.pts).project([-8.609444, 41.13995]).m)).toBe(false);
  });

  it('turns line E round on platform 3 at Trindade', () => {
    const e: LonLat[] = [d[3], [-8.616, 41.1557], [-8.6284, 41.1605]];
    for (const turns of ['start', 'end'] as const) {
      const { shape, at } = tracer.trace('E', turns === 'start' ? e : [...e].reverse(), turns);
      const path = new Path(shape.pts);
      const [here, end] = turns === 'start' ? [at[0], 0] : [at[2], path.length];
      expect(distance(path.at(end), [-8.609348, 41.152228])).toBeLessThan(3);
      expect(Math.abs(here - end)).toBe(35);
      for (let i = 2; i < shape.pts.length; i++)
        expect(turn(bearing(shape.pts[i - 2], shape.pts[i - 1]), bearing(shape.pts[i - 1], shape.pts[i]))).toBeLessThan(70);
    }
  });

  it('uses a different track in each direction', () => {
    const out = new Path(tracer.trace('D', d).shape.pts);
    const back = tracer.trace('D', [...d].reverse()).shape.pts;
    const gap = back.map((p) => out.project(p).off).sort((a, b) => a - b)[back.length >> 1];
    expect(gap).toBeGreaterThan(1.5);
    expect(gap).toBeLessThan(15);
  });
});

describe('historic trams', () => {
  const day = new NetworkBuilder().build('2026-12-29', {});
  const runs = day.patterns.map((p, i) => ({ ...p, i })).filter((p) => p.network === 'tram');
  const names = (i: number) => day.patterns[i].stops.map((s) => day.stops[s].name);
  const trips = (i: number) => day.trips.filter((t) => t.pattern === i);
  const to = (line: string, headsign: string) => runs.find((p) => p.line === line && trips(p.i)[0].headsign === headsign)!;

  it('run on lines 1, 18 and 22, both ways', () => {
    expect(runs.map((p) => p.line).sort()).toEqual(['1', '1', '18', '18', '22', '22']);
    expect(names(to('1', 'Passeio Alegre').i)).toHaveLength(13);
    expect([names(to('22', 'Batalha').i)[0], names(to('22', 'Batalha').i).at(-1)]).toEqual(['Carmo', 'Batalha-Guindais']);
    expect(names(to('22', 'Carmo').i).at(-1)).toBe('Carmo');
  });

  it('keep to their track without doubling back between stops', () => {
    for (const p of runs) {
      p.at.slice(1).forEach((m, i) => expect(m).toBeGreaterThan(p.at[i]));
      const path = new Path(day.shapes[p.shape].pts);
      p.stops.forEach((s) => expect(path.project(day.stops[s].at).off).toBeLessThan(35));
      expect(path.length).toBeLessThan(p.line === '1' ? 5600 : p.line === '18' ? 6800 : 2000);
    }
  });

  it('stop at one place each way where the platforms face each other', () => {
    expect(to('1', 'Infante').stops[0]).toBe(to('1', 'Passeio Alegre').stops.at(-1));
  });

  it('follow the published hours, ending earlier in winter', () => {
    const { starts } = tramService('1', 'Infante', '2026-12-29');
    expect([starts[0], starts.at(-1)]).toEqual([9.5 * 3600, 19 * 3600 + 600]);
    expect(tramService('1', 'Infante', '2026-07-01').starts.at(-1)).toBe(20 * 3600 + 600);
    expect(tramService('22', 'Batalha', '2026-12-29').starts).toHaveLength(21);
  });
});

describe('metroBus', () => {
  it('runs every 10 minutes at weekday peaks, every 15 otherwise, from 06:30 to 22:00', () => {
    const work = metrobusDepartures('2026-12-29', false);
    const sunday = metrobusDepartures('2026-12-27', false);
    const gaps = (d: number[]) => new Set(d.slice(1).map((t, i) => (t - d[i]) / 60));
    expect(work[0]).toBe(6.5 * 3600);
    expect(work.at(-1)).toBeLessThanOrEqual(22 * 3600);
    expect([...gaps(work)].sort()).toEqual([10, 15]);
    expect([...gaps(sunday)]).toEqual([15]);
  });

  it('knows moveable holidays', () => {
    expect(isHoliday('2027-03-26')).toBe(true); // Good Friday
    expect(isHoliday('2027-05-27')).toBe(true); // Corpus Christi
    expect(isHoliday('2027-03-25')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

it("fills a gap in one UNIR company's calendar from an earlier week, and leaves the boats out", () => {
  const areas = ['ut1', 'ut4', 'ut6'];
  const g = parseGtfs(zip({
    routes: file(['route_id,route_short_name,route_color', ...areas.map((a) => `${a}r,${a},ff0000`)]),
    stops: file(['stop_id,stop_name,stop_lat,stop_lon', 'prg:mat:1,One,41.15,-8.60', 'prg:mat:2,Two,41.16,-8.60']),
    shapes: file(['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', 's,41.15,-8.6,1', 's,41.16,-8.6,2']),
    calendar: file(['service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', ...areas.map((a) => `${a}:U,1,1,1,1,1,0,0,20261201,20270131`)]),
    calendar_dates: file(['service_id,date,exception_type', 'ut4:U,20261229,2', 'ut4:U,20261222,2']),
    trips: file(['route_id,service_id,trip_id,trip_headsign,shape_id', ...areas.map((a) => `${a}r,${a}:U,${a}t,Two,s`)]),
    stop_times: file(['trip_id,arrival_time,departure_time,stop_id,stop_sequence', ...areas.flatMap((a) => [`${a}t,08:00:00,08:00:00,prg:mat:1,1`, `${a}t,08:05:00,08:05:00,prg:mat:2,2`])]),
  }));
  const day = new NetworkBuilder().build('2026-12-29', { unir: g });
  expect(day.trips.filter((t) => day.patterns[t.pattern].network === 'unir').map((t) => t.id)).toEqual(['ut1t', 'ut4t']);
  expect(day.stops['unir:mat-1'].name).toBe('One');
  expect(day.notices.filter((n) => n.kind === 'reused')).toEqual([{ kind: 'reused', timetable: 'UNIR (Gaia/Espinho)', date: '2026-12-29', used: '2026-12-15' }]);
});
