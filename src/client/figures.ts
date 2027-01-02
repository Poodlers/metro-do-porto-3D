import * as THREE from 'three';

/** People made of a few bars and balls, as all that move on the map are. */

export type Point = THREE.Vector3;
/** A place or a direction. */
export const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A bar from `a` to `b`, `wide` towards `side` and `deep` across that. */
export interface Bar {
  a: Point;
  b: Point;
  wide: number;
  deep: number;
  side: Point;
  color: string;
}
export interface Ball {
  at: Point;
  size: number;
  color: string;
}
export interface Figure {
  bars: Bar[];
  balls: Ball[];
}

export interface Look {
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

export const [THIGH, SHIN, UPPER, LOWER] = [0.43, 0.43, 0.28, 0.28];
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

export interface Pose {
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

export function person({ hips, neck, across, front, feet, hands, knees }: Pose, look: Look): Figure {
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

const up = new THREE.Vector3();
const out = new THREE.Vector3();
/** Makes a cube of 1 m into a bar. */
export function barInto({ a, b, wide, deep, side }: Bar, into: THREE.Matrix4): THREE.Matrix4 {
  up.copy(b).sub(a);
  const long = up.length();
  up.divideScalar(long || 1);
  out.copy(side).addScaledVector(up, -side.dot(up)).normalize();
  return into.makeBasis(out.clone().multiplyScalar(wide), up.clone().cross(out).multiplyScalar(deep), up.clone().multiplyScalar(long)).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
/** Makes a ball of 1 m into another. */
export const ballInto = ({ at: p, size }: Ball, into: THREE.Matrix4): THREE.Matrix4 => into.makeScale(size, size, size).setPosition(p);

/** Sends only the first copies to the graphics card, not all there is room for. */
export function send(a: THREE.InstancedBufferAttribute, count: number): void {
  if (!count) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}

/** People have a layer of their own, as nobody looks through them: the camera leaves it out to find the nearest walls. */
export const PEOPLE = 1;

/** As many bars and balls as some figures have. */
export function meshes(bars: number, balls: number): { bars: THREE.InstancedMesh; balls: THREE.InstancedMesh } {
  const both = {
    bars: new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), bars),
    balls: new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 7), new THREE.MeshLambertMaterial(), balls),
  };
  both.bars.frustumCulled = both.balls.frustumCulled = false;
  both.bars.layers.set(PEOPLE);
  both.balls.layers.set(PEOPLE);
  return both;
}
