import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';
import { AVATARS, type AvatarId } from './avatars.ts';
import { turnTo } from './camera.ts';
import { lonLat, type PlatformId } from '../shared/trindade.ts';
import { ground as groundAt } from './ground.ts';
import { DROP, Trindade } from './station.ts';
import type { Board } from './display.ts';
import { Underground, type Halt } from './underground.ts';

export type Mood = 'stand' | 'walk' | 'look' | 'thumb' | 'tap' | 'watch' | 'glad' | 'cheer' | 'hello' | 'scan' | 'sit' | 'gaze';

/** Where the Traveller is, and which way he faces, in degrees clockwise from north. */
export interface Footing {
  at: LonLat;
  /** Metres above the ground; below it he is on some stairs. */
  up: number;
  heading: number;
  /** Times life size. */
  size: number;
  mood: Mood;
  /** Degrees he turns his head, to the right. */
  turn?: number;
  /** Inside or getting in: what hides him does so for real. */
  aboard?: boolean;
  /** Everything the other way round, left for right. */
  mirrored?: boolean;
  /** Sitting: metres from the floor to his eyes, which look out of a window. */
  eyes?: number;
  /** Stairs down in the ground, leading away in a direction. */
  stairs?: { at: LonLat; heading: number };
  /** A platform beside a track, reaching away from its edge in a direction. */
  platform?: Platform;
  /** Inside Trindade: the floor that stands at the level of the street. */
  station?: 'low' | 'high';
  /** Inside another station under the ground, and what its displays say. */
  halt?: Halt;
  board?: Board;
  /** How far the station has been left behind: metres, and which way it goes. In its tunnels it gets darker, from 1 to 0. */
  passing?: { by: number; heading: number; light: number };
  /** What those over the platforms of Trindade say. */
  boards?: Record<PlatformId, Board>;
}

export interface Platform {
  at: LonLat;
  heading: number;
  /** Metres above the ground, and along the track. */
  high: number;
  long: number;
  /** Underground, it is see-through. */
  under: boolean;
}

/** Turns of a joint, in radians: outwards to the left, to the left, and forwards and up. */
type Turn = [x: number, y: number, z: number];
type Joint = 'hips' | 'torso' | 'head' | `${'left' | 'right'}${'Arm' | 'Fore' | 'Hand' | 'Fingers' | 'Tips' | 'Thumb' | 'Leg' | 'Shin' | 'Foot'}`;
type Pose = Partial<Record<Joint, Turn>> & { hop?: number };
const JOINT = /^(hips|torso|head|(left|right)(Arm|Fore|Hand|Fingers|Tips|Thumb|Leg|Shin|Foot))$/;

/** Fingers bent as far as they can be: a fist. Their joints turn towards the palm, which is a different way for each hand. */
const grip = (side: 'left' | 'right', much: number): Pose => {
  const way = side === 'right' ? 1 : -1;
  return { [`${side}Fingers`]: [way * 1.5 * much, 0, 0], [`${side}Tips`]: [way * 1.85 * much, 0, 0] };
};
const EASY: Pose = { ...grip('left', 0.22), ...grip('right', 0.22) };
const FISTS: Pose = { ...grip('left', 0.85), ...grip('right', 0.85) };

