import { describe, expect, it } from 'vitest';
import { hasMoved, nearby } from '../src/client/nearby.ts';
import type { LonLat, Network, Stop } from '../src/shared/types.ts';

const ME: LonLat = [-8.61, 41.15];
/** A degree of latitude is 111,195 m. */
const north = (metres: number): LonLat => [ME[0], ME[1] + metres / 111_195];
const stop = (id: string, metres: number, network: Network = 'stcp'): Stop => ({ id, name: id, network, at: north(metres) });
/** Bus stops 10 m apart: s1 at 10 m, s2 at 20 m... */
const street = (count: number) => Array.from({ length: count }, (_, i) => stop(`s${i + 1}`, (i + 1) * 10));
const all = () => true;
const ids = (list: { stop: Stop }[]) => list.map((x) => x.stop.id);

describe('the stops nearby', () => {
  it('are those within 1 km, nearest first, with their distance', () => {
    const { stops, more } = nearby(ME, [stop('far', 1010), stop('b', 990), stop('a', 40)], all);
    expect(ids(stops)).toEqual(['a', 'b']);
    expect(stops.map((s) => Math.round(s.metres))).toEqual([40, 990]);
    expect(more).toBe(0);
  });

  it('are the 15 nearest until more are asked for', () => {
    const few = nearby(ME, street(40), all);
    expect(ids(few.stops)).toEqual(ids(street(15).map((s) => ({ stop: s }))));
    expect(few.more).toBe(25);
    const every = nearby(ME, street(40), all, true);
    expect([every.stops.length, every.more]).toEqual([40, 0]);
  });

  it('always have the nearest Metro and CP stations, after nearer stops', () => {
    const stations = [stop('cp', 900, 'cp'), stop('metro', 422, 'metro'), stop('metro2', 469, 'metro'), stop('cp far', 1200, 'cp')];
    const { stops, more } = nearby(ME, [...stations, ...street(20)], all);
    expect(ids(stops).slice(14)).toEqual(['s15', 'metro', 'cp']);
    expect(more).toBe(6);
  });

  it('leave out what is not shown on the map, stations too', () => {
    const { stops } = nearby(ME, [stop('metro', 50, 'metro'), stop('bus', 60)], (s) => s.network !== 'metro');
    expect(ids(stops)).toEqual(['bus']);
  });

  it('are the single nearest one when none is within 1 km', () => {
    expect(nearby(ME, [stop('b', 3000), stop('a', 2000)], all)).toMatchObject({ stops: [{ stop: { id: 'a' } }], more: 0, hidden: false });
  });

  it('are none when all within 1 km are hidden, rather than one further away', () => {
    const rail = (s: Stop) => s.network === 'metro';
    expect(nearby(ME, [stop('bus', 50), stop('metro', 2000, 'metro')], rail)).toEqual({ stops: [], more: 0, hidden: true });
    expect(nearby(ME, [stop('bus', 2000)], rail)).toEqual({ stops: [], more: 0, hidden: true });
  });

  it('are measured to where their signs stand', () => {
    const { stops } = nearby(ME, [stop('a', 40), stop('b', 50)], all, false, (s) => (s.id === 'a' ? north(100) : s.at));
    expect(ids(stops)).toEqual(['b', 'a']);
  });
});

it('puts the list in order again only after some 30 m', () => {
  expect([null, north(0), north(25), north(35)].map((from) => hasMoved(from, ME))).toEqual([true, false, false, true]);
});
