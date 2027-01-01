import * as THREE from 'three';

/** From this zoom up they can be made out. */
const FROM = 16.2;
/** Larger than life, like the tourists on the bridge. */
const SIZE = 1.25;

/**
 * They skate on the travertine between Casa da Música and the rotunda, before the wall with the café. Metres from the
 * middle of its model: `MIDDLE` is the middle of that wall, `ALONG` runs beside it and `OUT` away from it.
 */
const MIDDLE = [26, -23.5];
const ALONG = [0.606, 0.795];
const OUT = [0.795, -0.606];
/** Their loop: two straights joined by half circles, and how far it lies from the wall. */
export const LOOP = { straight: 16, radius: 5, away: 14.5 };
const LONG = 2 * LOOP.straight + 2 * Math.PI * LOOP.radius;
/** Metres a second. */
const SPEED = 4.6;
/** The low block of stone they jump, in the middle of the straight beside the wall: along, away from the wall, and high. */
export const LEDGE = { long: 0.5, wide: 2.6, high: 0.28 };
/** Metres around the middle of a straight in which they are in the air, and how high they get. */
const [AIR, HIGH] = [1.7, 0.82];

const smooth = (t: number) => t * t * (3 - 2 * t);
/** A value that eases from one of the points [at, value] to the next. */
function track(points: [number, number][], x: number): number {
  const i = points.findIndex(([at]) => at >= x);
  if (i < 0) return points[points.length - 1][1];
  if (!i) return points[0][1];
  const [[a, p], [b, q]] = [points[i - 1], points[i]];
  return p + (q - p) * smooth((x - a) / (b - a));
}

const CROUCH: [number, number][] = [[-4.6, 0], [-2.2, 1], [-AIR, 0.12], [-0.3, 0.95], [0.5, 0.9], [AIR, 0.2], [2.5, 0.85], [4.4, 0]];
const NOSE: [number, number][] = [[-AIR, 0], [-1.15, 0.6], [-0.1, 0], [0.8, -0.14], [AIR, 0]];
const ARMS: [number, number][] = [[-4.6, 0], [-2.2, -0.5], [-0.9, 1], [0.9, 0.9], [2.6, 0.3], [4.4, 0]];

export interface Ride {
  /** Along the wall and away from it. */
  at: [number, number];
  /** Radians from `ALONG` towards `OUT`. */
  heading: number;
  /** Radians he leans to his right, into the curve. */
  lean: number;
  /** How high the wheels are. */
  up: number;
  /** From standing at 0 to as low as he gets at 1. */
  crouch: number;
  /** Radians the nose of the board points up, and it has turned about its length. */
  nose: number;
  flip: number;
  /** How far the arms are raised. */
  arms: number;
  /** Where he is in a push with his back foot, from 0 to 1, or null if it is on the board. */
  push: number | null;
}

/** What a skater does so many metres along the loop. He goes over the ledge beside the wall, and flips his board on the way back. */
export function ride(metres: number): Ride {
  const { straight, radius, away } = LOOP;
  const m = ((metres % LONG) + LONG) % LONG;
  const half = LONG / 2;
  const back = m >= half;
  const d = back ? m - half : m;
  let [x, y, turn, curve] = [d - straight / 2, -radius, 0, 0];
  if (d > straight) {
    const on = (d - straight) / radius;
    [x, y, turn] = [straight / 2 + radius * Math.sin(on), -radius * Math.cos(on), on];
    // He leans in and comes up again gradually.
    curve = smooth(Math.min(1, on / 0.7, (Math.PI - on) / 0.7));
  }
  const off = d - straight / 2;
  const air = Math.abs(off) < AIR ? 1 - (off / AIR) ** 2 : 0;
  const pushing = (d - straight - 2.5) / ((half - straight - 5) / 2);
  return {
    at: back ? [-x, away - y] : [x, away + y],
    heading: back ? turn + Math.PI : turn,
    lean: -0.34 * curve,
    up: HIGH * air,
    crouch: track(CROUCH, off),
    nose: track(NOSE, off),
    flip: back ? 2 * Math.PI * smooth(Math.min(1, Math.max(0, (off + AIR * 0.75) / (AIR * 1.35)))) : 0,
    arms: track(ARMS, off),
    push: pushing > 0 && pushing < 2 ? pushing % 1 : null,
  };
}

type Point = THREE.Vector3;
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A bar from `a` to `b`, `wide` towards `side` and `deep` across that. */
interface Bar {
  a: Point;
  b: Point;
  wide: number;
  deep: number;
  side: Point;
  color: string;
}
interface Ball {
  at: Point;
  size: number;
  color: string;
}
export interface Figure {
  bars: Bar[];
  balls: Ball[];
}

