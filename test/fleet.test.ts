import { describe, expect, it } from 'vitest';
import { Fleet, predict, progress, carrier, type Vehicle } from '../src/client/fleet.ts';
import type { BusReport, Day, Live, LonLat, Network, Pattern } from '../src/shared/types.ts';
import { Path } from '../src/shared/geo.ts';

const street = (lat: number): LonLat[] => Array.from({ length: 41 }, (_, i) => [-8.65 + i * 0.001, lat]);
const shapes = [street(41.15), [...street(41.15)].reverse(), street(41.16), street(41.17)].map((pts) => ({ pts, tunnels: [[500, 900]] as [number, number][] }));
const length = new Path(shapes[0].pts).length;
const pattern = (shape: number, network: Network, line: string): Pattern => ({
  line, name: line, color: '#123456', network, model: 'bus', shape, stops: ['a', 'b', 'c'], at: [0, length / 2, length], visible: [0, length],
});
const times = (start: number) => [start, start + 300, start + 600];
const trip = (id: string, p: number, start: number) => ({ id, pattern: p, headsign: `to ${id}`, arr: times(start), dep: times(start) });
const day: Day = {
  date: '2026-12-29', notices: [], shapes,
  stops: Object.fromEntries(['a', 'b', 'c'].map((id, i) => [id, { id, name: id.toUpperCase(), network: 'stcp', at: [-8.65 + i * 0.02, 41.15] }])),
  patterns: [pattern(0, 'stcp', '200'), pattern(1, 'stcp', '200'), pattern(2, 'cp', 'U'), pattern(3, 'metrobus', 'metroBus')],
  trips: [
    trip('200_0_1|350|D1|T1|N1', 0, 1000), trip('200_0_1|350|D1|T1|N3', 0, 3000), trip('200_1_1|350|D1|T1|N2', 1, 1000),
    trip('train', 2, 1000), trip('mb', 3, 1000),
  ],
};
const EPOCH = 1e12;
const bus = (over: Partial<BusReport> = {}): BusReport => ({
  id: '3518', line: '200', direction: '0', trip: '200_0_1|355|D6|T1|N1', at: [-8.645, 41.15], speed: 6, heading: 90, time: EPOCH, ...over,
});
const live = (reports: BusReport[], delays: Live['cp']['reports'] = []): Live => ({
  stcp: { ok: reports.length > 0, reports }, unir: { ok: false, reports: [] }, cp: { ok: delays.length > 0, reports: delays },
});
const unirDay: Day = {
  ...day,
  patterns: [0, 1].flatMap((dir) => ['[AAA]ln:5001:0', '[BBB]ln:8027:0'].map((l) => ({ ...pattern(dir, 'unir', l), name: l.slice(8, 12) }))),
  trips: [
    trip('[ED1][AAA]U:5001:0:1:0016', 0, 1000), trip('[ED1][BBB]U:8027:0:1:0016', 1, 1000),
    trip('[ED1][AAA]U:5001:0:2:0016', 2, 1000), trip('[ED1][BBB]U:8027:0:2:0016', 3, 1000),
  ],
};
const unir = (over: Partial<BusReport> = {}): Live => ({
  ...live([]),
  unir: { ok: true, reports: [{ id: '[AAA]3126', line: '[AAA]ln:5001:0', direction: '1', trip: '[ED2][AAA]U:5001:0:2:0016', at: [-8.635, 41.15], speed: 6, time: EPOCH, ...over }] },
});
const keys = (f: Fleet, now: number) => f.update(now, EPOCH).map((v) => `${v.network}${v.live ? '*' : ''}`).sort();

