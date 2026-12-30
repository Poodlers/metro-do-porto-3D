import { expect, it } from 'vitest';
import type { Journey, RideLeg } from '../src/planner/journey.ts';
import { strikeOnRide, strikesOnJourney, strikesToTell } from '../src/planner/strikes.ts';
import type { Network, StrikeNotice } from '../src/shared/types.ts';

const ride = (network: Network, shift = 0): RideLeg => ({
  kind: 'ride', start: 0, end: 600, on: 0, off: 1, shift, stops: [], shape: { pts: [], tunnels: [] },
  trip: { id: 'x', pattern: 0, headsign: '', arr: [0, 600], dep: [0, 600] },
  pattern: { line: 'x', name: 'x', color: '', network, model: 'bus', shape: 0, stops: [], at: [], visible: [0, 0] },
});
const journey = (...legs: RideLeg[]): Journey => ({ id: 'j', start: 0, end: 600, metres: 0, transfers: 0, legs });
const strike = (network: StrikeNotice['network'], timetable = false): StrikeNotice => ({ kind: 'strike', network, timetable });
const [cp, metro, stcp] = [strike('cp'), strike('metro', true), strike('stcp')];

it('warns only of strikes that a Journey meets, once each', () => {
  const about = { today: [cp, metro], tomorrow: [] };
  expect(strikesOnJourney(journey(ride('stcp')), about)).toEqual([]);
  expect(strikesOnJourney(journey(ride('metro'), ride('cp'), ride('cp')), about)).toEqual([metro, cp]);
});

it('counts the historic trams with STCP, but not the metroBus with the Metro', () => {
  const about = { today: [stcp, metro], tomorrow: [] };
  expect(strikeOnRide(ride('tram'), about)).toBe(stcp);
  expect(strikeOnRide(ride('metrobus'), about)).toBeUndefined();
});

it('goes by the day a ride is on, late or not', () => {
  const about = { today: [], tomorrow: [cp] };
  expect(strikeOnRide(ride('cp', 600), about)).toBeUndefined();
  expect(strikeOnRide(ride('cp', 86_400), about)).toBe(cp);
});

it('puts the strikes that Journeys meet first, or all of them when there are no Journeys', () => {
  const about = { today: [metro, cp], tomorrow: [] };
  expect(strikesToTell([journey(ride('cp')), journey(ride('stcp'))], about)).toEqual({ above: [cp], below: [metro] });
  expect(strikesToTell([], about)).toEqual({ above: [metro, cp], below: [] });
});

it("tells of tomorrow's strikes only when a Journey runs into them", () => {
  const about = { today: [], tomorrow: [cp, metro] };
  expect(strikesToTell([journey(ride('cp'))], about)).toEqual({ above: [], below: [] });
  expect(strikesToTell([journey(ride('cp', 86_400))], about)).toEqual({ above: [cp], below: [] });
});