interface Look {
  skin: string;
  top: string;
  trousers: string;
  shoes: string;
  hair: string;
  cap?: string;
  /** Hair down to the shoulders. */
  longHair?: boolean;
  /** Bare arms. */
  tee?: boolean;
}

const [THIGH, SHIN, UPPER, LOWER] = [0.43, 0.43, 0.28, 0.28];
/** The joint between two bones from `a` to `b`, out towards `way`. Draws `b` closer if it is out of reach. */
export function joint(a: Point, b: Point, one: number, two: number, way: Point): Point {
  const line = b.clone().sub(a);
  const long = Math.min(line.length(), (one + two) * 0.999);
  line.normalize();
  b.copy(a).addScaledVector(line, long);
  const along = (one ** 2 - two ** 2 + long ** 2) / (2 * long);
  const out = way.clone().addScaledVector(line, -way.dot(line)).normalize();
  return a.clone().addScaledVector(line, along).addScaledVector(out, Math.sqrt(Math.max(0, one ** 2 - along ** 2)));
}

interface Pose {
  hips: Point;
  neck: Point;
  /** From his right to his left. */
  across: Point;
  /** Where his chest faces. */
  front: Point;
  /** Left and right. */
  feet: [Point, Point];
  hands: [Point, Point];
  knees: [Point, Point];
}

function person({ hips, neck, across, front, feet, hands, knees }: Pose, look: Look): Figure {
  const bars: Bar[] = [];
  const spine = neck.clone().sub(hips).normalize();
  for (const [i, s] of [[0, 1], [1, -1]] as const) {
    const hip = hips.clone().addScaledVector(across, s * 0.09);
    const foot = feet[i];
    const knee = joint(hip, foot, THIGH, SHIN, knees[i]);
    const toes = knees[i].clone().setZ(0).normalize();
    bars.push({ a: hip, b: knee, wide: 0.15, deep: 0.16, side: across, color: look.trousers });
    bars.push({ a: knee, b: foot, wide: 0.12, deep: 0.13, side: across, color: look.trousers });
    bars.push({ a: foot.clone().addScaledVector(toes, -0.08), b: foot.clone().addScaledVector(toes, 0.17), wide: 0.1, deep: 0.09, side: at(-toes.y, toes.x, 0), color: look.shoes });
    const shoulder = neck.clone().addScaledVector(across, s * 0.2).addScaledVector(spine, -0.06);
    const elbow = joint(shoulder, hands[i], UPPER, LOWER, front.clone().multiplyScalar(-0.5).addScaledVector(across, s * 0.5).add(at(0, 0, -0.6)));
    bars.push({ a: shoulder, b: elbow, wide: 0.11, deep: 0.11, side: front, color: look.top });
    bars.push({ a: elbow, b: hands[i], wide: 0.085, deep: 0.085, side: front, color: look.tee ? look.skin : look.top });
  }
  bars.push({ a: hips.clone().addScaledVector(spine, -0.08), b: neck, wide: 0.36, deep: 0.21, side: across, color: look.top });
  const head = neck.clone().addScaledVector(spine, 0.17);
  const balls: Ball[] = [{ at: head, size: 0.15, color: look.skin }, { at: head.clone().addScaledVector(front, -0.035).add(at(0, 0, 0.035)), size: 0.158, color: look.cap ?? look.hair }];
  if (look.cap) bars.push({ a: head.clone().addScaledVector(front, 0.08).add(at(0, 0, 0.07)), b: head.clone().addScaledVector(front, 0.26).add(at(0, 0, 0.05)), wide: 0.2, deep: 0.025, side: across, color: look.cap });
  if (look.longHair) bars.push({ a: head.clone().addScaledVector(front, -0.1), b: neck.clone().addScaledVector(front, -0.13).addScaledVector(spine, -0.16), wide: 0.25, deep: 0.08, side: across, color: look.hair });
  return { bars, balls };
}

