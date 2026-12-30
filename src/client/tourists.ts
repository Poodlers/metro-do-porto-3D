import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import BRIDGE from './bridge.json';
import { deck } from './ground.ts';

/** From this zoom up they can be made out. */
const FROM = 16.2;
/** Larger than life, or they would be lost beside the trains. */
const SIZE = 1.25;
/** Metres from the middle of the tracks: on the pavement, between the trains and the railing. */
const ASIDE = 4.08;
/** Along the bridge, from the first pillars in Porto to Gaia. */
const [FIRST, LAST] = [-205, 196];
/** Where the masts of the overhead wire stand, about 32 m apart as in models/ponte_luis.py. */
export const MASTS = (() => {
  const [from, to] = [BRIDGE.ends[0] + 30, BRIDGE.ends[1] - 12];
  const n = Math.round((to - from) / 32);
  return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
})();
const SKIN = ['#f1c9a5', '#e0ac7e', '#b97f56', '#7d5136', '#f6d7bd'];
const SHIRTS = ['#e4483b', '#2f7fd1', '#f2b705', '#ffffff', '#2fa572', '#ef7fb0', '#7a5cc4', '#ff8a3c'];
const SHORTS = ['#3f5575', '#c9b48a', '#4a4a4f', '#7d8f5a'];
const HATS = ['#f3e3b3', '#ffffff', '#d8433a', '#2d5fa8'];
const PACKS = ['#d9542b', '#2b8a8a', '#54407d', '#394b2f'];

export interface Tourist {
  /** Metres along the bridge and to its left, and how high. */
  at: [number, number, number];
  /** Radians from the direction of Gaia, to the left. */
  facing: number;
  size: number;
  /** Seconds he is out of step with the others. */
  late: number;
  /** Which arm he waves: 1 for the left. */
  arm: 1 | -1;
}

/** The same numbers every time, so that they are where they were. */
function dice(seed: number): () => number {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Where they stand: in twos and threes on either side, clear of the masts of the overhead wire. */
export function crowd(): Tourist[] {
  const roll = dice(1886);
  const all: Tourist[] = [];
  for (const side of [-1, 1])
    for (let x = FIRST + roll() * 12; x < LAST; x += 9 + roll() * 17) {
      const group = 1 + Math.floor(roll() * 3);
      for (let i = 0; i < group; i++) {
        const along = x + i * (0.95 + roll() * 0.3);
        if (MASTS.some((m) => Math.abs(m - along) < 0.8) || along > LAST) continue;
        const { middle, high } = deck(along);
        all.push({
          at: [along, middle + side * ASIDE, high],
          // At the river, and whoever looks at them from there.
          facing: (side * Math.PI) / 2 + (roll() - 0.5) * 1.1,
          size: SIZE * (0.86 + roll() * 0.2), late: roll() * 9, arm: roll() < 0.3 ? 1 : -1,
        });
      }
    }
  return all;
}

/** How far a raised arm leans out, in radians, at a moment. They wave a while, and rest a little with the arm up. */
export function waving(seconds: number): number {
  const part = (seconds % 5) / 5;
  const eager = part < 0.75 ? Math.sin((part / 0.75) * Math.PI) ** 0.5 : 0;
  return 0.32 + 0.45 * eager * Math.sin(seconds * 9);
}

const SHOULDER = { aside: 0.25, up: 1.36 };

function painted(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const { count } = g.attributes.position;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: count }, () => [c.r, c.g, c.b]).flat()), 3));
  g.deleteAttribute('uv');
  return g.translate(x, y, z);
}
const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
const upright = (top: number, bottom: number, high: number) => new THREE.CylinderGeometry(top, bottom, high, 8).rotateX(Math.PI / 2);

/** Somebody 1.7 m tall who looks along x, without the arm he waves. */
function body(roll: () => number, skin: string, arm: 1 | -1): THREE.BufferGeometry {
  const pick = (list: string[]) => list[Math.floor(roll() * list.length)];
  const [shirt, shorts] = [pick(SHIRTS), pick(SHORTS)];
  const parts = [
    ...[-0.1, 0.1].flatMap((y) => [
      painted(box(0.24, 0.12, 0.08), '#f4f4f2', 0.03, y, 0.04),
      painted(box(0.12, 0.12, 0.42), skin, 0, y, 0.27),
      painted(box(0.18, 0.17, 0.36), shorts, 0, y, 0.64),
    ]),
    painted(box(0.24, 0.4, 0.58), shirt, 0, 0, 1.11),
    painted(new THREE.SphereGeometry(0.155, 8, 6), skin, 0, 0, 1.56),
    painted(box(0.11, 0.1, 0.56), skin, 0.03, -arm * SHOULDER.aside, 1.1),
    painted(box(0.14, 0.13, 0.2), shirt, 0.01, -arm * SHOULDER.aside, 1.3),
  ];
  if (roll() < 0.6) {
    const hat = pick(HATS);
    parts.push(painted(upright(0.13, 0.16, 0.12), hat, 0, 0, 1.7), painted(upright(0.27, 0.27, 0.025), hat, 0, 0, 1.645));
  } else parts.push(painted(new THREE.SphereGeometry(0.17, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), pick(['#3a2a1e', '#d9b25f', '#1d1b1b', '#8a4b2a']), -0.02, 0, 1.58));
  if (roll() < 0.55) parts.push(painted(box(0.17, 0.3, 0.42), pick(PACKS), -0.2, 0, 1.17));
  // A camera on his chest.
  if (roll() < 0.4) parts.push(painted(box(0.08, 0.17, 0.11), '#26282c', 0.16, 0, 1.12));
  return mergeGeometries(parts);
}

const turned = new THREE.Matrix4();
const lean = new THREE.Matrix4();

/** Little people who wave from the upper deck of the Ponte Luís I. Placed in metres from the middle of the bridge. */
export class Tourists {
  readonly group = new THREE.Group();
  private all = crowd();
  private arms: THREE.InstancedMesh;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    const roll = dice(44);
    const arm = mergeGeometries([box(0.1, 0.1, 0.56).translate(0, 0, 0.28), new THREE.SphereGeometry(0.075, 6, 5).translate(0, 0, 0.6)]);
    this.arms = new THREE.InstancedMesh(arm, new THREE.MeshLambertMaterial(), this.all.length);
    const bodies = this.all.map((p, i) => {
      const skin = SKIN[Math.floor(roll() * SKIN.length)];
      this.arms.setColorAt(i, new THREE.Color(skin));
      return body(roll, skin, p.arm).applyMatrix4(this.stand(p));
    });
    const people = new THREE.Mesh(mergeGeometries(bodies), new THREE.MeshLambertMaterial({ vertexColors: true }));
    people.frustumCulled = this.arms.frustumCulled = false;
    this.group.add(people, this.arms);
    this.group.visible = false;
  }

  private stand({ at, facing, size }: Tourist): THREE.Matrix4 {
    return turned.makeRotationZ(facing).scale(new THREE.Vector3(size, size, size)).setPosition(...at);
  }

  /** `seconds` is any clock that runs. */
  wave(zoom: number, seconds: number): void {
    this.group.visible = zoom >= FROM;
    if (!this.group.visible) return;
    this.all.forEach((p, i) => {
      lean.makeRotationX(-p.arm * waving(this.still ? 0 : seconds + p.late)).setPosition(0, p.arm * SHOULDER.aside, SHOULDER.up);
      this.arms.setMatrixAt(i, this.stand(p).multiply(lean));
    });
    this.arms.instanceMatrix.needsUpdate = true;
  }
}
