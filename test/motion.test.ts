import { describe, expect, it } from 'vitest';
import { motionAt, timeAt } from '../src/shared/motion.ts';
import type { Pattern, Trip } from '../src/shared/types.ts';

const pattern = (at: number[], network: Pattern['network'] = 'metro'): Pattern => ({
  line: 'D', name: 'D', color: '', network, model: 'eurotram', shape: 0, stops: at.map(String), at, visible: [0, 1e9],
});
const trip = (dep: number[], arr = dep): Trip => ({ id: 't', pattern: 0, headsign: '', arr, dep });

describe('movement between stops', () => {
  const p = pattern([0, 900, 2000]);
  const t = trip([1000, 1120, 1240]);

  it('waits before leaving and after arriving', () => {
    expect(motionAt(t, p, 900)).toMatchObject({ m: 0, speed: 0, waiting: true, stop: 0 });
    expect(motionAt(t, p, 1240)).toMatchObject({ m: 2000, speed: 0, waiting: true, stop: 2 });
  });

  it('speeds up away from a stop and brakes into the next', () => {
    const speeds = [1002, 1006, 1012].map((s) => motionAt(t, p, s).speed);
    expect(speeds[0]).toBeGreaterThan(0);
    expect(speeds[1]).toBeGreaterThan(speeds[0]);
    const before = [1090, 1096, 1099].map((s) => motionAt(t, p, s).speed);
    expect(before[1]).toBeLessThan(before[0]);
    expect(before[2]).toBeLessThan(before[1]);
  });

  it('stands at the stop, then leaves on time', () => {
    expect(motionAt(t, p, 1119)).toMatchObject({ m: 900, waiting: true, stop: 1 });
    expect(motionAt(t, p, 1123).m).toBeGreaterThan(900);
  });

  it('never goes backwards and its speed matches its movement', () => {
    let m = 0;
    for (let s = 1000; s < 1240; s += 0.5) {
      const a = motionAt(t, p, s);
      const b = motionAt(t, p, s + 0.5);
      expect(b.m).toBeGreaterThanOrEqual(m);
      expect(Math.abs((b.m - a.m) / 0.5 - (a.speed + b.speed) / 2)).toBeLessThan(0.5);
      m = b.m;
    }
  });

  it('keeps an impossible timetable without jumping', () => {
    const tight = trip([0, 20]);
    const q = pattern([0, 900]);
    expect(motionAt(tight, q, 19.99).m).toBeCloseTo(900, 0);
    expect(motionAt(tight, q, 10).m).toBeCloseTo(450, -2);
  });

  it('waits at the stop rather than crawling when there is time to spare', () => {
    const slack = motionAt(trip([0, 600, 700]), pattern([0, 200, 400], 'stcp'), 100);
    expect(slack).toMatchObject({ m: 200, waiting: true, stop: 1 });
  });

  it('honours dwell given by the timetable', () => {
    const q = pattern([0, 5000, 9000], 'cp');
    const c = trip([0, 390, 700], [0, 300, 700]);
    expect(motionAt(c, q, 301)).toMatchObject({ m: 5000, waiting: true });
    expect(motionAt(c, q, 389).m).toBe(5000);
  });

  it('gives trains a gentler start than buses', () => {
    expect(motionAt(t, pattern([0, 900, 2000], 'cp'), 1005).m).toBeLessThan(motionAt(t, pattern([0, 900, 2000], 'stcp'), 1005).m);
  });

  it('finds the time for a place, and both ends of a wait', () => {
    expect(motionAt(t, p, timeAt(t, p, 500)).m).toBeCloseTo(500, 1);
    expect(timeAt(t, p, 900, true) - timeAt(t, p, 900)).toBeGreaterThan(15);
  });
});
