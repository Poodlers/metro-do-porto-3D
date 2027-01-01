import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';
import { ground, onLowerDeck, risen } from './ground.ts';
import { grownAt, pixelsPerMetre } from './map.ts';
import { Skaters } from './skaters.ts';
import { Tourists } from './tourists.ts';
import { LANDMARKS, PONTE, type Landmark } from './sights.ts';

/** From this zoom up a line's colour lies on each of its two tracks. */
const LINE_NEAR = 16.6;

/** A route shown on the map, which the lower deck of the bridge would hide. */
export interface Shown {
  pts: LonLat[];
  color: string;
  /** How much wider it is drawn than the route of a bus on the live map. */
  wide?: number;
}

/** Just over the road of the lower deck, and under the wheels. */
const PAINT = 0.1;

interface Ribbon {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  pts: [number, number][];
  wide: number;
}

interface Standing extends Landmark {
  body: THREE.Group;
  asked: boolean;
  /** The colour of a line that crosses it: up close, and from afar. */
  lines: { near?: THREE.Object3D; far?: THREE.Object3D };
  /** What the wind moves. */
  net?: THREE.Object3D;
}

/** Parts to look through, and how much of them one sees: the roof of a station, and a net over a roundabout. */
const SHEER: Record<string, number> = { glass: 0.38, net: 0.62 };
/** Metres above the ground at which the net hangs from its ring, and how far its foot swings for each metre below that. */
const [RING, SWING] = [26, 0.06];

/** Models of landmarks, which stand among the buildings of the map. */
export class Landmarks {
  /** Is line D among the lines shown? Then the bridge has its colour. */
  lined = true;
  private scene = new THREE.Scene();
  private all: Standing[];
  private ribbons: Ribbon[] = [];
  private tourists: Tourists | null = null;
  private skaters: Skaters | null = null;
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** The zoom they are as wide as they should be for. */
  private widened = NaN;

  /** `loaded` hears which one has come, to take the plain block in its place off the map. */
  constructor(
    lights: THREE.Light[],
    private loaded: (name: string) => void,
  ) {
    this.all = LANDMARKS.map((l) => ({ ...l, body: new THREE.Group(), asked: false, lines: {} }));
    for (const { body, turned } of this.all) body.rotation.z = (turned * Math.PI) / 180;
    this.scene.add(...lights, ...this.all.map((l) => l.body));
  }

  /** Paints routes on the lower deck of the bridge, in place of those before. */
  paint(routes: Shown[]): void {
    const { body } = this.all.find((l) => l.name === PONTE)!;
    for (const { mesh } of this.ribbons) {
      body.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.ribbons = routes.flatMap(({ pts, color, wide = 1 }) => {
      const on = onLowerDeck(pts);
      if (!on.length) return [];
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(on.length * 6), 3));
      geometry.setIndex(on.slice(1).flatMap((_, i) => [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 2, 2 * i + 1, 2 * i + 3]));
      // From afar the road is as good as in the same place.
      const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
      mesh.frustumCulled = false;
      body.add(mesh);
      return [{ mesh, pts: on, wide }];
    });
    this.widened = NaN;
  }

  /** Makes them as wide as the line on the ground that they carry on. */
  private widen(zoom: number): void {
    if (zoom === this.widened) return;
    this.widened = zoom;
    const pixels = 3.5 + 3.5 * Math.min(1, Math.max(0, (zoom - 11) / 6));
    for (const { mesh, pts, wide } of this.ribbons) {
      const half = Math.min(5, (pixels * wide) / pixelsPerMetre(zoom)) / 2;
      const position = mesh.geometry.getAttribute('position');
      pts.forEach(([x, y], i) => {
        const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(pts.length - 1, i + 1)]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const [u, v] = [(-(b[1] - a[1]) / long) * half, ((b[0] - a[0]) / long) * half];
        position.setXYZ(2 * i, x + u, y + v, PAINT);
        position.setXYZ(2 * i + 1, x - u, y - v, PAINT);
      });
      position.needsUpdate = true;
    }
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
        o.material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        o.frustumCulled = false;
        const sheer = SHEER[o.name];
        if (sheer) Object.assign(o.material, { transparent: true, opacity: sheer, depthWrite: false });
      });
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
      if (l.name === PONTE) l.body.add((this.tourists = new Tourists()).group);
      if (l.name === PONTE) risen.ready = true;
      if (l.name === 'casa-da-musica') l.body.add((this.skaters = new Skaters()).group);
      this.loaded(l.name);
    } catch (e) {
      console.warn('No landmark', l.name, e);
    }
  }

  /** `reach` is how many metres from `centre` things can still be seen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number, zoom: number, reach: number): void {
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
      if (l.hilly && !risen.ready) {
        const bridge = this.all.find((b) => b.name === PONTE)!;
        if (!bridge.asked) void this.load(bridge);
        l.body.visible = false;
        continue;
      }
      any = true;
      if (!l.asked) void this.load(l);
      if (l.name === PONTE) this.tourists?.wave(zoom, performance.now() / 1000);
      if (l.name === 'casa-da-musica') this.skaters?.skate(zoom, performance.now() / 1000);
      if (l.net && !this.calm) this.sway(l.net, performance.now() / 1000);
      if (l.lines.near) l.lines.near.visible = this.lined && zoom >= LINE_NEAR;
      if (l.lines.far) l.lines.far.visible = this.lined && zoom < LINE_NEAR;
      l.body.scale.set(l.larger, l.larger, l.larger * grown);
    }
    if (any) renderer.render(this.scene, camera);
  }
}