/** How he holds himself at a moment. `t` is in seconds, `step` in radians. */
function poseOf(mood: Mood, t: number, step: number): Pose {
  if (mood === 'walk') {
    const s = Math.sin(step);
    const c = Math.cos(step);
    return {
      ...grip('left', 0.5), ...grip('right', 0.5),
      torso: [0, 0.14 * s, -0.13], head: [0.05 * s, -0.10 * s, 0.08],
      leftLeg: [0, 0, 0.85 * s], rightLeg: [0, 0, -0.85 * s],
      leftShin: [0, 0, -0.15 - 1.15 * Math.max(0, c)], rightShin: [0, 0, -0.15 - 1.15 * Math.max(0, -c)],
      leftFoot: [0, 0, 0.35 * s], rightFoot: [0, 0, -0.35 * s],
      leftArm: [0.14, 0, -0.95 * s], rightArm: [-0.14, 0, 0.95 * s], leftFore: [0, 0, 1.0], rightFore: [0, 0, 1.0],
      hop: 0.055 * Math.abs(c),
    };
  }
  if (mood === 'thumb') {
    const pop = Math.sin(t * 7) * 0.05;
    // A fist held out beside the chest and turned a little outwards, so that one sees the fingers rolled up under the thumb.
    return {
      ...FISTS, ...grip('right', 1), torso: [0, 0.14, 0.05], head: [0.14, 0, 0.05], rightArm: [-0.30, -0.50, 0.42 + pop], rightFore: [0, 0, 1.36 + pop], rightHand: [0, 0, -0.16], rightThumb: [0, 0, 0.98],
      leftArm: [0.75, 0, 0], leftFore: [-1.55, 0, 0], hop: 0.02 + pop * 0.3,
    };
  }
  if (mood === 'tap' || mood === 'watch') {
    // One loud foot, and a body that goes along with it.
    const tap = Math.max(0, Math.sin(t * 12));
    const base: Pose = { ...FISTS, rightLeg: [-0.08, 0, 0.30], rightShin: [0, 0, -0.22], rightFoot: [0, 0, -0.08 + 0.80 * tap], leftLeg: [0.04, 0, -0.04], hop: 0.012 * tap };
    if (mood === 'watch') return { ...base, torso: [0.05, 0, -0.12], leftArm: [0.25, -0.95, 0.80 + 0.06 * tap], leftFore: [0, 0, 1.25], head: [0.10, 0.12, -0.42 + 0.10 * Math.sin(t * 9)], rightArm: [-0.75, 0, 0], rightFore: [1.55, 0, 0] };
    return { ...base, torso: [0, 0, 0.04], leftArm: [0.75, 0, 0], leftFore: [-1.55, 0, 0], rightArm: [-0.75, 0, 0], rightFore: [1.55, 0, 0], head: [0, 0.75 * Math.sin(t * 2.6), 0.10] };
  }
  if (mood === 'glad') return { ...grip('left', 0.4), torso: [0, 0, 0.06], head: [0, 0, 0.10], rightArm: [-2.5 + 0.35 * Math.sin(t * 13), 0, 0], rightFore: [-0.25, 0, 0], leftArm: [0.15, 0, 0], hop: 0.05 * Math.abs(Math.sin(t * 7)) };
  // A hand held up beside him, its palm to whom he greets, going from side to side. The left one, which the camera is beside.
  if (mood === 'hello') return { ...grip('right', 0.3), torso: [0, 0, 0.04], head: [0.06 * Math.sin(t * 5), 0, 0.10], leftArm: [1.05, 0, 0.3], leftFore: [1.8 + 0.4 * Math.sin(t * 11), 0, 0], leftHand: [0, -1.4, 0], rightArm: [-0.10, 0, 0.05], rightFore: [0, 0, 0.25] };
  // Holds a card to a reader in front of him, on the right.
  if (mood === 'scan') return { ...EASY, torso: [0, -0.12, -0.06], head: [0, -0.2, -0.12], rightArm: [-0.05, -0.1, 0.95], rightFore: [0, 0, 0.45], leftArm: [0.1, 0, 0.05], leftFore: [0, 0, 0.3] };
  if (mood === 'cheer') {
    const up = Math.abs(Math.sin(t * 5.2));
    const bend = Math.max(0, 0.35 - up);
    const wave = 0.3 * Math.sin(t * 10.4);
    return {
      hop: 0.42 * up - 0.10 * bend, torso: [0, 0, 0.12], head: [wave * 0.4, 0, 0.22], leftArm: [2.55 + wave, 0, 0], rightArm: [-2.55 + wave, 0, 0], leftFore: [0.2, 0, 0], rightFore: [-0.2, 0, 0],
      leftLeg: [0.25 * up, 0, 1.6 * bend], rightLeg: [-0.25 * up, 0, 1.6 * bend], leftShin: [0, 0, -2.6 * bend - 0.5 * up], rightShin: [0, 0, -2.6 * bend - 0.5 * up],
    };
  }
  if (mood === 'sit' || mood === 'gaze') {
    // Legs that do not reach the floor dangle.
    const swing = Math.sin(t * 2.2) * 0.10;
    const seated: Pose = { ...EASY, leftLeg: [0.06, 0, 1.50], rightLeg: [-0.06, 0, 1.50], leftShin: [0, 0, -1.42 + swing], rightShin: [0, 0, -1.42 - swing], leftArm: [0.08, 0, 0.42], leftFore: [-0.30, 0, 0.75] };
    if (mood === 'sit') return { ...seated, torso: [0, 0, 0.02], rightArm: [-0.08, 0, 0.42], rightFore: [0.30, 0, 0.75] };
    // A long look and a sigh, with a fist under the chin.
    const sigh = Math.sin(t * 1.5);
    return { ...seated, ...grip('right', 0.8), torso: [-0.04, -0.34, 0.10 + 0.025 * sigh], head: [-0.13, 0, -0.03 + 0.05 * sigh], rightArm: [-0.12, 0.10, 0.62], rightFore: [0.28, 0, 2.02], rightHand: [0, 0, 0.25] };
  }
  const breath = Math.sin(t * 2) * 0.02;
  return { ...EASY, torso: [0, 0, breath], leftArm: [0.10, 0, 0.05], rightArm: [-0.10, 0, 0.05], leftFore: [0, 0, 0.2], rightFore: [0, 0, 0.2], ...(mood === 'look' && { head: [0, 0, 0.22] }) };
}

