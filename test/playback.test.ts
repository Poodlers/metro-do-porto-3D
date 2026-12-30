import { expect, it } from 'vitest';
import type { Journey, Leg, RideLeg, Spot } from '../src/planner/journey.ts';
import { isUnder, scriptOf, type Act, type Script } from '../src/planner/script.ts';

const spot = (name: string): Spot => ({ name, at: [-8.6, 41.15] });
const walk = (start: number, end: number): Leg => ({ kind: 'walk', start, end, from: spot('a'), to: spot('b'), metres: (end - start) * 1.3, pts: [[-8.6, 41.15], [-8.59, 41.15]] });
const wait = (start: number, end: number): Leg => ({ kind: 'wait', start, end, at: spot('b') });
const ride = (start: number, end: number, tunnels: [number, number][] = []): RideLeg => ({
  kind: 'ride', start, end, on: 0, off: 1, shift: 0, stops: [], shape: { pts: [], tunnels },
  trip: { id: 'x', pattern: 0, headsign: '', arr: [start, end], dep: [start, end] },
  pattern: { line: 'x', name: 'x', color: '', network: 'metro', model: 'eurotram', shape: 0, stops: [], at: [500, 3000], visible: [0, 3000] },
});
const journey = (...legs: Leg[]): Journey => ({ id: 'j', start: legs[0].start, end: legs.at(-1)!.end, metres: 0, transfers: 0, legs });
const NINE = 9 * 3600;
const min = (m: number) => NINE + m * 60;
const simple = journey(walk(min(0), min(4)), wait(min(4), min(7)), ride(min(7), min(20)), walk(min(20), min(23)));

/** Between getting on and off: moving, skipping ahead and standing at stops. */
const UNDER_WAY: Act[] = ['ride', 'skip', 'call'];
/** What happens, in order; all that happens under way counts as one. */
const acts = (s: Script): Act[] => s.beats.map((b) => (UNDER_WAY.includes(b.act) ? 'ride' : b.act)).filter((a, i, all) => a !== 'ride' || all[i - 1] !== 'ride');
/** A ride of some stops, some minutes apart. */
const calling = (start: number, stops: number, apart: number, names: string[] = [], line = 'x'): RideLeg => {
  const times = Array.from({ length: stops + 1 }, (_, i) => start + i * apart * 60);
  const at = times.map((_, i) => 200 + i * apart * 500);
  return {
    ...ride(start, times.at(-1)!), off: stops, stops: times.map((_, i) => ({ id: `${i}`, name: names[i] ?? `Stop ${i}`, at: [-8.6, 41.15] })),
    trip: { id: 'x', pattern: 0, headsign: '', arr: times, dep: times },
    pattern: { line, name: line, color: '', network: 'metro', model: 'eurotram', shape: 0, stops: times.map((_, i) => `${i}`), at, visible: [0, at.at(-1)!] },
  };
};
const calls = (s: Script) => s.beats.filter((b) => b.act === 'call').map((b) => b.stop);
const lasting = (s: Script, act: Act, n = 0) => s.beats.filter((b) => b.act === act)[n].length;

it('tells the whole Journey in order', () => {
  expect(acts(scriptOf(simple))).toEqual(['walk', 'greet', 'wait', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'walk', 'cheer']);
});

it('goes down to an underground stop, and comes up from one', () => {
  const s = scriptOf(journey(walk(min(0), min(4)), wait(min(4), min(7)), ride(min(7), min(20), [[400, 600]]), walk(min(20), min(23))));
  expect(acts(s)).toEqual(['walk', 'greet', 'down', 'wait', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'walk', 'cheer']);
  const both = scriptOf(journey(ride(min(7), min(20), [[2900, 3100]]), walk(min(20), min(23))));
  expect(acts(both)).toEqual(['greet', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'up', 'walk', 'cheer']);
});

it('runs the clock from the start of the Journey to its end, never backwards', () => {
  const s = scriptOf(simple);
  expect(s.at(0).clock).toBe(min(0));
  expect(s.at(s.length).clock).toBe(min(23));
  let last = 0;
  for (let t = 0; t <= s.length; t += 0.05) {
    const { clock } = s.at(t);
    expect(clock).toBeGreaterThanOrEqual(last);
    last = clock;
  }
});

it('has him aboard exactly while the Vehicle runs', () => {
  const s = scriptOf(simple);
  for (let t = 0; t < s.length; t += 0.1) {
    const { clock, beat } = s.at(t);
    if (clock > min(7) + 1 && clock < min(20) - 1) expect(['sit', 'gaze', 'out', ...UNDER_WAY, 'alight']).toContain(beat.act);
    if (beat.act === 'board') expect(clock).toBe(min(7));
    // He gets off once it stands, which may be a little before the time it is due.
    if (beat.act === 'alight') expect(clock).toBeGreaterThan(min(12));
  }
});

it('takes one or two minutes, and waits of any length about five seconds', () => {
  const long = journey(walk(min(0), min(12)), wait(min(12), min(40)), ride(min(40), min(110)), walk(min(110), min(113)), wait(min(113), min(125)), ride(min(125), min(170)), walk(min(170), min(182)));
  for (const s of [scriptOf(simple), scriptOf(long)]) {
    expect(s.length).toBeGreaterThan(45);
    expect(s.length).toBeLessThan(121);
    expect(lasting(s, 'wait')).toBeGreaterThan(3);
    expect(lasting(s, 'wait')).toBeLessThan(7);
  }
});

