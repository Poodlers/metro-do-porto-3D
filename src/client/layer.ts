import { MercatorCoordinate, type CustomLayerInterface, type CustomRenderMethodInput, type Map as MapLibre } from 'maplibre-gl';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { inStreet, isBus, type LonLat, type Model, type Network } from '../shared/types.ts';
import { CONSISTS, DOORS, lengthOf, SIGNS } from './consist.ts';
import { Cabin, cutPlanes, type RoomState } from './cabin.ts';
import type { LookName } from './dots.ts';
import { deckAt, ground, risen, standing } from './ground.ts';
import { BUILDINGS_FROM, hideBlocks, liftLine, pixelsPerMetre } from './map.ts';
import { BRIDGES } from './sights.ts';
import { Landmarks } from './landmarks.ts';
import { sight } from './fog.ts';
import { standOn, type Fleet, type Vehicle } from './fleet.ts';
import type { Stand } from '../shared/stands.ts';
import { facing, standMeshes, type StandMeshes } from './stands.ts';
import type { Traveller } from './traveller.ts';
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

/** The model that shows through the buildings, as the metro's lines run over them. */
const THROUGH: Model = 'eurotram';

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

/** The Vehicle of a Playback, whose doors move. */
export interface Star {
  vehicle: Vehicle;
  /** The side the doors open on, as seen by its driver. */
  side: 'l' | 'r';
  /** From 0, closed, to 1. */
  open: number;
  /** Metres it keeps to the right of its path. */
  aside: number;
  /** From 0 to 1: less in a tunnel, seen from above. */
  solid: number;
  /** The inside of it, while that can be seen. */
  room: RoomState | null;
}

/** Metres buses keep to the right of the middle of the road. */
export const ASIDE = 1.7;
/** Marks a section without its door leaves. */
const BARE = '-bare';
const leafOf = (o: THREE.Object3D | null): string => (o ? (/-[lr][fb]$/.exec(o.name)?.[0] ?? leafOf(o.parent)) : '');

/** How many times larger than life vehicles are drawn, so that they stay visible when zoomed out. */
export function enlarge(zoom: number, { network, model }: Pick<Vehicle, 'network' | 'model'>): number {
  // Buses and trams stay close to life size, or they would not fit between the buildings.
  const k = Math.min(inStreet(network) ? 2 : 4.5, Math.max(1, 2 ** ((16.7 - zoom) * 0.85)));
  return lengthOf(model) > 60 ? k ** 0.6 : k;
}

/** Draws every Vehicle with Three.js inside the MapLibre scene, so buildings hide them correctly. Only the metro shows through them. */
export class VehicleLayer implements CustomLayerInterface {
  readonly id = 'vehicles';
  readonly type = 'custom' as const;
  readonly renderingMode = '3d' as const;

  vehicles: Vehicle[] = [];
  /** The Vehicle shown however far away it is. */
  selected: string | null = null;
  fleet: Fleet | null = null;
  star: Star | null = null;
  traveller: Traveller | null = null;
  /** Draws everything over the buildings, which are see-through meanwhile. */
  clear = false;
  /** The stops whose signs are shown. */
  stands: Stand[] = [];
  /** The stop whose sign stands out. */
  picked: Stand | null = null;
  /** Where, how far around and for which stops the signs were last placed. */
  private planted: { stands: Stand[]; picked: Stand | null; at: MercatorCoordinate; within: number; hill: number } | null = null;

  private map!: MapLibre;
  private renderer!: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private batches = new Map<string, Batch>();
  private panels = new Map<string, Panel[]>();
  private sheet!: SignSheet;
  private signs!: Record<Network, StandMeshes>;
  landmarks!: Landmarks;
  private cabin = new Cabin();
  /** The solid parts of the metro, and what is drawn of each where a building hides it. */
  private through: { solid: THREE.InstancedMesh; faded: THREE.InstancedMesh }[] = [];
  /** What the Vehicle of a Playback is painted with. */
  private paints: THREE.Material[] = [];

