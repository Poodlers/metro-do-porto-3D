import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { bearing, distance, type Path } from '../shared/geo.ts';
import { COLORS } from '../shared/names.ts';
import { inStreet, type Day, type LonLat, type Network } from '../shared/types.ts';
import { paintBoard } from './logos.ts';

/** Where the sign of a stop stands. */
export interface Stand {
  id: string;
  network: Network;
  at: LonLat;
  /** Direction of the track or lane beside it, degrees clockwise from north. */
  along: number;
}

/** Metres a sign keeps from the middle of any track, or lane, of its own network. */
const CLEAR: Partial<Record<Network, number>> = { metro: 4, cp: 4.5, metrobus: 5 };

const metresEast = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
/** A place some metres away, in a direction in degrees clockwise from north. */
export function away([lon, lat]: LonLat, m: number, direction: number): LonLat {
  const a = (direction * Math.PI) / 180;
  return [lon + (Math.sin(a) * m) / metresEast(lat), lat + (Math.cos(a) * m) / 111_200];
}

/** Stations are mapped on their tracks, so their signs move to the side of them. Stops in the street have their own place. */
export function standsOf(day: Day, paths: Path[]): Map<string, Stand> {
  const out = new Map<string, Stand>();
  const calling = new Map<string, number[]>();
  const tracks = new Map<Network, Set<number>>();
  day.patterns.forEach((p) => {
    if (inStreet(p.network)) return;
    tracks.set(p.network, (tracks.get(p.network) ?? new Set()).add(p.shape));
    for (const s of p.stops) if (calling.get(s)?.at(-1) !== p.shape) calling.set(s, [...(calling.get(s) ?? []), p.shape]);
  });
  for (const s of Object.values(day.stops)) {
    if (inStreet(s.network)) {
      out.set(s.id, { id: s.id, network: s.network, at: s.at, along: 0 });
      continue;
    }
    const own = calling.get(s.id);
    if (!own) continue;
    const path = paths[own[0]];
    const { m } = path.project(s.at);
    const on = path.at(m);
    const along = bearing(path.at(Math.max(0, m - 15)), path.at(Math.min(path.length, m + 15)));
    // Only tracks that come near the station can be in the way.
    const near = [...tracks.get(s.network)!].map((i) => paths[i]).filter((p) => p.near(on, 40));
    const clear = CLEAR[s.network]!;
    let at = away(on, clear, along + 90);
    search: for (let far = clear; far < 36; far += 1.5)
      for (const side of [90, -90]) {
        const p = away(on, far, along + side);
        if (near.some((t) => t.near(p, clear))) continue;
        at = p;
        break search;
      }
    out.set(s.id, { id: s.id, network: s.network, at: distance(at, s.at) < 60 ? at : s.at, along });
  }
  return out;
}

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