const RAD = Math.PI / 180;

/** A pose as in a mirror. */
function mirrored(pose: Pose): Pose {
  const out: Pose = { hop: pose.hop };
  for (const [name, turn] of Object.entries(pose) as [Joint, Turn][]) {
    if (!Array.isArray(turn)) continue;
    const other = name.startsWith('left') ? name.replace('left', 'right') : name.replace('right', 'left');
    out[other as Joint] = [-turn[0], -turn[1], turn[2]];
  }
  return out;
}

/** The figure that makes a Journey during its Playback, in a scene of his own. */
export class Traveller {
  footing: Footing | null = null;
  /** How high the ground or the Vehicle is that he is on. */
  base = 0;
  private scene = new THREE.Scene();
  private body = new THREE.Group();
  private joints = new Map<Joint, THREE.Object3D>();
  private hop = 0;
  /** Parts that swing along with him, such as a tail, and how fast each is swinging. */
  private loose: { o: THREE.Object3D; speed: number }[] = [];
  /** Metres from the ground to his hips, when he stands. */
  private rest = 0;
  private heading = 0;
  avatar: AvatarId | null = null;
  private time = 0;
  private step = 0;
  private stairs = new THREE.Group();
  private shadow: THREE.Mesh;
  private platform = new THREE.Group();
  private station = new Trindade();
  private underground = new Underground();
  private slab = new THREE.MeshLambertMaterial({ color: 0xc9cdd0 });
  /** What is seen of him when something is in the way. */
  private behind = new THREE.MeshBasicMaterial({ color: 0xffb000, transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false });
  private loading = new Map<AvatarId, Promise<THREE.Object3D>>();
  private wanted: AvatarId | null = null;

