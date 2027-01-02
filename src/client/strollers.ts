import * as THREE from 'three';
import { at, ballInto, barInto, meshes, person, send, type Bar, type Figure, type Look, type Point } from './figures.ts';
import { AROUND, tuna } from './tuna.ts';
import type { View } from './view.ts';

/** From this zoom up they can be made out. */
const FROM = 16.6;
/** A little larger than life, to be seen between the houses. */
export const SIZE = 1.18;
/** Metres a second, and how far two steps take one. */
export const SPEED = 1.15;
const STRIDE = 0.24;
const CYCLE = 4 * STRIDE * SIZE;

export type Spot = [number, number];
/** What somebody stops for: a shop window, a stall, or a picture that one takes and the other smiles for. */
export type Act = 'look' | 'photo';
export interface Stop {
  /** The place on the loop nearest to this is where they stop. */
  at: Spot;
  act: Act;
  /** What they turn to. */
  towards: Spot;
  seconds: number;
}
/** A way round that people walk again and again. Its corners are rounded. */
export interface Loop {
  corners: Spot[];
  stops: Stop[];
  /** How many groups walk it, evenly apart. */
  groups: number;
  /** Metres above the ground, for those upstairs. */
  up?: number;
  /** Do they pull suitcases? */
  cases?: boolean;
}
export interface Band {
  at: Spot;
  /** Where they play to. */
  towards: Spot;
  /** All of a tuna instead of a guitar and a singer. */
  tuna?: boolean;
}
export interface Scene {
  loops: Loop[];
  bands: Band[];
  /** How high the ground is at a place, in the metres of the model it belongs to. */
  high: (x: number, y: number) => number;
}

/** The same numbers every time. */
export function dice(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const held = (x: number) => Math.min(1, Math.max(0, x));
const turned = (from: number, to: number, f: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * f;

/** A loop with a timetable: where somebody is who set out so many seconds ago. */
export class Round {
  readonly pts: Spot[];
  private cum: number[] = [0];
  readonly long: number;
  /** Seconds for the whole round, with all stops. */
  readonly lasts: number;
  private calls: { m: number; from: number; stop: Stop }[];

  constructor({ corners, stops }: Loop) {
    let pts = corners;
    // Cuts the corners, twice in a row at a distance from them, and then finer.
    for (const cut of [1.1, 0.5, 0.22]) pts = pts.flatMap((p, i) => {
      const [before, after] = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]];
      return [before, after].map((q): Spot => {
        const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const f = Math.min(cut, long / 3) / (long || 1);
        return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f];
      });
    });
    this.pts = [...pts, pts[0]];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i][0] - this.pts[i - 1][0], this.pts[i][1] - this.pts[i - 1][1]));
    this.long = this.cum[this.cum.length - 1];
    const all = stops.map((stop) => ({ stop, m: this.nearest(stop.at) })).sort((a, b) => a.m - b.m);
    let waited = 0;
    this.calls = all.map(({ stop, m }) => {
      const from = m / SPEED + waited;
      waited += stop.seconds;
      return { m, from, stop };
    });
    this.lasts = this.long / SPEED + waited;
  }

  private nearest([x, y]: Spot): number {
    let [best, where] = [Infinity, 0];
    for (let m = 0; m < this.long; m += 0.1) {
      const [u, v] = this.at(m);
      const d = Math.hypot(u - x, v - y);
      if (d < best) [best, where] = [d, m];
    }
    return where;
  }

  at(m: number): Spot {
    m = ((m % this.long) + this.long) % this.long;
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < m) i++;
    const [a, b] = [this.pts[i - 1], this.pts[i]];
    const f = (m - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1);
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  private way(m: number): number {
    const [a, b] = [this.at(m - 0.35), this.at(m + 0.35)];
    return Math.atan2(b[1] - a[1], b[0] - a[0]);
  }

  /** Where he is, what he does and how far into it he is, from 0 to 1. */
  when(seconds: number): { at: Spot; m: number; way: number; facing: number; pace: number; act: Act | null; into: number } {
    const t = ((seconds % this.lasts) + this.lasts) % this.lasts;
    let waited = 0;
    let near = Infinity;
    for (const { m, from, stop } of this.calls) {
      if (t >= from && t <= from + stop.seconds) {
        const [p, way] = [this.at(m), this.way(m)];
        const to = Math.atan2(stop.towards[1] - p[1], stop.towards[0] - p[0]);
        // Turns there, and back again before walking on.
        const facing = turned(way, to, smooth(held(Math.min(t - from, from + stop.seconds - t) / 0.8)));
        return { at: p, m, way, facing, pace: 0, act: stop.act, into: (t - from) / stop.seconds };
      }
      near = Math.min(near, Math.abs(t - from), Math.abs(t - from - stop.seconds));
      if (t > from) waited += stop.seconds;
    }
    const m = (t - waited) * SPEED;
    const way = this.way(m);
    return { at: this.at(m), m, way, facing: way, pace: held(near / 0.35), act: null, into: 0 };
  }
}

