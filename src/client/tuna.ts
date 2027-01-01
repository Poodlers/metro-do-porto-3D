import { at, person, type Bar, type Figure, type Point } from './figures.ts';

/** A tuna: students in capa e batina with guitars, a bandolim, a cavaquinho, an accordion, a double bass, a banner and a pandeireta. */

interface Student {
  skin: string;
  hair: string;
  long?: boolean;
}
/** Somebody of the tuna, in metres from the middle of their front row: ahead, and to the left. */
export interface Player {
  figure: Figure;
  at: [number, number];
  /** How far turned to the left of where they all play to, and how high in the air. */
  turned: number;
  up: number;
}

const [BLACK, CAPE, WHITE, WOOD, DARK, GOLD] = ['#1b1b20', '#26262d', '#f4f2ec', '#c98a3e', '#4a2f1d', '#e3b341'];
const ACROSS = at(0, 1, 0);
/** Two beats a second. */
const BEAT = 2 * Math.PI * 1.1;

interface Stance {
  hands: [Point, Point];
  feet?: [Point, Point];
  knees?: [Point, Point];
  sway?: number;
  /** How far the cape flies up, from 0 to 1. */
  fly?: number;
}

/** In a black suit with a white shirt, a black tie and a cape down to the calves. */
function student(seconds: number, { skin, hair, long }: Student, { hands, feet, knees, sway = 0, fly = 0 }: Stance): Figure {
  const bob = 0.02 * Math.abs(Math.sin(seconds * BEAT * 0.5));
  const hips = at(0, sway * 0.5, 0.87 - bob);
  const neck = at(0.02, sway, 1.4 - bob);
  const figure = person({
    hips, neck, across: ACROSS, front: at(1, 0, 0), hands, feet: feet ?? [at(0.06, 0.14, 0.05), at(-0.02, -0.14, 0.05 + 0.03 * Math.max(0, Math.sin(seconds * BEAT)))],
    knees: knees ?? [at(1, 0.1, 0), at(1, -0.1, 0)],
  }, { skin, top: BLACK, trousers: BLACK, shoes: '#0f0f12', hair, longHair: long });
  const chest = (out: number, down: number) => neck.clone().add(at(0.105 + out, 0, -down));
  figure.bars.push({ a: chest(0, 0.01), b: chest(0, 0.3), wide: 0.13, deep: 0.02, side: ACROSS, color: WHITE }, { a: chest(0.012, 0.03), b: chest(0.012, 0.3), wide: 0.045, deep: 0.02, side: ACROSS, color: BLACK });
  // The cape lies over both shoulders and hangs down behind in three folds.
  const top = neck.clone().add(at(-0.13, 0, -0.03));
  figure.bars.push({ a: top.clone().add(at(0.03, -0.25, 0)), b: top.clone().add(at(0.03, 0.25, 0)), wide: 0.24, deep: 0.09, side: at(1, 0, 0), color: CAPE });
  for (const s of [-1, 0, 1]) {
    const wave = 0.03 * Math.sin(seconds * 2.3 + s * 1.4);
    const foot = at(-0.24 - 0.55 * fly + wave - Math.abs(s) * -0.05, s * (0.24 + 0.34 * fly), 0.3 + 0.5 * fly);
    figure.bars.push({ a: top.clone().add(at(0, s * 0.16, 0)), b: foot, wide: 0.25 + 0.12 * fly, deep: 0.05, side: at(0.25 * -s, 1, 0), color: CAPE });
  }
  return figure;
}

/** Plays something with strings, of a size as that of a guitar, and as wide for its length. */
function strings(seconds: number, who: Student, size: number, wide: number, color: string): Figure {
  const sway = 0.03 * Math.sin(seconds * BEAT * 0.5);
  const body = at(0.2, -0.06 + sway, 1.03 + 0.12 * (1 - size));
  const along = at(0.05, 0.94, 0.34).normalize();
  const on = (d: number, out = 0) => body.clone().addScaledVector(along, d * size).add(at(out, 0, 0));
  const strum = Math.sin(seconds * BEAT * 2);
  const fret = 0.44 + 0.07 * Math.round(Math.sin(seconds * 1.3 + size * 9) * 1.5);
  const figure = student(seconds, who, { hands: [on(fret, 0.06), on(0.02, 0.1).add(at(0, 0, 0.08 * strum))], sway });
  const side = at(0, -0.34, 0.94).normalize();
  figure.bars.push(
    { a: on(-0.24), b: on(0), wide: wide * size, deep: 0.1, side, color }, { a: on(0), b: on(0.19), wide: wide * 0.76 * size, deep: 0.1, side, color },
    { a: on(-0.03, 0.045), b: on(0.07, 0.045), wide: 0.1 * size, deep: 0.02, side, color: '#3a2214' }, { a: on(0.18), b: on(0.68), wide: 0.06, deep: 0.04, side, color: DARK }, { a: on(0.68), b: on(0.82), wide: 0.1, deep: 0.03, side, color: DARK },
  );
  return figure;
}

