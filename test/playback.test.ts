import { expect, it } from 'vitest';
import { motionAt } from '../src/shared/motion.ts';
import type { Journey, Leg, RideLeg, Spot, WalkLeg } from '../src/planner/journey.ts';
import { isHalt, isUnder, minutesTo, scriptOf, type Act, type Script } from '../src/planner/script.ts';
import { wayUp } from '../src/client/underground.ts';
import { ENTRANCE, FLOOR, leavingFrom, lonLat, metres, platformAt, inSight, progressOn, trailing, lasting as lastingOn, wayAcross, wayOut, type PlatformId } from '../src/shared/trindade.ts';

const spot = (name: string): Spot => ({ name, at: [-8.6, 41.15] });
const walk = (start: number, end: number): Leg => ({ kind: 'walk', start, end, from: spot('a'), to: spot('b'), metres: (end - start) * 1.3, pts: [[-8.6, 41.15], [-8.59, 41.15]] });
const wait = (start: number, end: number): Leg => ({ kind: 'wait', start, end, at: spot('b') });
const ride = (start: number, end: number, tunnels: [number, number][] = []): RideLeg => ({
  kind: 'ride', start, end, on: 0, off: 1, shift: 0, stops: [], shape: { pts: [], tunnels },
  trip: { id: 'x', pattern: 0, headsign: '', arr: [start, end], dep: [start, end] },
  pattern: { line: 'x', name: 'x', color: '', network: 'metro', model: 'eurotram', shape: 0, stops: [], at: [500, 3000], visible: [0, 3000] },
});
const journey = (...legs: Leg[]): Journey => ({ id: 'j', start: legs[0].start, end: legs.at(-1)!.end, metres: 0, transfers: 0, legs });
const NINE = 9 * 3600;
const min = (m: number) => NINE + m * 60;
const simple = journey(walk(min(0), min(4)), wait(min(4), min(7)), ride(min(7), min(20)), walk(min(20), min(23)));

/** What happens, in order. */
const acts = (s: Script): Act[] => s.beats.map((b) => b.act);
/** A ride of some stops, some minutes apart. */
const calling = (start: number, stops: number, apart: number, names: string[] = [], line = 'x'): RideLeg => {
  const times = Array.from({ length: stops + 1 }, (_, i) => start + i * apart * 60);
  const at = times.map((_, i) => 200 + i * apart * 500);
  return {
    ...ride(start, times.at(-1)!), off: stops, stops: times.map((_, i) => ({ id: `${i}`, name: names[i] ?? `Stop ${i}`, at: [-8.6, 41.15] })),
    trip: { id: 'x', pattern: 0, headsign: '', arr: times, dep: times },
    pattern: { line, name: line, color: '', network: 'metro', model: 'eurotram', shape: 0, stops: times.map((_, i) => `${i}`), at, visible: [0, at.at(-1)!] },
  };
};
const lasting = (s: Script, act: Act, n = 0) => s.beats.filter((b) => b.act === act)[n].length;

it('tells the whole Journey in order', () => {
  expect(acts(scriptOf(simple))).toEqual(['walk', 'greet', 'wait', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'walk', 'cheer']);
});

it('goes down to an underground stop, and comes up from one', () => {
  const s = scriptOf(journey(walk(min(0), min(4)), wait(min(4), min(7)), ride(min(7), min(20), [[400, 600]]), walk(min(20), min(23))));
  expect(acts(s)).toEqual(['walk', 'greet', 'down', 'wait', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'walk', 'cheer']);
  const both = scriptOf(journey(ride(min(7), min(20), [[2900, 3100]]), walk(min(20), min(23))));
  expect(acts(both)).toEqual(['greet', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'climb', 'up', 'walk', 'cheer']);
});

it('runs the clock from the start of the Journey to its end, never backwards', () => {
  const s = scriptOf(simple);
  expect(s.at(0).clock).toBe(min(0));
  expect(s.at(s.length).clock).toBe(min(23));
  let last = 0;
  for (let t = 0; t <= s.length; t += 0.05) {
    const { clock } = s.at(t);
    expect(clock).toBeGreaterThanOrEqual(last);
    last = clock;
  }
});

