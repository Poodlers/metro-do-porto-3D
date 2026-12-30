import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';
import { BUILDINGS_FROM, BUILDINGS_RISE } from './map.ts';
import { risen } from './ground.ts';
import { LANDMARKS, PONTE, type Landmark } from './sights.ts';

/** From this zoom up a line's colour lies on each of its two tracks. */
const LINE_NEAR = 16.6;

interface Standing extends Landmark {
  body: THREE.Group;
  asked: boolean;
  here: boolean;
  /** The colour of a line that crosses it: up close, and from afar. */
  lines: { near?: THREE.Object3D; far?: THREE.Object3D };
}

/** Models of landmarks, which stand among the buildings of the map. */
export class Landmarks {
  /** Is line D among the lines shown? Then the bridge has its colour. */
  lined = true;
  private scene = new THREE.Scene();
  private all: Standing[];

  /** `loaded` hears which one has come, to take the plain block in its place off the map. */
  constructor(
    lights: THREE.Light[],
    private loaded: (name: string) => void,
  ) {
    this.all = LANDMARKS.map((l) => ({ ...l, body: new THREE.Group(), asked: false, here: false, lines: {} }));
    for (const { body, turned } of this.all) body.rotation.z = (turned * Math.PI) / 180;
    this.scene.add(...lights, ...this.all.map((l) => l.body));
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
      });
      // glTF is Y-up.
      scene.rotation.x = Math.PI / 2;
      l.lines = { near: scene.getObjectByName('line-near'), far: scene.getObjectByName('line-far') };
      l.body.add(scene);
      l.here = true;
      this.loaded(l.name);
    } catch (e) {
      console.warn('No landmark', l.name, e);
    }
  }

  /** `reach` is how many metres from `centre` things can still be seen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number, zoom: number, reach: number): void {
    // They rise from the ground together with the buildings.
    const grown = Math.min(1, (zoom - BUILDINGS_FROM) / BUILDINGS_RISE);
    risen.bridge = grown > 0 && this.all.some((l) => l.name === PONTE && l.here) ? grown : 0;
    if (grown <= 0) return;
    let any = false;
    for (const l of this.all) {
      const c = MercatorCoordinate.fromLngLat(l.at as LonLat);
      l.body.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, 0);
      l.body.visible = Math.hypot(l.body.position.x, l.body.position.y) <= reach + (l.wide ?? 100);
      if (!l.body.visible) continue;
      any = true;
      if (!l.asked) void this.load(l);
      if (l.lines.near) l.lines.near.visible = this.lined && zoom >= LINE_NEAR;
      if (l.lines.far) l.lines.far.visible = this.lined && zoom < LINE_NEAR;
      l.body.scale.set(l.larger, l.larger, l.larger * grown);
    }
    if (any) renderer.render(this.scene, camera);
  }
}
