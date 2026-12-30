import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';
import { BUILDINGS_FROM, BUILDINGS_RISE } from './map.ts';

/** The middle of its base in OpenStreetMap (way 484585764). */
const AT: LonLat = [-8.6291391, 41.1579193];
/** Its front, with Victory, looks this many degrees south of east, down the axis of its base. */
const TURNED = 12.5;
/** Times life size, so that it stands out among the buildings. */
const LARGER = 1.3;

/** The Monument to the Heroes of the Peninsular War, in the middle of the Rotunda da Boavista. */
export class Monument {
  private scene = new THREE.Scene();
  private body = new THREE.Group();
  private asked = false;

  constructor(
    lights: THREE.Light[],
    private loaded: () => void,
  ) {
    this.body.rotation.z = (-TURNED * Math.PI) / 180;
    this.scene.add(...lights, this.body);
  }

  /** Fetched only once somebody comes near. */
  private async load(): Promise<void> {
    this.asked = true;
    try {
      const { scene } = await new GLTFLoader().loadAsync('/models/monument.glb');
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
      this.body.add(scene);
      this.loaded();
    } catch (e) {
      console.warn('No monument', e);
    }
  }

  /** `reach` is how many metres from `centre` things can still be seen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number, zoom: number, reach: number): void {
    // It rises from the ground together with the buildings.
    const grown = Math.min(1, (zoom - BUILDINGS_FROM) / BUILDINGS_RISE);
    if (grown <= 0) return;
    const c = MercatorCoordinate.fromLngLat(AT);
    this.body.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, 0);
    if (Math.hypot(this.body.position.x, this.body.position.y) > reach + 50) return;
    if (!this.asked) void this.load();
    this.body.scale.set(LARGER, LARGER, LARGER * grown);
    renderer.render(this.scene, camera);
  }
}
