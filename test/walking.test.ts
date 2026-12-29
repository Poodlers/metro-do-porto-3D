import { expect, it } from 'vitest';
import { pack, unpack, type Footpath } from '../src/planner/walkfile.ts';
import { Walks } from '../src/planner/walking.ts';
import { distance } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';

// A block 200 m wide and 100 m tall, with a wall in it: streets run all round, but not through.
const [W, E, S, N] = [-8.61, -8.60761, 41.15, 41.1509];
const paths: Footpath[] = [
  { name: 'Rua do Sul', pts: [[W, S], [E, S]] },
  { name: 'Rua do Nascente', pts: [[E, S], [E, N]] },
  { name: 'Rua do Norte', pts: [[E, N], [W, N]] },
  { name: '', pts: [[W, N], [W, S]] },
];
const walks = new Walks(unpack(pack(paths)));
const middle = (W + E) / 2;

it('walks round the block, along the streets', () => {
  const walk = walks.between([middle, S], [middle, N], 1000)!;
  // Half the south side, the whole of a short side, and half the north side.
  expect(walk.metres).toBeGreaterThan(295);
  expect(walk.metres).toBeLessThan(305);
  expect(distance(walk.pts[0], [middle, S])).toBeLessThan(2);
  expect(distance(walk.pts.at(-1)!, [middle, N])).toBeLessThan(2);
  expect(walk.pts.length).toBeGreaterThanOrEqual(4);
});

it('takes the near way when both ends are on one street', () => {
  expect(walks.between([W + 0.0002, S], [W + 0.0014, S], 1000)!.metres).toBeCloseTo(100.5, -1);
});

it('gives up beyond the distance asked for', () => {
  expect(walks.between([middle, S], [middle, N], 200)).toBeNull();
});

it('includes the way from a door to the street', () => {
  const off: LonLat = [middle, S - 0.00027];
  expect(walks.between(off, [middle, S], 500)!.metres).toBeCloseTo(30, 0);
});

it('measures the way to many places at once', () => {
  const reach = walks.from([middle, S], 1000);
  const [near, far] = [walks.snap([E, S])!, walks.snap([middle, N])!];
  expect(reach.to(near)).toBeCloseTo(100, -1);
  expect(reach.to(far)).toBeCloseTo(300, -1);
});

it('names the street a place is on', () => {
  expect(walks.streetAt([middle, N + 0.00005])).toBe('Rua do Norte');
});

it('walks far, through many junctions', () => {
  const long = new Walks(unpack(pack(Array.from({ length: 60 }, (_, i) => ({ name: '', pts: [[W + i * 0.00037, S + (i % 3) * 0.00013], [W + (i + 1) * 0.00037, S + ((i + 1) % 3) * 0.00013]] as LonLat[] })))));
  expect(long.between([W, S], [W + 60 * 0.00037, S], 5000)?.metres).toBeGreaterThan(1850);
});
