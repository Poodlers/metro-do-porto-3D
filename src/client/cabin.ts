import * as THREE from 'three';
import { DOORS, OPENINGS } from './consist.ts';
import type { Model } from '../shared/types.ts';

/**
 * The inside of the section he rides in, and the holes in its side through which it is seen. Metres from the middle of
 * the section: x forwards as it travels, y to the left, z up.
 */
export interface Room {
  model: Model;
  /** Which section of the Vehicle. */
  section: number;
  length: number;
  /** The side he gets on or off at: 1 for the left, -1 for the right. */
  side: 1 | -1;
  /** His door and his window. */
  door: number;
  window: number;
  /** Every door on that side, and whether the other side has them too. */
  doors: number[];
  both: boolean;
  /** Where the driver sits, when one gets on in front. */
  driver: number | null;
}

/** How a Room is at a moment. */
export interface RoomState {
  room: Room;
  /** What is cut out of the side. */
  open: 'door' | 'window';
  /** How much the driver waves, from 0 to 1. */
  hello: number;
  /** How solid the walls of the tunnel around it are, from 0 to 1; and how far it has come along it. */
  tunnel: number;
  m: number;
  /** Seconds, for whatever moves by itself. */
  time: number;
  /** Metres from the ground to the seats. */
  seat: number;
}

/** Metres the inside of the walls is from the outside. */
const THICK = 0.05;
/** Metres from the wall to the middle of a seat beside it. */
export const SEAT_IN = 0.50;
const WINDOW_WIDE = 1.5;
/** Metres the camera keeps from the middle of him inside. Any nearer, and it would look into his head. */
export const APART = 0.95;

type Flat = [x: number, y: number];
/**
 * Where the camera is, seen from him, on its way from the door to the place before his seat: in a circle round him,
 * past his front if he walks towards the rear, and else behind his back and across the aisle to get ahead of him.
 * `side` is that of the door, `part` how far it has come.
 */
export function around(from: Flat, to: Flat, part: number, side: 1 | -1, onwards: boolean): Flat {
  const [a, b] = [from, to].map(([x, y]) => Math.atan2(side * y, x));
  const angle = a + (b + (onwards ? 2 * Math.PI : 0) - a) * part;
  const [near, far] = [Math.max(APART, Math.hypot(...from)), Math.max(APART, Math.hypot(...to))];
  const r = near + (far - near) * part ** 2;
  return [Math.cos(angle) * r, side * Math.sin(angle) * r];
}

/** What a doorway or window cuts out of the side of the Vehicle: whatever is on the inner side of all of these. */
export const cutPlanes = Array.from({ length: 5 }, () => new THREE.Plane(new THREE.Vector3(0, 0, 1), 1e9));

const paint = (color: number, glow = 0.12) => new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: glow });
const WALL = paint(0xe9ecee);
const PANEL = paint(0xb9c2ca);
const FLOOR = paint(0x6c737b);
const SEAT = paint(0x2468b4);
const SEAT_BACK = paint(0x1c5597);
const POLE = paint(0xf2b81f);
const DARK = paint(0x24282d);
const LAMP = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
const SKIN = paint(0xd9a47c);
const HAIR = paint(0x3a2a20);
const SHIRT = paint(0x9cc4e8);
const VEST = paint(0x1c2f52);
const GLASS = new THREE.MeshBasicMaterial({ color: 0xd8ecf8, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
const SHINE = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide });

const box = (into: THREE.Object3D, x: [number, number], y: [number, number], z: [number, number], material: THREE.Material) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), material);
  m.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  m.frustumCulled = false;
  into.add(m);
  return m;
};
const ball = (into: THREE.Object3D, at: [number, number, number], size: [number, number, number], material: THREE.Material) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), material);
  m.position.set(...at);
  m.scale.set(...size);
  m.frustumCulled = false;
  into.add(m);
  return m;
};
/** A round limb hanging down from its joint. */
const limb = (into: THREE.Object3D, long: number, r: number, material: THREE.Material) => {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, long, 6, 12).rotateX(Math.PI / 2).translate(0, 0, -long / 2), material);
  m.frustumCulled = false;
  into.add(m);
  return m;
};

/** The driver, sitting at the wheel, who waves back. Facing x, with the seat at the origin. */
class Driver {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private arm = new THREE.Group();
  private fore = new THREE.Group();
  private much = 0;

