import { expect, it } from 'vitest';
import { awaited, type Prediction } from '../src/client/awaited.ts';
import type { RideLeg } from '../src/planner/journey.ts';

const MIDNIGHT = 1.8e12;
const at = (min: number) => MIDNIGHT + min * 60_000;
const ride = (id: string, dep: number, line = '200', network = 'stcp') =>
  ({ kind: 'ride', trip: { id, dep: [0, dep * 60], arr: [0, dep * 60] }, on: 1, off: 1, pattern: { network, name: line }, stops: [{ id: 'stcp:X' }, { id: 'stcp:TRD1' }] }) as unknown as RideLeg;
const bus = (min: number, line = '200', trip = 'unknown'): Prediction => ({ line, trip, time: at(min) });
const late = (rides: RideLeg[], list: Prediction[]) => awaited(rides, new Map([['stcp:TRD1', list]]), MIDNIGHT);

it('takes the prediction for the bus due nearest to it, whatever it is called', () => {
  expect(late([ride('a', 600)], [bus(603), bus(618), bus(601, '305')])).toEqual({ 'a@0': 180 });
});

it('gives each bus to one trip only', () => {
  expect(late([ride('a', 600), ride('b', 610)], [bus(609)])).toEqual({ 'b@0': -60 });
});

it('trusts the name of the trip over what is nearest', () => {
  expect(late([ride('200_0_1|350|D1|T1|N1', 600)], [bus(601), bus(611, '200', '200_0_1|355|D6|T1|N1')])).toEqual({ '200_0_1|350|D1|T1|N1@0': 660 });
});

it('leaves alone what no prediction is near enough to, and what is not STCP\'s', () => {
  expect(late([ride('a', 600), ride('m', 600, '200', 'unir')], [bus(620), bus(590)])).toEqual({});
});
