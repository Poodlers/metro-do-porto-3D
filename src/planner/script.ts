import { inTunnel } from '../shared/geo.ts';
import type { Journey, RideLeg } from './journey.ts';

/** What the Traveller is doing. */
export type Act = 'walk' | 'greet' | 'wait' | 'down' | 'arrive' | 'board' | 'ride' | 'alight' | 'up' | 'cheer';

export interface Beat {
  act: Act;
  /** Which Leg it belongs to; for all that happens around a ride, the ride. */
  leg: number;
  /** When it starts in the Playback, and how long it takes, in seconds. */
  from: number;
  length: number;
  /** What the clock says meanwhile, in seconds after midnight. */
  start: number;
  end: number;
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
const TAKES = { greet: 3, down: 2, arrive: 2.6, board: 3.6, alight: 3, up: 2, cheer: 4 };
/** Seconds of the wait during which the Vehicle is seen to arrive. */
const ARRIVING = 25;
const SHORTEST = 60;
const LONGEST = 88;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Is the stop at one end of a ride underground? */
export const isUnder = (r: RideLeg, end: 'on' | 'off') => inTunnel(r.shape.tunnels, r.pattern.at[r[end]]);

/** Starts and stops gently. Gives how far along, from 0 to 1. */
function gently(p: number, ramp: number): number {
  const top = 1 / (1 - ramp);
  if (p < ramp) return (top * p * p) / (2 * ramp);
  if (p > 1 - ramp) return 1 - (top * (1 - p) ** 2) / (2 * ramp);
  return top * (p - ramp / 2);
}

/** Turns a Journey into a Playback of about a minute: what happens when, and what the clock says. */
export function scriptOf(j: Journey): Script {
  const beats: Beat[] = [];
  const add = (act: Act, leg: number, length: number, start: number, end = start) => beats.push({ act, leg, from: 0, length, start, end });
  j.legs.forEach((l, i) => {
    if (l.kind === 'walk') add('walk', i, clamp(4 + l.metres / 70, 4.5, 12), l.start, l.end);
    if (l.kind !== 'ride') return;
    const before = j.legs[i - 1];
    const waited = before?.kind === 'wait' ? before : null;
    const start = waited?.start ?? l.start;
    const arriving = Math.max(start, l.start - ARRIVING);
    add('greet', i, TAKES.greet, start);
    if (arriving > start) add('wait', i, clamp(3.5 + (arriving - start) / 240, 3.5, 6), start, arriving);
    if (isUnder(l, 'on')) add('down', i, TAKES.down, arriving);
    // Seen even when there is no wait: it is what he has come for.
    add('arrive', i, TAKES.arrive, arriving, l.start);
    add('board', i, TAKES.board, l.start);
    // Long rides are the most sped up.
    add('ride', i, clamp(5 + 2.4 * Math.sqrt((l.end - l.start) / 60), 7, 20), l.start, l.end);
    add('alight', i, TAKES.alight, l.end);
    if (isUnder(l, 'off')) add('up', i, TAKES.up, l.end);
  });
  add('cheer', j.legs.length - 1, TAKES.cheer, j.end);

  const moving = (b: Beat) => b.act === 'walk' || b.act === 'ride';
  const total = (list: Beat[]) => list.reduce((sum, b) => sum + b.length, 0);
  const free = total(beats.filter(moving));
  const fixed = total(beats) - free;
  const k = clamp(1, (SHORTEST - fixed) / free, (LONGEST - fixed) / free);
  let length = 0;
  for (const b of beats) {
    if (moving(b)) b.length *= clamp(k, 0.45, 1.5);
    b.from = length;
    length += b.length;
  }

  const at = (t: number): Moment => {
    let index = beats.length - 1;
    while (index > 0 && beats[index].from > t) index--;
    const beat = beats[index];
    const part = clamp((t - beat.from) / beat.length, 0, 1);
    const gone = beat.act === 'arrive' ? 1 - (1 - part) ** 2 : moving(beat) ? gently(part, beat.act === 'walk' ? 0.08 : 0.15) : part;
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