  /** The landmarks, drawn by themselves so that lines can go in between. Added after the Vehicles, which they share a renderer with. */
  readonly city: CustomLayerInterface = {
    id: 'landmarks',
    type: 'custom',
    renderingMode: '3d',
    render: (_gl, args) => {
      if (!this.fleet) return;
      const { centre, unit } = this.aim(args);
      this.renderer.resetState();
      this.landmarks.draw(this.renderer, this.camera, centre, unit, this.map.getZoom(), this.reach());
    },
  };

  onAdd(map: MapLibre, gl: WebGLRenderingContext | WebGL2RenderingContext): void {
    this.map = map;
    this.renderer = new THREE.WebGLRenderer({ canvas: map.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
    this.renderer.autoClear = false;
    this.renderer.localClippingEnabled = true;
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.3);
    sun.position.set(-0.5, -0.8, 1.1);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.7);
    fill.position.set(0.8, 0.6, 0.4);
    const sky = new THREE.HemisphereLight(0xffffff, 0xb9b4aa, 1.6);
    sky.position.set(0, 0, 1);
    this.scene.add(sun, fill, sky, this.cabin.group);
    this.landmarks = new Landmarks([sun, fill, sky].map((light) => light.clone()), (name) => {
      if (BRIDGES.includes(name) && risen.ready) liftLine(map);
      hideBlocks(map, name);
      map.triggerRepaint();
    });
    this.sheet = new SignSheet();
    for (const [model, nodes] of Object.entries(SIGNS))
      for (const [node, signs] of Object.entries(nodes)) {
        const panels = signs.map((s) => ({ look: s.look, solid: signPanel(s, this.sheet, SIGN_CAPACITY, false), ghost: signPanel(s, this.sheet, SIGN_CAPACITY, true) }));
        for (const p of panels) this.scene.add(p.solid, p.ghost);
        mark(panels.map((p) => p.solid));
        if (model === THROUGH) for (const p of panels) this.showThrough(p.solid, p.ghost);
        this.panels.set(`${model}/${node}`, panels);
      }
    this.signs = standMeshes();
    const stands = Object.values(this.signs).flat().map((s) => s.mesh);
    this.scene.add(...stands);
    mark(stands);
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
    for (const { node, length } of CONSISTS[model]) {
      const key = `${model}/${node}`;
      if (this.batches.has(key)) continue;
      const meshes = nodes.get(node) ?? [box(length)];
      const tilted = nodes.has(node);
      const whole = this.batch(meshes, tilted, CAPACITY[model]);
      this.batches.set(key, whole);
      mark(whole.solid);
      if (model === THROUGH) whole.solid.forEach((m, i) => this.showThrough(m, whole.ghost[i]));
      // The one in a Playback moves its doors, so it is drawn in parts.
      for (const leaf of new Set(meshes.map(leafOf))) {
        const batch = this.batch(meshes.filter((m) => leafOf(m) === leaf), tilted, 8);
        this.batches.set(key + (leaf || BARE), batch);
        for (const { material } of batch.solid as { material: THREE.Material }[]) {
          this.paints.push(material);
          if (!leaf) Object.assign(material, { clippingPlanes: cutPlanes, clipIntersection: true });
        }
      }
    }
  }

  /** Where a building hides `solid`, draws it like `ghost`, its look in a tunnel. Not where something else is in front, such as a bus. */
  private showThrough(solid: THREE.InstancedMesh, ghost: THREE.InstancedMesh): void {
    const material = (ghost.material as THREE.Material).clone();
    // The sheet of texts is one for all signs, and changes.
    if (material instanceof THREE.ShaderMaterial) material.uniforms = (ghost.material as THREE.ShaderMaterial).uniforms;
    Object.assign(material, { stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc });
    const faded = new THREE.InstancedMesh(solid.geometry, material, 0);
    faded.instanceMatrix = solid.instanceMatrix;
    faded.frustumCulled = false;
    faded.renderOrder = ghost.renderOrder;
    this.through.push({ solid, faded });
    this.scene.add(faded);
  }