describe('what is on the map', () => {
  it('follows the timetable when nothing is Live', () => {
    const f = new Fleet(day);
    expect(keys(f, 1200)).toEqual(['cp', 'metrobus', 'stcp', 'stcp']);
    expect(keys(f, 2500)).toEqual([]);
  });

  it('shows only Live buses while the feed works, and scheduled ones again when it drops', () => {
    const f = new Fleet(day);
    f.report(live([bus()]), 1200, EPOCH);
    expect(keys(f, 1200)).toEqual(['cp', 'metrobus', 'stcp*']);
    f.report(live([]), 1230, EPOCH + 30_000);
    expect(keys(f, 1230)).toEqual(['cp', 'metrobus', 'stcp', 'stcp']);
  });

  it('matches a bus to its own trip although the calendar part differs', () => {
    const f = new Fleet(day);
    f.report(live([bus({ trip: '200_0_1|355|D6|T1|N3' })]), 1200, EPOCH);
    expect(f.update(1200, EPOCH).find((v) => v.live)!.trip.id).toBe('200_0_1|350|D1|T1|N3');
  });

  it('gives a Live bus the model of its own type, and any other the usual one', () => {
    const f = new Fleet(day);
    const model = (id: string) => {
      f.report(live([bus({ id })]), 1200, EPOCH);
      return f.update(1200, EPOCH).find((v) => v.fleetNumber === id)!.model;
    };
    expect(['2965', '1105', '1832', '1392', '3518', '9999'].map(model)).toEqual(['doubledecker', 'articulated', 'mini', 'ecity', 'bus', 'bus']);
    expect(new Fleet(day).update(1200, EPOCH).find((v) => v.network === 'stcp')!.model).toBe('bus');
  });

  it('matches an unknown trip by direction and time', () => {
    const f = new Fleet(day);
    f.report(live([bus({ trip: '200_1_9|355|D6|T8|N8', direction: '1', heading: 270 })]), 1200, EPOCH);
    expect(f.update(1200, EPOCH).find((v) => v.live)!.trip.id).toBe('200_1_1|350|D1|T1|N2');
  });

  it('matches by start time first, across midnight too, and then knows how late the bus is', () => {
    const f = new Fleet(day);
    f.report(live([bus({ trip: '200_0_1|355|D6|T8|N9', start: 3000 + 86400 })]), 3400, EPOCH);
    const v = f.update(3400, EPOCH).find((x) => x.live)!;
    expect(v).toMatchObject({ fleetNumber: '3518', trip: { id: '200_0_1|350|D1|T1|N3' } });
    // A quarter of the way to B, which is 75 s into the trip, 400 s after it started.
    expect(v.late).toBeGreaterThan(300);
    expect(v.late).toBeLessThan(350);
  });

  it('does not take a trip name for certain when the start time contradicts it', () => {
    const f = new Fleet(day);
    f.report(live([bus({ start: 2100 })]), 1200, EPOCH);
    expect(f.update(1200, EPOCH).find((v) => v.live)!.late).toBeUndefined();
  });

  it("finds tonight's trip although last night's has the same name", () => {
    const again = { ...day.trips[0], arr: times(1000 - 86400), dep: times(1000 - 86400) };
    const f = new Fleet({ ...day, trips: [...day.trips, again] });
    f.report(live([bus()]), 1200, EPOCH);
    expect(f.update(1200, EPOCH).find((v) => v.live)!.trip.dep[0]).toBe(1000);
  });

  it('does not claim to know the delay of a bus whose trip it had to guess', () => {
    const f = new Fleet(day);
    f.report(live([bus({ trip: '200_1_9|355|D6|T8|N8', direction: '1', heading: 270 })]), 1200, EPOCH);
    expect(f.update(1200, EPOCH).find((v) => v.live)!.late).toBeUndefined();
  });

  it('replaces scheduled metroBuses when a bus of an unknown line runs on their lanes', () => {
    const f = new Fleet(day);
    f.report(live([bus({ line: 'MB1', trip: 'x', at: [-8.645, 41.17] })]), 1200, EPOCH);
    expect(keys(f, 1200)).toEqual(['cp', 'metrobus*']);
  });

  it('drops a bus that goes silent', () => {
    const f = new Fleet(day);
    f.report(live([bus()]), 1200, EPOCH);
    expect(f.update(1600, EPOCH + 400_000).some((v) => v.live)).toBe(false);
  });

  it('uses the delay at the stop a train is heading for', () => {
    // Due at a, b and c at 1000, 1300 and 1600.
    const late = (now: number) => {
      const f = new Fleet(day);
      f.report(live([], [{ trip: 'train', delay: 0, stops: { a: 0, b: 60, c: 180 }, time: EPOCH }]), now, EPOCH);
      return f.update(now, EPOCH).find((v) => v.network === 'cp')!.late;
    };
    expect([990, 1200, 1350, 1370, 1700].map(late)).toEqual([0, 60, 60, 180, 180]);
  });

  it('runs a late train late, and lets a new delay in gradually', () => {
    const f = new Fleet(day);
    const train = (now: number) => f.update(now, EPOCH).find((v) => v.network === 'cp')!;
    const onTime = train(1200).motion.m;
    f.report(live([], [{ trip: 'train', delay: 60, time: EPOCH }]), 1200, EPOCH);
    expect(train(1260)).toMatchObject({ live: true, late: 60 });
    expect(train(1260).motion.m).toBeCloseTo(onTime, 0);
    f.report(live([], [{ trip: 'train', delay: 120, time: EPOCH }]), 1260, EPOCH);
    let m = train(1260).motion.m;
    for (let t = 1261; t < 1420; t++) {
      const next = train(t).motion.m;
      expect(next).toBeGreaterThanOrEqual(m);
      m = next;
    }
    expect(train(1420).late).toBe(120);
  });
});