/** What a body does: where it is in its steps, how long those are, and how far its arms have come. All from 0 to 1. */
export interface Doing {
  step: number;
  pace: number;
  /** Holds up a telephone. */
  snap: number;
  /** Waves at whoever does. */
  wave: number;
  /** Points at what is in the window. */
  point: number;
  /** Hands apart, while clapping. */
  clap: number | null;
}

/** Everybody has the same parts, so that they can be told apart by number; those not in use have no size. */
const NONE: Bar = { a: at(0, 0, 0.5), b: at(0, 0, 0.5), wide: 0, deep: 0, side: at(0, 1, 0), color: '#000000' };

export interface Walker extends Look {
  pack?: string;
  camera?: boolean;
  /** The colour of a suitcase behind them. */
  suitcase?: string;
}

/** Somebody on his feet who looks along x. */
export function walker(who: Walker, { step, pace, snap, wave, point, clap }: Doing): Figure {
  const foot = (p: number, side: number): Point => {
    p = ((p % 1) + 1) % 1;
    // On the ground for one half, and through the air for the other.
    const [x, z] = p < 0.5 ? [STRIDE - 4 * STRIDE * p, 0] : [-STRIDE + 4 * STRIDE * (p - 0.5), 0.11 * Math.sin(Math.PI * (p - 0.5) * 2)];
    return at(x * pace, side * 0.09, 0.05 + z * pace);
  };
  const feet: [Point, Point] = [foot(step, 1), foot(step + 0.5, -1)];
  const hips = at(0, 0, 0.885 - 0.025 * pace * (1 + Math.cos(4 * Math.PI * step)) * 0.5);
  const neck = hips.clone().add(at(0.03 * pace, 0, 0.53));
  const swing = 0.26 * pace * Math.cos(2 * Math.PI * step);
  const hands = [1, -1].map((s) => {
    const hand = neck.clone().add(at(0.05 - s * swing, s * 0.25, -0.53 + 0.05 * pace));
    hand.lerp(neck.clone().add(at(0.36, s * 0.07, 0.17)), snap);
    if (s < 0) hand.lerp(neck.clone().add(at(0.1, -0.42, 0.42)), wave).lerp(neck.clone().add(at(0.46, -0.1, 0.02)), point);
    if (clap !== null) hand.lerp(neck.clone().add(at(0.33, s * (0.04 + 0.12 * clap), -0.1)), 1);
    return hand;
  }) as [Point, Point];
  const figure = person({ hips, neck, across: at(0, 1, 0), front: at(1, 0, 0), feet, hands, knees: [at(1, 0.05, 0), at(1, -0.05, 0)] }, { ...who, cap: undefined, longHair: false });
  const head = neck.clone().add(at(0, 0, 0.17));
  const across = at(0, 1, 0);
  figure.bars.push(
    who.cap ? { a: head.clone().add(at(0.08, 0, 0.07)), b: head.clone().add(at(0.26, 0, 0.05)), wide: 0.2, deep: 0.025, side: across, color: who.cap } : NONE,
    who.longHair ? { a: head.clone().add(at(-0.1, 0, 0)), b: neck.clone().add(at(-0.13, 0, -0.16)), wide: 0.25, deep: 0.08, side: across, color: who.hair } : NONE,
    who.pack ? { a: hips.clone().add(at(-0.19, 0, 0.1)), b: neck.clone().add(at(-0.2, 0, -0.04)), wide: 0.3, deep: 0.17, side: across, color: who.pack } : NONE,
    snap > 0.25 ? { a: neck.clone().add(at(0.38, 0, 0.1)), b: neck.clone().add(at(0.38, 0, 0.25)), wide: who.camera ? 0.17 : 0.08, deep: who.camera ? 0.1 : 0.015, side: across, color: who.camera ? '#26282c' : '#9fd8ff' } : { ...NONE, color: who.camera ? '#26282c' : '#9fd8ff' },
  );
  // It rolls where the right hand hangs when it does not swing.
  const grip = at(-0.3, -0.26, 0.62);
  figure.bars.push(
    who.suitcase ? { a: at(-0.52, -0.26, 0.08), b: at(-0.4, -0.26, 0.58), wide: 0.36, deep: 0.22, side: across, color: who.suitcase } : NONE,
    who.suitcase ? { a: grip, b: hips.clone().add(at(-0.04, -0.27, -0.02)), wide: 0.12, deep: 0.03, side: across, color: '#8d9096' } : NONE,
  );
  figure.balls[1].color = who.cap ?? who.hair;
  return figure;
}

