import * as THREE from 'three';
import type { LonLat } from '../shared/types.ts';
import { FLOOR, onFlight, Way, type Flight } from '../shared/trindade.ts';
import { DIN, Display, inDin, type Board } from './display.ts';
import { Builder, drawing, DROP, EDGE, flight, rails, tunnel } from './station.ts';

/**
 * A station of the metro under the ground, the same one for all but Trindade. After photos of Bolhão and Marquês: two tracks between
 * two platforms, white tiles, and stairs up at both ends of each. Places are in metres from the middle between the tracks: x towards
 * the platform he is on, y to the left of that, and up from the platforms.
 */
export interface Halt {
  at: LonLat;
  /** Which way is away from the tracks, on his platform. */
  heading: number;
  name: string;
}
/** Metres from the middle to each track, to the edge of a platform and to the wall behind it, and to the tunnels at either end. */
export const TRACK = 1.85;
const SIDE = TRACK + EDGE;
const WALL = 9.2;
const END = 37;
/** How high its walls are and its ceiling in the middle, and the tiles on the walls. */
const [HIGH, CROWN, TILES] = [8, 8.8, 3.5];
/** The displays: how far along from the middle they hang, each below a sign with the name, and how high their lower edge is. */
const BOARDS = { along: 7.6, up: 2.7, wide: 4, x: 5.6 };

const up = (way: 1 | -1): Flight => ({
  foot: [WALL - 1.5, way * 9.5, 0], top: [WALL - 1.5, way * 20.5, FLOOR], half: 1.5,
  lanes: [{ kind: 'steps', left: way * 0.5, wide: 1.6 }, { kind: 'up', left: way * -0.85, wide: 1 }],
});
/** From a place on his platform to the top of the stairs at one end of it. */
export function wayUp(from: [x: number, y: number], end: 1 | -1): Way {
  const f = up(end);
  const { left } = f.lanes[1];
  const [x, y] = onFlight(f, 0, left);
  return new Way([[...from, 0], [x, y - end * 1.4, 0], onFlight(f, 0, left), onFlight(f, 1, left)]);
}

const NAVY = '#1e2242';

/** Upright tiles with a shine that is never quite the same. */
function tiles(): THREE.Texture {
  const art = drawing(512, 512, (c) => {
    c.fillStyle = '#b9bab1';
    c.fillRect(0, 0, 512, 512);
    const shades = ['#f1f1ea', '#e9e9e0', '#f6f6f1', '#e4e4da', '#eeeee6'];
    for (let row = 0; row < 6; row++) for (let i = 0; i < 8; i++) {
      c.fillStyle = shades[(row * 7 + i * 3 + ((row * i) % 4)) % 5];
      c.fillRect(i * 64 + 1.5, row * 85.34 + 1.5, 61, 82);
    }
  });
  art.wrapS = art.wrapT = THREE.RepeatWrapping;
  return art;
}

