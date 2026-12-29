import { expect, it } from 'vitest';
import type { Journey, Leg, RideLeg, Spot } from '../src/planner/journey.ts';
import { scriptOf, type Act, type Script } from '../src/planner/script.ts';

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

/** What happens, in order. */
const acts = (s: Script): Act[] => s.beats.map((b) => b.act);
const lasting = (s: Script, act: Act, n = 0) => s.beats.filter((b) => b.act === act)[n].length;

it('tells the whole Journey in order', () => {
  expect(acts(scriptOf(simple))).toEqual(['walk', 'greet', 'wait', 'arrive', 'board', 'ride', 'alight', 'walk', 'cheer']);
});

it('goes down to an underground stop, and comes up from one', () => {
  const s = scriptOf(journey(walk(min(0), min(4)), wait(min(4), min(7)), ride(min(7), min(20), [[400, 600]]), walk(min(20), min(23))));
  expect(acts(s)).toEqual(['walk', 'greet', 'wait', 'down', 'arrive', 'board', 'ride', 'alight', 'walk', 'cheer']);
  const both = scriptOf(journey(ride(min(7), min(20), [[2900, 3100]]), walk(min(20), min(23))));
  expect(acts(both)).toEqual(['greet', 'arrive', 'board', 'ride', 'alight', 'up', 'walk', 'cheer']);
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
    if (clock > min(7) + 1 && clock < min(20) - 1) expect(beat.act).toBe('ride');
    if (beat.act === 'board') expect(clock).toBe(min(7));
    if (beat.act === 'alight') expect(clock).toBe(min(20));
  }
});

it('takes a minute or so, and waits of any length about five seconds', () => {
  const long = journey(walk(min(0), min(12)), wait(min(12), min(40)), ride(min(40), min(110)), walk(min(110), min(113)), wait(min(113), min(125)), ride(min(125), min(170)), walk(min(170), min(182)));
  for (const s of [scriptOf(simple), scriptOf(long)]) {
    expect(s.length).toBeGreaterThan(45);
    expect(s.length).toBeLessThan(95);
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
