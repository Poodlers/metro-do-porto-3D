import { inTunnel } from '../shared/geo.ts';
import { motionAt, timeAt } from '../shared/motion.ts';
import { besideDriver } from '../shared/types.ts';
import type { Journey, RideLeg } from './journey.ts';

/**
 * What is going on. After boarding, he sits down, gazes out of the window, and the view goes out to the Vehicle, which
 * then rides along its line without a break.
 */
export type Act = 'walk' | 'greet' | 'down' | 'wait' | 'arrive' | 'board' | 'sit' | 'gaze' | 'out' | 'ride' | 'alight' | 'up' | 'cheer';

export interface Beat {
  act: Act;
  /** Which Leg it belongs to; for all that happens around a ride, the ride. */
  leg: number;
  /** When it starts in the Playback, and how long it takes, in seconds. With very many rides all of it is shown a little faster. */
  from: number;
  length: number;
  /** What the clock says meanwhile, in seconds after midnight. */
  start: number;
  end: number;
  way?: Way;
}

/** The way of a ride. */
interface Way {
  /** Metres along the shape: where this begins, every stop on the way, and where he gets off. */
  at: number[];
  /** What the clock says as the Vehicle comes to a place, or as it leaves. */
  clock(m: number, leaving?: boolean): number;
}

export interface Moment {
  beat: Beat;
  index: number;
  /** How much of the beat has gone, from 0 to 1. */
  part: number;
  clock: number;
}

export interface Script {
  beats: Beat[];
  /** Seconds. */
  length: number;
  at(t: number): Moment;
  /** The moment at which the clock first shows a time. */
  when(clock: number): number;
}

/** Seconds each thing takes. While he greets, boards and the like, the clock stands still. */
const TAKES = { greet: 3, down: 2.2, arrive: 3, board: 4.2, hello: 1.4, alight: 3.6, up: 2, cheer: 4 };
/** Seconds inside, at the window and going out of it, on the first ride; and how much of that on the others. */
const WINDOW = { sit: 1.5, gaze: 1.3, out: 1.4 };
const AGAIN = 0.65;
/** Seconds of the wait during which the Vehicle is seen to arrive. */
const ARRIVING = 25;
/** How many times faster than life the Vehicle moves while he is seen inside. */
const INSIDE = 1.3;
/** Seconds a ride stands at each stop on the way, and at all of them together at most. */
const CALL = 0.4;
const CALLS = 10;
/** Seconds that all of it may take. */
const LONGEST = 120;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Platforms right at the mouth of a tunnel, where the map is no help: are they underground? */
const AT_THE_MOUTH: Record<string, (line: string) => boolean> = {
  'Trindade': (line) => line === 'D',
  'Carolina Michaelis': () => false,
  'Casa da Música': () => true,
  'Estádio do Dragão': () => true,
};

/** Is the stop at one end of a ride underground? */
export function isUnder({ pattern, stops, shape, ...ends }: RideLeg, end: 'on' | 'off'): boolean {
  const k = ends[end];
  const known = pattern.network === 'metro' ? AT_THE_MOUTH[stops[k]?.name] : undefined;
  return known ? known(pattern.line) : inTunnel(shape.tunnels, pattern.at[k]);
}

/** Starts and stops gently. Gives how far along, from 0 to 1. */
function gently(p: number, ramp: number): number {
  const top = 1 / (1 - ramp);
  if (p < ramp) return (top * p * p) / (2 * ramp);
  if (p > 1 - ramp) return 1 - (top * (1 - p) ** 2) / (2 * ramp);
  return top * (p - ramp / 2);
}