const SKIN = ['#f1c9a5', '#e0ac7e', '#b97f56', '#7d5136', '#f6d7bd'];
const TOPS = ['#e4483b', '#2f7fd1', '#f2b705', '#ffffff', '#2fa572', '#ef7fb0', '#7a5cc4', '#ff8a3c', '#26282c', '#e9e2d0'];
const LEGS = ['#3f5575', '#c9b48a', '#4a4a4f', '#7d8f5a', '#26282c', '#8fb0d6'];
const HAIR = ['#2a1d16', '#d9b25f', '#8a4b2a', '#15110f', '#b9b4ac', '#3a2a1e'];
const HATS = ['#f3e3b3', '#ffffff', '#d8433a', '#2d5fa8'];
const PACKS = ['#d9542b', '#2b8a8a', '#54407d', '#394b2f'];
const SUITCASES = ['#d8433a', '#2b8a8a', '#26282c', '#e0b23c', '#5b6fae', '#d98fb0'];

/** Somebody made up by the dice. */
function anyone(roll: () => number): Walker {
  const one = <T,>(of: T[]) => of[Math.floor(roll() * of.length)];
  return {
    skin: one(SKIN), top: one(TOPS), trousers: one(LEGS), shoes: one(['#f4f4f2', '#26282c', '#8a5a3c']), hair: one(HAIR),
    cap: roll() < 0.28 ? one(HATS) : undefined, longHair: roll() < 0.45, tee: roll() < 0.55, pack: roll() < 0.4 ? one(PACKS) : undefined, camera: roll() < 0.35,
  };
}

interface Somebody {
  who: Walker;
  /** Where he is at a moment, which way he faces, and what he does. */
  now: (seconds: number) => { at: Spot; facing: number; doing: Doing };
  high: (x: number, y: number) => number;
}

/** Everybody on the loops, alone or in twos, and those who stand and listen to the musicians. */
export function people({ loops, bands, high }: Scene, seed = 1896): Somebody[] {
  const roll = dice(seed);
  const all: Somebody[] = [];
  for (const loop of loops) {
    const round = new Round(loop);
    const floor = (x: number, y: number) => high(x, y) + (loop.up ?? 0);
    for (let i = 0; i < loop.groups; i++) {
      const late = (round.lasts * (i + 0.15 * roll())) / loop.groups;
      const two = roll() < 0.55;
      for (const side of two ? [0.36, -0.36] : [0]) {
        const beat = roll() * 0.3;
        all.push({
          who: loop.cases && roll() < 0.6 ? { ...anyone(roll), suitcase: SUITCASES[Math.floor(roll() * SUITCASES.length)] } : anyone(roll), high: floor,
          now: (seconds) => {
            const { at: [x, y], m, way, facing, pace, act, into } = round.when(seconds + late);
            const shown = held(Math.min(into, 1 - into) * 6);
            // In a pair, one walks ahead into the picture that the other takes.
            const model = act === 'photo' && side < 0;
            const on = model ? 2.1 * smooth(held(Math.min(into, 1 - into) * 4)) : 0;
            const spot: Spot = [x - Math.sin(way) * side + Math.cos(facing) * on, y + Math.cos(way) * side + Math.sin(facing) * on];
            const going = model && on > 0 && on < 2.1;
            return {
              at: spot, facing: model ? facing + Math.PI * smooth(held((Math.min(into, 1 - into) - 0.2) * 12)) : facing,
              doing: {
                step: going ? (on / CYCLE) % 1 : (m / CYCLE + beat) % 1, pace: going ? 1 : pace,
                snap: act === 'photo' && !model ? shown : 0, wave: model ? held((Math.min(into, 1 - into) - 0.3) * 8) : 0, point: act === 'look' && side > 0 ? shown * held(Math.sin(into * Math.PI * 2)) : 0, clap: null,
              },
            };
          },
        });
      }
    }
  }
  for (const { at: [x, y], towards, tuna: many } of bands) {
    const to = Math.atan2(towards[1] - y, towards[0] - x);
    const count = many ? 13 : 6;
    for (let i = 0; i < count; i++) {
      const angle = to + (i - (count - 1) / 2) * (many ? 0.19 : 0.4);
      const far = (many ? AROUND : 2.7) + 0.5 * roll();
      const spot: Spot = [x + Math.cos(angle) * far, y + Math.sin(angle) * far];
      const [late, films, claps] = [roll() * 9, i % 6 === 1, i % 2 === 0];
      all.push({
        who: anyone(roll), high,
        now: (seconds) => ({
          at: spot, facing: angle + Math.PI + 0.08 * Math.sin(seconds * 0.8 + late),
          doing: { step: 0, pace: 0, snap: films ? 1 : 0, wave: 0, point: 0, clap: claps ? Math.abs(Math.sin(seconds * 5.2)) : null },
        }),
      });
    }
  }
  return all;
}

