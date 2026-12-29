import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibre } from 'maplibre-gl';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inStreet, isBus, type LonLat, type Model, type Stop } from '../shared/types.ts';
import { COLORS } from '../shared/names.ts';
import { CONSISTS, lengthOf, SIGNS } from './consist.ts';
import type { LookName } from './dots.ts';
import { sight } from './fog.ts';
import { standOn, type Fleet, type Vehicle } from './fleet.ts';
import { signPanel, SignSheet, signText } from './signs.ts';

const CAPACITY: Record<Model, number> = {
  bus: 700, citybus: 60, articulated: 60, doubledecker: 60, ecity: 60, zhongtong: 60, mini: 60,
  unirbus: 800, eurotram: 700, metrobus: 60, tram: 40, cp3400: 260, alfa: 80, intercidades: 60,
};
/** Vehicles are drawn from this zoom up; below it the overlay shows dots. */
export const MODELS_FROM = 13.6;
/** Destination signs are legible, and drawn, from this zoom up. */
const SIGNS_FROM = 15.8;
const SIGN_CAPACITY = 300;

/** Copies of one sign; those in tunnels are drawn faded, like the Vehicle. */
interface Panel {
  look: LookName;
  solid: THREE.InstancedMesh;
  ghost: THREE.InstancedMesh;
}

interface Batch {
  solid: THREE.InstancedMesh[];
  ghost: THREE.InstancedMesh[];
  solids: number;
  ghosts: number;
}

/** How many times larger than life vehicles are drawn, so that they stay visible when zoomed out. */
export function enlarge(zoom: number, { network, model }: Pick<Vehicle, 'network' | 'model'>): number {
  // Buses and trams stay close to life size, or they would not fit between the buildings.
  const k = Math.min(inStreet(network) ? 2 : 4.5, Math.max(1, 2 ** ((16.7 - zoom) * 0.85)));
  return lengthOf(model) > 60 ? k ** 0.6 : k;
}

/** Draws every Vehicle with Three.js inside the MapLibre scene, so buildings hide them correctly. */
export class VehicleLayer implements CustomLayerInterface {
  readonly id = 'vehicles';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  vehicles: Vehicle[] = [];
  /** The Vehicle shown however far away it is. */
  selected: string | null = null;
  fleet: Fleet | null = null;
  stops: Stop[] = [];
  /** Where, how far around and for which stops the poles were last placed. */
  private planted: { stops: Stop[]; at: MercatorCoordinate; within: number } | null = null;