  constructor() {
    const sun = new THREE.DirectionalLight(0xfff4e2, 2.2);
    sun.position.set(-0.5, -0.8, 1.1);
    const fill = new THREE.DirectionalLight(0xdfe9ff, 0.9);
    fill.position.set(0.8, 0.6, 0.4);
    const sky = new THREE.HemisphereLight(0xffffff, 0xcfc7ba, 1.9);
    sky.position.set(0, 0, 1);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.24, depthWrite: false }));
    // Stairs down: a dark hole with ever darker steps, and rails on three sides. x leads down.
    const flat = (w: number, d: number, x: number, color: number, z: number) => this.stairs.add(new THREE.Mesh(new THREE.PlaneGeometry(w, d).translate(x, 0, z), new THREE.MeshBasicMaterial({ color })));
    flat(3.6, 2.2, 1.8, 0x9aa0a4, 0.03);
    for (let i = 0; i < 8; i++) flat(0.42, 1.9, 0.25 + i * 0.42, new THREE.Color(0x70757a).multiplyScalar(1 - i / 9).getHex(), 0.04 + i * 0.002);
    const rail = new THREE.MeshLambertMaterial({ color: 0x0b3a6e });
    for (const [w, d, x, y] of [[3.6, 0.08, 1.8, 1.1], [3.6, 0.08, 1.8, -1.1], [0.08, 2.28, 3.6, 0]]) this.stairs.add(new THREE.Mesh(new THREE.BoxGeometry(w, d, 0.95).translate(x, y, 0.48), rail));
    // A platform, a metre long and high until it is scaled. x leads away from the track.
    const slab = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1, 1).translate(1.42, 0, 0.5), this.slab);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 1).translate(0.55, 0, 1.012), new THREE.MeshBasicMaterial({ color: 0xf5c518 }));
    this.platform.add(slab, line);
    this.scene.add(sun, fill, sky, this.platform, this.station.group, this.underground.group, this.stairs, this.shadow, this.body);
  }

  /** Puts an Avatar on him, once it is there. He carries on with what he is doing. */
  async wear(id: AvatarId): Promise<void> {
    this.wanted = id;
    let made = this.loading.get(id);
    if (!made) {
      made = this.fetch(id);
      this.loading.set(id, made);
      made.catch(() => this.loading.delete(id));
    }
    const figure = await made;
    // Another may have been picked meanwhile.
    if (this.wanted !== id || this.avatar === id) return;
    const before = new Map([...this.joints].map(([name, o]) => [name, o.rotation.clone()]));
    this.joints.clear();
    this.loose = [];
    figure.traverse((o) => {
      if (JOINT.test(o.name)) {
        const old = before.get(o.name as Joint);
        if (old) o.rotation.copy(old);
        // First the way a limb points, then how far it is lifted.
        o.rotation.order = 'YXZ';
        this.joints.set(o.name as Joint, o);
      } else if (o.name.startsWith('sway')) this.loose.push({ o, speed: 0 });
    });
    this.rest = AVATARS[id].hips;
    this.avatar = id;
    this.body.clear();
    this.body.add(figure);
  }

  private async fetch(id: AvatarId): Promise<THREE.Object3D> {
    const { scene } = await new GLTFLoader().loadAsync(`/models/${id}.glb`);
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const { color, name } = o.material as THREE.MeshStandardMaterial;
      o.material = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: name === 'eye' ? 0.25 : 0.10 });
      o.frustumCulled = false;
    });
    // glTF is Y-up.
    scene.rotation.x = Math.PI / 2;
    return scene;
  }

  /** What the one he wears is like. */
  get build(): (typeof AVATARS)[AvatarId] {
    return AVATARS[this.avatar ?? 'alien'];
  }

  /** Moves him on by some seconds. `pace` is how fast his legs go. */
  move(seconds: number, pace: number): void {
    const f = this.footing;
    if (!f || !this.joints.size) return;
    this.time += seconds;
    this.step += seconds * pace;
    const pose = f.mirrored ? mirrored(poseOf(f.mood, this.time, this.step)) : poseOf(f.mood, this.time, this.step);
    const soft = 1 - Math.exp(-seconds * (f.mood === 'walk' || f.mood === 'cheer' ? 22 : 13));
    for (const [name, o] of this.joints) {
      const [x, y, z] = pose[name] ?? [0, 0, 0];
      const turn = name === 'head' ? y - (f.turn ?? 0) * RAD : y;
      o.rotation.x += (x - o.rotation.x) * soft;
      o.rotation.y += (turn - o.rotation.y) * soft;
      o.rotation.z += (z - o.rotation.z) * soft;
    }
    // Short legs hop less high. Sitting, his eyes are where the window is, however tall he is.
    const seat = f.eyes === undefined ? 0 : f.eyes / f.size - (this.build.eyes - this.rest) - this.rest;
    this.hop += ((pose.hop ?? 0) * (this.rest / AVATARS.traveller.hips) + seat - this.hop) * soft;
    this.joints.get('hips')!.position.y = this.rest + this.hop;
    this.swing(Math.min(seconds, 0.05), f.heading);
  }

  /** Lets loose parts lag behind his turns and hops, and spring back. */
  private swing(seconds: number, heading: number): void {
    const turned = turnTo(this.heading, heading);
    this.heading = heading;
    this.loose.forEach((part, i) => {
      const push = Math.sin(this.time * 3.1 + i * 1.9) * 1.6 + Math.sin(this.step + i) * 5 * (this.footing?.mood === 'walk' ? 1 : 0) + Math.max(-40, Math.min(40, turned * 6));
      part.speed += (push - part.o.rotation.x * 90 - part.speed * 7) * seconds;
      part.o.rotation.x += part.speed * seconds;
      part.o.rotation.y = part.o.rotation.x * 0.8;
      part.o.rotation.z = -this.hop * 0.5 + 0.06 * Math.sin(this.time * 2.3 + i);
    });
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number): void {
    const f = this.footing;
    if (!f || !this.joints.size) return;
    const put = (o: THREE.Object3D, p: LonLat, z: number, heading: number) => {
      const c = MercatorCoordinate.fromLngLat(p);
      o.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, z + this.base);
      o.rotation.z = Math.PI / 2 - heading * RAD;
    };
    put(this.body, f.at, f.up, f.heading);
    this.body.scale.setScalar(f.size);
    const indoors = !!f.station || !!f.halt;
    this.platform.visible = !!f.platform && !indoors;
    this.underground.show(f.halt ?? null, f.board);
    const { by, heading: goes, light } = f.passing ?? { by: 0, heading: 0, light: 1 };
    const [east, north] = [Math.sin(goes * RAD) * by, Math.cos(goes * RAD) * by];
    if (f.halt) {
      put(this.underground.group, f.halt.at, DROP, f.halt.heading);
      this.underground.group.position.x += east;
      this.underground.group.position.y += north;
    }
    dim(f.halt ? this.underground.group : this.station.group, light);
    this.station.show(f.station ?? null, groundAt(MIDDLE), f.boards);
    const middle = MercatorCoordinate.fromLngLat(MIDDLE);
    this.station.group.position.setX((middle.x - centre.x) / unit + east).setY((centre.y - middle.y) / unit + north);
    if (f.platform) {
      put(this.platform, f.platform.at, 0, f.platform.heading);
      this.platform.scale.set(1, f.platform.long, f.platform.high);
      if (this.slab.transparent !== f.platform.under) {
        this.slab.transparent = f.platform.under;
        this.slab.opacity = f.platform.under ? 0.55 : 1;
        this.slab.needsUpdate = true;
      }
    }
    put(this.shadow, f.at, (indoors ? f.up : Math.max(0, f.up)) + (f.stairs ? 0.07 : 0.02), 0);
    this.shadow.scale.setScalar(f.size * this.build.wide * (1 - clampHop(this.hop)));
    const shaded = (f.up > -0.05 || indoors) && !f.aboard;
    this.shadow.visible = shaded;
    this.stairs.visible = !!f.stairs;
    if (f.stairs) put(this.stairs, f.stairs.at, 0, f.stairs.heading);
    // The ground hides what is under it.
    ground.constant = -0.02 - this.base;
    renderer.clippingPlanes = !indoors && (f.stairs || f.up < 0) ? [ground] : [];
    if (!f.aboard) {
      this.stairs.visible = this.shadow.visible = this.platform.visible = this.station.group.visible = this.underground.group.visible = false;
      this.scene.overrideMaterial = this.behind;
      renderer.render(this.scene, camera);
      this.scene.overrideMaterial = null;
      this.stairs.visible = !!f.stairs;
      this.shadow.visible = shaded;
      this.platform.visible = !!f.platform && !indoors;
      this.underground.group.visible = !!f.halt;
      this.station.group.visible = !!f.station;
    }
    renderer.render(this.scene, camera);
    renderer.clippingPlanes = [];
  }
}

/** How much light there is in a station. */
const lights = new WeakMap<THREE.Object3D, number>();
function dim(group: THREE.Object3D, light: number): void {
  if ((lights.get(group) ?? 1) === light) return;
  lights.set(group, light);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const m = o.material as THREE.MeshLambertMaterial;
    const { color, glow } = (m.userData.full ??= { color: m.color.clone(), glow: m.emissiveIntensity }) as { color: THREE.Color; glow: number };
    m.color.copy(color).multiplyScalar(light);
    if (glow !== undefined) m.emissiveIntensity = glow * light;
  });
}

/** Where the plan of Trindade is measured from. */
const MIDDLE = lonLat([0, 0]);
const clampHop = (x: number) => Math.min(0.6, Math.max(0, x));
const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.02);
