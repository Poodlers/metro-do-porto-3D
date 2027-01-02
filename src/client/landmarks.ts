import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Path } from '../shared/geo.ts';
import type { LonLat } from '../shared/types.ts';
import type { Bore } from './lines.ts';
import type { Spot } from './camera.ts';
import { Gondolas } from './gondolas.ts';
import { ground, levelOf, onLowerDeck, onSpan, risen, SPANS } from './ground.ts';
import { FAINT, grownAt, pixelsPerMetre } from './map.ts';
import { inside } from './roofs.ts';
import { SCENES } from './scenes.ts';
import { Skaters } from './skaters.ts';
import { Strollers } from './strollers.ts';
import { Tourists } from './tourists.ts';
import { PEOPLE } from './figures.ts';
import { AGAIN, faded, hides, LINGER, type Look } from './veil.ts';
import { inBlocks, View } from './view.ts';
import { BRIDGES, LANDMARKS, PONTE, type Landmark } from './sights.ts';

/** From this zoom up one sees the cabins of the cable car move. */
const GONDOLAS_FROM = 15.5;
/** From this zoom up a line's colour lies on each of its two tracks. */
const LINE_NEAR = 16.6;

/** A route shown on the map, which a bridge carries over the river. */
export interface Shown {
  pts: LonLat[];
  color: string;
  /** How much wider it is drawn than the route of a bus on the live map. */
  wide?: number;
}

/** The roads and rails on bridges: which part of a route is on them, how high the paint is, just over the road and under the wheels, and how wide it can be. */
const DECKS = [
  { name: PONTE, on: onLowerDeck, up: () => 0.1, most: 5 },
  ...Object.entries(SPANS).map(([name, { rail }]) => ({ name, on: (pts: LonLat[]) => onSpan(name, pts), up: (along: number) => levelOf(name, along) + (rail ? 0.32 : 0.1), most: rail ? 4 : 9 })),
];

interface Ribbon {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pts: [number, number][];
  wide: number;
  up: (along: number) => number;
  most: number;
}

interface Standing extends Landmark {
  body: THREE.Group;
  asked: boolean;
  there: boolean;
  /** How see-through it is, from 0 to 1, and when it last stood in the way. */
  faint: number;
  hid: number;
  /** The colour of a line that crosses it: up close, and from afar. */
  lines: { near?: THREE.Object3D; far?: THREE.Object3D };
  /** What the wind moves. */
  net?: THREE.Object3D;
}