it('speeds up long rides the most', () => {
  const s = scriptOf(journey(ride(min(0), min(5)), walk(min(5), min(8)), wait(min(8), min(10)), ride(min(10), min(60))));
  const speed = (minutes: number, n: number) => (minutes * 60) / lasting(s, 'ride', n);
  expect(speed(50, 1)).toBeGreaterThan(speed(5, 0) * 3);
});

it('finds the moment for a time on the timeline', () => {
  const s = scriptOf(simple);
  for (const clock of [min(0), min(2), min(6), min(13), min(22), min(23)]) expect(s.at(s.when(clock)).clock).toBeCloseTo(clock, 0);
  expect(s.at(s.when(min(13))).beat.act).toBe('ride');
});

it('tells a Journey on foot', () => {
  expect(acts(scriptOf(journey(walk(min(0), min(15)))))).toEqual(['walk', 'cheer']);
});

it('shows every stop of a short ride, and at which one it stands', () => {
  const s = scriptOf(journey(calling(min(0), 5, 2)));
  expect(calls(s)).toEqual([1, 2, 3, 4]);
  const third = s.beats.find((b) => b.stop === 3)!;
  expect(third.end).toBe(min(6));
  expect(third.length).toBeGreaterThan(1);
});

it('shows the first stop of a long ride and some of the rest, in no more than two minutes', () => {
  const long = scriptOf(journey(walk(min(0), min(5)), calling(min(5), 40, 2), walk(min(85), min(90)), wait(min(90), min(95)), calling(min(95), 25, 3), walk(min(170), min(175))));
  expect(long.length).toBeLessThanOrEqual(121);
  const first = calls(long).slice(0, calls(long).indexOf(1, 1));
  expect(first[0]).toBe(1);
  expect(first.length).toBeGreaterThan(2);
  expect(first.at(-1)).toBeGreaterThan(25);
});

it('comes into every stop at a believable speed, however far apart they are', () => {
  for (const apart of [1, 2, 8]) {
    const s = scriptOf(journey(calling(min(0), 4, apart)));
    s.beats.forEach((b, i) => {
      if (b.act !== 'call' && b.act !== 'alight') return;
      const before = s.beats[i - 1];
      expect(before.act).toBe('ride');
      expect((before.end - before.start) / before.length).toBeLessThanOrEqual(3);
    });
  }
});

it('sets off while he sits down, and shows the window longest on the first ride', () => {
  const s = scriptOf(journey(calling(min(0), 3, 2), wait(min(6), min(8)), calling(min(8), 3, 2)));
  const sit = s.beats.find((b) => b.act === 'sit')!;
  expect([sit.start, sit.end > sit.start]).toEqual([min(0), true]);
  const look = (n: number) => (['sit', 'gaze', 'out'] as const).reduce((sum, a) => sum + lasting(s, a, n), 0);
  expect(look(0)).toBeCloseTo(7, 0);
  expect(look(1)).toBeCloseTo(3.5, 0);
});

it('leaves him time to greet the driver of a bus', () => {
  const bus = calling(min(0), 3, 2);
  const on = (r: RideLeg) => lasting(scriptOf(journey(r)), 'board');
  expect(on({ ...bus, pattern: { ...bus.pattern, network: 'stcp' } })).toBeGreaterThan(on(bus) + 1);
});

it('knows which stations are underground where the map is unsure', () => {
  const at = (name: string, line: string, tunnels: [number, number][]) => isUnder({ ...calling(min(0), 1, 2, [name], line), shape: { pts: [], tunnels } }, 'on');
  const inside: [number, number][] = [[0, 900]];
  expect(at('Trindade', 'A', inside)).toBe(false);
  expect(at('Trindade', 'D', inside)).toBe(true);
  expect(at('Carolina Michaelis', 'B', inside)).toBe(false);
  expect(at('Casa da Música', 'C', [])).toBe(true);
  expect(at('Estádio do Dragão', 'A', [])).toBe(true);
  expect([at('Bolhão', 'A', inside), at('Sete Bicas', 'A', [])]).toEqual([true, false]);
});

it('takes no more than two minutes with many rides either, and names the first stop of each', () => {
  const legs = [0, 1, 2, 3, 4].flatMap((i) => [walk(min(i * 40), min(i * 40 + 5)), wait(min(i * 40 + 5), min(i * 40 + 10)), calling(min(i * 40 + 10), 10, 3)]);
  const s = scriptOf(journey(...legs));
  expect(s.length).toBeLessThanOrEqual(120.01);
  expect(s.at(s.length).clock).toBe(min(200));
  legs.forEach((l, i) => l.kind === 'ride' && expect(s.beats.find((b) => b.act === 'call' && b.leg === i)?.stop).toBe(1));
  expect(s.at(s.when(min(100))).clock).toBeCloseTo(min(100), 0);
});

it('shows every stop of a short ride beside a long one', () => {
  const s = scriptOf(journey(calling(min(0), 4, 2), wait(min(8), min(10)), calling(min(10), 26, 2)));
  expect(s.beats.filter((b) => b.act === 'call' && b.leg === 0).map((b) => b.stop)).toEqual([1, 2, 3]);
  expect(s.beats.filter((b) => b.act === 'call' && b.leg === 2).length).toBeGreaterThan(2);
});
