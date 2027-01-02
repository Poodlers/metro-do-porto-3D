import { expect, test } from 'vitest';
import { risen, standing } from '../src/client/ground.ts';
import { axles, standOn, type Vehicle } from '../src/client/fleet.ts';
import { bearing, distance, Path } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';

test('A train that goes back the way it came does not turn round: what was its rear goes first', () => {
  const [south, station]: LonLat[] = [[-8.59, 41.14], [-8.585, 41.149]];
  const path = new Path([south, station, [-8.59001, 41.14]]);
  const stop = path.cum[1];
  const ends = (middle: number) => [standOn(path, middle + 33, middle), standOn(path, middle - 33, middle)];
  const [front, rear] = ends(stop - 0.01);
  // It stands on beyond the stop, as long as it is.
  expect(distance(front, rear)).toBeCloseTo(66, 0);
  expect(distance(path.at(stop), front)).toBeCloseTo(33, 0);
  const [now, then] = ends(stop);
  expect(distance(now, rear)).toBeLessThan(0.3);
  expect(distance(then, front)).toBeLessThan(0.3);
  // Away from there it follows the rails.
  const [a, b] = ends(300);
  expect(Math.abs(bearing(b, a) - bearing(south, station))).toBeLessThan(0.1);
  // A bus does turn.
  expect(distance(standOn(path, stop + 33), standOn(path, stop - 33))).toBeLessThan(1);
});

test('A bus turns a little at a time in a roundabout that is mapped with few corners', () => {
  const metres = ([x, y]: number[]): LonLat => [-8.609 + x / 83_730, 41.1338 + y / 111_195];
  // At General Torres.
  const path = new Path([[-41, -51], [9, -38], [12, -42], [18, -44], [21, -43], [26, -40], [28, -37], [28, -31], [25, -25], [22, -23], [15, -23], [12, -17], [0, 20]].map(metres));
  const facing = (m: number) => bearing(standOn(path, m - 4.3), standOn(path, m + 4.3));
  const rough = (m: number) => bearing(path.at(m - 4.3), path.at(m + 4.3));
  const most = (way: (m: number) => number) => Math.max(...Array.from({ length: 200 }, (_, i) => Math.abs(((way(30 + i * 0.4 + 0.4) - way(30 + i * 0.4) + 540) % 360) - 180)));
  expect(most(facing)).toBeLessThan(0.75 * most(rough));
  for (let m = 10; m < path.length - 10; m++) expect(distance(standOn(path, m), path.at(m))).toBeLessThan(3);
});

test('A bus at the kerb is moved to its right, as far as asked', () => {
  const path = new Path([[-8.609, 41.13], [-8.609, 41.14]]);
  const v = { network: 'stcp', path, motion: { m: 300 } } as unknown as Vehicle;
  const [plain, kerb] = [0, 5].map((aside) => axles(v, 300, 4, aside));
  expect(distance(plain.front, kerb.front)).toBeCloseTo(5, 1);
  expect(bearing(plain.back, kerb.back)).toBeCloseTo(90, 0);
});

test('While the halls of Trindade are shown, the metro stands on their floor whatever the hill does', () => {
  const metro = { network: 'metro' as const };
  risen.hall = 4.6;
  expect(standing(metro, [-8.6098, 41.1523], 0)).toBe(4.6);
  risen.hall = null;
  expect(standing(metro, [-8.6098, 41.1523], 0)).toBe(0);
});
