import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';
import { BUILDINGS_FROM, BUILDINGS_RISE } from './map.ts';
import { LANDMARKS, type Landmark } from './sights.ts';

interface Standing extends Landmark {
  body: THREE.Group;
  asked: boolean;
}

/** Models of landmarks, which stand among the buildings of the map. */
export class Landmarks {
  private scene = new THREE.Scene();
  private all: Standing[];

  /** `loaded` hears which one has come, to take the plain block in its place off the map. */
  constructor(
    lights: THREE.Light[],
    private loaded: (name: string) => void,
  ) {
    this.all = LANDMARKS.map((l) => ({ ...l, body: new THREE.Group(), asked: false }));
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
        o.material = new THREE.MeshLambertMaterial({ vertexColors: true });
        o.frustumCulled = false;
      });
      // glTF is Y-up.
      scene.rotation.x = Math.PI / 2;
      l.body.add(scene);
      this.loaded(l.name);
    } catch (e) {
      console.warn('No landmark', l.name, e);
    }
  }

  /** `reach` is how many metres from `centre` things can still be seen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number, zoom: number, reach: number): void {
    // They rise from the ground together with the buildings.
    const grown = Math.min(1, (zoom - BUILDINGS_FROM) / BUILDINGS_RISE);
    if (grown <= 0) return;
    let any = false;
    for (const l of this.all) {
      const c = MercatorCoordinate.fromLngLat(l.at as LonLat);
      l.body.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, 0);
      l.body.visible = Math.hypot(l.body.position.x, l.body.position.y) <= reach + 100;
      if (!l.body.visible) continue;
      any = true;
      if (!l.asked) void this.load(l);
      l.body.scale.set(l.larger, l.larger, l.larger * grown);
    }
    if (any) renderer.render(this.scene, camera);
  }
}