describe('UNIR', () => {
  it('matches a bus to its trip although the timetable is of another edition', () => {
    const f = new Fleet(unirDay);
    f.report(unir(), 1200, EPOCH);
    const v = f.update(1200, EPOCH).find((x) => x.live)!;
    expect(v).toMatchObject({ fleetNumber: '3126', trip: { id: '[ED1][AAA]U:5001:0:2:0016' } });
    expect(v.late).toBeDefined();
  });

  it('does not believe a bus to be an hour early or late', () => {
    const f = new Fleet(unirDay);
    f.report(unir(), 1200 + 3600, EPOCH);
    expect(f.update(1200 + 3600, EPOCH).find((v) => v.live)!.late).toBeUndefined();
  });

  it('keeps the timetable for companies that say nothing', () => {
    const f = new Fleet(unirDay);
    f.report(unir(), 1200, EPOCH);
    expect(f.update(1200, EPOCH).map((v) => `${v.pattern.name}${v.live ? '*' : ''}`).sort()).toEqual(['5001*', '8027', '8027']);
  });

  it('guesses the trip by direction when it is not in the timetable', () => {
    const f = new Fleet(unirDay);
    f.report(unir({ trip: '[ED1][AAA]X:5001:0:2:0017' }), 1200, EPOCH);
    const v = f.update(1200, EPOCH).find((x) => x.live)!;
    expect(v.trip.id).toBe('[ED1][AAA]U:5001:0:2:0016');
    expect(v.late).toBeUndefined();
  });

  it("puts a Live bus's lateness into the arrivals at a stop", () => {
    const f = new Fleet(unirDay);
    // Three quarters of the way to B, where the timetable has it at 1225.
    f.report(unir({ at: [-8.615, 41.15] }), 1400, EPOCH);
    const list = f.departures('b', 1400, 9);
    expect(list.filter((d) => d.live)).toHaveLength(1);
    expect(list.find((d) => d.live)).toMatchObject({ line: '5001' });
    expect(list.find((d) => d.live)!.in).toBeGreaterThan(30);
  });
});

describe('progress between stops', () => {
  const at = (now: number) => {
    const f = new Fleet(day);
    return progress(f.update(now, EPOCH).find((v) => v.network === 'cp')!, day);
  };

  it('fills towards the next stop', () => {
    const [a, b] = [at(1100), at(1200)];
    expect(a).toMatchObject({ from: 'A', to: 'B', atStop: false });
    expect(b.share).toBeGreaterThan(a.share);
    expect(b.left).toBeLessThan(a.left);
    expect(b.ahead.map((s) => s.name)).toEqual(['B', 'C']);
    // The time shown is when it really pulls in.
    expect(at(1200 + b.ahead[0].in - 2).atStop).toBe(false);
    expect(at(1200 + b.ahead[0].in + 1)).toMatchObject({ atStop: true, from: 'B' });
  });

  it('empties at a stop and lists it as now', () => {
    const p = at(1295);
    expect(p).toMatchObject({ from: 'B', to: 'C', share: 0, atStop: true });
    expect(p.ahead[0].in).toBe(0);
    expect(p.ahead[1].in).toBeGreaterThan(60);
  });

  it('is full at the end of the line', () => {
    expect(at(1610)).toMatchObject({ share: 1, atStop: true, ahead: [{ name: 'C', in: 0 }] });
  });
});

it('lists the next departures from a stop, soonest first', () => {
  const list = new Fleet(day).departures('b', 1200, 9);
  expect(list.map((d) => d.in)).toEqual([100, 100, 100, 100, 2100]);
});

describe('the vehicle behind an arrival', () => {
  const bus = (reported: string, network = 'stcp') => ({ key: reported, network, reported, trip: { id: reported } }) as Vehicle;
  const who = (trip: string, ...running: string[]) => {
    const c = carrier({ trip }, running.map((r) => bus(r)));
    return c && [c.vehicle.key, c.before];
  };

  it('is the one running that trip, whatever the calendar in its name', () => {
    expect(who('200_0_2|355|D6|T3|N11', '200_0_1|355|D6|T3|N10', '200_0_2|350|D1|T3|N11')).toEqual(['200_0_2|350|D1|T3|N11', false]);
  });

  it('is otherwise the one on the same duty, up to two trips earlier', () => {
    expect(who('200_0_2|355|D6|T3|N11', '200_0_2|355|D6|T3|N9', '200_0_1|355|D6|T3|N10')).toEqual(['200_0_1|355|D6|T3|N10', true]);
    expect(who('200_0_2|355|D6|T3|N11', '200_0_1|355|D6|T3|N8')).toBeNull();
    expect(who('200_0_2|355|D6|T3|N11', '200_0_1|355|D6|T3|N12')).toBeNull();
    expect(who('200_0_2|355|D6|T3|N11', '200_0_1|355|D6|T13|N10', '201_0_1|355|D6|T3|N10')).toBeNull();
    expect(who('', '200_0_1|355|D6|T3|N10')).toBeNull();
  });

  it('is found for every network from the timetable, unless its trip is a guess', () => {
    const f = new Fleet(day);
    const running = f.update(1200, EPOCH);
    const due = f.departures('b', 1200, 9);
    const found = due.map((a) => carrier(a, running));
    expect(found.filter(Boolean).length).toBeGreaterThan(0);
    found.forEach((c, i) => c && expect([c.vehicle.trip, c.before]).toEqual([due[i].trip, false]));
    expect(carrier(due[0], running.map((v) => ({ ...v, guessed: true })))).toBeNull();
  });
});