it('has him aboard exactly while the Vehicle runs', () => {
  const s = scriptOf(simple);
  for (let t = 0; t < s.length; t += 0.1) {
    const { clock, beat } = s.at(t);
    if (clock > min(7) + 1 && clock < min(20) - 1) expect(['sit', 'gaze', 'out', 'ride', 'alight']).toContain(beat.act);
    if (beat.act === 'board') expect(clock).toBe(min(7));
    // He gets off once it stands, which may be a little before the time it is due.
    if (beat.act === 'alight') expect(clock).toBeGreaterThan(min(12));
  }
});

it('takes one or two minutes, and waits of any length about five seconds', () => {
  const long = journey(walk(min(0), min(12)), wait(min(12), min(40)), ride(min(40), min(110)), walk(min(110), min(113)), wait(min(113), min(125)), ride(min(125), min(170)), walk(min(170), min(182)));
  for (const s of [scriptOf(simple), scriptOf(long)]) {
    expect(s.length).toBeGreaterThan(45);
    expect(s.length).toBeLessThan(121);
    expect(lasting(s, 'wait')).toBeGreaterThan(3);
    expect(lasting(s, 'wait')).toBeLessThan(7);
  }
});

it('speeds up long rides the most', () => {
  const s = scriptOf(journey(ride(min(0), min(5)), walk(min(5), min(8)), wait(min(8), min(10)), ride(min(10), min(60))));
  const speed = (minutes: number, n: number) => (minutes * 60) / lasting(s, 'ride', n);
  expect(speed(50, 1)).toBeGreaterThan(speed(5, 0) * 3);
});

it('finds the moment for a time on the timeline', () => {
  const s = scriptOf(simple);
  for (const clock of [min(0), min(2), min(6), min(13), min(22), min(23)]) expect(s.at(s.when(clock)).clock).toBeCloseTo(clock, 0);
  expect(s.at(s.when(min(13))).beat.act).toBe('ride');
});

it('tells a Journey on foot', () => {
  expect(acts(scriptOf(journey(walk(min(0), min(15)))))).toEqual(['walk', 'cheer']);
});

it('rides on in one go, standing a moment at every stop', () => {
  for (const [stops, apart] of [[2, 1], [5, 2], [40, 2]]) {
    const leg = calling(min(0), stops, apart);
    const s = scriptOf(journey(leg));
    expect(acts(s).filter((a) => a === 'ride')).toHaveLength(1);
    const { still } = watch(s, leg);
    expect([...still.keys()]).toEqual(Array.from({ length: stops - 1 }, (_, k) => k + 1));
    expect(Math.min(...still.values())).toBeGreaterThan(0.2);
    expect(Math.max(...still.values())).toBeLessThan(1);
  }
});

it('never leaps ahead, also where the timetable gives a short stretch hardly any time', () => {
  const leg = calling(min(0), 6, 2);
  leg.pattern.at = [0, 6700, 7400, 8100, 9100, 9600, 10000];
  const { tops, mean } = watch(scriptOf(journey(leg)), leg);
  expect(Math.max(...tops)).toBeLessThan(mean * 2);
});

it('goes no faster between stops far apart than between others', () => {
  const leg = calling(min(0), 5, 3);
  leg.pattern.at = [0, 800, 1600, 5600, 6400, 7200];
  const { tops } = watch(scriptOf(journey(leg)), leg);
  // From the second stretch to the one before the last.
  expect(tops[2] / tops[1]).toBeLessThan(1.05);
  expect(tops[2] / tops[3]).toBeLessThan(1.05);
});

/** Follows the Vehicle through a ride: seconds it stands at each stop, and its top speed on each stretch, in metres a second. */
function watch(s: Script, leg: RideLeg) {
  const b = s.beats.find((x) => x.act === 'ride')!;
  const at = (t: number) => motionAt(leg.trip, leg.pattern, s.at(t).clock).m;
  const STEP = 0.02;
  const still = new Map<number, number>();
  const tops: number[] = leg.pattern.at.slice(1).map(() => 0);
  for (let t = b.from; t + STEP < b.from + b.length; t += STEP) {
    const [now, then] = [at(t), at(t + STEP)];
    expect(then).toBeGreaterThanOrEqual(now - 0.01);
    const on = leg.pattern.at.findIndex((x) => x > now + 1) - 1;
    if (on >= 0) tops[on] = Math.max(tops[on], (then - now) / STEP);
    const k = leg.pattern.at.findIndex((x) => Math.abs(x - now) < 1);
    if (k > 0 && k < leg.off) still.set(k, (still.get(k) ?? 0) + STEP);
  }
  return { still, tops, mean: (at(b.from + b.length) - at(b.from)) / b.length };
}