  constructor() {
    const { group, head, arm, fore } = this;
    box(group, [-0.24, 0.22], [-0.24, 0.24], [-0.12, 0], DARK);
    box(group, [-0.32, -0.22], [-0.24, 0.24], [-0.05, 0.72], DARK);
    ball(group, [0, 0, 0.32], [0.17, 0.22, 0.32], SHIRT);
    ball(group, [-0.005, 0, 0.30], [0.178, 0.212, 0.27], VEST);
    for (const y of [0.1, -0.1]) {
      const leg = limb(group, 0.36, 0.08, VEST);
      leg.position.set(0.04, y, 0.08);
      leg.rotation.y = -1.45;
    }
    head.position.set(0.02, 0, 0.66);
    ball(head, [0, 0, 0.15], [0.135, 0.13, 0.155], SKIN);
    ball(head, [-0.028, 0, 0.20], [0.135, 0.138, 0.125], HAIR);
    ball(head, [0.135, 0, 0.13], [0.03, 0.025, 0.028], SKIN);
    for (const y of [0.05, -0.05]) {
      ball(head, [0.118, y, 0.175], [0.018, 0.025, 0.030], LAMP);
      ball(head, [0.133, y, 0.173], [0.008, 0.012, 0.016], DARK);
    }
    // A moustache.
    ball(head, [0.128, 0, 0.092], [0.02, 0.055, 0.014], HAIR);
    group.add(head);
    // The left hand stays on the wheel.
    const left = limb(group, 0.42, 0.055, SHIRT);
    left.position.set(0.02, 0.23, 0.50);
    left.rotation.set(0.25, -1.15, 0);
    arm.position.set(0.02, -0.23, 0.50);
    limb(arm, 0.22, 0.055, SHIRT);
    fore.position.set(0, 0, -0.24);
    limb(fore, 0.20, 0.046, SKIN);
    ball(fore, [0, 0, -0.27], [0.05, 0.035, 0.062], SKIN);
    for (const x of [-0.03, 0, 0.03]) {
      const finger = limb(fore, 0.045, 0.014, SKIN);
      finger.position.set(x, 0, -0.31);
    }
    arm.add(fore);
    group.add(arm);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.018, 8, 28), DARK);
    wheel.position.set(0.50, 0, 0.32);
    wheel.rotation.y = -0.95;
    group.add(wheel);
  }

  move(hello: number, time: number): void {
    this.much += (hello - this.much) * 0.18;
    const k = this.much;
    const wave = Math.sin(time * 11) * 0.35 * k;
    this.arm.rotation.set(-1.15 * k, -0.85 * (1 - k), 0);
    // From side to side for whoever stands beside him, which is forwards and back for the driver.
    this.fore.rotation.set(-1.75 * k, -0.55 * (1 - k) + wave, 0);
    // Towards whoever gets on, with a nod.
    this.head.rotation.set(0, 0.10 * k * (1 + Math.sin(time * 6)), -1.0 * k);
  }
}

