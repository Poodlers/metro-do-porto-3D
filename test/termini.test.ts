import { describe, expect, it } from 'vitest';
import { Fleet } from '../src/client/fleet.ts';
import { stays } from '../src/client/termini.ts';
import { Path } from '../src/shared/geo.ts';
import type { Day, LonLat, Network, Pattern, Trip } from '../src/shared/types.ts';

const M = 60;
const line: LonLat[] = [[-8.65, 41.15], [-8.63, 41.15], [-8.61, 41.15]];
/** Line A runs from W to E and back on one track; line F goes through E, to X beyond it. */
const shapes = [line, [...line].reverse(), [...line, [-8.59, 41.15] as LonLat]].map((pts) => ({ pts, tunnels: [] }));
const paths = shapes.map((s) => new Path(s.pts));
const pattern = (shape: number, name: string, stops: string[], network: Network = 'metro'): Pattern => ({
  line: name, name, color: '#123456', network, model: 'eurotram', shape, stops, at: paths[shape].cum, visible: [0, paths[shape].length],
});
function world(trips: [id: string, pattern: number, start: number][], network?: Network) {
  const patterns = [pattern(0, 'A', ['W', 'M', 'E'], network), pattern(1, 'A', ['E', 'M', 'W'], network), pattern(2, 'F', ['W', 'M', 'E', 'X'], network)];
  const day: Day = {
    date: '2026-12-29', notices: [], shapes, patterns,
    stops: Object.fromEntries(['W', 'M', 'E', 'X'].map((id) => [id, { id, name: id, network: 'metro', at: line[0] }])),
    trips: trips.map(([id, p, start]): Trip => {
      const times = patterns[p].stops.map((_, i) => (start + i * 5) * M);
      return { id, pattern: p, headsign: '', arr: times, dep: times };
    }),
  };
  const all = stays(day, paths);
  return { day, stay: (id: string) => all.get(day.trips.find((t) => t.id === id)!) };
}

describe('waiting at the end of the line', () => {
  it('stays from its arrival until its next departure, always on the map', () => {
    const { day, stay } = world([['there', 0, 100], ['back', 1, 130]]);
    expect(stay('back')).toMatchObject({ after: { id: 'there' }, from: 110 * M + 45 });
    expect(stay('there')!.until).toBe(stay('back')!.from);
    const fleet = new Fleet(day);
    for (let t = 109 * M; t < 131 * M; t += 7) expect(fleet.update(t, 0)).toHaveLength(1);
    const [v] = fleet.update(120 * M, 0);
    expect(v.before).toMatch(/^metro:there:/);
  });

  it('appears three minutes early when it comes from the depot', () => {
    const { stay } = world([['first', 1, 100], ['old', 0, 200], ['late', 1, 300]]);
    expect(stay('first')!.from).toBe(97 * M);
    expect(stay('late')!.from).toBe(297 * M);
    expect(stay('old')!.until).toBe(210 * M + 45);
  });

  it('leaves the last one in as the first out, and none where another arrives', () => {
    const { stay } = world([['one', 0, 100], ['two', 0, 105], ['b2', 1, 120], ['b1', 1, 125]]);
    expect([stay('b2')!.after?.id, stay('b1')!.after?.id]).toEqual(['two', 'one']);
    expect(stay('one')!.until).toBe(115 * M - 40);
    expect(stay('b1')!.from).toBe(120 * M + 30);
  });

  it('makes way for a line that carries on through the same place', () => {
    const { stay } = world([['there', 0, 100], ['through', 2, 105], ['back', 1, 130]]);
    expect(stay('there')!.until).toBe(115 * M - 60);
    expect(stay('back')!.from).toBe(115 * M + 30);
  });

  it('does not wait where another calls in the same minute', () => {
    const { stay } = world([['through', 2, 100], ['first', 1, 110]]);
    expect(stay('first')!.from).toBe(110 * M - 45);
  });

  it('leaves buses and trains as they are', () => expect(world([['there', 0, 100]], 'cp').stay('there')).toBeUndefined());
});