it('sets off while he sits down, and shows the window longest on the first ride', () => {
  const s = scriptOf(journey(calling(min(0), 3, 2), wait(min(6), min(8)), calling(min(8), 3, 2)));
  const sit = s.beats.find((b) => b.act === 'sit')!;
  expect([sit.start, sit.end > sit.start]).toEqual([min(0), true]);
  const look = (n: number) => (['sit', 'gaze', 'out'] as const).reduce((sum, a) => sum + lasting(s, a, n), 0);
  expect(look(0)).toBeCloseTo(4, 0);
  expect(look(1)).toBeLessThan(look(0) * 0.8);
});

it('leaves him time to greet the driver of a bus', () => {
  const bus = calling(min(0), 3, 2);
  const on = (r: RideLeg) => lasting(scriptOf(journey(r)), 'board');
  expect(on({ ...bus, pattern: { ...bus.pattern, network: 'stcp' } })).toBeGreaterThan(on(bus) + 1);
});

it('knows which stations are underground where the map is unsure', () => {
  const at = (name: string, line: string, tunnels: [number, number][]) => isUnder({ ...calling(min(0), 1, 2, [name], line), shape: { pts: [], tunnels } }, 'on');
  const inside: [number, number][] = [[0, 900]];
  expect(at('Trindade', 'A', inside)).toBe(false);
  expect(at('Trindade', 'D', inside)).toBe(true);
  expect(at('Carolina Michaelis', 'B', inside)).toBe(false);
  expect(at('Casa da Música', 'C', [])).toBe(true);
  expect(at('Estádio do Dragão', 'A', [])).toBe(true);
  expect([at('Bolhão', 'A', inside), at('Sete Bicas', 'A', [])]).toEqual([true, false]);
});

it('takes no more than two minutes with many rides either', () => {
  const legs = [0, 1, 2, 3, 4].flatMap((i) => [walk(min(i * 40), min(i * 40 + 5)), wait(min(i * 40 + 5), min(i * 40 + 10)), calling(min(i * 40 + 10), 10, 3)]);
  const s = scriptOf(journey(...legs));
  expect(s.length).toBeLessThanOrEqual(120.01);
  expect(s.at(s.length).clock).toBe(min(200));
  expect(s.at(s.when(min(100))).clock).toBeCloseTo(min(100), 0);
});

it('walks straight across to the next Vehicle at the same stop, without greeting it again', () => {
  const s = scriptOf(journey(walk(min(0), min(4)), ride(min(7), min(20)), wait(min(20), min(26)), ride(min(26), min(40))));
  expect(acts(s)).toEqual(['walk', 'greet', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'cross', 'wait', 'arrive', 'board', 'sit', 'gaze', 'out', 'ride', 'alight', 'cheer']);
  // A bus stops where the last one did.
  const bus = (l: RideLeg): RideLeg => ({ ...l, pattern: { ...l.pattern, network: 'stcp', model: 'bus' } });
  expect(acts(scriptOf(journey(bus(ride(min(7), min(20))), wait(min(20), min(26)), bus(ride(min(26), min(40))))))).not.toContain('cross');
  // With a walk in between it is another stop.
  expect(acts(scriptOf(journey(ride(min(7), min(20)), walk(min(20), min(22)), ride(min(26), min(40))))).filter((a) => a === 'greet')).toHaveLength(2);
});

/** A ride along one of Trindade's tracks, getting on or off there. */
const through = (line: string, from: number[], to: number[], start: number, end: 'on' | 'off'): RideLeg => {
  const l = calling(start, 1, 10, end === 'on' ? ['Trindade', 'x'] : ['x', 'Trindade'], line);
  return { ...l, shape: { pts: [lonLat(from), lonLat(to)], tunnels: [] }, pattern: { ...l.pattern, at: end === 'on' ? [30, 60] : [0, 30] } };
};

it('knows the platforms of Trindade', () => {
  const at = (...a: [string, number[], number[]]) => platformAt(through(...a, min(0), 'on'), 'on');
  expect(at('D', [-31.2, -23], [-31.2, 60])).toBe('D1');
  expect(at('D', [-34.9, 37], [-34.9, -50])).toBe('D2');
  expect(at('A', [13.5, -21], [2, 60])).toBe('1');
  expect(at('A', [2.6, 38], [13, -40])).toBe('2');
  expect(at('E', [-4.4, 7.5], [-14, 70])).toBe('3');
  expect(platformAt(calling(min(0), 1, 10, ['Bolhão', 'x'], 'A'), 'on')).toBeNull();
});

