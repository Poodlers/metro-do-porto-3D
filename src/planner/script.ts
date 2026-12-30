import { inTunnel } from '../shared/geo.ts';
import { timeAt } from '../shared/motion.ts';
import { besideDriver } from '../shared/types.ts';
import type { Journey, RideLeg } from './journey.ts';

/**
 * What is going on. After boarding, he sits down, gazes out of the window, and the view goes out to the Vehicle. It
 * then rides, skips ahead where nothing happens, and calls at stops.
 */
export type Act = 'walk' | 'greet' | 'down' | 'wait' | 'arrive' | 'board' | 'sit' | 'gaze' | 'out' | 'ride' | 'skip' | 'call' | 'alight' | 'up' | 'cheer';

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
  /** Which stop of the Trip it calls at. */
  stop?: number;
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
const TAKES = { greet: 3, down: 2.2, arrive: 3, board: 4.2, hello: 1.8, alight: 3.6, up: 2, cheer: 4 };
/** Seconds inside, at the window and going out of it, on the first ride; and how much of that on the others. */
const WINDOW = { sit: 2.2, gaze: 2.8, out: 2 };
const AGAIN = 0.5;
/** Seconds of the wait during which the Vehicle is seen to arrive. */
const ARRIVING = 25;
/** Seconds under way: setting off, being skipped ahead, coming into a stop and standing there. */
const SET_OFF = 1.3;
const SKIP = 0.8;
const COME_IN = 3;
const CALL = 1.4;
/** How many times faster than life the Vehicle moves: inside, and seen from above. */
const INSIDE = 1.3;
const ABOVE = 2.5;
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

/** `count` of the stops between getting on and off: the first, and others spread over the rest. */
function shown({ on, off }: RideLeg, count: number): number[] {
  const between = off - on - 1;
  return Array.from({ length: Math.min(count, between) }, (_, i) => on + 1 + Math.floor((i * between) / Math.min(count, between)));
}

/** Turns a Journey into a Playback of up to two minutes: what happens when, and what the clock says. */
export function scriptOf(j: Journey): Script {
  const rides = j.legs.filter((l) => l.kind === 'ride');
  // The first stop of each ride, whatever happens.
  const calls = new Map(rides.map((r) => [r, Math.min(1, r.off - r.on - 1)]));
  const some = write(j, calls);
  // As many more as there is time for, shared out evenly, so that short rides show them all.
  let spare = LONGEST - secondsOf(some);
  for (;;) {
    const next = rides.filter((r) => calls.get(r)! < r.off - r.on - 1).sort((a, b) => calls.get(a)! - calls.get(b)!)[0];
    spare -= SET_OFF + SKIP + COME_IN + CALL;
    if (!next || spare < 0) break;
    calls.set(next, calls.get(next)! + 1);
  }
  const beats = write(j, calls);
  // With many Legs even that is too long, so he walks faster.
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
    // The clock runs through what is skipped while the view is veiled.
    const gone = beat.act === 'arrive' ? 1 - (1 - part) ** 2 : beat.act === 'walk' ? gently(part, 0.08) : beat.act === 'skip' ? clamp((part - 0.35) / 0.3, 0, 1) : part;
    return { beat, index, part, clock: beat.start + (beat.end - beat.start) * gone };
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

/** Everything that happens, with some number of stops called at on each ride. */
function write(j: Journey, calls: Map<RideLeg, number>): Beat[] {
  const beats: Beat[] = [];
  const add = (act: Act, leg: number, length: number, start: number, end = start, stop?: number) => beats.push({ act, leg, from: 0, length, start, end, ...(stop !== undefined && { stop }) });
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

    // When it stands still at a stop, and when it goes on.
    const halt = (k: number) => clamp(timeAt(l.trip, l.pattern, l.pattern.at[k]) + l.shift, l.start, l.end);
    const stands = [...shown(l, calls.get(l) ?? 0), l.off];
    let clock = l.start;
    const share = ridden++ ? AGAIN : 1;
    const window = (WINDOW.sit + WINDOW.gaze + WINDOW.out) * share;
    // A very short ride must leave time to come into its stop.
    const inside = Math.min(INSIDE, ((halt(stands[0]) - clock) * 0.5) / window);
    for (const act of ['sit', 'gaze', 'out'] as const) {
      const length = WINDOW[act] * share;
      add(act, i, length, clock, clock + length * inside);
      clock += length * inside;
    }
    for (const k of stands) {
      const there = Math.max(clock, halt(k));
      const [off, come] = [clock + SET_OFF * ABOVE, there - COME_IN * ABOVE];
      if (come - off > SKIP * ABOVE) {
        add('ride', i, SET_OFF, clock, off);
        add('skip', i, SKIP, off, come);
        add('ride', i, COME_IN, come, there);
      } else add('ride', i, Math.max(0.5, (there - clock) / ABOVE), clock, there);
      clock = there;
      if (k === l.off) break;
      const leaves = clamp(l.trip.dep[k] + l.shift, clock, l.end);
      add('call', i, CALL, clock, leaves, k);
      clock = leaves;
    }
    add('alight', i, TAKES.alight, clock, l.end);
    if (isUnder(l, 'off')) add('up', i, TAKES.up, l.end);
  });
  add('cheer', j.legs.length - 1, TAKES.cheer, j.end);
  return beats;
}
