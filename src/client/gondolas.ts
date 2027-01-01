import * as THREE from 'three';
import GAIA from './gaia.json';
import { hillAt } from './ground.ts';
import type { LonLat } from '../shared/types.ts';

/** The cabins of the Teleférico de Gaia, which go round on their rope between the Jardim do Morro and the quay. */

/** How far each rope is from the middle between them, as in models/gaia.py. */
const ASIDE = 4.2;
const SPEED = 4.5;
const CABINS = 16;

const [first, last] = [GAIA.rope[0], GAIA.rope[GAIA.rope.length - 1]];
const spans = GAIA.rope.slice(1).map((b, i) => ({ a: GAIA.rope[i], b, long: Math.hypot(b[0] - GAIA.rope[i][0], b[1] - GAIA.rope[i][1]) }));
const LONG = spans.reduce((m, { long }) => m + long, 0);
const WAY = Math.atan2(last[1] - first[1], last[0] - first[0]);
/** Metres for a whole round, with the turns in both stations. */
export const ROUND = 2 * LONG + 2 * Math.PI * ASIDE;

/** Where the rope is so many metres from the upper station, between both sides of it. */
function rope(m: number): [number, number, number] {
  for (const [i, { a, b, long }] of spans.entries()) {
    if (m > long && i < spans.length - 1) {
      m -= long;
      continue;
    }
    const f = Math.min(1, Math.max(0, m / long));
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f - a[3] * 4 * f * (1 - f)];
  }
  return [last[0], last[1], last[2]];
}

/** Where a cabin hangs so many metres into its round, in metres like the model, and which way it faces. */
export function hanging(m: number): { at: [number, number, number]; facing: number } {
  m = ((m % ROUND) + ROUND) % ROUND;
  const turn = Math.PI * ASIDE;
  const place = (along: number, by: number, ahead: number): [number, number, number] => {
    const [x, y, z] = rope(along);
    return [x - Math.sin(WAY) * by + Math.cos(WAY) * ahead, y + Math.cos(WAY) * by + Math.sin(WAY) * ahead, z];
  };
  // Down on the right, round the wheel, up on the other side and round again.
  if (m < LONG) return { at: place(m, -ASIDE, 0), facing: WAY };
  m -= LONG;
  const wheel = (along: number, from: number) => {
    const a = (m / turn) * Math.PI - Math.PI / 2;
    return { at: place(along, ASIDE * Math.sin(a) * from, ASIDE * Math.cos(a) * from), facing: WAY + a + Math.PI / 2 + (from < 0 ? Math.PI : 0) };
  };
  if (m < turn) return wheel(LONG, 1);
  m -= turn;
  if (m < LONG) return { at: place(LONG - m, ASIDE, 0), facing: WAY + Math.PI };
  m -= LONG;
  return wheel(0, -1);
}

export class Gondolas {
  readonly mesh: THREE.InstancedMesh;
  private matrix = new THREE.Matrix4();
  private low = hillAt([GAIA.at[0] + GAIA.start[0] / (111_320 * Math.cos((GAIA.at[1] * Math.PI) / 180)), GAIA.at[1] + GAIA.start[1] / 111_200] as LonLat);

  /** `cabin` is one of them as in the file, where Y is up. */
  constructor(cabin: THREE.Mesh) {
    // In the file its corners are whole numbers, and the mesh says how large and where they are.
    const shape = cabin.geometry.clone();
    const corners = shape.getAttribute('position');
    const plain = new Float32Array(corners.count * 3);
    for (let i = 0; i < corners.count; i++) plain.set([corners.getX(i), corners.getY(i), corners.getZ(i)], i * 3);
    cabin.updateMatrix();
    shape.setAttribute('position', new THREE.BufferAttribute(plain, 3)).applyMatrix4(cabin.matrix).rotateX(Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(shape, cabin.material, CABINS);
    this.mesh.frustumCulled = false;
    this.move(0);
  }

  move(seconds: number): void {
    for (let i = 0; i < CABINS; i++) {
      const { at: [x, y, z], facing } = hanging(seconds * SPEED + (i * ROUND) / CABINS);
      this.mesh.setMatrixAt(i, this.matrix.makeRotationZ(facing).setPosition(x - GAIA.start[0], y - GAIA.start[1], z - this.low));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