/** One platform with its track and its half of the ceiling. The other is the same, turned round. */
function half(sign: THREE.Texture): THREE.Group {
  const b = new Builder();
  b.floor([[0, -END], [SIDE, -END], [SIDE, END], [0, END]], 0.01 - DROP, 0x5b5d5b);
  for (let y = 0.4 - END; y < END; y += 0.75) b.box([TRACK, y, 0.01 - DROP], [2.3, 0.26, 0.05], 0x85857f);
  rails(b, [[TRACK, -END], [TRACK, END]], 0);
  b.wall([SIDE, -END], [SIDE, END], -DROP, 0, false, 0x6f7376);
  b.floor([[SIDE, -END], [WALL, -END], [WALL, END], [SIDE, END]], 0, 0xa3a39c);
  b.box([SIDE + 0.45, 0, 0], [0.14, END * 2, 0.012], 0xf5c518);
  for (let y = 3 - END; y < END; y += 4) b.box([(SIDE + WALL) / 2, y, 0], [WALL - SIDE, 0.02, 0.004], 0x8d8d87);

  b.wall([WALL, -END], [WALL, END], 0, TILES);
  b.wall([WALL, -END], [WALL, END], TILES, HIGH, false, 0xc9cac5);
  b.box([WALL - 0.06, 0, TILES], [0.14, END * 2, 0.16], 0x4a4f5c);
  b.box([WALL - 0.03, 0, 0], [0.06, END * 2, 0.14], 0x55585a);
  b.cover([0, END, CROWN], [WALL, END, HIGH], [WALL, -END, HIGH], [0, -END, CROWN], 0xb9bab6);
  // A row of lamps over the edge of the platform, and the wire over the track.
  b.box([SIDE + 0.5, 0, 4.66], [0.34, END * 2, 0.14], 0x6b6f74);
  for (let y = 1 - END; y < END - 1; y += 1.8) b.light([SIDE + 0.5, y, 4.65], [SIDE + 0.5, y + 1.45, 4.65], 0.2);
  for (let y = 4 - END; y < END; y += 11) b.box([SIDE + 0.5, y, 4.8], [0.05, 0.05, HIGH - 4.2], 0x6b6f74);
  for (const z of [5.1, 5.9]) b.box([TRACK, 0, z], [0.025, END * 2, 0.025], 0x2c2f33);
  for (let y = -24; y <= 24; y += 16) {
    b.box([0.1, y, 5], [0.14, 0.14, CROWN - 5], 0x4c5158);
    b.box([TRACK / 2 + 0.2, y, 5.5], [TRACK + 0.3, 0.06, 0.06], 0x4c5158);
  }

  // Seats along the wall, with a bin between them.
  for (const y of [-6.4, -2.6, 2.6, 6.4]) {
    b.box([WALL - 0.42, y, 0.38], [0.56, 2.5, 0.1], 0xd6d6cf);
    for (const s of [-0.85, 0.85]) b.box([WALL - 0.4, y + s, 0], [0.42, 0.3, 0.38], 0x9c9d98);
  }
  for (const y of [-28, 28]) b.box([WALL - 0.42, y, 0], [0.5, 3.2, 0.46], 0xc9c9c2);
  b.solid(new THREE.CylinderGeometry(0.22, 0.22, 0.85, 16).rotateX(Math.PI / 2).translate(WALL - 0.4, 0, 0.43), 0x85898c);

  // The name, white on dark blue.
  for (const y of [-31, -4.5, 4.5, 31]) {
    b.box([WALL - 0.08, y, 2.3], [0.16, 2.9, 0.78], 0x171a33);
    b.panel(sign, 2.84, 0.72, [WALL - 0.17, y, 2.69], 270);
  }

  for (const way of [1, -1] as const) {
    const f = up(way);
    flight(b, f, false, false);
    const [x0, foot, top, far] = [f.foot[0] - f.half, f.foot[1], f.top[1], f.top[1] + way * 3.5];
    // Under the stairs it is walled in, and at their top a landing leads out through the wall.
    const side = (ya: number, za: number, yb: number, zb: number) => {
      const [s, n, zs, zn] = way > 0 ? [ya, yb, za, zb] : [yb, ya, zb, za];
      b.wall([x0, s], [x0, n], 0, [zs, zn], false, 0xb4b6b3);
    };
    side(foot, 0, top, FLOOR - 0.3);
    side(top, FLOOR - 0.3, far, FLOOR - 0.3);
    b.box([f.foot[0], (top + far) / 2, FLOOR - 0.3], [f.half * 2, 3.5, 0.3], 0xa3a39c);
    if (way > 0) b.wall([WALL, far], [x0, far], 0, FLOOR, false, 0xb4b6b3);
    else b.wall([x0, far], [WALL, far], 0, FLOOR, false, 0xb4b6b3);
    b.pane([x0, top], [x0, far], FLOOR);
    b.pane([x0, far], [WALL, far], FLOOR);
    const long = Math.hypot(top - foot, FLOOR);
    const slope = Math.atan2(FLOOR, top - foot);
    b.clear(new THREE.BoxGeometry(0.03, long, 0.85).rotateX(slope).translate(x0 + 0.03, (foot + top) / 2, FLOOR / 2 + 0.55));
    b.solid(new THREE.BoxGeometry(0.06, long, 0.06).rotateX(slope).translate(x0 + 0.03, (foot + top) / 2, FLOOR / 2 + 1.02), 0xb9bec3);
    const [n, s] = [Math.max(top, far) - 0.5, Math.min(top, far) + 0.5];
    b.cover([WALL - 0.02, n, FLOOR], [WALL - 0.02, s, FLOOR], [WALL - 0.02, s, FLOOR + 2.3], [WALL - 0.02, n, FLOOR + 2.3], 0xf7f8f2);
    // The way out, in green.
    b.box([x0 + 0.4, foot - way * 0.5, 2.95], [0.5, 0.08, 0.34], 0x1f9a6a);
  }
  return b.done(tiles());
}

/** Draws the name on a sign. */
function write(c: CanvasRenderingContext2D, name: string): void {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = NAVY;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#f4f3ec';
  c.font = `700 ${h * 0.5}px ${DIN}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(name, w / 2, h * 0.53, w * 0.92);
}

export class Underground {
  readonly group = new THREE.Group();
  private sign: THREE.CanvasTexture | null = null;
  private display = new Display();
  private said = '';

  /** `board` is what the displays over both platforms say. */
  show(halt: Halt | null, board?: Board): void {
    this.group.visible = !!halt;
    if (!halt) return;
    if (!this.sign) this.build();
    if (halt.name !== this.said) {
      write((this.sign!.image as HTMLCanvasElement).getContext('2d')!, (this.said = halt.name));
      this.sign!.needsUpdate = true;
    }
    if (board) this.display.say(board);
  }

  private build(): void {
    const sign = this.sign = drawing(1024, 260, () => {});
    const one = half(sign);
    const other = one.clone();
    other.rotation.z = Math.PI;
    const b = new Builder();
    tunnel(b, [[0, END], [0, END + 110]], [WALL, -WALL], CROWN);
    tunnel(b, [[0, -END], [0, -END - 110]], [WALL, -WALL], CROWN);
    const { along, up: low, wide, x } = BOARDS;
    for (const way of [1, -1]) {
      const top = this.display.hang(b, wide, [x, way * along, low], 0, HIGH + 0.3);
      b.box([x, way * along, top + 0.12], [2.9, 0.16, 0.78], 0x171a33);
      for (const facing of [0, 180]) b.panel(sign, 2.84, 0.72, [x, way * along + (facing ? -0.09 : 0.09), top + 0.51], facing);
    }
    this.group.add(one, other, b.done());
    // Drawn again in the right letters once they are there.
    void inDin.then(() => (this.said = ''));
  }
}
