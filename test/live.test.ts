import { describe, expect, it } from 'vitest';
import { distance, Path } from '../src/shared/geo.ts';
import { LiveBus, locate } from '../src/shared/live.ts';
import type { BusReport, LonLat, Pattern, Trip } from '../src/shared/types.ts';

// A straight street heading east, about 4 km long, with a stop every 400 m or so.
const path = new Path(Array.from({ length: 49 }, (_, i): LonLat => [-8.65 + i * 0.001, 41.15]));
const at = Array.from({ length: 11 }, (_, i) => (path.length / 10) * i);
const pattern: Pattern = {
  line: '200', name: '200', color: '', network: 'stcp', model: 'bus', shape: 0, stops: at.map(String), at, visible: [0, path.length],
};
const dep = at.map((_, i) => 1000 + i * 75);
const trip: Trip = { id: 't', pattern: 0, headsign: '', arr: dep, dep };
const say = (m: number, over: Partial<BusReport> = {}): BusReport => ({
  id: '1', line: '200', direction: '0', trip: '', at: path.at(m), speed: 6, heading: 90, time: 0, ...over,
});

describe('a Live bus', () => {
  it('starts where the report says, moved on by the age of the report', () => {
    const bus = new LiveBus(trip, pattern, path);
    expect(bus.report(say(1000), 5000, 5000)).toBe(true);
    expect(bus.motion().m).toBeCloseTo(1000, -1);
    const older = new LiveBus(trip, pattern, path);
    older.report(say(1000), 4970, 5000);
    expect(older.motion().m).toBeGreaterThan(1050);
  });

  it.each([
    ['ahead', 300],
    ['behind', -300],
  ])('absorbs being %s without reversing or jumping', (_, error) => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(1000), 5000, 5000);
    for (let t = 5000; t <= 5060; t += 0.1) bus.advance(t);
    const truth = new LiveBus(trip, pattern, path);
    const m = bus.motion().m + error;
    bus.report(say(m), 5060, 5060);
    truth.report(say(m), 5060, 5060);
    let last = bus.motion().m;
    for (let t = 5060; t <= 5180; t += 0.1) {
      bus.advance(t);
      truth.advance(t);
      const now = bus.motion().m;
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now - last).toBeLessThan(6);
      last = now;
    }
    expect(Math.abs(last - truth.motion().m)).toBeLessThan(40);
  });

  it('jumps when the error is too large to absorb', () => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(200), 5000, 5000);
    bus.report(say(3000), 5060, 5060);
    bus.advance(5060.1);
    expect(bus.motion().m).toBeGreaterThan(2900);
  });

  it('is held in place when reports stop coming', () => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(500), 5000, 5000);
    for (let t = 5000; t < 5400; t++) bus.advance(t);
    const held = bus.motion().m;
    bus.advance(5401);
    expect(bus.motion().m).toBe(held);
  });

  it('waits at the first stop until its departure time', () => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(5, { speed: 0 }), 900, 900);
    for (let t = 900; t < 995; t++) bus.advance(t);
    expect(bus.motion().m).toBe(0);
    for (let t = 995; t < 1030; t++) bus.advance(t);
    expect(bus.motion().m).toBeGreaterThan(20);
  });

  it('is refused when far from the route', () => {
    const bus = new LiveBus(trip, pattern, path);
    expect(bus.report(say(0, { at: [-8.65, 41.16] }), 5000, 5000)).toBe(false);
  });
});

describe('locating a report on a there-and-back route', () => {
  const out: LonLat[] = [[-8.65, 41.15], [-8.64, 41.15], [-8.64, 41.1502], [-8.65, 41.1502]];
  const loop = new Path(out);

  it('uses the heading to choose the right side', () => {
    const p: LonLat = [-8.645, 41.1501];
    const east = locate(loop, say(0, { at: p, heading: 90 }))!;
    const west = locate(loop, say(0, { at: p, heading: 270 }))!;
    expect(east).toBeLessThan(distance(out[0], out[1]));
    expect(west).toBeGreaterThan(distance(out[0], out[1]));
  });
});