/** Draws faces that lie on others a little nearer, which would flicker otherwise. How many they lie on is in their alpha: see models/layers.py. */
function byLayer(shader: { vertexShader: string }): void {
  shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    gl_Position.z -= (1.0 - color.a) * 255.0 * 1.5e-6 * gl_Position.w;`);
}

/**
 * Parts below the ground, in the order to draw them in, before all else: an opening in the floor, and what one sees through it. The hill of
 * the map has no holes, so where one sees an opening, how near that hill is gets forgotten. What is drawn below the ground next shows there,
 * and nowhere else.
 */
const BELOW: Record<string, number> = { opening: -3, pit: -1 };
/** First it marks where nothing is in front of the opening, and then forgets what is behind it there. */
const MARK = { colorWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 128, stencilWriteMask: 128, stencilFuncMask: 128 };
const marking = () => new THREE.MeshBasicMaterial({ ...MARK, stencilZPass: THREE.ReplaceStencilOp, stencilZFail: THREE.ZeroStencilOp });
const forgetting = () => new THREE.ShaderMaterial({
  ...MARK, stencilFunc: THREE.EqualStencilFunc, stencilZPass: THREE.ZeroStencilOp, depthFunc: THREE.AlwaysDepth,
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragDepth = 1.0; }',
});

/** Parts to look through, and how much of them one sees: the roof of a station, and a net over a roundabout. */
const SHEER: Record<string, number> = { glass: 0.38, net: 0.62 };
/** Metres above the ground at which the net hangs from its ring, and how far its foot swings for each metre below that. */
const [RING, SWING] = [26, 0.06];

/** The place that lines in tunnels are measured from, in metres east and north. */
const BORES_FROM: LonLat = [-8.6102, 41.1457];
const fromHere = ([lon, lat]: LonLat): [number, number] => [(lon - BORES_FROM[0]) * 111_320 * Math.cos((BORES_FROM[1] * Math.PI) / 180), (lat - BORES_FROM[1]) * 111_200];

/** Gives a line its width, so many metres to the right of where it runs. */
function spread(mesh: Ribbon['mesh'], pts: [number, number][], half: number, up: (i: number) => number, aside = 0): void {
  const position = mesh.geometry.getAttribute('position');
  pts.forEach(([x, y], i) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [u, v] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    for (const [k, far] of [half - aside, -half - aside].entries()) position.setXYZ(2 * i + k, x + u * far, y + v * far, up(i));
  });
  position.needsUpdate = true;
}

/** Models of landmarks, which stand among the buildings of the map. */
export class Landmarks {
  /** The bridges whose line is among those shown. They have its colour. */
  lined = new Set<string>();
  /** Somebody or something that moves by itself was in view when they were last drawn, so they should be drawn again at once. */
  lively = false;
  private scene = new THREE.Scene();
  private all: Standing[];
  private ribbons: Ribbon[] = [];
  /** Lines in tunnels, seen through the hill over them. */
  private bores = new THREE.Group();
  private tourists: Tourists | null = null;
  private skaters: Skaters | null = null;
  private gondolas: Gondolas | null = null;
  private strollers = new Map<string, Strollers>();
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** From where a Playback looks and at what, for which it looks through the buildings in between. */
  look: Look | null = null;
  private looked = 0;
  private drawn = 0;
  private ray = new THREE.Raycaster();
  /** Only leaves how far away things are, so that of a building to look through just the nearest walls are seen. */
  private depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  private view = new View();
  /** The zoom they are as wide as they should be for. */
  private widened = NaN;

  /** `loaded` hears which one has come, to take the plain block in its place off the map. */
  constructor(
    lights: THREE.Light[],
    private loaded: (name: string) => void,
  ) {
    this.all = LANDMARKS.map((l) => ({ ...l, body: new THREE.Group(), asked: false, there: false, faint: 0, hid: -Infinity, lines: {} }));
    for (const { body, turned } of this.all) body.rotation.z = (turned * Math.PI) / 180;
    this.scene.add(...lights, ...this.all.map((l) => l.body), this.bores);
  }

  /** Paints routes on the decks of the bridges, in place of those before. */
  paint(routes: Shown[]): void {
    for (const { mesh } of this.ribbons) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.ribbons = routes.flatMap(({ pts, color, wide = 1 }) => DECKS.flatMap(({ name, on: part, up, most }) => {
      const on = part(pts);
      if (!on.length) return [];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(on.length * 6), 3));
      geometry.setIndex(on.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3]));
      // From afar the road is as good as in the same place.
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
      mesh.frustumCulled = false;
      this.all.find((l) => l.name === name)!.body.add(mesh);
      return [{ mesh, pts: on, wide, up, most }];
    }));
    this.widened = NaN;
  }

  /** Draws the railways where they run in tunnels, as straight as they are there. The map would lay them over the hill. */
  bore(lines: Bore[]): void {
    for (const mesh of this.bores.children as Ribbon['mesh'][]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.bores.clear();
    const seen = new Set<string>();
    for (const { pts: line, high: [from, to], color, width, aside, pale } of lines) {
      const path = new Path(line);
      // Many routes use the same tunnel.
      const key = [color, ...[0, path.length / 2, path.length].map((m) => path.at(m).map((x) => x.toFixed(5))).sort()].join();
      if (seen.has(key)) continue;
      seen.add(key);
      const n = Math.max(1, Math.ceil(path.length / 12));
      const at = Array.from({ length: n + 1 }, (_, i) => i / n);
      const pts = at.map((f) => fromHere(path.at(f * path.length)));
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts.length * 6), 3));
      geometry.setIndex(pts.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3]));
      const shade = new THREE.Color(color);
      if (pale) shade.lerp(new THREE.Color('#e2e0dc'), 0.4);
      const mesh: Ribbon['mesh'] = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: shade, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 5;
      mesh.userData = { pts, high: at.map((f) => from + (to - from) * f + 0.15), width, aside };
      this.bores.add(mesh);
    }
    this.widened = NaN;
  }

  /** Makes them as wide as the line on the ground that they carry on. */
  private widen(zoom: number): void {
    if (zoom === this.widened) return;
    this.widened = zoom;
    const pixels = 3.5 + 3.5 * Math.min(1, Math.max(0, (zoom - 11) / 6));
    for (const { mesh, pts, wide, up, most } of this.ribbons) spread(mesh, pts, Math.min(most, (pixels * wide) / pixelsPerMetre(zoom)) / 2, (i) => up(pts[i][0]));
    for (const mesh of this.bores.children as Ribbon['mesh'][]) {
      const { pts, high, width, aside } = mesh.userData as { pts: [number, number][]; high: number[]; width: Bore['width']; aside: number };
      const metres = width(zoom) / pixelsPerMetre(zoom);
      spread(mesh, pts, Math.max(aside ? 0 : 1.1, metres) / 2, (i) => high[i], metres * aside);
    }
  }

  /** Lets one look through those that stand before what a Playback shows, a little more in every frame. Bridges and hills stay as they are. */
  private veil(centre: MercatorCoordinate, unit: number): void {
    const now = performance.now();
    const passed = Math.min(0.1, (now - this.drawn) / 1000);
    this.drawn = now;
    if (this.look && now - this.looked >= AGAIN) {
      this.looked = now;
      const { eye, at } = this.look;
      const here = ({ at: p, up }: Spot) => {
        const c = MercatorCoordinate.fromLngLat(p);
        return new THREE.Vector3((c.x - centre.x) / unit, (centre.y - c.y) / unit, up);
      };
      const from = here(eye);
      for (const l of this.all) {
        if (!l.there || !l.ground || !l.body.visible || BRIDGES.includes(l.name)) continue;
        // Inside it stays as it is, or its pillars would have it flicker.
        const within = l.ground.some((ring) => inside(at[0]?.at ?? eye.at, [ring]));
        if (within && l.faint) l.hid = now;
        else if (at.some((spot) => l.ground!.some((ring) => hides([ring], Infinity, eye, spot)) && this.blocked(l, from, here(spot)))) l.hid = now;
      }
    }
    for (const l of this.all) {
      const faint = this.look ? faded(l.faint, now - l.hid < LINGER, passed) : 0;
      if (faint === l.faint) continue;
      l.faint = faint;
      this.fade(l);
    }
  }

  private blocked(l: Standing, from: THREE.Vector3, to: THREE.Vector3): boolean {
    const way = to.clone().sub(from);
    this.ray.set(from, way.clone().normalize());
    // Not the floor he stands on.
    this.ray.far = Math.max(0, way.length() - 0.6);
    l.body.updateMatrixWorld();
    return this.ray.intersectObject(l.body).some(({ object }) => !(object instanceof THREE.InstancedMesh));
  }

  private fade({ body, faint }: Standing): void {
    body.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      const sheer = SHEER[o.name] ?? 1;
      const transparent = faint > 0 || sheer < 1;
      const m = o.material as THREE.Material;
      if (m.transparent !== transparent) m.needsUpdate = true;
      Object.assign(m, { transparent, opacity: Math.min(sheer, 1 - (1 - FAINT) * faint), depthWrite: !faint && sheer === 1 });
    });
  }

  /** The net leans with the wind, and more the lower it hangs. In the axes of its file, where Y is up. */
  private sway(net: THREE.Object3D, seconds: number): void {
    const x = SWING * (0.5 + 0.35 * Math.sin(seconds * 0.9) + 0.15 * Math.sin(seconds * 2.3));
    const z = SWING * 0.6 * Math.sin(seconds * 0.7 + 1);
    net.matrix.set(1, -x, 0, x * RING, 0, 1, 0, 0, 0, -z, 1, z * RING, 0, 0, 0, 1);
    net.matrixWorldNeedsUpdate = true;
  }

  /** Fetched only once somebody comes near. */
  private async load(l: Standing): Promise<void> {
    l.asked = true;
    try {
      const { scene } = await new GLTFLoader().loadAsync(`/models/${l.name}.glb`);
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        // Colours are stored as square roots, to keep the dark ones apart in a byte.
        const paint = o.geometry.getAttribute('color');
        for (let i = 0; i < paint.count; i++) paint.setXYZ(i, paint.getX(i) ** 2, paint.getY(i) ** 2, paint.getZ(i) ** 2);
        o.renderOrder = BELOW[o.name] ?? 0;
        o.material = o.name === 'opening' ? marking() : new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        if (o.name !== 'opening') o.material.onBeforeCompile = byLayer;
        // What the wind moves is not where its file has it. All else need not be drawn out of view.
        o.frustumCulled = o.name !== 'net';
        const sheer = SHEER[o.name];
        if (sheer) Object.assign(o.material, { transparent: true, opacity: sheer, depthWrite: false });
      });
      const opening = scene.getObjectByName('opening');
      if (opening instanceof THREE.Mesh) {
        const mesh = new THREE.Mesh(opening.geometry, forgetting());
        mesh.renderOrder = BELOW.opening + 1;
        opening.add(mesh);
      }
      const large: THREE.Mesh[] = [];
      scene.traverse((o) => o instanceof THREE.Mesh && !/^(net|cabin|line-)/.test(o.name) && !(o.name in BELOW) && !o.children.length && large.push(o));
      for (const mesh of large) {
        const blocks = inBlocks(mesh);
        if (blocks.length > 1) mesh.parent!.add(...blocks).remove(mesh);
      }
      // glTF is Y-up.
      scene.rotation.x = Math.PI / 2;
      l.lines = { near: scene.getObjectByName('line-near'), far: scene.getObjectByName('line-far') };
      const net = scene.getObjectByName('net');
      if (net) {
        l.net = new THREE.Group().add(net);
        l.net.matrixAutoUpdate = false;
        scene.add(l.net);
      }
      l.body.add(scene);
      if (l.faint) this.fade(l);
      const cabin = scene.getObjectByName('cabin');
      if (cabin instanceof THREE.Mesh) {
        cabin.removeFromParent();
        l.body.add((this.gondolas = new Gondolas(cabin)).mesh);
      }
      if (l.name === PONTE) l.body.add((this.tourists = new Tourists()).group);
      l.there = true;
      risen.ready = this.all.every((b) => b.there || !BRIDGES.includes(b.name));
      if (l.name === 'casa-da-musica') l.body.add((this.skaters = new Skaters()).group);
      const crowd = SCENES[l.name];
      if (crowd) {
        const people = new Strollers(crowd());
        this.strollers.set(l.name, people);
        l.body.add(people.group);
      }
      this.loaded(l.name);
    } catch (e) {
      console.warn('No landmark', l.name, e);
    }
  }

  /** `reach` is how many metres from `centre` things can still be seen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number, zoom: number, reach: number): void {
    this.lively = false;
    // They rise from the ground together with the buildings.
    const grown = grownAt(zoom);
    risen.bridge = risen.ready ? grown : 0;
    if (grown <= 0) return;
    this.widen(zoom);
    let any = false;
    for (const l of this.all) {
      const c = MercatorCoordinate.fromLngLat(l.at as LonLat);
      l.body.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, ground(l.at as LonLat));
      l.body.visible = Math.hypot(l.body.position.x, l.body.position.y) <= reach + (l.wide ?? 100);
      if (!l.body.visible) continue;
      if ((l.hilly || BRIDGES.includes(l.name)) && !risen.ready) {
        for (const b of this.all) if (!b.asked && BRIDGES.includes(b.name)) void this.load(b);
        l.body.visible = false;
        continue;
      }
      any = true;
      if (!l.asked) void this.load(l);
      l.body.scale.set(l.larger, l.larger, l.larger * grown);
      const view = this.view.from(camera, l.body, pixelsPerMetre(zoom));
      if (l.name === PONTE) this.tourists?.wave(zoom, performance.now() / 1000);
      if (l.name === 'casa-da-musica') this.skaters?.skate(zoom, performance.now() / 1000, view);
      if (l.name === 'gaia' && !this.calm) this.gondolas?.move(performance.now() / 1000);
      this.strollers.get(l.name)?.walk(zoom, performance.now() / 1000, view);
      if (l.net && !this.calm) this.sway(l.net, performance.now() / 1000);
      this.lively ||= !!this.strollers.get(l.name)?.lively || (!this.calm && (
        (l.name === PONTE && !!this.tourists?.group.visible && view.sees(0, 0, 60, 210)) || (l.name === 'casa-da-musica' && !!this.skaters?.group.visible)
        || (l.name === 'gaia' && !!this.gondolas && zoom >= GONDOLAS_FROM && view.sees(0, 0, 30, l.wide!)) || (!!l.net && view.sees(0, 0, 15, 30))));
      if (l.lines.near) l.lines.near.visible = this.lined.has(l.name) && zoom >= LINE_NEAR;
      if (l.lines.far) l.lines.far.visible = this.lined.has(l.name) && zoom < LINE_NEAR;
    }
    const c = MercatorCoordinate.fromLngLat(BORES_FROM);
    this.bores.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, 0);
    this.bores.scale.z = Math.max(0.001, risen.hill);
    this.bores.visible = risen.ready && this.bores.children.length > 0;
    any ||= this.bores.visible;
    if (!any) return;
    this.veil(centre, unit);
    const faint = this.all.filter((l) => l.body.visible && l.faint);
    const solid = this.all.filter((l) => l.body.visible && !l.faint);
    for (const l of faint) l.body.visible = false;
    camera.layers.enable(PEOPLE);
    renderer.render(this.scene, camera);
    if (faint.length) {
      // What is solid shows through, and of these themselves just the nearest walls.
      const bores = this.bores.visible;
      this.bores.visible = false;
      for (const l of faint) l.body.visible = true;
      for (const l of solid) l.body.visible = false;
      this.scene.overrideMaterial = this.depth;
      camera.layers.disable(PEOPLE);
      renderer.render(this.scene, camera);
      this.scene.overrideMaterial = null;
      camera.layers.enable(PEOPLE);
      renderer.render(this.scene, camera);
      for (const l of solid) l.body.visible = true;
      this.bores.visible = bores;
    }
  }
}