const DECK = 0.13;
/** A board about `middle`, whose nose points to `nose` and top to `top`. */
function board(middle: Point, nose: Point, top: Point, color: string): Bar[] {
  const side = top.clone().cross(nose).normalize();
  const on = (x: number, z: number) => middle.clone().addScaledVector(nose, x).addScaledVector(top, z);
  return [
    { a: on(-0.29, 0), b: on(0.29, 0), wide: 0.22, deep: 0.03, side, color },
    { a: on(0.28, 0), b: on(0.43, 0.06), wide: 0.2, deep: 0.03, side, color },
    { a: on(-0.28, 0), b: on(-0.43, 0.06), wide: 0.2, deep: 0.03, side, color },
    ...[-0.22, 0.22].map((x) => ({ a: on(x - 0.035, -0.07), b: on(x + 0.035, -0.07), wide: 0.22, deep: 0.07, side, color: '#f4efe2' })),
  ];
}

const SKATERS: (Look & { deck: string })[] = [
  { skin: '#e0ac7e', top: '#f2b705', trousers: '#2e3a55', shoes: '#f4f4f2', hair: '#2a1d16', cap: '#d8433a', tee: true, deck: '#e4483b' },
  { skin: '#8a5a3c', top: '#f4f4f2', trousers: '#5a6b48', shoes: '#26282c', hair: '#15110f', tee: true, deck: '#2fa5a0' },
  { skin: '#f1c9a5', top: '#4b3f8f', trousers: '#26282c', shoes: '#e9573f', hair: '#b5652b', longHair: true, deck: '#f28fb5' },
];

/** A skater and his board, as he looks along x. He stands sideways, with his chest to his left. */
export function skater(r: Ride, look: Look & { deck: string }): Figure {
  const flat = r.up + DECK;
  // While the board flips he keeps his feet clear of it.
  const clear = r.flip > 0 && r.flip < 2 * Math.PI ? 0.24 * Math.sin(r.flip / 2) : 0;
  const nose = at(Math.cos(r.nose), 0, Math.sin(r.nose));
  const top = at(-Math.sin(r.nose) * Math.cos(r.flip), Math.sin(r.flip), Math.cos(r.nose) * Math.cos(r.flip));
  const middle = at(0, 0, flat);
  const sole = (x: number) => at(x * Math.cos(r.nose), 0, flat + 0.06 + clear + x * Math.sin(r.nose));
  const front = sole(0.24);
  let behind = sole(-0.25);
  let low = 0.1 + r.crouch * 0.33;
  if (r.push !== null) {
    const p = r.push;
    // Down beside the board, back along the ground, and up again onto it.
    const [x, y, z] = [track([[0, -0.25], [0.25, 0.3], [0.65, -0.62], [1, -0.25]], p), track([[0, 0], [0.22, 0.24], [0.7, 0.24], [1, 0]], p), track([[0, flat + 0.06], [0.25, 0.06], [0.6, 0.06], [0.75, 0.24], [1, flat + 0.06]], p)];
    behind = at(x, y, z);
    low += 0.13 * Math.sin(Math.PI * p);
  }
  const hips = at(-0.02, -0.1 * r.crouch, flat + 0.06 + clear * 0.5 + THIGH + SHIN - low);
  const neck = hips.clone().add(at(0.08 + 0.1 * r.crouch, 0.05 + 0.24 * r.crouch, 0.52 - 0.08 * r.crouch));
  const chest = at(0.35, 1, 0).normalize();
  const figure = person({
    hips, neck, across: at(-1, 0.35, 0).normalize(), front: chest,
    // Regular: his right foot is behind.
    feet: [behind, front],
    hands: [neck.clone().add(at(-0.48, 0.02, -0.27 + 0.42 * r.arms)), neck.clone().add(at(0.5, 0.06, -0.24 + 0.36 * r.arms))],
    knees: [at(-0.35, 1, 0.1), at(0.45, 1, 0.1)],
  }, look);
  figure.bars.push(...board(middle, nose, top, look.deck));
  return figure;
}

interface Sitter extends Look {
  /** Along the wall and away from it. */
  at: [number, number];
  /** Radians from straight away from the wall. */
  turned: number;
  how: 'bench' | 'ground' | 'crossed';
  phone?: boolean;
  /** One who throws up his arms at every trick before him. */
  eager?: boolean;
  /** A board or a rucksack beside him. */
  board?: string;
  pack?: string;
}