it('climbs two flights at Trindade from line D to each other platform, past the validators', () => {
  const ends: Record<PlatformId, number[]> = { D1: [-28, 5], D2: [-38, 8], 1: [11.3, 18], 2: [4, 7], 3: [-1.8, 7] };
  for (const from of ['D1', 'D2'] as const) for (const to of ['1', '2', '3'] as const) for (const [a, b] of [[from, to], [to, from]]) {
    const way = wayAcross(a, lonLat(ends[a]), b, lonLat(ends[b]));
    expect(way.scan).not.toBeNull();
    expect(way.at(way.scan!)[2]).toBe(FLOOR);
    expect(way.length).toBeLessThan(150);
    let last = 0;
    for (let t = 0; t <= lastingOn(way); t += 0.05) {
      const { m } = progressOn(way, t);
      expect(m).toBeGreaterThanOrEqual(last);
      last = m;
    }
    expect(last).toBeGreaterThan(way.length - 0.5);
  }
  // On the same platform there is nothing to climb.
  expect(wayAcross('2', lonLat([4, 7]), '2', lonLat([5, 2])).scan).toBeNull();
  // Nor between the two sides of the platform in the middle.
  expect(wayAcross('2', lonLat(ends[2]), '3', lonLat(ends[3])).length).toBeLessThan(8);
});

it('sees him past every corner of the hall at Trindade, without a jump', () => {
  const ends: Record<PlatformId, number[]> = { D1: [-28, 5], D2: [-38, 8], 1: [11.3, 18], 2: [4, 7], 3: [-1.8, 7] };
  const all = Object.keys(ends) as PlatformId[];
  let [places, hidden] = [0, 0];
  for (const a of all) for (const b of all) {
    const way = wayAcross(a, lonLat(ends[a]), b, lonLat(ends[b]));
    let last = trailing(way, 0, 4.6);
    for (let m = 0; m <= way.length; m += 0.1) {
      const back = trailing(way, m, 4.6);
      places++;
      if (!inSight(way.at(m), way.at(m - back))) hidden++;
      expect(Math.abs(back - last)).toBeLessThan(0.1);
      last = back;
    }
  }
  // At the very edge of some stairs a shoulder is hidden.
  expect(hidden / places).toBeLessThan(0.01);
});

/** The ends of the flights between the hall and the street on the way, by where their tops are. */
const flights = (way: ReturnType<typeof wayOut>) => way.pts.flatMap((p, i) => {
  const q = way.pts[i + 1];
  if (!q || p[2] + q[2] !== FLOOR * 3) return [];
  const [x, y] = p[2] > q[2] ? p : q;
  return [`${p[2] < q[2] ? 'up' : 'down'} ${x > 10 ? 'one' : y < 0 ? 'main' : 'gap'}`];
});

it('takes the stairs at Trindade that people take', () => {
  const at: Record<PlatformId, number[]> = { D1: [-28, 0], D2: [-38, 24], 1: [12.6, 7], 2: [4, 7], 3: [-1.8, 7] };
  const across = (a: PlatformId, b: PlatformId) => flights(wayAcross(a, lonLat(at[a]), b, lonLat(at[b])));
  for (const d of ['D1', 'D2'] as const) {
    for (const up of ['2', '3'] as const) expect([across(d, up), across(up, d)]).toEqual([['up main'], ['down main']]);
    expect([across(d, '1'), across('1', d)]).toEqual([['up one'], ['down one']]);
  }
  for (const up of ['2', '3'] as const) expect([across('1', up), across(up, '1')]).toEqual([['down one', 'up gap'], ['down gap', 'up one']]);
  // To the buses one always leaves by the same doors.
  const out = (p: PlatformId) => wayOut(p, lonLat(at[p]));
  expect((['1', '2', '3', 'D1', 'D2'] as const).map((p) => flights(out(p)))).toEqual([['down one', 'up main'], [], [], ['up main'], ['up main']]);
  for (const p of ['1', '2', '3', 'D1', 'D2'] as const) {
    expect(out(p).pts.at(-1)!.slice(0, 2).map(Math.round)).toEqual(ENTRANCE.map(Math.round));
    expect(out(p).scan).toBeNull();
  }
});