/** Pulls an accordion apart and together. */
function accordion(seconds: number, who: Student): Figure {
  const open = 0.16 + 0.11 * Math.sin(seconds * BEAT * 0.5);
  const box = (y: number) => at(0.26, y, 1.08);
  const figure = student(seconds, who, { hands: [box(open + 0.12), box(-open - 0.12)] });
  const block = (from: number, to: number, high: number, color: string): Bar => ({ a: box(from), b: box(to), wide: high, deep: 0.2, side: at(0, 0, 1), color });
  figure.bars.push(block(open, open + 0.1, 0.42, '#b3202c'), block(-open - 0.1, -open, 0.42, '#b3202c'), block(-open, open, 0.36, '#e9e2d0'));
  for (const f of [-0.6, 0, 0.6]) figure.bars.push(block(f * open - 0.012, f * open + 0.012, 0.39, '#2b2d2f'));
  figure.bars.push({ a: at(0.37, -open - 0.05, 0.92), b: at(0.37, -open - 0.05, 1.24), wide: 0.08, deep: 0.03, side: ACROSS, color: WHITE });
  return figure;
}

/** Plucks a double bass that stands before them. */
function bass(seconds: number, who: Student): Figure {
  const on = (z: number, out = 0) => at(0.36 - 0.1 * z + out, 0.14, z);
  const figure = student(seconds, who, { hands: [on(1.5 + 0.06 * Math.round(Math.sin(seconds * 1.7)), 0.05), on(0.98, 0.14).add(at(0, -0.07 * Math.sin(seconds * BEAT), 0))] });
  const part = (from: number, to: number, wide: number, deep: number, color: string, out = 0): Bar => ({ a: on(from, out), b: on(to, out), wide, deep, side: ACROSS, color });
  figure.bars.push(part(0, 0.16, 0.03, 0.03, DARK), part(0.15, 0.62, 0.64, 0.2, '#8f4f26'), part(0.6, 0.78, 0.44, 0.19, '#8f4f26'), part(0.76, 1.12, 0.52, 0.2, '#8f4f26'), part(0.72, 1.78, 0.07, 0.05, '#1d1512', 0.11), part(1.1, 1.9, 0.07, 0.06, DARK), part(1.88, 2.02, 0.11, 0.09, DARK), part(0.2, 0.6, 0.06, 0.03, '#1d1512', 0.11));
  return figure;
}

/** Sings the verse with open arms. */
function soloist(seconds: number, who: Student): Figure {
  const grand = 0.5 + 0.5 * Math.sin(seconds * 0.9);
  return student(seconds, who, { sway: 0.05 * Math.sin(seconds * BEAT * 0.5), hands: [at(0.15, 0.3, 1).lerp(at(0.3, 0.55, 1.55), grand), at(0.3, -0.1, 1.15).lerp(at(0.25, -0.5, 1.4), grand)] });
}

/** Waves the banner of the tuna. */
function banner(seconds: number, who: Student): Figure {
  const lean = 0.2 * Math.sin(seconds * BEAT * 0.25);
  const along = at(0.05, Math.sin(lean), Math.cos(lean)).normalize();
  const on = (d: number, y = 0, out = 0) => at(0.3 + out, 0, 0.95).addScaledVector(along, d).addScaledVector(at(0, Math.cos(lean), -Math.sin(lean)), y);
  const figure = student(seconds, who, { hands: [on(0.42), on(0.05)] });
  const side = at(0, Math.cos(lean), -Math.sin(lean));
  const cloth = (from: number, to: number, y: number, wide: number, deep: number, color: string): Bar => ({ a: on(from, y), b: on(to, y), wide, deep, side, color });
  figure.bars.push(
    cloth(-0.35, 2.2, 0, 0.045, 0.045, DARK), { a: on(2.1, -0.5), b: on(2.1, 0.5), wide: 0.05, deep: 0.05, side: at(1, 0, 0), color: GOLD },
    cloth(0.85, 2.08, 0, 0.92, 0.03, GOLD), cloth(0.92, 2.02, 0, 0.8, 0.05, '#1d3f8f'), cloth(1.15, 1.7, 0, 0.13, 0.07, GOLD), cloth(1.62, 1.78, 0, 0.5, 0.07, GOLD),
  );
  figure.balls.push({ at: on(2.25), size: 0.06, color: GOLD });
  return figure;
}

