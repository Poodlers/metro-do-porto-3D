import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibre } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat, Model } from '../shared/types.ts';
import { CONSISTS, lengthOf, SIGNS } from './consist.ts';
import { standOn, type Fleet, type Vehicle } from './fleet.ts';
import { signPanel, SignSheet, signText } from './signs.ts';

const CAPACITY: Record<Model, number> = {
  bus: 700, citybus: 60, articulated: 60, doubledecker: 60, ecity: 60, zhongtong: 60, mini: 60,
  eurotram: 700, metrobus: 60, cp3400: 260, alfa: 80, intercidades: 60,
};
/** Vehicles are drawn from this zoom up; below it the overlay shows dots. */
export const MODELS_FROM = 13.6;
/** Destination signs are legible, and drawn, from this zoom up. */
const SIGNS_FROM = 15.8;
const SIGN_CAPACITY = 300;

/** Copies of one sign; those in tunnels are drawn faded, like the Vehicle. */
interface Panel {
  solid: THREE.InstancedMesh;
  ghost: THREE.InstancedMesh;
}

interface Batch {
  solid: THREE.InstancedMesh[];
  ghost: THREE.InstancedMesh[];
  /** Meshes that take the line's colour. */
  tinted: Set<THREE.InstancedMesh>;
  solids: number;
  ghosts: number;
}

/** How many times larger than life vehicles are drawn, so that they stay visible when zoomed out. */
export function enlarge(zoom: number, { network, model }: Pick<Vehicle, 'network' | 'model'>): number {
  // Buses stay close to life size, or they would not fit between the buildings.
  const k = Math.min(network === 'stcp' ? 2 : 4.5, Math.max(1, 2 ** ((16.7 - zoom) * 0.85)));
  return lengthOf(model) > 60 ? k ** 0.6 : k;
}

/** Draws every Vehicle with Three.js inside the MapLibre scene, so buildings hide them correctly. */
export class VehicleLayer implements CustomLayerInterface {
  readonly id = 'vehicles';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  vehicles: Vehicle[] = [];
  fleet: Fleet | null = null;
  stops: LonLat[] = [];

  private map!: MapLibre;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private batches = new Map<string, Batch>();
  private panels = new Map<string, Panel[]>();
  private sheet!: SignSheet;
  private poles!: THREE.InstancedMesh;