it('shows the way out of Trindade to a bus, and then the rest of the walk', () => {
  const off = through('A', [13.5, -21], [2, 60], min(0), 'off');
  const bus = { ...(walk(min(10), min(14)) as WalkLeg), pts: [lonLat([7, 9]), lonLat(ENTRANCE), lonLat([-26, -48])] };
  const s = scriptOf(journey(off, bus));
  expect(acts(s).slice(-4)).toEqual(['alight', 'leave', 'walk', 'cheer']);
  const [leave, on] = s.beats.slice(-3);
  expect(leave.end).toBeCloseTo(on.start);
  expect(leave.end).toBeGreaterThan(min(10));
  expect(metres(bus.pts[1])[0]).toBeCloseTo(ENTRANCE[0]);
  // Another way, and he comes up at the stop as elsewhere.
  expect(acts(scriptOf(journey(off, { ...bus, pts: [lonLat([7, 9]), lonLat([30, 5])] })))).not.toContain('leave');
});

it('takes longer to change at Trindade than elsewhere, and needs no other stairs there', () => {
  const s = scriptOf(journey(through('D', [-31.2, -23], [-31.2, 60], min(0), 'off'), wait(min(10), min(16)), through('A', [2.6, 38], [13, -40], min(16), 'on')));
  expect(acts(s).filter((a) => ['up', 'down', 'greet'].includes(a))).toEqual(['greet']);
  expect(lasting(s, 'cross')).toBeGreaterThan(6);
  expect(lasting(s, 'cross')).toBeLessThan(14.5);
});

it('walks on as soon as he is out, without waiting for the doors', () => {
  expect(lasting(scriptOf(simple), 'alight')).toBeLessThan(2.3);
  const change = scriptOf(journey(ride(min(7), min(20)), wait(min(20), min(26)), ride(min(26), min(40))));
  expect(lasting(change, 'alight')).toBeLessThan(2.3);
  expect(lasting(change, 'alight', 1)).toBeGreaterThan(3);
});

it('shows the one station under the ground everywhere but at Trindade and in the open', () => {
  const at = (name: string, tunnels: [number, number][]) => ({ ...calling(NINE, 2, 2, [name], 'D'), shape: { pts: [], tunnels } });
  expect(isHalt(at('Bolhão', [[0, 900]]), 'on')).toBe(true);
  expect(isHalt(at('Trindade', [[0, 900]]), 'on')).toBe(false);
  expect(isHalt(at('Santo Ovídio', []), 'on')).toBe(false);
});

it('climbs the stairs of a station at either end, all the way up', () => {
  for (const end of [1, -1] as const) {
    const way = wayUp([4, 0], end);
    const [, y, up] = way.at(way.length);
    expect(up).toBeCloseTo(FLOOR);
    expect(Math.sign(y)).toBe(end);
  }
});

it('counts the minutes down to none as the metro comes in', () => {
  expect([300, 200, 86, 85, 26, 25, 0, -9].map((left) => minutesTo(NINE, NINE - left))).toEqual([5, 3, 2, 1, 1, 0, 0, 0]);
});

it('knows when metros leave from each platform of Trindade', () => {
  const pts = [lonLat([-31, -500]), lonLat([-31, 500])];
  const pattern = (stops: string[], shape: number) => ({ ...ride(0, 1).pattern, line: 'D', shape, stops, at: [500, 900] });
  const trip = (pattern: number, dep: number) => ({ id: `${dep}`, pattern, headsign: `to ${pattern}`, arr: [dep, dep + 60], dep: [dep, dep + 60] });
  const stop = (name: string) => ({ id: name, name }) as never;
  const found = leavingFrom({
    stops: { t: stop('Trindade'), b: stop('Bolhão') }, shapes: [{ pts, tunnels: [] }, { pts: [...pts].reverse(), tunnels: [] }],
    patterns: [pattern(['t', 'b'], 0), pattern(['t', 'b'], 1), pattern(['b', 't'], 0)], trips: [trip(0, 900), trip(0, 300), trip(1, 600), trip(2, 100)],
  });
  expect(found.D1).toEqual([{ at: 300, to: 'to 0' }, { at: 900, to: 'to 0' }]);
  expect(found.D2).toEqual([{ at: 600, to: 'to 1' }]);
  expect([found[1], found[2], found[3]]).toEqual([[], [], []]);
});
