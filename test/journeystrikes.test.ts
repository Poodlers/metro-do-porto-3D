import { expect, it } from 'vitest';
import type { Journey, RideLeg } from '../src/planner/journey.ts';
import { planAround, strikeFree, strikeOnRide, strikesOnJourney, strikesToTell } from '../src/planner/strikes.ts';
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

it('adds a way round a strike, second, when every Journey counts on what may not run', () => {
  const [train, later, bus] = [journey(ride('cp')), journey(ride('cp')), journey(ride('unir'))];
  const asked: Network[][] = [];
  const plan = (without: Network[]) => { asked.push(without); return without.length ? [bus] : [train, later]; };
  const about = { today: [cp, stcp, metro], tomorrow: [] };
  expect(planAround(plan, about)).toEqual({ journeys: [train, bus, later], stuck: false });
  expect(asked).toEqual([[], ['cp', 'stcp', 'tram']]);
  expect([...strikeFree([train, bus, later], about)]).toEqual([bus]);
});

it('looks no further when a Journey already does without, or keeps to a strike timetable', () => {
  const plan = (first: Journey[]) => (without: Network[]) => { if (without.length) throw new Error('asked again'); return first; };
  const about = { today: [cp, metro], tomorrow: [] };
  for (const other of ['stcp', 'metro'] as const) {
    const found = [journey(ride('cp')), journey(ride(other))];
    expect(planAround(plan(found), about)).toEqual({ journeys: found, stuck: false });
  }
  expect(planAround(plan([]), about)).toEqual({ journeys: [], stuck: false });
  expect(strikeFree([journey(ride('stcp'))], about).size).toBe(0);
});

it('says so when there is no way round, and does not offer hours on foot', () => {
  const train = journey(ride('cp'));
  const onFoot: Journey = { ...journey(), end: 3 * 3600 };
  const about = { today: [cp], tomorrow: [] };
  expect(planAround((without) => (without.length ? [onFoot] : [train]), about)).toEqual({ journeys: [train], stuck: true });
});