  /** Parts are joined into one, painted corner by corner, so that a section takes one draw instead of one per colour. Lights glow, so they stay apart. */
  private batch(meshes: THREE.Mesh[], tilted: boolean, capacity: number): Batch {
    const batch: Batch = { solid: [], ghost: [], solids: 0, ghosts: 0 };
    const joined = new Map<string, { glow: THREE.Color; parts: THREE.BufferGeometry[] }>();
    for (const mesh of meshes) {
      const source = mesh.material as THREE.MeshStandardMaterial;
      const geometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      for (const name of Object.keys(geometry.attributes)) if (name !== 'position' && name !== 'normal') geometry.deleteAttribute(name);
      mesh.updateWorldMatrix(true, false);
      geometry.applyMatrix4(mesh.matrixWorld);
      // glTF is Y-up; the map scene is east, north, up.
      if (tilted) geometry.applyMatrix4(new THREE.Matrix4().makeRotationX(Math.PI / 2));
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
        const m = new THREE.InstancedMesh(geometry, material, capacity);
        m.frustumCulled = false;
        m.renderOrder = order;
        m.count = 0;
        list.push(m);
        this.scene.add(m);
      }
    }
    return batch;
  }

  /** The stop whose sign is drawn at a point on screen, in pixels, or null. */
  signAt(x: number, y: number): string | null {
    if (!this.planted || this.map.getZoom() < STANDS_FROM) return null;
    const { clientWidth: w, clientHeight: h } = this.map.getCanvas();
    const centre = MercatorCoordinate.fromLngLat(this.map.getCenter());
    const unit = centre.meterInMercatorCoordinateUnits();
    const { picked } = this;
    const { lat } = this.map.getCenter();
    let best: string | null = null;
    let nearest = Infinity;
    for (const s of picked ? [picked, ...this.stands.filter((o) => o.id !== picked.id)] : this.stands) {
      // There are thousands, and this is asked at every move of the mouse.
      if (Math.abs(s.at[1] - lat) * 111_200 > this.planted.within) continue;
      const c = MercatorCoordinate.fromLngLat(s.at);
      const [east, north] = [(c.x - centre.x) / unit, (centre.y - c.y) / unit];
      if (Math.hypot(east, north) > this.planted.within) continue;
      const seen = (up: number) => new THREE.Vector4(east, north, up, 1).applyMatrix4(this.camera.projectionMatrix);
      const size = s === picked ? 1.2 * PICKED[s.network] : 1.2;
      const { high, wide } = SIZES[s.network];
      const [foot, top] = [seen(0), seen(high * size)];
      if (foot.w <= 0 || top.w <= 0) continue;
      const at = (v: THREE.Vector4): [number, number] => [((v.x / v.w + 1) / 2) * w, ((1 - v.y / v.w) / 2) * h];
      const [[x0, y0], [x1, y1]] = [at(foot), at(top)];
      // How far the point is from the line up its middle. Signs face the viewer, so they are as wide as they are, seen from there.
      const long = (x1 - x0) ** 2 + (y1 - y0) ** 2;
      const f = long ? Math.min(1, Math.max(0, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / long)) : 0;
      const half = (wide * size * pixelsPerMetre(this.map.getZoom()) * this.nearness(foot.w)) / 2;
      if (Math.hypot(x - x0 - f * (x1 - x0), y - y0 - f * (y1 - y0)) > Math.max(7, half) || foot.w >= nearest) continue;
      [best, nearest] = [s.id, foot.w];
    }
    return best;
  }

  /** How much larger something at a depth looks than in the middle of the view. */
  private nearness(depth: number): number {
    return new THREE.Vector4(0, 0, 0, 1).applyMatrix4(this.camera.projectionMatrix).w / depth;
  }

  /** Points the camera as the map's. Works in metres around the middle of the view, which keeps the numbers small enough to be exact. */
  private aim(args: CustomRenderMethodInput): { centre: MercatorCoordinate; unit: number } {
    const centre = MercatorCoordinate.fromLngLat(this.map.getCenter());
    const unit = centre.meterInMercatorCoordinateUnits();
    this.camera.projectionMatrix = new THREE.Matrix4()
      .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
      .multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, 0))
      .multiply(new THREE.Matrix4().makeScale(unit, -unit, unit));
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    return { centre, unit };
  }

  render(_gl: WebGLRenderingContext | WebGL2RenderingContext, args: CustomRenderMethodInput): void {
    if (!this.fleet) return;
    const { centre, unit } = this.aim(args);
    const local = (p: LonLat): [number, number] => {
      const c = MercatorCoordinate.fromLngLat(p);
      return [(c.x - centre.x) / unit, (centre.y - c.y) / unit];
    };
    const zoom = this.map.getZoom();
    const reach = this.reach();
    for (const b of this.batches.values()) b.solids = b.ghosts = 0;
    const panels = [...this.panels.values()].flat().flatMap((p) => [p.solid, p.ghost]);
    for (const m of panels) m.count = 0;
    this.sheet.nextFrame();
    this.cabin.show(this.star?.room ?? null);
    if (!this.star?.room) Cabin.cut(null, matrix);
    this.fade(this.star?.solid ?? 1);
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
    this.placeStands(zoom, centre, unit, reach);
    this.renderer.resetState();
    // The city is behind everything when `clear`.
    if (this.clear) this.renderer.clearDepth();
    // Nothing is hidden when `clear`, or before the buildings rise.
    const hiding = !this.clear && zoom >= BUILDINGS_FROM;
    for (const { solid, faded } of this.through) {
      faded.count = solid.count;
      faded.visible = hiding && solid.visible;
    }
    this.renderer.clearStencil();
    this.renderer.render(this.scene, this.camera);
    // MapLibre has marks of its own there for the roofs.
    this.renderer.clearStencil();
    this.traveller?.draw(this.renderer, this.camera, centre, unit);
  }

  /** Makes the Vehicle of a Playback see-through, more or less. */
  private fade(solid: number): void {
    for (const m of this.paints) {
      m.opacity = solid;
      const clear = solid < 0.995;
      if (m.transparent !== clear) {
        m.transparent = clear;
        m.needsUpdate = true;
      }
    }
  }

  /** Where on screen a place so many metres above the river is, as last drawn. */
  screen(at: LonLat, up: number): { x: number; y: number } {
    const centre = MercatorCoordinate.fromLngLat(this.map.getCenter());
    const unit = centre.meterInMercatorCoordinateUnits();
    const c = MercatorCoordinate.fromLngLat(at);
    point.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, up).applyMatrix4(this.camera.projectionMatrix);
    const { clientWidth: w, clientHeight: h } = this.map.getCanvas();
    return { x: ((point.x + 1) / 2) * w, y: ((1 - point.y) / 2) * h };
  }

  /** Metres from the middle of the view beyond which nothing can be seen. */
  private reach(): number {
    const b = this.map.getBounds();
    return Math.max(300, b.getNorthEast().distanceTo(b.getSouthWest()) * 0.6);
  }

  private place(v: Vehicle, zoom: number, local: (p: LonLat) => [number, number], reach: number): void {
    const star = this.star?.vehicle === v ? this.star : null;
    // The one in a Playback is easy to lose sight of while it speeds along its line.
    const k = star ? Math.max(enlarge(zoom, v), 2 ** ((18.8 - zoom) * 0.65)) : enlarge(zoom, v);
    const [cx, cy] = local(v.at);
    const away = Math.hypot(cx, cy);
    if (away > reach + 200 || (away > sight(zoom) && v.key !== this.selected)) return;
    // Buses share a road line in both directions: keep to the right.
    const aside = (star ? star.aside : isBus(v.network) ? ASIDE : 0) * k;
    const text = zoom >= SIGNS_FROM && SIGNS[v.model] ? signText(v) : null;
    for (const [i, s] of CONSISTS[v.model].entries()) {
      const key = `${v.model}/${s.node}`;
      const batch = this.batches.get(star ? key + BARE : key);
      if (!batch) continue;
      const m = v.motion.m + s.offset * k;
      const [front, back] = [standOn(v.path, m + s.length * 0.36 * k), standOn(v.path, m - s.length * 0.36 * k)];
      const [fx, fy] = local(front);
      const [bx, by] = local(back);
      const angle = Math.atan2(fy - by, fx - bx);
      const [fz, bz] = [standing(v, front, m + s.length * 0.36 * k), standing(v, back, m - s.length * 0.36 * k)];
      const up = (fz + bz) / 2 + 0.12;
      // Level while somebody is seen inside, who would otherwise stand askew.
      const slope = star?.room ? 0 : Math.atan2(fz - bz, Math.hypot(fx - bx, fy - by));
      // The one in a Playback fades as a whole instead.
      const under = star ? false : this.fleet!.underground(v.pattern, m) && !(risen.bridge && deckAt(back) !== null);
      const list = under ? batch.ghost : batch.solid;
      const index = under ? batch.ghosts++ : batch.solids++;
      if (index >= list[0].instanceMatrix.count) continue;
      if (star?.room?.room.section === i) {
        // As it travels, whichever way round the section is.
        const { matrix: own } = this.cabin.group;
        own.makeRotationZ(angle).scale(scale.set(k, k, k)).setPosition((fx + bx) / 2 + Math.sin(angle) * aside, (fy + by) / 2 - Math.cos(angle) * aside, up);
        this.cabin.group.matrixWorldNeedsUpdate = true;
        Cabin.cut(star.room, own);
      }
      matrix.makeRotationFromEuler(tilt.set(0, s.flipped ? slope : -slope, s.flipped ? angle + Math.PI : angle, 'ZYX'));
      matrix.scale(scale.set(k, k, k));
      matrix.setPosition((fx + bx) / 2 + Math.sin(angle) * aside, (fy + by) / 2 - Math.cos(angle) * aside, up);
      for (const mesh of list) mesh.setMatrixAt(index, matrix);
      if (star) this.leaves(key, star, !!s.flipped, under);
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

  /** Draws the door leaves of a section, which `matrix` has just placed, slid aside as far as they are open. */
  private leaves(key: string, star: Star, flipped: boolean, under: boolean): void {
    for (const side of ['l', 'r'] as const)
      for (const way of ['f', 'b'] as const) {
        const batch = this.batches.get(`${key}-${side}${way}`);
        if (!batch) continue;
        const open = (star.side === side) !== flipped ? star.open : 0;
        // Out of the doorway first, then along the side.
        const out = Math.min(1, open * 5) * 0.05 * (side === 'l' ? 1 : -1);
        const along = Math.max(0, (open - 0.1) / 0.9) * DOORS[star.vehicle.model].slide * (way === 'f' ? 1 : -1);
        slid.makeTranslation(along, out, 0).premultiply(matrix);
        const list = under ? batch.ghost : batch.solid;
        const index = under ? batch.ghosts++ : batch.solids++;
        if (index < list[0].instanceMatrix.count) for (const mesh of list) mesh.setMatrixAt(index, slid);
      }
  }

  /** Signs stand still, so they are only placed again once the view has moved well away from where they were. */
  private placeStands(zoom: number, centre: MercatorCoordinate, unit: number, reach: number): void {
    const parts = Object.values(this.signs).flat();
    if (zoom < STANDS_FROM) {
      for (const { mesh } of parts) mesh.visible = false;
      return;
    }
    facing.value = (-this.map.getBearing() * Math.PI) / 180;
    const view = Math.min(reach, 1800);
    const old = this.planted;
    const moved = old ? Math.hypot(old.at.x - centre.x, old.at.y - centre.y) / unit : Infinity;
    if (!old || old.stands !== this.stands || old.picked !== this.picked || old.hill !== risen.hill || moved + view > old.within || old.within > view * 3 + 600) {
      const within = view * 1.5 + 200;
      for (const { mesh } of parts) mesh.count = 0;
      const { picked } = this;
      // First, so that there is always room for it, and even if its network is switched off.
      for (const stand of picked ? [picked, ...this.stands.filter((s) => s.id !== picked.id)] : this.stands) {
        const { at, along, network } = stand;
        const size = stand === picked ? 1.2 * PICKED[network] : 1.2;
        const c = MercatorCoordinate.fromLngLat(at);
        const [x, y] = [(c.x - centre.x) / unit, (centre.y - c.y) / unit];
        if (Math.hypot(x, y) > within) continue;
        for (const { mesh, fixed } of this.signs[network]) {
          if (mesh.count >= mesh.instanceMatrix.count) continue;
          matrix.makeRotationZ(fixed ? (-along * Math.PI) / 180 : 0).scale(scale.set(size, size, size)).setPosition(x, y, ground(at));
          mesh.setMatrixAt(mesh.count++, matrix);
        }
      }
      for (const { mesh } of parts) send(mesh.instanceMatrix, mesh.count);
      this.planted = { stands: this.stands, picked, at: centre, within, hill: risen.hill };
    }
    const { at } = this.planted!;
    for (const { mesh } of parts) {
      mesh.visible = mesh.count > 0;
      mesh.position.set((at.x - centre.x) / unit, (centre.y - at.y) / unit, 0);
    }
    // Inside Trindade there are signs of its own, and this one would stand on the stairs.
    if (this.traveller?.footing?.station) for (const { mesh } of this.signs.metro) mesh.visible = false;
  }
}

/** Signs are drawn from this zoom up. */
const STANDS_FROM = 15.2;
/** Metres from the ground to the top of each sign, and across it. */
const SIZES: Record<Network, { high: number; wide: number }> = {
  stcp: { high: 2.9, wide: 0.9 }, unir: { high: 2.9, wide: 1.1 }, tram: { high: 3.3, wide: 1 }, metro: { high: 4.1, wide: 1.1 }, cp: { high: 3.75, wide: 1.9 }, metrobus: { high: 4.3, wide: 1.6 },
};
/** How many times larger the sign of the picked stop is. Those in the street are small, and a shelter must not reach the lane. */
const PICKED: Record<Network, number> = { stcp: 1.9, unir: 1.9, tram: 1.7, metro: 1.5, cp: 1.5, metrobus: 1.25 };

/** Has these leave a mark in the stencil wherever they can be seen. */
function mark(meshes: THREE.InstancedMesh[]): void {
  for (const { material } of meshes) Object.assign(material, { stencilWrite: true, stencilRef: 1, stencilZPass: THREE.ReplaceStencilOp });
}

/** Sends only the copies in use to the graphics card, not all there is room for. */
function send(a: THREE.InstancedBufferAttribute, count: number): void {
  if (!count) return;
  a.clearUpdateRanges();
  a.addUpdateRange(0, count * a.itemSize);
  a.needsUpdate = true;
}

const matrix = new THREE.Matrix4();
const slid = new THREE.Matrix4();
const tilt = new THREE.Euler();
const point = new THREE.Vector3();
const scale = new THREE.Vector3();

/** Stand-in for a section whose model has not loaded. */
function box(length: number): THREE.Mesh {
  const g = new THREE.BoxGeometry(length, 2.5, 3).translate(0, 0, 1.7);
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ name: 'line' }));
}