const held = (x: number) => Math.min(1, Math.max(0, x));
/** How long the one with the pandeireta takes for all of the dance. */
const DANCE = 5.4;
/** Beats the pandeireta on a knee and an elbow, leaps with it over the head, and spins with the cape flying. */
function dancer(seconds: number, who: Student): Player {
  const t = (((seconds % DANCE) + DANCE) % DANCE) / DANCE;
  const leap = held((t - 0.5) / 0.17);
  const high = Math.sin(Math.PI * leap);
  const spin = held((t - 0.72) / 0.22);
  const fly = Math.max(high * 0.8, Math.sin(Math.PI * spin));
  const beat = Math.sin(seconds * BEAT);
  // The knee that comes up to meet it, one after the other.
  const knee = Math.max(0, beat) * (1 - high) * (spin > 0 && spin < 1 ? 0 : 1);
  const other = Math.max(0, -beat) * (1 - high) * (spin > 0 && spin < 1 ? 0 : 1);
  const left = at(0.05 + 0.16 * knee, 0.12, 0.05 + 0.38 * knee).lerp(at(0.35, 0.42, 0.42), high);
  const right = at(0.05 + 0.16 * other, -0.12, 0.05 + 0.38 * other).lerp(at(-0.35, -0.42, 0.4), high);
  const hand = at(0.4, 0.2 * beat, 1.02 + 0.1 * Math.abs(Math.cos(seconds * BEAT))).lerp(at(0.15, -0.16, 1.9), Math.max(high, Math.sin(Math.PI * spin)));
  const figure = student(seconds, who, { feet: [left, right], hands: [hand.clone().add(at(0.05, 0.3, -0.02)).lerp(at(0.1, 0.55, 1.5), fly), hand.clone()], fly });
  const middle = hand.clone().add(at(0.06, 0, 0.12));
  const [u, v] = [at(0, 1, 0), at(-0.3, 0, 1).normalize()];
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 4) * i + seconds * 2;
    const way = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    const side = u.clone().multiplyScalar(-Math.sin(a)).addScaledVector(v, Math.cos(a));
    figure.bars.push({ a: middle.clone().addScaledVector(way, -0.19), b: middle.clone().addScaledVector(way, 0.19), wide: 0.158, deep: 0.05 + i * 0.002, side, color: i === 1 ? '#fbf3df' : WOOD });
  }
  figure.bars.push({ a: middle.clone().add(at(0.02, -0.12, -0.02)), b: middle.clone().add(at(0.02, 0.12, 0.02)), wide: 0.24, deep: 0.05, side: v, color: '#fbf3df' });
  // Ribbons in the colours of the faculties.
  for (const [i, color] of ['#e4483b', '#f2b705', '#2f7fd1'].entries()) {
    const from = middle.clone().add(at(0, 0.08 * (i - 1), -0.16));
    figure.bars.push({ a: from, b: from.clone().add(at(-0.12 * fly - 0.05 * Math.sin(seconds * 5 + i), 0.1 * (i - 1) + 0.06 * Math.sin(seconds * 6 + i), -0.34)), wide: 0.05, deep: 0.01, side: at(0, 1, 0), color });
  }
  return { figure, at: [1.75, 0], turned: 2 * Math.PI * (spin * spin * (3 - 2 * spin)), up: 0.5 * high };
}

/** How far from their middle people stand who listen to them. */
export const AROUND = 4.9;

/** All of them at a moment, always with as many parts. */
export function tuna(seconds: number): Player[] {
  const who = (skin: string, hair: string, long = false): Student => ({ skin, hair, long });
  const place = (figure: Figure, x: number, y: number): Player => ({ figure, at: [x, y], turned: -y * 0.17, up: 0 });
  return [
    dancer(seconds, who('#e0ac7e', '#2a1d16')),
    place(strings(seconds, who('#f1c9a5', '#3a2a1e'), 1, 0.38, WOOD), 0, -0.55), place(strings(seconds + 0.06, who('#f6d7bd', '#8a4b2a', true), 0.66, 0.42, '#a8632c'), 0, 0.55),
    place(strings(seconds + 0.03, who('#b97f56', '#15110f', true), 1, 0.38, '#b5702f'), 0.3, -1.6), place(strings(seconds, who('#e0ac7e', '#2a1d16'), 0.58, 0.36, '#d9a45a'), 0.3, 1.6),
    place(strings(seconds + 0.05, who('#f1c9a5', '#d9b25f'), 1, 0.38, WOOD), 0.95, -2.55), place(accordion(seconds, who('#f1c9a5', '#3a2a1e')), 0.95, 2.55),
    place(bass(seconds, who('#7d5136', '#15110f')), -0.95, -1.25), place(soloist(seconds, who('#f6d7bd', '#2a1d16', true)), -0.95, 1.15), place(banner(seconds, who('#e0ac7e', '#3a2a1e')), -1.15, 0),
  ];
}
