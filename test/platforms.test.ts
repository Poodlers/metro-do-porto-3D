import { expect, it } from 'vitest';
import type { RideLeg } from '../src/planner/journey.ts';
import { platformOnRight, platformsApart } from '../src/shared/platforms.ts';
import { lonLat } from '../src/shared/trindade.ts';
import type { LonLat } from '../src/shared/types.ts';

/** A ride past one station, 100 m along a straight track. */
const past = (name: string, line: string, pts: LonLat[]): RideLeg => ({
  kind: 'ride', start: 0, end: 60, on: 0, off: 0, shift: 0, stops: [{ id: 's', name, at: pts[0], network: 'metro' }] as never, shape: { pts, tunnels: [] },
  trip: { id: 'x', pattern: 0, headsign: '', arr: [0], dep: [0] },
  pattern: { line, name: line, color: '', network: 'metro', model: 'eurotram', shape: 0, stops: ['s'], at: [100], visible: [0, 200] },
});
const east = (x: number): LonLat[] => [[-8.67 + x / 83_800, 41.24], [-8.67 + x / 83_800, 41.2418]];
const north = east(3.2);
const south = [...east(0)].reverse();

it('has him wait to the right of the train, so on the outside of either track', () => {
  // At Pedras Rubras: east of the tracks to Póvoa de Varzim, west of them to Trindade.
  expect(platformOnRight(past('Pedras Rubras', 'B', north), 'on')).toBe(true);
  expect(platformOnRight(past('Pedras Rubras', 'B', south), 'on')).toBe(true);
});

it('knows the stations with one platform between the tracks', () => {
  expect(platformOnRight(past('João de Deus', 'D', north), 'off')).toBe(false);
  expect(platformOnRight(past('Pólo Universitário', 'D', north), 'on')).toBe(false);
  expect(platformOnRight(past('Pólo Universitário', 'D', south), 'on')).toBe(false);
  expect(platformOnRight(past('Verdes', 'B', north), 'on')).toBe(false);
  expect(platformOnRight(past('Verdes', 'E', north), 'on')).toBe(true);
});

it('uses the platforms of Trindade there', () => {
  const track = (x: number, up: boolean) => (up ? [-90, 110] : [110, -90]).map((y) => lonLat([x, y])) as LonLat[];
  // Lines D: one platform on either outside.
  expect(platformOnRight(past('Trindade', 'D', track(-31.2, true)), 'on')).toBe(true);
  expect(platformOnRight(past('Trindade', 'D', track(-34.9, false)), 'on')).toBe(true);
});

it('tells changing on one platform from crossing to the other', () => {
  expect(platformsApart(past('Fonte do Cuco', 'B', north), past('Fonte do Cuco', 'C', north))).toBeLessThan(1);
  expect(platformsApart(past('Fonte do Cuco', 'B', north), past('Fonte do Cuco', 'C', south))).toBeGreaterThan(7);
});