const WOOD = '#c98a3e';
/** Plays the guitar. */
export function guitarist(seconds: number): Figure {
  const sway = 0.03 * Math.sin(seconds * 2.6);
  const hips = at(0, 0, 0.87);
  const neck = at(0.02, sway, 1.4);
  const strum = Math.sin(seconds * 10.4);
  const body = at(0.2, -0.08 + sway, 1.02);
  const along = at(0.05, 0.95, 0.32).normalize();
  const on = (d: number, out = 0) => body.clone().addScaledVector(along, d).add(at(out, 0, 0));
  const fret = 0.44 + 0.07 * Math.round(Math.sin(seconds * 1.3) * 1.5);
  const figure = person({
    hips, neck, across: at(0, 1, 0), front: at(1, 0, 0), feet: [at(0.08, 0.14, 0.05), at(-0.02, -0.14, 0.05 + 0.03 * Math.max(0, strum))],
    hands: [on(fret, 0.06), on(0.02, 0.1).add(at(0, 0, 0.09 * strum))], knees: [at(1, 0.1, 0), at(1, -0.1, 0)],
  }, { skin: '#e0ac7e', top: '#7c2f2c', trousers: '#2e3a55', shoes: '#26282c', hair: '#2a1d16', cap: '#3a2f28' });
  const side = at(0, -0.32, 0.95).normalize();
  figure.bars.push(
    { a: on(-0.24), b: on(0), wide: 0.38, deep: 0.1, side, color: WOOD }, { a: on(0), b: on(0.19), wide: 0.29, deep: 0.1, side, color: WOOD },
    { a: on(-0.03, 0.045), b: on(0.07, 0.045), wide: 0.1, deep: 0.02, side, color: '#3a2214' }, { a: on(0.18), b: on(0.68), wide: 0.06, deep: 0.04, side, color: '#4a2f1d' }, { a: on(0.68), b: on(0.82), wide: 0.1, deep: 0.03, side, color: '#4a2f1d' },
  );
  return figure;
}

/** Sings into a microphone on a stand. */
export function singer(seconds: number): Figure {
  const sway = 0.05 * Math.sin(seconds * 2.6);
  const grand = smooth(held(Math.sin(seconds * 0.7)));
  const hips = at(-0.05, sway * 0.6, 0.86);
  const neck = at(0, sway, 1.37);
  const figure = person({
    hips, neck, across: at(0, 1, 0), front: at(1, 0, 0), feet: [at(0.05, 0.13, 0.05), at(-0.05, -0.13, 0.05)],
    hands: [at(0.1, 0.3, 0.95).lerp(at(0.3, 0.55, 1.6), grand), at(0.3, -0.02, 1.3)], knees: [at(1, 0.1, 0), at(1, -0.1, 0)],
  }, { skin: '#b97f56', top: '#f2b705', trousers: '#26282c', shoes: '#d8433a', hair: '#1d1b1b', longHair: true });
  const thin = (a: Point, b: Point, wide: number, color: string): Bar => ({ a, b, wide, deep: wide, side: at(0, 1, 0), color });
  figure.bars.push(thin(at(0.34, 0, 0), at(0.34, 0, 1.38), 0.03, '#26282c'), thin(at(0.34, 0, 1.38), at(0.22, 0, 1.47), 0.06, '#8d9096'), { a: at(0.2, 0, 0.02), b: at(0.48, 0, 0.02), wide: 0.28, deep: 0.03, side: at(0, 1, 0), color: '#26282c' });
  return figure;
}

