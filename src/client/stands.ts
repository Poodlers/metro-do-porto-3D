import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS } from '../shared/names.ts';
import type { Network } from '../shared/types.ts';
import { paintBoard } from './logos.ts';

/** Turns signs towards whoever looks at the map, so that a logo is never seen edge-on. In radians. */
export const facing = { value: 0 };

function turned<M extends THREE.Material>(material: M): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.facing = facing;
    const spin = 'mat2 spin = mat2(cos(facing), sin(facing), -sin(facing), cos(facing));';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float facing;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n{ ${spin} objectNormal.xy = spin * objectNormal.xy; }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n{ ${spin} transformed.xy = spin * transformed.xy; }`);
  };
  return material;
}

type Part = [THREE.BufferGeometry, THREE.ColorRepresentation];

function painted(parts: Part[]): THREE.BufferGeometry {
  return mergeGeometries(parts.map(([part, shade]) => {
    const p = part.index ? part.toNonIndexed() : part;
    p.deleteAttribute('uv');
    const color = new THREE.Color(shade).toArray();
    p.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.attributes.position.count }, () => color).flat(), 3));
    return p;
  }));
}

const block = (w: number, d: number, high: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, d, high).translate(x, y, z);

/** A logo on the front and the back of a board. The front faces south until it is turned. */
function board(n: Network, wide: number, high: number, z: number, thick: number, back = '#ffffff', share = 0.8): [THREE.BufferGeometry, THREE.Material] {
  const front = new THREE.PlaneGeometry(wide, high).rotateX(Math.PI / 2).translate(0, -thick, z);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round((256 * wide) / high), 256];
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  void paintBoard(n, canvas, back, share).then(() => (texture.needsUpdate = true), (e) => console.warn(`No logo for ${n} signs`, e));
  return [mergeGeometries([front, front.clone().rotateZ(Math.PI)]), turned(new THREE.MeshBasicMaterial({ map: texture }))];
}

function many(g: THREE.BufferGeometry, m: THREE.Material, capacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, capacity);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

const CAPACITY = 1500;
const solid = () => turned(new THREE.MeshLambertMaterial({ vertexColors: true }));

/** What stands at a stop: its parts, each drawn as many times as there are stops in view. */
export type StandMeshes = { mesh: THREE.InstancedMesh; /** Stands along the lane, instead of facing the viewer. */ fixed?: boolean }[];

/** A bus stop: a post with a flag in the network's colour. */
const flag = (n: 'stcp' | 'unir'): StandMeshes => {
  const [wide, high] = n === 'unir' ? [1.02, 0.66] : [0.8, 0.72];
  return [
    { mesh: many(painted([[block(0.09, 0.09, 2.2, 0, 0, 1.1), 0x6d7278], [block(wide + 0.1, 0.08, high + 0.1, 0, 0, 2.5), COLORS[n]]]), solid(), CAPACITY) },
    { mesh: many(...board(n, wide, high, 2.5, 0.046), CAPACITY) },
  ];
};

/** A tram stop: a dark iron post on a foot, with a round sign in ochre and cream. */
const iron = (): StandMeshes => {
  const disc = (radius: number, thick: number) => new THREE.CylinderGeometry(radius, radius, thick, 24).translate(0, 0, 0).translate(0, 0, -2.75);
  return [
    { mesh: many(painted([
      [new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8).rotateX(Math.PI / 2).translate(0, 0, 1.2), 0x23332c],
      [new THREE.CylinderGeometry(0.09, 0.14, 0.35, 8).rotateX(Math.PI / 2).translate(0, 0, 0.17), 0x23332c],
      [disc(0.5, 0.08).scale(1, 1, -1).toNonIndexed(), COLORS.tram],
      [disc(0.41, 0.11).scale(1, 1, -1).toNonIndexed(), 0xf0e2b8],
    ]), (() => { const m = solid(); m.side = THREE.DoubleSide; return m; })(), CAPACITY) },
    { mesh: many(...board('tram', 0.56, 0.5, 2.75, 0.062, '#f0e2b8', 0.98), CAPACITY) },
  ];
};

/** A Metro station: a tall navy totem with the logo at its head. */
const totem = (): StandMeshes => [
  { mesh: many(painted([[block(1.02, 0.24, 4.1, 0, 0, 2.05), 0x00305f], [block(1.04, 0.26, 0.12, 0, 0, 2.92), COLORS.metro], [block(1.2, 0.42, 0.12, 0, 0, 0.06), 0x8d9196]]), solid(), 200) },
  { mesh: many(...board('metro', 0.9, 0.9, 3.53, 0.126, '#ffffff', 0.86), 200) },
];

/** A railway station: a board on two posts. */
const railway = (): StandMeshes => [
  { mesh: many(painted([[block(0.11, 0.11, 3.7, -0.72, 0, 1.85), 0x4a4e53], [block(0.11, 0.11, 3.7, 0.72, 0, 1.85), 0x4a4e53], [block(1.9, 0.14, 1.3, 0, 0, 3.1), 0x388344]]), solid(), 200) },
  { mesh: many(...board('cp', 1.76, 1.16, 3.1, 0.076, '#ffffff', 0.98), 200) },
];

/** A metroBus stop: a shelter along the lane, and a sign over it. */
const shelter = (): StandMeshes => [
  { fixed: true, mesh: many(painted([
    [block(1.5, 4.6, 0.12, 0, 0, 2.55), 0x2b2d30], [block(1.54, 4.64, 0.05, 0, 0, 2.47), COLORS.metrobus],
    [block(0.08, 0.08, 2.5, 0.6, -2.1, 1.25), 0x8d9196], [block(0.08, 0.08, 2.5, 0.6, 2.1, 1.25), 0x8d9196],
    [block(0.03, 4.1, 1.7, 0.62, 0, 1.25), 0xbfd3dc], [block(0.4, 2.6, 0.08, 0.3, 0, 0.48), 0x7a4a22],
  ]), new THREE.MeshLambertMaterial({ vertexColors: true }), 40) },
  { mesh: many(painted([[block(0.1, 0.1, 0.9, 0, 0, 2.95), 0x4a4e53], [block(1.06, 0.14, 1.06, 0, 0, 3.75), COLORS.metrobus]]), solid(), 40) },
  { mesh: many(...board('metrobus', 0.94, 0.94, 3.75, 0.076, '#ffffff', 0.9), 40) },
];

export const standMeshes = (): Record<Network, StandMeshes> => ({ stcp: flag('stcp'), unir: flag('unir'), tram: iron(), metro: totem(), cp: railway(), metrobus: shelter() });