/** Turns a Journey into a Playback of up to two minutes: what happens when, and what the clock says. */
export function scriptOf(j: Journey): Script {
  const beats = write(j);
  // With many Legs that may be too long, so he walks faster.
  const walks = beats.filter((b) => b.act === 'walk');
  const over = secondsOf(beats) - LONGEST;
  if (over > 0 && walks.length) for (const b of walks) b.length *= Math.max(0.5, 1 - over / secondsOf(walks));
  let total = 0;
  for (const b of beats) {
    b.from = total;
    total += b.length;
  }
  // And if that is not enough, everything goes faster.
  const haste = Math.max(1, total / LONGEST);
  const length = total / haste;

  const at = (time: number): Moment => {
    const t = time * haste;
    let index = beats.length - 1;
    while (index > 0 && beats[index].from > t) index--;
    const beat = beats[index];
    const part = clamp((t - beat.from) / beat.length, 0, 1);
    const gone = beat.act === 'arrive' ? 1 - (1 - part) ** 2 : beat.act === 'walk' ? gently(part, 0.08) : part;
    return { beat, index, part, clock: beat.way ? riding(beat, beat.way, part) : beat.start + (beat.end - beat.start) * gone };
  };
  const when = (clock: number): number => {
    let [lo, hi] = [0, length];
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (at(mid).clock < clock) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  return { beats, length, at, when };
}

const secondsOf = (beats: Beat[]) => beats.reduce((sum, b) => sum + b.length, 0);

/** Goes from 0 to 1, setting off and stopping gently, each for its own share of the time. */
function between(p: number, off: number, stop: number): number {
  const top = 1 / (1 - (off + stop) / 2);
  if (p < off) return (top * p * p) / (2 * off);
  if (p > 1 - stop) return 1 - (top * (1 - p) ** 2) / (2 * stop);
  return top * (p - off / 2);
}

const standing = (stops: number) => Math.min(CALL, CALLS / Math.max(1, stops));

/**
 * What the clock says during a ride. It is paced by the distance and not by the timetable, whose whole minutes would have
 * the Vehicle leap over short stretches. At every stop it stands for a moment, however long it waits there.
 */
function riding({ length, start, end }: Beat, { at, clock }: Way, part: number): number {
  const stretches = at.length - 1;
  const stand = standing(stretches - 1);
  // Longer stretches go a little faster; the first and the last, seen from closer, slower.
  const shares = at.slice(1).map((m, i) => Math.max(1, m - at[i]) ** 0.75 * (i === 0 || i === stretches - 1 ? 1.5 : 1));
  const second = (length - stand * (stretches - 1)) / shares.reduce((a, b) => a + b, 0);
  let t = part * length;
  for (let i = 0; i < stretches; i++) {
    const takes = shares[i] * second;
    if (t < takes) return clamp(clock(at[i] + (at[i + 1] - at[i]) * between(t / takes, i ? 0.3 : 0.5, i < stretches - 1 ? 0.3 : 0.5)), start, end);
    t -= takes;
    if (i === stretches - 1) break;
    if (t < stand) {
      const [comes, leaves] = [clock(at[i + 1]), clock(at[i + 1], true)];
      return clamp(comes + (leaves - comes) * (t / stand), start, end);
    }
    t -= stand;
  }
  return end;
}

/** Everything that happens. */
function write(j: Journey): Beat[] {
  const beats: Beat[] = [];
  const add = (act: Act, leg: number, length: number, start: number, end = start) => beats.push({ act, leg, from: 0, length, start, end });
  let ridden = 0;
  j.legs.forEach((l, i) => {
    if (l.kind === 'walk') add('walk', i, clamp(4 + l.metres / 70, 4.5, 12), l.start, l.end);
    if (l.kind !== 'ride') return;
    const before = j.legs[i - 1];
    const start = before?.kind === 'wait' ? before.start : l.start;
    const arriving = Math.max(start, l.start - ARRIVING);
    add('greet', i, TAKES.greet, start);
    if (isUnder(l, 'on')) add('down', i, TAKES.down, start);
    if (arriving > start) add('wait', i, clamp(3.5 + (arriving - start) / 240, 3.5, 6), start, arriving);
    // Seen even when there is no wait: it is what he has come for.
    add('arrive', i, TAKES.arrive, arriving, l.start);
    // On a bus he greets the driver.
    add('board', i, TAKES.board + (besideDriver(l.pattern.network) ? TAKES.hello : 0), l.start);

    // When it stands still at his stop, which may be before it is due.
    const there = clamp(timeAt(l.trip, l.pattern, l.pattern.at[l.off]) + l.shift, l.start, l.end);
    let clock = l.start;
    const share = ridden++ ? AGAIN : 1;
    const window = (WINDOW.sit + WINDOW.gaze + WINDOW.out) * share;
    // A very short ride must leave time to come into its stop.
    const inside = Math.min(INSIDE, ((there - clock) * 0.5) / window);
    for (const act of ['sit', 'gaze', 'out'] as const) {
      const length = WINDOW[act] * share;
      add(act, i, length, clock, clock + length * inside);
      clock += length * inside;
    }
    // Long rides are the most sped up.
    const way: Way = { at: [], clock: (m, leaving) => timeAt(l.trip, l.pattern, m, leaving) + l.shift };
    const { m } = motionAt(l.trip, l.pattern, clock - l.shift);
    way.at = [m, ...l.pattern.at.slice(l.on + 1, l.off + 1).filter((x) => x > m + 1)];
    add('ride', i, clamp(7 + 3.2 * Math.sqrt((there - clock) / 60), 9, 28) + standing(way.at.length - 2) * (way.at.length - 2), clock, there);
    beats[beats.length - 1].way = way;
    add('alight', i, TAKES.alight, there, l.end);
    if (isUnder(l, 'off')) add('up', i, TAKES.up, l.end);
  });
  add('cheer', j.legs.length - 1, TAKES.cheer, j.end);
  return beats;
}
