import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { guaranteedOn, readRuling } from '../src/timetables/cpstrike.ts';
import { parseGtfs } from '../src/timetables/gtfs.ts';
import { makePdf, type Words } from './pdf.ts';

const PUBLISHED = '2026-12-14';
const DECISION = 'IV - DECISÃO Circulam os comboios do anexo.';

/** The decision, then a page of the list per section: rows of a train's numbers, its mark on each day, and a note. */
function ruling(sections: { name: string; days?: string[]; rows: string[][]; sums?: [string, ...number[]][] }[], decision = DECISION): Uint8Array {
  return makePdf([[{ s: decision, size: 9, x: 50, y: 700 }], ...sections.map(({ name, days = ['18-dez'], rows, sums = [] }): Words[] => {
    const word = (s: string, x: number, y: number) => ({ s, x, y, size: 7 });
    return [
      word(name, 250, 800), word('Número', 100, 780), word('Número', 140, 780), ...days.map((d, i) => word(d, 300 + 50 * i, 777)),
      ...rows.flatMap(([a, b, ...marks], r) => [word(a, 100, 760 - 10 * r), word(b, 140, 760 - 10 * r), ...marks.map((m, i) => word(m, 305 + 50 * i, 760 - 10 * r)).filter((w) => w.s)]),
      ...sums.flatMap(([label, ...values], r) => [word(label, 200, 400 - 10 * r), ...values.map((v, i) => word(String(v), 307 + 50 * i, 400 - 10 * r))]),
    ];
  })]);
}
const sums = (planned: number, affected: number, run: number): [string, ...number[]][] => [['Comboios Programados', planned], ['Comboios Afectados', affected], ['Comboios SM', run]];

describe('reading a ruling on the minimum service', () => {
  it('takes the trains marked for each day, both numbers of those with two, and the parts some are cut to', async () => {
    const days = await readRuling([ruling([
      { name: 'URBANOS LISBOA', rows: [['18000', '0', 'SM']] },
      { name: 'URBANOS PORTO', days: ['31-dez', '1-jan'], rows: [['15400', '0', 'SM', ''], ['15613', '15612', 'SM', 'SM'], ['15901', '0', '', 'SM', 'SM apenas entre Aveiro-Porto Campanhã']] },
    ])], PUBLISHED);
    const part = { 15901: ['Aveiro', 'Porto Campanhã'] };
    expect(days).toEqual({
      '2026-12-31': { urban: { all: true, run: [['15400'], ['15613', '15612']], cut: [], part } },
      '2027-01-01': { urban: { all: true, run: [['15613', '15612'], ['15901']], cut: [], part } },
    });
  });

  it('checks the sums', async () => {
    const list = (...s: [number, number, number]) => readRuling([ruling([{ name: 'REGIONAL', rows: [['800', '0', 'SM'], ['801', '0', 'Greve'], ['802', '0', '']], sums: sums(...s) }])], PUBLISHED);
    expect((await list(3, 3, 1))['2026-12-18'].regional).toMatchObject({ all: true, run: [['800']] });
    expect((await list(3, 2, 1))['2026-12-18'].regional).toMatchObject({ all: false, cut: [['801']] });
    // One is stopped, but not said which.
    expect(await list(4, 3, 1)).toEqual({});
    await expect(list(3, 3, 2)).rejects.toThrow(/in the sum/);
  });

  it('refuses a list the decision departs from, and finds none in words alone', async () => {
    const list = [{ name: 'REGIONAL', rows: [['800', '0', 'SM']] }];
    await expect(readRuling([ruling(list, 'DECISÃO Os do anexo, com exceção dos seguintes: 800')], PUBLISHED)).rejects.toThrow(/departs/);
    await expect(readRuling([ruling(list, 'x')], PUBLISHED)).rejects.toThrow(/could not be read/);
    expect(await readRuling([ruling([])], PUBLISHED)).toEqual({});
    expect(Object.keys(await readRuling([ruling(list, `Noutro caso decidiu-se não fixar serviços mínimos. ${DECISION}`)], PUBLISHED))).toHaveLength(1);
  });
});

describe('the trains of a strike day', () => {
  const STOPS = [['av', 'Aveiro'], ['ca', 'Porto Campanhã'], ['le', 'Leça do Balio']];
  const trains = [['120', 'AP'], ['800', 'R'], ['801', 'IR'], ['15400', 'U'], ['15613', 'U'], ['15901', 'U']];
  const g = parseGtfs(zipSync(Object.fromEntries(Object.entries({
    routes: ['route_id,route_short_name,route_color', ...['AP', 'R', 'IR', 'U'].map((r) => `${r},${r},`)],
    stops: ['stop_id,stop_name,stop_lat,stop_lon', ...STOPS.map(([id, name], i) => `${id},${name},41.15,${-8.65 + i / 50}`)],
    calendar: ['service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', 'S,1,1,1,1,1,1,1,20260101,20271231'],
    trips: ['trip_id,route_id,service_id,trip_headsign,shape_id', ...trains.map(([n, r]) => `${n}_20261213,${r},S,Leça do Balio,`)],
    stop_times: ['trip_id,stop_sequence,stop_id,arrival_time,departure_time', ...trains.flatMap(([n]) => ['12:00:00', '12:10:00', '12:15:00'].map((x, i) => `${n}_20261213,${i},${STOPS[i][0]},${x},${x}`))],
  }).map(([k, v]) => [`${k}.txt`, strToU8(v.join('\n'))]))));
  const DATE = '2026-12-18';
  const numbers = (s: ReturnType<typeof guaranteedOn>) => s?.trips.map((t) => t.id.split('_')[0]);

  it('are those guaranteed, with the services the ruling leaves out as usual but said to be unsure', () => {
    const day = guaranteedOn(g, DATE, { [DATE]: { urban: { all: true, run: [['15612', '15613'], ['15901']], cut: [], part: { 15901: ['Aveiro', 'Porto Campanhã'] } } } });
    expect(numbers(day)).toEqual(['120', '800', '801', '15613', '15901']);
    expect(day!.trips.at(-1)).toMatchObject({ headsign: 'Porto Campanhã', stops: [expect.stringContaining('av'), expect.stringContaining('ca')] });
    expect(day!.notice.en).toContain('No long-distance or regional trains are guaranteed');
  });

  it('are all but those stopped when the strike touches only some, and leave out one cut to a part that is unclear', () => {
    expect(numbers(guaranteedOn(g, DATE, { [DATE]: { regional: { all: false, run: [['800']], cut: [['801']], part: {} } } }))).toEqual(['120', '800', '15400', '15613', '15901']);
    expect(numbers(guaranteedOn(g, DATE, { [DATE]: { urban: { all: true, run: [['15400'], ['15901']], cut: [], part: { 15901: null } } } }))).toEqual(['120', '800', '801', '15400']);
  });

  it('are not known when the list is of another timetable, or there is none', () => {
    expect(guaranteedOn(g, DATE, { [DATE]: { urban: { all: true, run: [['1'], ['15400']], cut: [], part: {} } } })).toBeUndefined();
    expect(guaranteedOn(g, DATE, {})).toBeUndefined();
  });
});
