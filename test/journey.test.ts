import { expect, it } from 'vitest';
import { refreshed, tripName, type Journey, type RideLeg } from '../src/planner/journey.ts';

const spot = { name: 'x', at: [-8.6, 41.15] as [number, number] };
const ride = (id: string, start: number, end: number): RideLeg => ({
  kind: 'ride', start, end, on: 0, off: 1, shift: 0, stops: [], shape: { pts: [], tunnels: [] },
  trip: { id, pattern: 0, headsign: '', arr: [start, end], dep: [start, end] },
  pattern: { line: id, name: id, color: '', network: 'stcp', model: 'bus', shape: 0, stops: [], at: [], visible: [0, 0] },
});
const walk = (start: number, end: number) => ({ kind: 'walk' as const, start, end, from: spot, to: spot, metres: 100, pts: [] });
const journey: Journey = {
  id: 'j', start: 0, end: 1700, metres: 300, transfers: 1,
  legs: [walk(0, 100), { kind: 'wait', start: 100, end: 200, at: spot }, ride('A', 200, 800), walk(800, 900), { kind: 'wait', start: 900, end: 1000, at: spot }, ride('B', 1000, 1600), walk(1600, 1700)],
};
const late = (id: string, seconds: number) => ({ [tripName({ id, dep: [id === 'A' ? 200 : 1000] })]: seconds });

it('moves a Journey along with a delay', () => {
  const { journey: j, broken } = refreshed(journey, late('B', 240));
  expect(broken).toBe(false);
  expect(j.end).toBe(1940);
  expect(j.legs[4]).toMatchObject({ kind: 'wait', start: 900, end: 1240 });
  expect(j.legs[5]).toMatchObject({ start: 1240, end: 1840, late: 240 });
});

it('says when a delay breaks a connection', () => {
  expect(refreshed(journey, late('A', 60)).broken).toBe(false);
  expect(refreshed(journey, late('A', 300)).broken).toBe(true);
});