/** The bench they sit on. Its middle, and its length, depth and height. */
export const BENCH = { at: [0, 4.6], long: 9, deep: 0.7, high: 0.45 };
export const SITTERS: Sitter[] = [
  { at: [-3.4, 4.7], turned: 0.25, how: 'bench', skin: '#f1c9a5', top: '#ef7fb0', trousers: '#8fb0d6', shoes: '#f4f4f2', hair: '#d9b25f', longHair: true, phone: true },
  { at: [-2.5, 4.7], turned: -0.1, how: 'bench', skin: '#b97f56', top: '#2fa572', trousers: '#26282c', shoes: '#f4f4f2', hair: '#1d1b1b', eager: true, board: '#f2b705' },
  { at: [0.5, 4.7], turned: 0.1, how: 'bench', skin: '#e0ac7e', top: '#26282c', trousers: '#6c7f9c', shoes: '#d8433a', hair: '#3a2a1e', cap: '#26282c', eager: true },
  { at: [1.35, 4.7], turned: 0.3, how: 'bench', skin: '#f6d7bd', top: '#ff8a3c', trousers: '#3f4a66', shoes: '#f4f4f2', hair: '#7a3fb0', longHair: true },
  { at: [3.6, 4.7], turned: -0.35, how: 'bench', skin: '#7d5136', top: '#f4f4f2', trousers: '#c9b48a', shoes: '#26282c', hair: '#15110f', tee: true, eager: true, pack: '#2b8a8a' },
  { at: [-6.6, 5.9], turned: -0.7, how: 'ground', skin: '#f1c9a5', top: '#2f7fd1', trousers: '#26282c', shoes: '#f4f4f2', hair: '#8a4b2a', pack: '#d9542b' },
  { at: [-7.5, 6.9], turned: -1.1, how: 'crossed', skin: '#e0ac7e', top: '#e9e2d0', trousers: '#54407d', shoes: '#f4f4f2', hair: '#1d1b1b', longHair: true },
  { at: [6.9, 6.1], turned: 0.8, how: 'crossed', skin: '#b97f56', top: '#d8433a', trousers: '#3f5575', shoes: '#f2b705', hair: '#15110f', cap: '#2d5fa8', board: '#7a5cc4' },
];

/** Somebody who sits and looks along x. `cheer` runs from 0 to 1. */
export function sitter(who: Sitter, cheer: number, seconds: number): Figure {
  const bench = who.how === 'bench';
  const seat = (bench ? BENCH.high : 0) + 0.11;
  const sway = 0.02 * Math.sin(seconds * 0.9 + who.at[0]);
  const hips = at(-0.02, 0, seat);
  const neck = at((who.how === 'ground' ? -0.16 : 0.07) + sway, sway, seat + 0.51);
  const feet: [Point, Point] = bench ? [at(0.47, 0.13, 0.05), at(0.36, -0.13, 0.05)] : who.how === 'ground' ? [at(0.8, 0.14, 0.07), at(0.45, -0.13, 0.05)] : [at(0.3, -0.16, 0.07), at(0.34, 0.17, 0.09)];
  const knees: [Point, Point] = who.how === 'crossed' ? [at(0.4, 1, 0.25), at(0.4, -1, 0.25)] : [at(0.5, 0.15, 1), at(0.5, -0.15, 1)];
  let hands: [Point, Point] = who.how === 'ground' ? [at(-0.42, 0.27, 0.05), at(-0.42, -0.27, 0.05)] : [at(0.36, 0.14, seat + 0.14), at(0.34, -0.14, seat + 0.13)];
  if (who.phone) hands = [at(0.33, 0.05, seat + 0.33), at(0.33, -0.05, seat + 0.33)];
  const wild = 0.05 * Math.sin(seconds * 13 + who.at[0]);
  hands = hands.map((h, i) => h.lerp(at(0.08, (i ? -1 : 1) * (0.32 + wild), seat + 1.02), cheer)) as [Point, Point];
  const figure = person({ hips, neck, across: at(0, 1, 0), front: at(1, 0, 0), feet, hands, knees }, who);
  if (who.phone) figure.bars.push({ a: at(0.36, 0, seat + 0.33), b: at(0.39, 0, seat + 0.47), wide: 0.08, deep: 0.015, side: at(0, 1, 0), color: '#9fd8ff' });
  const floor = bench ? BENCH.high : 0;
  if (who.board) figure.bars.push(...(bench ? board(at(0.5, 0.52, 0.45), at(-0.25, 0, 0.97).normalize(), at(0.97, 0, 0.25).normalize(), who.board) : board(at(0.25, 0.75, DECK), at(0.9, 0.44, 0).normalize(), at(0, 0, 1), who.board)));
  if (who.pack) figure.bars.push({ a: at(-0.05, -0.55, floor), b: at(-0.1, -0.55, floor + 0.44), wide: 0.3, deep: 0.2, side: at(0, 1, 0), color: who.pack });
  return figure;
}

