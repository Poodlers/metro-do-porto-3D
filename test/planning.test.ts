import { expect, it } from 'vitest';
import { Planner, type Question } from '../src/planner/planning.ts';
import { tripName, type Journey } from '../src/planner/journey.ts';
import { pack, unpack } from '../src/planner/walkfile.ts';
import { Walks } from '../src/planner/walking.ts';
import { distance, Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Network, Pattern } from '../src/shared/types.ts';

// One long street running east, with a point every kilometre or so. Everything stops along it.
const LAT = 41.15;
const x = (km: number): LonLat => [-8.7 + km / 83.83, LAT];
const street = new Walks(unpack(pack(Array.from({ length: 300 }, (_, i) => ({ name: 'Rua Longa', pts: [x(i / 10 - 10), x((i + 1) / 10 - 10)] as LonLat[] })))));

const H = 3600;
const noon = 12 * H;
type Line = { line: string; network: Network; stops: [id: string, km: number][]; /** Minutes between stops. */ ride: number; starts: number[] };
function dayOf(lines: Line[], date = '2026-12-29'): Day {
  const day: Day = { date, stops: {}, shapes: [], patterns: [], trips: [], notices: [] };
  for (const l of lines) {
    const pts = l.stops.map(([, km]) => x(km));
    const { cum } = new Path(pts);
    for (const [id, km] of l.stops) day.stops[id] = { id, name: id, network: l.network, at: x(km) };
    const pattern: Pattern = { line: l.line, name: l.line, color: '#000000', network: l.network, model: 'bus', shape: day.shapes.push({ pts, tunnels: [] }) - 1, stops: l.stops.map(([id]) => id), at: cum, visible: [0, cum.at(-1)!] };
    const index = day.patterns.push(pattern) - 1;
    for (const s of l.starts) {
      const times = l.stops.map((_, i) => s + i * l.ride * 60);
      day.trips.push({ id: `${l.line}-${s}`, pattern: index, headsign: 'East', arr: times, dep: times });
    }
  }
  return day;
}
const every = (minutes: number, from = 6 * H, to = 23 * H) => Array.from({ length: Math.floor((to - from) / 60 / minutes) }, (_, i) => from + i * minutes * 60);
const ask = (day: Day, q: Partial<Question> = {}, next?: Day) => new Planner(day, street, next).plan({ from: x(0), to: x(10), at: noon, ...q });
/** "walk wait 200 walk" */
const shape = (j: Journey) => j.legs.map((l) => (l.kind === 'ride' ? l.pattern.line : l.kind)).join(' ');
const lines = (js: Journey[]) => js.map((j) => j.legs.flatMap((l) => (l.kind === 'ride' ? [l.pattern.line] : [])).join('+'));

const direct: Line = { line: '200', network: 'stcp', stops: [['a', 0.3], ['b', 5], ['c', 9.8]], ride: 10, starts: every(15) };

it('walks to the stop, waits, rides and walks on', () => {
  const [j] = ask(dayOf([direct]));
  expect(shape(j)).toBe('walk wait 200 walk');
  expect(j.transfers).toBe(0);
  expect(j.metres).toBeGreaterThan(490);
  expect(j.metres).toBeLessThan(510);
  const ride = j.legs.find((l) => l.kind === 'ride')!;
  expect([ride.start, ride.end, ride.on, ride.off]).toEqual([noon + 15 * 60, noon + 35 * 60, 0, 2]);
  for (let i = 1; i < j.legs.length; i++) expect(j.legs[i].start).toBe(j.legs[i - 1].end);
});

it('does not send anyone out early to wait at the first stop', () => {
  const [j] = ask(dayOf([{ ...direct, starts: [noon + H] }]));
  const wait = j.legs.find((l) => l.kind === 'wait')!;
  expect(wait.end - wait.start).toBeLessThanOrEqual(180);
  expect(j.start).toBeGreaterThan(noon + 45 * 60);
});

const first: Line = { line: 'A', network: 'metro', stops: [['a1', 0.2], ['a2', 5]], ride: 6, starts: every(10) };
const second: Line = { line: '500', network: 'stcp', stops: [['b1', 5.2], ['b2', 9.9]], ride: 8, starts: every(12) };

