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
    const from = bus.motion().m + error;
    let last = bus.motion().m;
    for (let i = 600; i <= 1800; i++) {
      const t = 5000 + i / 10;
      if (i % 100 === 0) bus.report(say(from + 6 * (t - 5060)), t, t);
      bus.advance(t);
      const now = bus.motion().m;
      expect(now).toBeGreaterThanOrEqual(last);
      expect(now - last).toBeLessThan(6);
      last = now;
    }
    expect(Math.abs(last - (from + 6 * 120))).toBeLessThan(40);
  });

  it.each([
    ['stuck in traffic', 0, 85],
    ['faster than its timetable', 11, 45],
  ])('keeps close to a bus that is %s, although reports come late', (_, speed, most) => {
    const bus = new LiveBus(trip, pattern, path);
    const real = (t: number) => 1000 + speed * (t - 5000);
    for (let t = 5020; t <= 5120; t++) {
      if (t % 10 === 0) bus.report(say(real(t - 20), { speed }), t - 20, t);
      bus.advance(t);
    }
    expect(Math.abs(bus.motion().m - real(5120))).toBeLessThan(most);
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
    expect(bus.motion().m).toBeCloseTo(held, 6);
  });

  it('waits at the first stop until its departure time', () => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(5, { speed: 0 }), 900, 900);
    for (let t = 900; t < 995; t++) bus.advance(t);
    expect(bus.motion().m).toBe(0);
    for (let t = 995; t < 1030; t++) bus.advance(t);
    expect(bus.motion().m).toBeGreaterThan(20);
  });

  it('does not get later while it stands at the last stop', () => {
    const bus = new LiveBus(trip, pattern, path);
    const end = path.length;
    bus.report(say(end - 200), 1735, 1735);
    for (let t = 1735; t <= 2400; t++) {
      if (t % 12 === 0) bus.report(say(t < 1770 ? end - 100 : end - 5, { speed: t < 1770 ? 6 : 0 }), t, t);
      bus.advance(t);
    }
    // Due at 1750, first seen standing there at 1776.
    expect(bus.lateness(2400)).toBe(26);
  });

  it('does not guess how late a bus was that was already standing at the last stop', () => {
    const bus = new LiveBus(trip, pattern, path);
    bus.report(say(path.length, { speed: 0 }), 2000, 2000);
    expect(bus.lateness(2000)).toBeUndefined();
  });

  it('is at the start of a circular line before it leaves, not at the end', () => {
    const side = Array.from({ length: 11 }, (_, i) => i * 0.001);
    const ring = new Path([
      ...side.map((d): LonLat => [-8.65 + d, 41.15]), ...side.map((d): LonLat => [-8.64, 41.15 + d]),
      ...side.map((d): LonLat => [-8.64 - d, 41.16]), ...side.map((d): LonLat => [-8.65, 41.16 - d]),
    ]);
    const stops = [0, ring.length / 2, ring.length];
    const round = new LiveBus({ ...trip, arr: [1000, 1300, 1600], dep: [1000, 1300, 1600] }, { ...pattern, at: stops }, ring);
    round.report(say(0, { at: [-8.65, 41.15], speed: 0, heading: 0 }), 880, 880);
    expect(round.motion().m).toBe(0);
    expect(round.lateness(880)).toBe(0);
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