describe('for the Trip Planner', () => {
  it('tells how late each Trip on the road is, by name', () => {
    const f = new Fleet(day);
    f.report(live([bus()], [{ trip: 'train', delay: 120, time: EPOCH }]), 1200, EPOCH);
    f.update(1200, EPOCH);
    const late = f.lateness(1200);
    expect(late['train@1000']).toBe(120);
    expect(Object.keys(late).sort()).toEqual(['200_0_1|350|D1|T1|N1@1000', 'train@1000']);
  });

  it('predicts the very bus when it is known, and the usual one when it is not', () => {
    const f = new Fleet(day);
    f.report(live([bus({ id: '1335' })]), 1200, EPOCH);
    const running = f.update(1200, EPOCH);
    const [now, later, other] = [day.trips[0], day.trips[1], day.trips[2]];
    expect(predict(now, day.patterns[0], running)).toMatchObject({ model: 'zhongtong', fleetNumber: '1335' });
    // Two Trips on, on the same duty.
    expect(predict(later, day.patterns[0], running).model).toBe('zhongtong');
    expect(predict({ ...other, id: '300_0_1|1|D1|T9|N1' }, day.patterns[1], running)).toEqual({ model: 'bus' });
  });
});

describe('how late the next trips of a bus will be', () => {
  const EXTRA: Day = { ...day, trips: [...day.trips, trip('200_1_1|350|D1|T7|N2', 1, 1900), trip('200_0_1|350|D1|T7|N1', 0, 1000), trip('200_0_1|350|D1|T7|N3', 0, 4000), trip('200_1_1|350|D1|T7|N4', 1, 4700)] };
  const on = (time: number, lng: number) => {
    const f = new Fleet(EXTRA);
    f.report(live([bus({ trip: '200_0_1|355|D6|T7|N1', at: [lng, 41.15] })]), time, EPOCH);
    f.update(time, EPOCH);
    return f.lateness(time);
  };

  it('knows a bus that is still on its trip before, which its break makes up for', () => {
    // Half way at 1600, where it was due at 1300: five minutes late. It has 300 s of break before the next.
    const late = on(1600, -8.63);
    expect(late['200_0_1|350|D1|T7|N1@1000']).toBeGreaterThan(200);
    expect(late['200_1_1|350|D1|T7|N2@1900']).toBeGreaterThanOrEqual(0);
    expect(late['200_1_1|350|D1|T7|N2@1900']).toBeLessThan(100);
    expect(late['200_0_1|350|D1|T7|N3@4000']).toBe(0);
  });

  it('carries over what the break does not make up for', () => {
    expect(on(2200, -8.63)['200_1_1|350|D1|T7|N2@1900']).toBeGreaterThan(400);
  });

  it('says nothing of trips further ahead than the bus can be trusted to make', () => {
    expect(Object.keys(on(1600, -8.63))).not.toContain('200_1_1|350|D1|T7|N4@4700');
  });
});

describe('many stops at once', () => {
  it('have the same next departure as each has alone', () => {
    const f = new Fleet(day);
    f.report(live([bus()], [{ trip: 'train', delay: 120, time: EPOCH }]), 1200, EPOCH);
    f.update(1200, EPOCH);
    const next = f.nextDepartures(['a', 'b', 'c'], 1200);
    for (const id of ['a', 'b', 'c']) expect(next.get(id)).toEqual(f.departures(id, 1200, 1)[0]);
    expect(next.get('b')!.in).toBeLessThan(200);
  });

  it('say nothing of a stop where nothing leaves in the next three hours', () => {
    expect([...new Fleet(day).nextDepartures(['a', 'b', 'c'], 50_000)]).toEqual([]);
  });

  it('list the lines that call there, each once, in order', () => {
    const f = new Fleet(day);
    expect(f.linesAt(['b']).get('b')).toEqual([
      { line: '200', color: '#123456' }, { line: 'metroBus', color: '#123456' }, { line: 'U', color: '#123456' },
    ]);
    expect(f.linesAt(['nowhere']).get('nowhere')).toBeUndefined();
  });
});