/** How much those who watch cheer, as the skaters go over the ledge before them. */
export function cheering(metres: number[]): number {
  return Math.max(...metres.map((m) => track([[-1.2, 0], [0, 1], [3.2, 1], [6.5, 0]], ((((m - LOOP.straight / 2) % LONG) + LONG * 1.5) % LONG) - LONG / 2)));
}

const turn = new THREE.Matrix4();
const place = new THREE.Matrix4();
const basis = new THREE.Matrix4();
const paint = new THREE.Color();

/** Young people on skateboards before Casa da Música, and others who sit and watch. In the metres of its model. */
export class Skaters {
  readonly group = new THREE.Group();
  private bars: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private painted = false;

  constructor() {
    const figures = this.figures(0);
    const count = (part: 'bars' | 'balls') => figures.reduce((n, { figure }) => n + figure[part].length, 0);
    this.bars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), count('bars'));
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), new THREE.MeshLambertMaterial(), count('balls'));
    this.bars.frustumCulled = this.balls.frustumCulled = false;
    const stone = new THREE.MeshLambertMaterial({ color: '#e6d9bd' });
    const block = (along: number, out: number, long: number, deep: number, high: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(long, deep, high).translate(0, 0, high / 2), stone);
      mesh.applyMatrix4(this.stand(along, out, 0, new THREE.Matrix4()));
      this.group.add(mesh);
    };
    block(BENCH.at[0], BENCH.at[1], BENCH.long, BENCH.deep, BENCH.high);
    block(0, LOOP.away - LOOP.radius, LEDGE.long, LEDGE.wide, LEDGE.high);
    this.group.add(this.bars, this.balls);
    this.group.visible = false;
  }

  /** From somebody who looks along x to his place. `heading` is in radians from along the wall to away from it. */
  private stand(along: number, out: number, heading: number, into: THREE.Matrix4): THREE.Matrix4 {
    const wall = Math.atan2(ALONG[1], ALONG[0]);
    return into.makeRotationZ(wall - heading).setPosition(MIDDLE[0] + ALONG[0] * along + OUT[0] * out, MIDDLE[1] + ALONG[1] * along + OUT[1] * out, 0);
  }

  private figures(seconds: number): { figure: Figure; stand: THREE.Matrix4 }[] {
    const metres = SKATERS.map((_, i) => seconds * SPEED + (i * LONG) / SKATERS.length);
    const cheer = cheering(metres);
    return [
      ...metres.map((m, i) => {
        const r = ride(m);
        const stand = this.stand(r.at[0], r.at[1], r.heading, new THREE.Matrix4());
        // He leans about his wheels.
        stand.multiply(turn.makeRotationX(-r.lean)).scale(new THREE.Vector3(SIZE, SIZE, SIZE));
        return { figure: skater(r, SKATERS[i]), stand };
      }),
      ...SITTERS.map((s) => {
        const stand = this.stand(s.at[0], s.at[1], Math.PI / 2 + s.turned, new THREE.Matrix4());
        // The bench is not larger than life.
        stand.scale(new THREE.Vector3(1.12, 1.12, s.how === 'bench' ? 1 : 1.12));
        return { figure: sitter(s, s.eager ? cheer : 0, seconds), stand };
      }),
    ];
  }

  /** `seconds` is any clock that runs. */
  skate(zoom: number, seconds: number): void {
    this.group.visible = zoom >= FROM;
    if (!this.group.visible || (this.still && this.painted)) return;
    let [b, c] = [0, 0];
    for (const { figure, stand } of this.figures(this.still ? 1.2 : seconds)) {
      for (const { a, b: end, wide, deep, side, color } of figure.bars) {
        const line = end.clone().sub(a);
        const long = line.length();
        const up = line.divideScalar(long || 1);
        const out = side.clone().addScaledVector(up, -side.dot(up)).normalize();
        basis.makeBasis(out.clone().multiplyScalar(wide), up.clone().cross(out).multiplyScalar(deep), up.clone().multiplyScalar(long)).setPosition(a.clone().add(end).multiplyScalar(0.5));
        if (!this.painted) this.bars.setColorAt(b, paint.set(color));
        this.bars.setMatrixAt(b++, place.multiplyMatrices(stand, basis));
      }
      for (const { at: p, size, color } of figure.balls) {
        basis.makeScale(size, size, size).setPosition(p);
        if (!this.painted) this.balls.setColorAt(c, paint.set(color));
        this.balls.setMatrixAt(c++, place.multiplyMatrices(stand, basis));
      }
    }
    this.painted = true;
    this.bars.instanceMatrix.needsUpdate = this.balls.instanceMatrix.needsUpdate = true;
  }
}
