import { describe, expect, it } from 'vitest';
import { distance, Path } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';
import { Streets, type Road } from '../src/timetables/streets.ts';

/** Metres east and north of a corner in Porto. */
const at = (x: number, y: number): LonLat => [+(-8.61 + x / 83730).toFixed(7), +(41.15 + y / 111195).toFixed(7)];
const line = (...p: [number, number][]) => p.map(([x, y]) => at(x, y));
const roads: Road[] = [
  { pts: line([0, 0], [200, 0]) },
  { pts: line([200, 0], [200, 200]) },
  { pts: line([200, 200], [400, 200]), tunnel: true },
  // A divided road: one carriageway each way.
  { pts: line([0, -100], [400, -100]), oneway: 1 },
  { pts: line([0, -88], [400, -88]), oneway: -1 },
];
const streets = new Streets(roads);
/** Farthest any part of a route strays from the given line. */
const stray = (pts: LonLat[], from: LonLat[]) => {
  const [route, wanted] = [new Path(pts), new Path(from)];
  return Math.max(...Array.from({ length: 200 }, (_, i) => wanted.project(route.at((route.length * i) / 199)).off));
};

describe('putting a drawn route onto the streets', () => {
  it('turns the corner instead of cutting it', () => {
    const { pts } = streets.match(line([5, 6], [185, 5], [206, 30], [205, 195]));
    expect(stray(pts, line([0, 0], [200, 0], [200, 200]))).toBeLessThan(0.2);
    expect(Math.min(...pts.map((p) => distance(p, at(200, 0))))).toBeLessThan(0.1);
  });

  it('takes the carriageway that runs its way', () => {
    // Drawn down the middle, both times.
    expect(stray(streets.match(line([10, -94], [390, -94])).pts, line([0, -100], [400, -100]))).toBeLessThan(0.2);
    expect(stray(streets.match(line([390, -94], [10, -94])).pts, line([0, -88], [400, -88]))).toBeLessThan(0.2);
  });

  it('knows where the route is in a tunnel', () => {
    const { pts, tunnels } = streets.match(line([200, 20], [200, 200], [390, 200]));
    expect(tunnels).toHaveLength(1);
    expect(tunnels[0][0]).toBeCloseTo(180, -1);
    expect(tunnels[0][1]).toBeCloseTo(new Path(pts).length, 0);
  });

  it('stays on the road where a careless drawing cuts a corner from far off', () => {
    const { pts } = streets.match(line([5, 0], [60, -4], [160, 50], [200, 110], [200, 190]));
    expect(stray(pts, line([0, 0], [200, 0], [200, 200]))).toBeLessThan(0.2);
  });

  it('keeps the drawn line where there is no street, and goes there and back', () => {
    const field = line([1000, 1000], [1300, 1100]);
    expect(stray(streets.match(field).pts, field)).toBeLessThan(0.1);
    const { pts } = streets.match(line([10, 2], [190, 2], [10, 2]));
    expect(new Path(pts).length).toBeGreaterThan(340);
    expect(stray(pts, line([0, 0], [200, 0]))).toBeLessThan(0.2);
  });
});