/** A note of their song that floats up and away, `t` being how far it has come from 0 to 1. */
export function note(t: number, color: string): Figure {
  const size = 1.3 * Math.min(1, t * 6, (1 - t) * 3);
  const p = at(0.3 + 0.5 * Math.sin(t * 7), 0.5 * Math.sin(t * 5 + 1), 1.9 + 2.2 * t);
  const side = at(0, 1, 0);
  return {
    bars: [{ a: p.clone().add(at(0, 0.09 * size, 0)), b: p.clone().add(at(0, 0.09 * size, 0.42 * size)), wide: 0.04 * size, deep: 0.04 * size, side, color }, { a: p.clone().add(at(0, 0.09 * size, 0.4 * size)), b: p.clone().add(at(0, 0.27 * size, 0.3 * size)), wide: 0.08 * size, deep: 0.04 * size, side: at(0, 0, 1), color }],
    balls: [{ at: p, size: 0.1 * size, color }],
  };
}
const NOTES = ['#e4483b', '#2f7fd1', '#f2b705'];

/** What they all have in their hands and on their heads comes from a few poses, which are worked out once. */
const poses = new Map<string, { bars: THREE.Matrix4[]; balls: THREE.Matrix4[] }>();
function posed(who: Walker, d: Doing): { bars: THREE.Matrix4[]; balls: THREE.Matrix4[] } {
  const fine = (x: number, n: number) => Math.round(x * n) / n;
  const near: Doing = { pace: fine(d.pace, 4), step: d.pace < 0.125 ? 0 : (fine(d.step, 32) % 1), snap: fine(d.snap, 8), wave: fine(d.wave, 8), point: fine(d.point, 8), clap: d.clap === null ? null : fine(d.clap, 6) };
  const key = `${near.pace} ${near.step} ${near.snap} ${near.wave} ${near.point} ${near.clap} ${who.cap ? 1 : 0}${who.longHair ? 1 : 0}${who.pack ? 1 : 0}${who.camera ? 1 : 0}${who.suitcase ? 1 : 0}`;
  let found = poses.get(key);
  if (!found) {
    const figure = walker(who, near);
    poses.set(key, (found = { bars: figure.bars.map((b) => barInto(b, new THREE.Matrix4())), balls: figure.balls.map((b) => ballInto(b, new THREE.Matrix4())) }));
  }
  return found;
}

const stand = new THREE.Matrix4();
const grow = new THREE.Vector3(SIZE, SIZE, SIZE);
const place = new THREE.Matrix4();
const basis = new THREE.Matrix4();
const paint = new THREE.Color();

/** People who stroll through a landmark, in its metres. */
export class Strollers {
  readonly group = new THREE.Group();
  private all: Somebody[];
  private bands: { at: Spot; facing: number; z: number; tuna?: boolean }[];
  private crowd: ReturnType<typeof meshes>;
  private music: ReturnType<typeof meshes> | null = null;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private painted = false;
  /** What everybody's parts are painted with, and who was drawn last, in their order. */
  private paints: { bars: Float32Array; balls: Float32Array }[];
  private shown: number[] = [];