/** Draws the inside of what he rides in. */
export class Cabin {
  /** Placed by the layer of Vehicles, like the section it is in. */
  readonly group = new THREE.Group();
  private made: { room: Room; seat: number } | null = null;
  private driver: Driver | null = null;
  private tunnel = new THREE.Group();
  private lamps = new THREE.Group();
  private rock = new THREE.MeshBasicMaterial({ color: 0x23262b, side: THREE.BackSide, transparent: true });
  private light = new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true });

  constructor() {
    this.group.matrixAutoUpdate = false;
    this.group.visible = false;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(90, 7.6, 5.2).translate(0, 0, 2.45), this.rock);
    shell.frustumCulled = false;
    for (let i = -5; i <= 5; i++) for (const y of [3.72, -3.72]) box(this.lamps, [i * 8 - 0.7, i * 8 + 0.7], [y - 0.05, y + 0.05], [2.5, 2.66], this.light);
    this.tunnel.add(shell, this.lamps);
  }

  /** Puts everything where it is now. */
  show(state: RoomState | null): void {
    this.group.visible = !!state;
    if (!state) return;
    const { room, seat } = state;
    if (this.made?.room !== room || Math.abs(this.made.seat - seat) > 0.001) this.make(room, seat);
    this.driver?.move(state.hello, state.time);
    this.tunnel.visible = state.tunnel > 0.01;
    this.rock.opacity = this.light.opacity = state.tunnel;
    this.lamps.position.x = -(state.m % 8);
  }

  /** Moves what is cut out of the side along with the group. */
  static cut(state: RoomState | null, matrix: THREE.Matrix4): void {
    if (!state) {
      for (const p of cutPlanes) p.set(up, 1e9);
      return;
    }
    const { room, open } = state;
    const { side, floor } = DOORS[room.model];
    const { doorTop, doorWide, window } = OPENINGS[room.model];
    const [x, half, low, high] = open === 'door' ? [room.door, doorWide / 2 - 0.05, floor, doorTop - 0.04] : [room.window, WINDOW_WIDE / 2, window[0] + 0.05, window[1] - 0.05];
    // Each points out of the box: ahead, behind, above, below, and in towards the middle.
    const faces: [number, number, number, number][] = [[1, 0, 0, x + half], [-1, 0, 0, half - x], [0, 0, 1, high], [0, 0, -1, -low], [0, -room.side, 0, -(side - 0.25)]];
    faces.forEach(([a, b, c, d], i) => cutPlanes[i].set(normal.set(a, b, c), -d).applyMatrix4(matrix));
  }

  private make(room: Room, seat: number): void {
    const { group } = this;
    group.traverse((o) => { if (o instanceof THREE.Mesh && !this.tunnel.getObjectById(o.id)) o.geometry.dispose(); });
    group.clear();
    this.made = { room, seat };
    const { side: out, floor } = DOORS[room.model];
    const { doorTop, doorWide, window: [low, high] } = OPENINGS[room.model];
    const wide = out - THICK;
    const top = Math.max(doorTop, high) + 0.08;
    const [back, front] = [-room.length / 2 + 0.25, room.length / 2 - (room.driver === null ? 0.25 : 0.55)];
    const near = room.side;

    // A little higher than the floor of the model, which would show through.
    box(group, [back, front], [-wide, wide], [floor - 0.04, floor + 0.015], FLOOR);
    box(group, [back, front], [-wide, wide], [top, top + 0.04], WALL);
    for (const y of [0.45, -0.45]) box(group, [back + 0.2, front - 0.3], [y - 0.06, y + 0.06], [top - 0.02, top], LAMP);

    for (const side of [1, -1]) {
      const doors = side === near || room.both ? room.doors : [];
      const y: [number, number] = side > 0 ? [wide, wide + 0.04] : [-wide - 0.04, -wide];
      // Between one door and the next: wall below and above the windows, and pillars.
      const edges = [back, ...[...doors].sort((a, b) => a - b).flatMap((d) => [d - doorWide / 2, d + doorWide / 2]), front];
      for (let i = 0; i < edges.length; i += 2) {
        const [a, b] = [Math.max(back, edges[i]), Math.min(front, edges[i + 1])];
        if (b - a < 0.05) continue;
        box(group, [a, b], y, [floor, low + 0.03], PANEL);
        box(group, [a, b], y, [high - 0.03, top], WALL);
        const n = Math.max(1, Math.round((b - a) / 1.6));
        for (let k = 0; k <= n; k++) {
          const x = a + ((b - a) * k) / n;
          // None in front of his nose.
          if (side === near && Math.abs(x - room.window) < WINDOW_WIDE / 2 - 0.03) continue;
          box(group, [Math.max(a, x - 0.05), Math.min(b, x + 0.05)], y, [low + 0.03, high - 0.03], WALL);
        }
      }
      for (const d of doors) if (d !== room.door || side !== near) box(group, [d - doorWide / 2, d + doorWide / 2], y, [floor, low], DARK);
    }
    for (const x of [back, front]) box(group, [x - 0.03, x + 0.03], [-wide, wide], [floor, room.driver !== null && x === front ? low : top], room.driver !== null && x === front ? DARK : PANEL);

    // The frame around his window, just proud of the side, and a gleam on what glass there is.
    const w = room.window;
    const face: [number, number] = near > 0 ? [out - 0.03, out + 0.035] : [-out - 0.035, -out + 0.03];
    const half = WINDOW_WIDE / 2;
    for (const [x, z] of [[[w - half - 0.05, w + half + 0.05], [low, low + 0.07]], [[w - half - 0.05, w + half + 0.05], [high - 0.07, high]], [[w - half - 0.05, w - half + 0.02], [low, high]], [[w + half - 0.02, w + half + 0.05], [low, high]]] as [[number, number], [number, number]][]) box(group, x, face, z, DARK);
    const gleam = new THREE.Shape([[-0.52, 0], [-0.40, 0], [-0.10, 1], [-0.22, 1]].map(([x, z]) => new THREE.Vector2(x, z * (high - low - 0.14))));
    const shine = new THREE.Mesh(new THREE.ShapeGeometry(gleam).rotateX(Math.PI / 2), SHINE);
    shine.position.set(w - 0.05, near * (out + 0.01), low + 0.07);
    shine.renderOrder = 4;
    shine.frustumCulled = false;
    group.add(shine);

    // Seats along both sides, clear of the doors; his own is at the window.
    const put = (x: number, side: number, z: number) => {
      const y = side * (wide - SEAT_IN + 0.02);
      box(group, [x - 0.22, x + 0.24], [y - 0.22, y + 0.22], [z - 0.09, z], SEAT);
      box(group, [x - 0.31, x - 0.21], [y - 0.22, y + 0.22], [z - 0.05, z + 0.52], SEAT_BACK);
      box(group, [x - 0.12, x + 0.12], [y - 0.10, y + 0.10], [floor, z - 0.09], DARK);
    };
    put(w, near, seat);
    for (const side of [1, -1])
      for (let n = -14; n <= 14; n++) {
        const x = w + n * 0.86;
        if ((side === near && n === 0) || x < back + 0.35 || x > front - 0.35) continue;
        // Nobody could see him over a seat right in front.
        if (side === near && n === 1) continue;
        if ((side === near || room.both) && room.doors.some((d) => Math.abs(d - x) < doorWide / 2 + 0.32)) continue;
        if (room.driver !== null && x > room.driver - 1.0) continue;
        put(x, side, floor + 0.42);
      }
    for (const d of room.doors) for (const e of [1, -1]) {
      const x = d + e * (doorWide / 2 + 0.12);
      if (x < back || x > front) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, top - floor, 10).rotateX(Math.PI / 2), POLE);
      pole.position.set(x, near * (wide - 0.42), (floor + top) / 2);
      pole.frustumCulled = false;
      group.add(pole);
    }

    this.driver = null;
    if (room.driver !== null) this.cab(room.driver, floor, top, wide);
    group.add(this.tunnel);
  }

  /** The driver at the front on the left, behind a glass screen with a door in it. */
  private cab(x: number, floor: number, top: number, wide: number): void {
    const { group } = this;
    this.driver = new Driver();
    this.driver.group.position.set(x, wide - 0.42, floor + 0.62);
    group.add(this.driver.group);
    box(group, [x - 0.2, x + 0.2], [wide - 0.62, wide - 0.22], [floor, floor + 0.5], DARK);
    const [a, b] = [x - 0.45, x + 0.62];
    const y = wide - 0.86;
    // Solid as far as the hip, glass from there up, in a dark frame.
    box(group, [a, b], [y - 0.02, y + 0.02], [floor, floor + 0.78], PANEL);
    box(group, [a - 0.02, a + 0.02], [y, wide], [floor, floor + 0.78], PANEL);
    for (const px of [a, b]) box(group, [px - 0.025, px + 0.025], [y - 0.03, y + 0.03], [floor, top - 0.25], DARK);
    for (const z of [floor + 0.79, top - 0.27]) {
      box(group, [a, b], [y - 0.035, y + 0.035], [z - 0.02, z + 0.02], DARK);
      box(group, [a - 0.02, a + 0.02], [y, wide], [z - 0.02, z + 0.02], DARK);
    }
    // The dashboard, and where tickets are checked.
    box(group, [x + 0.62, x + 0.95], [y, wide], [floor, floor + 0.95], DARK);
    box(group, [x + 0.05, x + 0.25], [y - 0.14, y - 0.03], [floor + 0.80, floor + 1.02], POLE);
    const pane = (geometry: THREE.BufferGeometry, material: THREE.Material, at: [number, number, number]) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(...at);
      m.renderOrder = 3;
      m.frustumCulled = false;
      group.add(m);
    };
    const tall = top - 0.29 - (floor + 0.81);
    const mid = floor + 0.81 + tall / 2;
    pane(new THREE.PlaneGeometry(b - a, tall).rotateX(Math.PI / 2), GLASS, [(a + b) / 2, y, mid]);
    pane(new THREE.PlaneGeometry(tall, wide - y).rotateY(Math.PI / 2), GLASS, [a, (y + wide) / 2, mid]);
    const slant = new THREE.Shape([[-0.30, -0.5], [-0.20, -0.5], [0.10, 0.5], [0, 0.5]].map(([px, z]) => new THREE.Vector2(px, z * tall)));
    pane(new THREE.ShapeGeometry(slant).rotateX(Math.PI / 2), SHINE, [(a + b) / 2 - 0.1, y - 0.01, mid]);
  }
}

const up = new THREE.Vector3(0, 0, 1);
const normal = new THREE.Vector3();