  private map!: MapLibre;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private batches = new Map<string, Batch>();
  private panels = new Map<string, Panel[]>();
  private sheet!: SignSheet;
  private poles!: Record<'stcp' | 'unir' | 'tram', THREE.InstancedMesh>;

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
        const panels = signs.map((s) => ({ look: s.look, solid: signPanel(s, this.sheet, SIGN_CAPACITY, false), ghost: signPanel(s, this.sheet, SIGN_CAPACITY, true) }));
        for (const p of panels) this.scene.add(p.solid, p.ghost);
        this.panels.set(`${model}/${node}`, panels);
      }
    this.poles = { stcp: pole(COLORS.stcp), unir: pole(COLORS.unir), tram: tramPole() };
    this.scene.add(...Object.values(this.poles));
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
      const batch: Batch = { solid: [], ghost: [], solids: 0, ghosts: 0 };
      // Parts are joined into one, painted corner by corner, so that a section takes one draw instead of one per colour. Lights glow, so they stay apart.
      const joined = new Map<string, { glow: THREE.Color; parts: THREE.BufferGeometry[] }>();
      for (const mesh of meshes) {
        const source = mesh.material as THREE.MeshStandardMaterial;
        const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
        for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
        mesh.updateWorldMatrix(true, false);
        geometry.applyMatrix4(mesh.matrixWorld);
        // glTF is Y-up; the map scene is east, north, up.
        if (nodes.has(section.node)) geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
        const { color } = source;
        const glow = source.name.startsWith('light') ? source.color : new THREE.Color(0);
        const n = geometry.attributes.position.count;
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => color.toArray()).flat(), 3));
        const group = joined.get(glow.getHexString());
        if (group) group.parts.push(geometry);
        else joined.set(glow.getHexString(), { glow, parts: [geometry] });
      }
      for (const { glow, parts } of joined.values()) {
        const geometry = mergeGeometries(parts);
        const solid = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: glow });
        const ghost = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: glow, transparent: true, opacity: 0.42, depthTest: false });
        for (const [list, material, order] of [[batch.solid, solid, 0], [batch.ghost, ghost, 1]] as const) {
          const m = new THREE.InstancedMesh(geometry, material, CAPACITY[model]);
          m.frustumCulled = false;
          m.renderOrder = order;
          m.count = 0;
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
          send(m.instanceMatrix, m.count);
        }
    }
    for (const m of panels) {
      m.visible = m.count > 0;
      send(m.instanceMatrix, m.count);
      send(m.geometry.attributes.place as THREE.InstancedBufferAttribute, m.count);
    }
    this.placePoles(zoom, centre, unit, reach);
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
    const away = Math.hypot(cx, cy);
    if (away > reach + 200 || (away > sight(zoom) && v.key !== this.selected)) return;
    // Buses share a road line in both directions: keep to the right.
    const aside = isBus(v.network) ? 1.7 * k : 0;
    const text = zoom >= SIGNS_FROM && SIGNS[v.model] ? signText(v) : null;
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
      for (const mesh of list) mesh.setMatrixAt(index, matrix);
      if (!text) continue;
      for (const panel of this.panels.get(`${v.model}/${s.node}`) ?? []) {
        const sign = under ? panel.ghost : panel.solid;
        const place = sign.count < SIGN_CAPACITY && this.sheet.place(panel.look, ...text);
        if (!place) continue;
        sign.setMatrixAt(sign.count, matrix);
        (sign.geometry.attributes.place as THREE.InstancedBufferAttribute).setXY(sign.count++, ...place);
      }
    }
  }

  /** Poles stand still, so they are only placed again once the view has moved well away from where they were. */
  private placePoles(zoom: number, centre: MercatorCoordinate, unit: number, reach: number): void {
    const poles = Object.values(this.poles);
    if (zoom < 15.6) {
      for (const mesh of poles) mesh.visible = false;
      return;
    }
    const view = Math.min(reach, 1800);
    const old = this.planted;
    const moved = old ? Math.hypot(old.at.x - centre.x, old.at.y - centre.y) / unit : Infinity;
    if (!old || old.stops !== this.stops || moved + view > old.within || old.within > view * 3 + 600) {
      const within = view * 1.5 + 200;
      for (const mesh of poles) mesh.count = 0;
      for (const { at, network } of this.stops) {
        const c = MercatorCoordinate.fromLngLat(at);
        const [x, y] = [(c.x - centre.x) / unit, (centre.y - c.y) / unit];
        const mesh = this.poles[network as 'stcp' | 'unir' | 'tram'];
        if (Math.hypot(x, y) > within || mesh.count >= mesh.instanceMatrix.count) continue;
        matrix.makeScale(1.2, 1.2, 1.2).setPosition(x, y, 0);
        mesh.setMatrixAt(mesh.count++, matrix);
      }
      for (const mesh of poles) send(mesh.instanceMatrix, mesh.count);
      this.planted = { stops: this.stops, at: centre, within };
    }
    const { at } = this.planted!;
    for (const mesh of poles) {
      mesh.visible = mesh.count > 0;
      mesh.position.set((at.x - centre.x) / unit, (centre.y - at.y) / unit, 0);
    }
  }
}

/** Sends only the copies in use to the graphics card, not all there is room for. */
function send(a: THREE.InstancedBufferAttribute, count: number): void {
  if (!count) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}

const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3();

/** Stand-in for a section whose model has not loaded. */
function box(length: number): THREE.Mesh {
  const g = new THREE.BoxGeometry(length, 2.5, 3).translate(0, 0, 1.7);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'line' }));
}

/** A bus stop: a post with a flag. */
const pole = (flagColor: string) =>
  standing([[new THREE.BoxGeometry(0.09, 0.09, 2.7).translate(0, 0, 1.35), 0x6d7278], [new THREE.BoxGeometry(0.1, 0.62, 0.8).translate(0, 0.3, 2.5), flagColor]]);

/** A tram stop: a dark iron post on a foot, with a round sign in cream and ochre. */
const tramPole = () => {
  const disc = (radius: number, thick: number) => new THREE.CylinderGeometry(radius, radius, thick, 20).rotateZ(Math.PI / 2).translate(0, 0, 2.75);
  return standing([
    [new THREE.CylinderGeometry(0.05, 0.05, 2.7, 8).rotateX(Math.PI / 2).translate(0, 0, 1.35), 0x23332c],
    [new THREE.CylinderGeometry(0.09, 0.14, 0.35, 8).rotateX(Math.PI / 2).translate(0, 0, 0.17), 0x23332c],
    [disc(0.4, 0.08), COLORS.tram],
    [disc(0.28, 0.11), 0xf0e2b8],
  ]);
};

/** Something that stands at many stops, put together from coloured parts. */
function standing(parts: [THREE.BufferGeometry, THREE.ColorRepresentation][]): THREE.InstancedMesh {
  const g = mergeGeometries(parts.map(([part, shade]) => {
    const p = part.toNonIndexed();
    p.deleteAttribute('uv');
    const color = new THREE.Color(shade).toArray();
    p.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.attributes.position.count }, () => color).flat(), 3));
    return p;
  }));
  const mesh = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), 1500);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}