  constructor(scene: Scene) {
    this.all = people(scene);
    const one = walker(this.all[0].who, { step: 0, pace: 0, snap: 0, wave: 0, point: 0, clap: null });
    this.crowd = meshes(this.all.length * one.bars.length, this.all.length * one.balls.length);
    const colours = (parts: { color: string }[]) => Float32Array.from(parts.flatMap(({ color }) => paint.set(color).toArray()));
    this.paints = this.all.map(({ who }) => {
      const { bars, balls } = walker(who, { step: 0, pace: 0, snap: 0, wave: 0, point: 0, clap: null });
      return { bars: colours(bars), balls: colours(balls) };
    });
    for (const mesh of [this.crowd.bars, this.crowd.balls]) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count * 3), 3);
    this.bands = scene.bands.map(({ at: [x, y], towards, tuna }) => ({ tuna, at: [x, y], facing: Math.atan2(towards[1] - y, towards[0] - x), z: scene.high(x, y) }));
    this.group.add(this.crowd.bars, this.crowd.balls);
    if (this.bands.length) {
      const all = this.playing(0);
      this.music = meshes(all.reduce((n, { figure }) => n + figure.bars.length, 0), all.reduce((n, { figure }) => n + figure.balls.length, 0));
      this.group.add(this.music.bars, this.music.balls);
    }
    this.group.visible = false;
  }

  /** The musicians and their notes. */
  private playing(seconds: number): { figure: Figure; stand: THREE.Matrix4 }[] {
    return this.bands.flatMap(({ at: [x, y], facing, z, tuna: many }, i) => {
      const stands = (on: number, d: number, turned = 0, up = 0) => new THREE.Matrix4().makeRotationZ(facing + turned).scale(grow).setPosition(x + Math.cos(facing) * on - Math.sin(facing) * d, y + Math.sin(facing) * on + Math.cos(facing) * d, z + up);
      const beside = (d: number) => stands(0, d);
      const t = seconds + i * 1.7;
      if (many) return [
        ...tuna(t).map((one) => ({ figure: one.figure, stand: stands(one.at[0], one.at[1], one.turned, one.up) })),
        ...[-1.9, 0, 1.9].flatMap((d, j) => NOTES.map((color, k) => ({ figure: note((t / 3.3 + k / NOTES.length + j * 0.37) % 1, color), stand: beside(d) }))),
      ];
      return [
        { figure: guitarist(t), stand: beside(0.55) }, { figure: singer(t), stand: beside(-0.55) },
        ...NOTES.map((color, k) => ({ figure: note((t / 3.3 + k / NOTES.length) % 1, color), stand: beside(0) })),
      ];
    });
  }

  /** Was anybody drawn who moves? */
  get lively(): boolean {
    return this.group.visible && !this.still && (this.shown.length > 0 || !!this.music?.bars.visible);
  }

  /** `seconds` is any clock that runs. Only who is in `view` moves and is drawn. */
  walk(zoom: number, seconds: number, view: View): void {
    this.group.visible = zoom >= FROM;
    if (!this.group.visible) return;
    if (this.still) seconds = 40;
    const { bars, balls } = this.crowd;
    const shown: number[] = [];
    let [b, c] = [0, 0];
    this.all.forEach(({ who, now, high }, i) => {
      const { at: [x, y], facing, doing } = now(seconds);
      const z = high(x, y);
      if (!view.sees(x, y, z + 1, 1.3)) return;
      shown.push(i);
      const pose = posed(who, doing);
      stand.makeRotationZ(facing).scale(grow).setPosition(x, y, z);
      for (const m of pose.bars) bars.setMatrixAt(b++, place.multiplyMatrices(stand, m));
      for (const m of pose.balls) balls.setMatrixAt(c++, place.multiplyMatrices(stand, m));
    });
    bars.count = b;
    balls.count = c;
    bars.visible = balls.visible = b > 0;
    send(bars.instanceMatrix, b);
    send(balls.instanceMatrix, c);
    // Everybody takes the colours along to their place in the row.
    if (shown.length !== this.shown.length || shown.some((i, k) => i !== this.shown[k])) {
      shown.forEach((i, k) => {
        const own = this.paints[i];
        (bars.instanceColor!.array as Float32Array).set(own.bars, k * own.bars.length);
        (balls.instanceColor!.array as Float32Array).set(own.balls, k * own.balls.length);
      });
      send(bars.instanceColor!, b);
      send(balls.instanceColor!, c);
      this.shown = shown;
    }
    if (this.music) {
      const heard = this.bands.some(({ at: [x, y], z }) => view.sees(x, y, z + 1.5, 5));
      this.music.bars.visible = this.music.balls.visible = heard;
      if (!heard || (this.still && this.painted)) return;
      [b, c] = [0, 0];
      for (const { figure, stand: where } of this.playing(seconds)) {
        for (const bar of figure.bars) {
          if (!this.painted) this.music.bars.setColorAt(b, paint.set(bar.color));
          this.music.bars.setMatrixAt(b++, place.multiplyMatrices(where, barInto(bar, basis)));
        }
        for (const ball of figure.balls) {
          if (!this.painted) this.music.balls.setColorAt(c, paint.set(ball.color));
          this.music.balls.setMatrixAt(c++, place.multiplyMatrices(where, ballInto(ball, basis)));
        }
      }
      this.music.bars.instanceMatrix.needsUpdate = this.music.balls.instanceMatrix.needsUpdate = true;
      this.painted = true;
    }
  }
}
