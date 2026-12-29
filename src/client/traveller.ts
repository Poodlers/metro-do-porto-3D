import { MercatorCoordinate } from 'maplibre-gl';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LonLat } from '../shared/types.ts';

export type Mood = 'stand' | 'walk' | 'look' | 'thumb' | 'tap' | 'watch' | 'glad' | 'cheer';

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
  /** Seen through whatever is in the way, as when underground. */
  through?: boolean;
  /** Stairs down in the ground, leading away in a direction. */
  stairs?: { at: LonLat; heading: number };
}

/** Turns of a joint, in radians: outwards to the left, to the left, and forwards and up. */
type Turn = [x: number, y: number, z: number];
type Joint = 'hips' | 'torso' | 'head' | `${'left' | 'right'}${'Arm' | 'Fore' | 'Hand' | 'Thumb' | 'Leg' | 'Shin' | 'Foot'}`;
type Pose = Partial<Record<Joint, Turn>> & { hop?: number; thumb?: number };

/** How he holds himself at a moment. `t` is in seconds, `step` in radians. */
function poseOf(mood: Mood, t: number, step: number): Pose {
  if (mood === 'walk') {
    const s = Math.sin(step);
    const c = Math.cos(step);
    return {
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
    return { torso: [0, 0.12, 0.05], head: [0.16, 0, 0.05], rightArm: [-0.22, -0.55, 0.55 + pop], rightFore: [0, 0, 1.50 + pop], rightHand: [-0.25, 0, -0.48], leftArm: [0.75, 0, 0], leftFore: [-1.55, 0, 0], thumb: 2.1, hop: 0.02 + pop * 0.3 };
  }
  if (mood === 'tap' || mood === 'watch') {
    // One loud foot, and a body that goes along with it.
    const tap = Math.max(0, Math.sin(t * 12));
    const base: Pose = { rightLeg: [-0.08, 0, 0.30], rightShin: [0, 0, -0.22], rightFoot: [0, 0, -0.08 + 0.80 * tap], leftLeg: [0.04, 0, -0.04], hop: 0.012 * tap };
    if (mood === 'watch') return { ...base, torso: [0.05, 0, -0.12], leftArm: [0.25, -0.95, 0.80 + 0.06 * tap], leftFore: [0, 0, 1.25], head: [0.10, 0.12, -0.42 + 0.10 * Math.sin(t * 9)], rightArm: [-0.75, 0, 0], rightFore: [1.55, 0, 0] };
    return { ...base, torso: [0, 0, 0.04], leftArm: [0.75, 0, 0], leftFore: [-1.55, 0, 0], rightArm: [-0.75, 0, 0], rightFore: [1.55, 0, 0], head: [0, 0.75 * Math.sin(t * 2.6), 0.10] };
  }
  if (mood === 'glad') return { torso: [0, 0, 0.06], head: [0, 0, 0.10], rightArm: [-2.5 + 0.35 * Math.sin(t * 13), 0, 0], rightFore: [-0.25, 0, 0], leftArm: [0.15, 0, 0], hop: 0.05 * Math.abs(Math.sin(t * 7)) };
  if (mood === 'cheer') {
    const up = Math.abs(Math.sin(t * 5.2));
    const bend = Math.max(0, 0.35 - up);
    const wave = 0.3 * Math.sin(t * 10.4);
    return {
      hop: 0.42 * up - 0.10 * bend, torso: [0, 0, 0.12], head: [wave * 0.4, 0, 0.22], leftArm: [2.55 + wave, 0, 0], rightArm: [-2.55 + wave, 0, 0], leftFore: [0.2, 0, 0], rightFore: [-0.2, 0, 0],
      leftLeg: [0.25 * up, 0, 1.6 * bend], rightLeg: [-0.25 * up, 0, 1.6 * bend], leftShin: [0, 0, -2.6 * bend - 0.5 * up], rightShin: [0, 0, -2.6 * bend - 0.5 * up], thumb: 1.6,
    };
  }
  const breath = Math.sin(t * 2) * 0.02;
  return { torso: [0, 0, breath], leftArm: [0.10, 0, 0.05], rightArm: [-0.10, 0, 0.05], leftFore: [0, 0, 0.2], rightFore: [0, 0, 0.2], ...(mood === 'look' && { head: [0, 0, 0.22] }) };
}

const RAD = Math.PI / 180;

/** The figure that makes a Journey during its Playback, in a scene of his own. */
export class Traveller {
  footing: Footing | null = null;
  private scene = new THREE.Scene();
  private body = new THREE.Group();
  private joints = new Map<Joint, THREE.Object3D>();
  private hop = 0;
  private thumb = 1;
  private rest = 0;
  private time = 0;
  private step = 0;
  private stairs = new THREE.Group();
  private shadow: THREE.Mesh;
  /** What is seen of him when something is in the way. */
  private behind = new THREE.MeshBasicMaterial({ color: 0xffb000, transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false });
  private loading: Promise<void> | null = null;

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
    this.scene.add(sun, fill, sky, this.stairs, this.shadow, this.body);
  }

  load(): Promise<void> {
    return (this.loading ??= new GLTFLoader().loadAsync('/models/traveller.glb').then(({ scene }) => {
      scene.traverse((o) => {
        if (/^(hips|torso|head|(left|right)(Arm|Fore|Hand|Thumb|Leg|Shin|Foot))$/.test(o.name)) {
          // First the way a limb points, then how far it is lifted.
          o.rotation.order = 'YXZ';
          this.joints.set(o.name as Joint, o);
        }
        if (o instanceof THREE.Mesh) {
          const { color, name } = o.material as THREE.MeshStandardMaterial;
          o.material = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: name === 'eye' ? 0.25 : 0.10 });
          o.frustumCulled = false;
        }
      });
      this.rest = this.joints.get('hips')?.position.y ?? 0;
      // glTF is Y-up.
      scene.rotation.x = Math.PI / 2;
      this.body.add(scene);
    }).catch((e) => {
      this.loading = null;
      throw e;
    }));
  }

  /** Moves him on by some seconds. `pace` is how fast his legs go. */
  move(seconds: number, pace: number): void {
    const f = this.footing;
    if (!f || !this.joints.size) return;
    this.time += seconds;
    this.step += seconds * pace;
    const pose = poseOf(f.mood, this.time, this.step);
    const soft = 1 - Math.exp(-seconds * (f.mood === 'walk' || f.mood === 'cheer' ? 22 : 13));
    for (const [name, o] of this.joints) {
      const [x, y, z] = pose[name] ?? [0, 0, 0];
      const turn = name === 'head' ? y - (f.turn ?? 0) * RAD : y;
      o.rotation.x += (x - o.rotation.x) * soft;
      o.rotation.y += (turn - o.rotation.y) * soft;
      o.rotation.z += (z - o.rotation.z) * soft;
    }
    this.hop += ((pose.hop ?? 0) - this.hop) * soft;
    this.thumb += ((pose.thumb ?? 1) - this.thumb) * soft;
    this.joints.get('hips')!.position.y = this.rest + this.hop;
    this.joints.get('rightThumb')?.scale.setScalar(this.thumb);
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, centre: MercatorCoordinate, unit: number): void {
    const f = this.footing;
    if (!f || !this.joints.size) return;
    const put = (o: THREE.Object3D, p: LonLat, z: number, heading: number) => {
      const c = MercatorCoordinate.fromLngLat(p);
      o.position.set((c.x - centre.x) / unit, (centre.y - c.y) / unit, z);
      o.rotation.z = Math.PI / 2 - heading * RAD;
    };
    put(this.body, f.at, f.up, f.heading);
    this.body.scale.setScalar(f.size);
    put(this.shadow, f.at, Math.max(0, f.up) + 0.05, 0);
    this.shadow.scale.setScalar(f.size * (1 - this.hop));
    this.shadow.visible = f.up > -0.05;
    this.stairs.visible = !!f.stairs;
    if (f.stairs) put(this.stairs, f.stairs.at, 0, f.stairs.heading);
    // The ground hides what is under it.
    renderer.clippingPlanes = f.stairs || f.up < 0 ? [ground] : [];
    if (f.through) renderer.clearDepth();
    else {
      this.stairs.visible = this.shadow.visible = false;
      this.scene.overrideMaterial = this.behind;
      renderer.render(this.scene, camera);
      this.scene.overrideMaterial = null;
      this.stairs.visible = !!f.stairs;
      this.shadow.visible = f.up > -0.05;
    }
    renderer.render(this.scene, camera);
    renderer.clippingPlanes = [];
  }
}

const ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), -0.02);