it('changes from one line to another, walking between their stops', () => {
  const [j] = ask(dayOf([first, second]));
  expect(lines([j])).toEqual(['A+500']);
  expect(j.transfers).toBe(1);
  const between = j.legs.filter((l) => l.kind === 'walk')[1];
  expect([between.from.name, between.to.name]).toEqual(['a2', 'b1']);
  expect(between.metres).toBeGreaterThan(190);
});

it('offers a slower Journey if it has fewer transfers, but not one that is worse all round', () => {
  const slow: Line = { ...direct, line: 'slow', ride: 25 };
  const worse: Line = { ...direct, line: 'worse', ride: 40, stops: [['w1', 0.5], ['w2', 5], ['w3', 9.4]] };
  const js = ask(dayOf([first, second, slow, worse]));
  expect(lines(js).sort()).toEqual(['A+500', 'slow']);
  expect(js.length).toBeLessThanOrEqual(5);
});

it('also offers other lines that are nearly as good, but not the same way on another line', () => {
  const twin: Line = { ...direct, line: '201', starts: every(15, 6 * H + 300) };
  const other: Line = { ...direct, line: '300', network: 'unir', ride: 13, starts: every(15, 6 * H + 400), stops: [['u1', 0.35], ['u2', 5], ['u3', 9.7]] };
  expect(lines(ask(dayOf([direct, twin, other])))).toEqual(['201', '300']);
});

it('changes where two lines first meet, instead of riding on to come back', () => {
  const there: Line = { line: 'T', network: 'cp', stops: [['s', 0.2], ['m', 3], ['n', 5]], ride: 5, starts: [noon + 600] };
  // Starts at n, where T ends, and goes back through m towards the Destination.
  const back: Line = { line: 'B', network: 'cp', stops: [['n', 5], ['m', 3], ['z', -6]], ride: 5, starts: [noon + 3000] };
  const [j] = ask(dayOf([there, back]), { to: x(-6.1) });
  const [a, b] = j.legs.filter((l) => l.kind === 'ride');
  expect([a.stops[a.off].id, b.stops[b.on].id]).toEqual(['m', 'm']);
});

it('does not offer to leave far earlier only to arrive a little sooner', () => {
  const crawl: Line = { ...direct, line: 'early', ride: 34, starts: [noon + 600] };
  const quick: Line = { ...direct, line: 'quick', network: 'unir', stops: [['q1', 0.3], ['q2', 9.8]], ride: 25, starts: [noon + 3300] };
  expect(lines(ask(dayOf([crawl, quick])))).toEqual(['quick']);
});

it('leaves out the networks it is told to', () => {
  expect(lines(ask(dayOf([first, second, direct]), { without: ['stcp'] }))).toEqual([]);
});

it('offers walking all the way when that is under half an hour', () => {
  const js = ask(dayOf([direct]), { to: x(1.5) });
  expect(shape(js.find((j) => j.legs.length === 1)!)).toBe('walk');
  expect(ask(dayOf([]), { to: x(4) })).toEqual([]);
});

it('counts on a late Trip being late, and catches what it makes possible', () => {
  const day = dayOf([direct]);
  const missed = day.trips.find((t) => t.dep[0] === noon)!;
  const [j] = ask(day, { late: { [tripName(missed)]: 8 * 60 } });
  const ride = j.legs.find((l) => l.kind === 'ride')!;
  expect([ride.start, ride.late]).toEqual([noon + 8 * 60, 480]);
});

it('arrives by the time asked for, leaving as late as it can', () => {
  const [j] = ask(dayOf([direct]), { at: 15 * H, arriveBy: true });
  expect(j.end).toBeLessThanOrEqual(15 * H);
  // The 14:45 would only get there at 15:07.
  expect(j.legs.find((l) => l.kind === 'ride')!.start).toBe(14 * H + 30 * 60);
});

it('goes on past midnight with the next day\'s Trips', () => {
  const night = { ...direct, starts: [10 * 60] };
  const [j] = ask(dayOf([]), { at: 23.9 * H }, dayOf([night], '2026-12-30'));
  expect(j.legs.find((l) => l.kind === 'ride')!.start).toBe(24 * H + 10 * 60);
});

it('says nothing when there is no way', () => {
  expect(ask(dayOf([]))).toEqual([]);
});

it('ends each walk at the sign of its stop', () => {
  const [j] = ask(dayOf([first, second]));
  const walk = j.legs[0];
  expect(walk.kind === 'walk' && distance(walk.pts.at(-1)!, walk.to.at)).toBeLessThan(1);
});