  onAdd(map: MapLibre, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.3);
    sun.position.set(-0.5, -0.8, 1.1);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.7);
    fill.position.set(0.8, 0.6, 0.4);
    const sky = new THREE.HemisphereLight(0xffffff, 0xb9b4aa, 1.6);
    sky.position.set(0, 0, 1);
    this.scene.add(sun, fill, sky);
    this.sheet = new SignSheet();
    for (const [model, nodes] of Object.entries(SIGNS))
      for (const [node, signs] of Object.entries(nodes)) {
        const panels = signs.map((s) => ({ solid: signPanel(s, this.sheet, SIGN_CAPACITY, false), ghost: signPanel(s, this.sheet, SIGN_CAPACITY, true) }));
        for (const p of panels) this.scene.add(p.solid, p.ghost);
        this.panels.set(`${model}/${node}`, panels);
      }
    this.poles = pole();
    this.scene.add(this.poles);
    for (const model of Object.keys(CONSISTS) as Model[]) void this.loadModel(model);
  }

  private async loadModel(model: Model): Promise<void> {
    const nodes = new Map<string, THREE.Mesh[]>();
    try {
      const { scene } = await new GLTFLoader().loadAsync(`/models/${model}.glb`);
      for (const child of scene.children) {
        const meshes: THREE.Mesh[] = [];
        child.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
        nodes.set(child.name, meshes);
      }
    } catch (e) {
      console.warn(`No ${model} model, drawing boxes instead`, e);
    }
    for (const section of CONSISTS[model]) {
      const key = `${model}/${section.node}`;
      if (this.batches.has(key)) continue;
      const meshes = nodes.get(section.node) ?? [box(section.length)];
      const batch: Batch = { solid: [], ghost: [], tinted: new Set(), solids: 0, ghosts: 0 };
      for (const mesh of meshes) {
        const source = mesh.material as THREE.MeshStandardMaterial;
        const geometry = mesh.geometry.clone();
        mesh.updateWorldMatrix(true, false);
        geometry.applyMatrix4(mesh.matrixWorld);
        // glTF is Y-up; the map scene is east, north, up.
        if (nodes.has(section.node)) geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        const tint = source.name === 'line';
        const color = tint ? new THREE.Color(0xffffff) : source.color;
        const glow = source.name.startsWith('light') ? source.color : new THREE.Color(0);
        const solid = new THREE.MeshLambertMaterial({ color, emissive: glow });
        const ghost = new THREE.MeshLambertMaterial({ color, emissive: glow, transparent: true, opacity: 0.42, depthTest: false });
        for (const [list, material, order] of [[batch.solid, solid, 0], [batch.ghost, ghost, 1]] as const) {
          const m = new THREE.InstancedMesh(geometry, material, CAPACITY[model]);
          m.frustumCulled = false;
          m.renderOrder = order;
          m.count = 0;
          if (tint) {
            m.setColorAt(0, new THREE.Color());
            batch.tinted.add(m);
          }
          list.push(m);
          this.scene.add(m);
        }
      }
      this.batches.set(key, batch);
    }
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    if (!this.fleet) return;
    // Work in metres around the middle of the view, which keeps the numbers small enough to be exact.
    const centre = MercatorCoordinate.fromLngLat(this.map.getCenter());
    const unit = centre.meterInMercatorCoordinateUnits();
    const local = (p: LonLat): [number, number] => {
      const c = MercatorCoordinate.fromLngLat(p);
      return [(c.x - centre.x) / unit, (centre.y - c.y) / unit];
    };
    this.camera.projectionMatrix = new THREE.Matrix4()
      .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
      .multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, 0))
      .multiply(new THREE.Matrix4().makeScale(unit, -unit, unit));
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();

    const zoom = this.map.getZoom();
    const reach = this.reach();
    for (const b of this.batches.values()) b.solids = b.ghosts = 0;
    const panels = [...this.panels.values()].flat().flatMap((p) => [p.solid, p.ghost]);
    for (const m of panels) m.count = 0;
    this.sheet.nextFrame();
    if (zoom >= MODELS_FROM) for (const v of this.vehicles) this.place(v, zoom, local, reach);
    for (const b of this.batches.values()) {
      for (const [list, count] of [[b.solid, b.solids], [b.ghost, b.ghosts]] as const)
        for (const m of list) {
          m.count = Math.min(count, m.instanceMatrix.count);
          m.visible = count > 0;
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
        }
    }
    for (const m of panels) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.visible;
      m.geometry.attributes.place.needsUpdate = m.visible;
    }
    this.placePoles(zoom, local, reach);
    this.renderer.resetState();
    this.renderer.render(this.scene, this.camera);
  }

  /** Metres from the middle of the view beyond which nothing can be seen. */
  private reach(): number {
    const b = this.map.getBounds();
    return Math.max(300, b.getNorthEast().distanceTo(b.getSouthWest()) * 0.6);
  }

  private place(v: Vehicle, zoom: number, local: (p: LonLat) => [number, number], reach: number): void {
    const k = enlarge(zoom, v);
    const [cx, cy] = local(v.at);
    if (Math.hypot(cx, cy) > reach + 200) return;
    // Buses share a road line in both directions: keep to the right.
    const aside = v.network === 'stcp' ? 1.7 * k : 0;
    color.set(v.pattern.color);
    const text = zoom >= SIGNS_FROM && SIGNS[v.model] ? this.sheet.place(...signText(v)) : null;
    for (const s of CONSISTS[v.model]) {
      const batch = this.batches.get(`${v.model}/${s.node}`);
      if (!batch) continue;
      const m = v.motion.m + s.offset * k;
      const [fx, fy] = local(standOn(v.path, m + s.length * 0.36 * k));
      const [bx, by] = local(standOn(v.path, m - s.length * 0.36 * k));
      const angle = Math.atan2(fy - by, fx - bx);
      const under = this.fleet!.underground(v.pattern, m);
      const list = under ? batch.ghost : batch.solid;
      const index = under ? batch.ghosts++ : batch.solids++;
      if (index >= list[0].instanceMatrix.count) continue;
      matrix.makeRotationZ(s.flipped ? angle + Math.PI : angle);
      matrix.scale(scale.set(k, k, k));
      matrix.setPosition((fx + bx) / 2 + Math.sin(angle) * aside, (fy + by) / 2 - Math.cos(angle) * aside, 0.12);
      for (const mesh of list) {
        mesh.setMatrixAt(index, matrix);
        if (batch.tinted.has(mesh)) mesh.setColorAt(index, color);
      }
      if (!text) continue;
      for (const panel of this.panels.get(`${v.model}/${s.node}`) ?? []) {
        const sign = under ? panel.ghost : panel.solid;
        if (sign.count >= SIGN_CAPACITY) continue;
        sign.setMatrixAt(sign.count, matrix);
        (sign.geometry.attributes.place as THREE.InstancedBufferAttribute).setXY(sign.count++, ...text);
      }
    }
  }

  private placePoles(zoom: number, local: (p: LonLat) => [number, number], reach: number): void {
    let n = 0;
    if (zoom >= 15.6)
      for (const p of this.stops) {
        const [x, y] = local(p);
        if (Math.hypot(x, y) > Math.min(reach, 1800) || n >= this.poles.instanceMatrix.count) continue;
        matrix.makeScale(1.2, 1.2, 1.2).setPosition(x, y, 0);
        this.poles.setMatrixAt(n++, matrix);
      }
    this.poles.count = n;
    this.poles.visible = n > 0;
    this.poles.instanceMatrix.needsUpdate = true;
  }
}

const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3();
const color = new THREE.Color();

/** Stand-in for a section whose model has not loaded. */
function box(length: number): THREE.Mesh {
  const g = new THREE.BoxGeometry(length, 2.5, 3).translate(0, 0, 1.7);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'line' }));
}

/** An STCP stop: a post with a blue flag. */
function pole(): THREE.InstancedMesh {
  const post = new THREE.BoxGeometry(0.09, 0.09, 2.7).translate(0, 0, 1.35).toNonIndexed();
  const flag = new THREE.BoxGeometry(0.1, 0.62, 0.8).translate(0, 0.3, 2.5).toNonIndexed();
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal'])
    g.setAttribute(name, new THREE.Float32BufferAttribute([...post.attributes[name].array, ...flag.attributes[name].array], 3));
  const shade = (n: number, hex: number) => Array.from({ length: n }, () => new THREE.Color(hex).toArray()).flat();
  g.setAttribute('color', new THREE.Float32BufferAttribute([...shade(post.attributes.position.count, 0x6d7278), ...shade(flag.attributes.position.count, 0x187ec2)], 3));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), 1500);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
