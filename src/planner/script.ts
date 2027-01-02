import { inTunnel, Path } from '../shared/geo.ts';
import { motionAt, timeAt } from '../shared/motion.ts';
import { platformsApart } from '../shared/platforms.ts';
import { byEntrance, doorBy, lasting, platformAt, wayAcross, wayOut } from '../shared/trindade.ts';
import { besideDriver, inStreet } from '../shared/types.ts';
import type { Journey, RideLeg } from './journey.ts';

/**
 * What is going on. After boarding, he sits down, gazes out of the window, and the view goes out to the Vehicle, which
 * then rides along its line without a break. To change at a stop he goes straight across to the next Vehicle.
 */
export type Act = 'walk' | 'greet' | 'down' | 'wait' | 'arrive' | 'board' | 'sit' | 'gaze' | 'out' | 'ride' | 'alight' | 'climb' | 'cross' | 'leave' | 'up' | 'cheer';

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
  /** How it goes from each of these places to the next. */
  stretches: Stretch[];
}

/** From one stop to the next: seconds to get up to speed and to brake, how much of its speed it has to begin with, and all the seconds it takes. */
interface Stretch {
  off: number;
  stop: number;
  going: number;
  takes: number;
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
const TAKES = { greet: 3, down: 2.2, arrive: 3, board: 4.2, hello: 1.4, alight: 3.6, climb: 4.2, off: 2.8, out: 1.9, cross: 2.2, over: 4.4, up: 2, cheer: 4 };
/** Seconds more that he takes to sit down while the metro drives out of a station under the ground. */
const PULLING_OUT = 1.3;
/** Seconds inside, at the window and going out of it, on the first ride; and how much of that on the others. */
const WINDOW = { sit: 1.5, gaze: 1.3, out: 1.4 };
const AGAIN = 0.65;
/** Seconds of the wait during which the Vehicle is seen to arrive. */
const ARRIVING = 25;
/** The minutes a display on the platform gives for one that leaves at `start`: none once it comes in. */
export const minutesTo = (start: number, clock: number): number => Math.max(0, Math.ceil((start - clock - ARRIVING) / 60));
/** How many times faster than life the Vehicle moves at least while he is seen inside. */
const INSIDE = 1.3;
/** Metres it has left the stop behind when the view goes out of his window: trains, and those in the street. But not more than so much of the way to the next stop. */
const LEFT = { rails: 110, street: 40, share: 0.4 };
/** Seconds a ride stands at each stop on the way, and at all of them together at most. */
const CALL = 0.4;
const CALLS = 10;
/** Seconds a Vehicle takes to get up to speed or to brake; and where it is seen from closer, at both ends of the ride. */
const RAMP = 0.45;
const RAMP_CLOSE = 1.8;
/** Seconds of the wait, at most, that walking across to the next Vehicle takes. */
const CROSSING = 150;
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

/** Is it a station of the metro under the ground other than Trindade? They are all shown alike. */
export const isHalt = (l: RideLeg, end: 'on' | 'off'): boolean => l.pattern.network === 'metro' && l.stops[l[end]]?.name !== 'Trindade' && isUnder(l, end);

/** The ride before this one, if he changes from it at the same stop. */
export function changedFrom(j: Journey, leg: number): RideLeg | null {
  const before = j.legs[leg - 1]?.kind === 'wait' ? j.legs[leg - 2] : j.legs[leg - 1];
  return before?.kind === 'ride' ? before : null;
}

/** Where he leaves Trindade after a ride for the square with the buses: metres along the walk that follows, or null if he does not go that way. */
export function leavingBy(j: Journey, leg: number): number | null {
  const [l, next] = [j.legs[leg], j.legs[leg + 1]];
  return l?.kind === 'ride' && next?.kind === 'walk' && platformAt(l, 'off') ? byEntrance(next.pts) : null;
}

/** Seconds it takes to walk from the platform of one ride to that of the next. Buses and trams come to where he is. */
function crossing(from: RideLeg, to: RideLeg): number {
  if (inStreet(to.pattern.network)) return 0;
  const [a, b] = [platformAt(from, 'off'), platformAt(to, 'on')];
  return a && b ? lasting(wayAcross(a, doorBy(a), b, doorBy(b))) : platformsApart(from, to) > 7 ? TAKES.over : TAKES.cross;
}

/** Seconds it takes to get off: until he is out, if he walks on at once, and otherwise until he is beside the sign. */
function gettingOff(l: RideLeg, next: Journey['legs'][number] | undefined): number {
  if (next?.kind === 'ride' && crossing(l, next) && ((platformAt(l, 'off') && platformAt(next, 'on')) || isUnder(l, 'off') === isUnder(next, 'on'))) return TAKES.out;
  if (isHalt(l, 'off') || (next?.kind === 'walk' && !isUnder(l, 'off'))) return TAKES.out;
  return inStreet(l.pattern.network) ? TAKES.off : TAKES.alight;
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

/** Goes from 0 to 1, setting off and stopping gently, each for its own share of the time. At first it has `going` of its full speed. */
function between(p: number, off: number, stop: number, going: number): number {
  const top = 1 / (1 - (off * (1 - going) + stop) / 2);
  if (p < off) return top * (going * p + ((1 - going) * p * p) / (2 * off));
  if (p > 1 - stop) return 1 - (top * (1 - p) ** 2) / (2 * stop);
  return top * (p - (off * (1 - going)) / 2);
}

const standing = (stops: number) => Math.min(CALL, CALLS / Math.max(1, stops));

/** Shares some seconds out over the way so that it cruises at one speed throughout, however far apart the stops are. It begins at so many metres a second. */
function paced(at: number[], seconds: number, first: number): Stretch[] {
  const far = at.slice(1).map((m, i) => Math.max(0.1, m - at[i]));
  const cruising = (speed: number) => far.map((metres, i): Stretch => {
    const off = i ? RAMP : RAMP_CLOSE;
    const stop = i < far.length - 1 ? RAMP : RAMP_CLOSE;
    // Where there is no room to get up to speed, it brakes sooner.
    const reached = Math.min(1, Math.sqrt((2 * metres) / (speed * (off + stop))));
    const going = i ? 0 : Math.min(1, first / (speed * reached));
    return { off: off * reached, stop: stop * reached, going, takes: metres / (speed * reached) + ((off * (1 - going) + stop) * reached) / 2 };
  });
  let [slow, fast] = [0.1, 1e6];
  for (let i = 0; i < 60; i++) {
    const speed = Math.sqrt(slow * fast);
    if (cruising(speed).reduce((sum, x) => sum + x.takes, 0) > seconds) slow = speed;
    else fast = speed;
  }
  return cruising(fast);
}

/**
 * What the clock says during a ride. It is paced by the distance and not by the timetable, whose whole minutes would have
 * the Vehicle leap over short stretches. At every stop it stands for a moment, however long it waits there.
 */
function riding({ length, start, end }: Beat, { at, clock, stretches }: Way, part: number): number {
  const stand = standing(stretches.length - 1);
  let t = part * length;
  for (const [i, { off, stop, going, takes }] of stretches.entries()) {
    if (t < takes) return clamp(clock(at[i] + (at[i + 1] - at[i]) * between(t / takes, off / takes, stop / takes, going)), start, end);
    t -= takes;
    if (i === stretches.length - 1) break;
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
    if (l.kind === 'walk') {
      // The part of it inside Trindade has been seen.
      const seen = leavingBy(j, i - 1);
      const share = seen === null ? 0 : seen / new Path(l.pts).length;
      add('walk', i, clamp(4 + (l.metres * (1 - share)) / 70, 4.5, 12), l.start + (l.end - l.start) * share, l.end);
    }
    if (l.kind !== 'ride') return;
    const before = j.legs[i - 1];
    const start = before?.kind === 'wait' ? before.start : l.start;
    const arriving = Math.max(start, l.start - ARRIVING);
    const from = changedFrom(j, i);
    let ready = start;
    if (from) {
      const across = crossing(from, l);
      const indoors = platformAt(from, 'off') && platformAt(l, 'on');
      if (!indoors && isUnder(from, 'off') && !isUnder(l, 'on')) {
        const k = i - (before === from ? 1 : 2);
        if (isHalt(from, 'off')) add('climb', k, TAKES.climb, start);
        add('up', k, TAKES.up, start);
      }
      if (!indoors && !isUnder(from, 'off') && isUnder(l, 'on')) add('down', i, TAKES.down, start);
      else if (across) add('cross', i, across, start, (ready = Math.min(arriving, start + CROSSING)));
    } else {
      add('greet', i, TAKES.greet, start);
      if (isUnder(l, 'on')) add('down', i, TAKES.down, start);
    }
    if (arriving > ready) add('wait', i, clamp(3.5 + (arriving - ready) / 240, 3.5, 6), ready, arriving);
    // Seen even when there is no wait: it is what he has come for.
    add('arrive', i, TAKES.arrive, arriving, l.start);
    // On a bus he greets the driver.
    add('board', i, TAKES.board + (besideDriver(l.pattern.network) ? TAKES.hello : 0), l.start);

    // When it stands still at his stop, which may be before it is due.
    const there = clamp(timeAt(l.trip, l.pattern, l.pattern.at[l.off]) + l.shift, l.start, l.end);
    let clock = l.start;
    const share = ridden++ ? AGAIN : 1;
    // From under the ground he first sees the station go by.
    const more = l.pattern.network === 'metro' && isUnder(l, 'on') ? PULLING_OUT : 0;
    const seated = (WINDOW.sit + WINDOW.gaze) * share + more;
    // Seen from outside it is well on its way.
    const { at: stops } = l.pattern;
    const left = stops[l.on] + Math.min(inStreet(l.pattern.network) ? LEFT.street : LEFT.rails, (stops[l.on + 1] - stops[l.on]) * LEFT.share);
    const leaves = (timeAt(l.trip, l.pattern, left) + l.shift - clock) / seated;
    // A very short ride must leave time to come into its stop.
    const inside = Math.min(Math.max(INSIDE, leaves), ((there - clock) * 0.5) / (seated + WINDOW.out * share));
    for (const act of ['sit', 'gaze', 'out'] as const) {
      const length = WINDOW[act] * share + (act === 'sit' ? more : 0);
      add(act, i, length, clock, clock + length * inside);
      clock += length * inside;
    }
    // Long rides are the most sped up.
    const { m, speed } = motionAt(l.trip, l.pattern, clock - l.shift);
    const at = [m, ...l.pattern.at.slice(l.on + 1, l.off + 1).filter((x) => x > m + 1)];
    const moving = clamp(8 + 4 * Math.sqrt((there - clock) / 60), 10, 36);
    add('ride', i, moving + standing(at.length - 2) * (at.length - 2), clock, there);
    beats[beats.length - 1].way = { at, clock: (x, leaving) => timeAt(l.trip, l.pattern, x, leaving) + l.shift, stretches: paced(at, moving, speed * inside) };
    const on = j.legs[i + 1]?.kind === 'wait' ? j.legs[i + 2] : j.legs[i + 1];
    const seen = leavingBy(j, i);
    add('alight', i, seen === null ? gettingOff(l, on) : TAKES.out, there, l.end);
    if (seen !== null && on?.kind === 'walk') {
      const platform = platformAt(l, 'off')!;
      add('leave', i, lasting(wayOut(platform, doorBy(platform))), on.start, on.start + ((on.end - on.start) * seen) / new Path(on.pts).length);
    } else if (isUnder(l, 'off') && on?.kind !== 'ride') {
      if (isHalt(l, 'off')) add('climb', i, TAKES.climb, l.end);
      add('up', i, TAKES.up, l.end);
    }
  });
  add('cheer', j.legs.length - 1, TAKES.cheer, j.end);
  return beats;
}
