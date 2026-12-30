import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FLIGHTS, FLOOR, HALL, LANE, onFlight, VALIDATORS, WIDE, type Flight, type Place } from '../shared/trindade.ts';
import { inkOn } from './overlay.ts';

type Flat = [x: number, y: number];
const TOP = FLOOR * 2;
/** Metres of a room's height, and of the hall over the tracks of line D. */
const ROOM = 3.1;
const BOX = 9.2;
const WHITE = 0xe9ebea;
const GRANITE = 0x9b9ea1;
const STONE = 0x6f7376;
const STEEL = 0xb9bec3;
const YELLOW = 0xf5c518;
/** Platforms of line D, from south to north. */
const [SOUTH, NORTH] = [-23, 69];
/** The backs of its two platforms. */
const [BACK1, BACK2] = [-26.1, -39.95];
/** Metres from the middle of a track to the edge of its platform. */
const EDGE = 1.42;

/** Upstairs: the tracks of platforms 1, 2 and 3, where trains stand. */
const TRACK1: Flat[] = [[13.5, -19], [9.7, 9], [3.6, 50], [0.2, 75]];
const TRACK2: Flat[] = [[10.5, -19], [6.8, 8.5], [0.6, 50], [-2.2, 69]];
const TRACK3: Flat[] = [[-4, 3.2], [-4.6, 7.5], [-9, 36], [-14.3, 71]];
const beside = (line: Flat[], by: number): Flat[] => line.map(([x, y]) => [x + by, y + by * 0.15]);

/** Which lines leave from a platform, and where to. */
const SIGNS = {
  up1: { mark: 'Cais 1', lines: 'ABCEF', to: 'Matosinhos · Póvoa · ISMAI · Aeroporto' },
  up2: { mark: 'Cais 2', lines: 'ABCEF', to: 'Estádio do Dragão · Campanhã · Fânzeres' },
  up3: { mark: 'Cais 3', lines: 'E', to: 'Aeroporto' },
  down1: { mark: 'Cais 1', lines: 'D', to: 'Hospital São João' },
  down2: { mark: 'Cais 2', lines: 'D', to: "Santo Ovídio · Vila d'Este" },
};
const COLORS: Record<string, string> = { A: '#199FDA', B: '#C63920', C: '#A3BE31', D: '#EBBC14', E: '#736EB0', F: '#EE731C' };

/** Gathers shapes by what they are made of, so that all of it is drawn in a few goes. */
class Builder {
  readonly group = new THREE.Group();
  private solids: THREE.BufferGeometry[] = [];
  private lights: THREE.BufferGeometry[] = [];
  private glass: THREE.BufferGeometry[] = [];
  private tiles: THREE.BufferGeometry[] = [];

  private static paint(g: THREE.BufferGeometry, color: number): THREE.BufferGeometry {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(color);
    const n = flat.attributes.position.count;
    flat.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3));
    return flat;
  }

  /** A face with four corners, seen from the side on which they run anticlockwise. */
  private static face(a: Place, b: Place, c: Place, d: Place, tile = 1): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([a, b, c, a, c, d].flat()), 3));
    const u = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / tile;
    const v = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / tile;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, u, 0, u, v, 0, 0, u, v, 0, v]), 2));
    g.computeVertexNormals();
    return g;
  }

  solid(g: THREE.BufferGeometry, color: number): void {
    this.solids.push(Builder.paint(g, color));
  }

  face(a: Place, b: Place, c: Place, d: Place, color: number): void {
    this.solid(Builder.face(a, b, c, d), color);
  }

  box([x, y, z]: Place, [w, d, h]: Place, color: number, turn = 0): void {
    this.solid(new THREE.BoxGeometry(w, d, h).rotateZ(turn).translate(x, y, z + h / 2), color);
  }

  /** A tiled wall, seen only from its left as one goes from `a` to `b`, so that nothing hides the inside from outside. */
  wall([ax, ay]: Flat, [bx, by]: Flat, low: number, high: number | [number, number], tiled = true, color = WHITE): void {
    const [ha, hb] = typeof high === 'number' ? [high, high] : high;
    const corners: [Place, Place, Place, Place] = [[bx, by, low], [ax, ay, low], [ax, ay, ha], [bx, by, hb]];
    if (tiled) this.tiles.push(Builder.paint(Builder.face(...corners, 1.2), color));
    else this.face(...corners, color);
  }

  light(a: Place, b: Place, wide = 0.2): void {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(dx, dy);
    const [nx, ny] = [(-dy / long) * wide / 2, (dx / long) * wide / 2];
    this.lights.push(Builder.paint(Builder.face([a[0] + nx, a[1] + ny, a[2]], [b[0] + nx, b[1] + ny, b[2]], [b[0] - nx, b[1] - ny, b[2]], [a[0] - nx, a[1] - ny, a[2]]), 0xffffff));
  }

  /** A pane of glass with a rail on it. */
  pane([ax, ay]: Flat, [bx, by]: Flat, low: number, high = 1.05): void {
    const long = Math.hypot(bx - ax, by - ay);
    const turn = Math.atan2(by - ay, bx - ax);
    const [x, y] = [(ax + bx) / 2, (ay + by) / 2];
    this.glass.push(Builder.paint(new THREE.BoxGeometry(long, 0.03, high).rotateZ(turn).translate(x, y, low + high / 2), 0xbfe0e2));
    this.box([x, y, low + high], [long, 0.06, 0.05], STEEL, turn);
  }

  /** A floor with holes in it. */
  floor(outline: Flat[], z: number, color: number, holes: Flat[][] = []): void {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(...holes.map((o) => new THREE.Path(o.map(([x, y]) => new THREE.Vector2(x, y)))));
    this.solid(new THREE.ShapeGeometry(shape).translate(0, 0, z), color);
  }

  /** The other side of a floor. */
  ceiling([x0, y0]: Flat, [x1, y1]: Flat, z: number): void {
    this.cover([x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]);
  }

  /** A ceiling with any four corners. Light from above would leave it dark. */
  cover(a: Place, b: Place, c: Place, d: Place, color = 0xcfd2d1): void {
    this.lights.push(Builder.paint(Builder.face(a, b, c, d), color));
  }

  panel(texture: THREE.Texture, wide: number, high: number, at: Place, facing: number): void {
    // `facing` is in degrees clockwise from north.
    const g = new THREE.PlaneGeometry(wide, high).rotateX(Math.PI / 2).rotateZ(Math.PI - (facing * Math.PI) / 180).translate(...at);
    this.group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture })));
  }

  done(): THREE.Group {
    const add = (list: THREE.BufferGeometry[], m: THREE.Material) => {
      if (!list.length) return;
      for (const g of list) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      for (const g of list) g.dispose();
    };
    add(this.solids, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.03 }));
    add(this.tiles, new THREE.MeshLambertMaterial({ vertexColors: true, map: tileArt() }));
    add(this.lights, new THREE.MeshBasicMaterial({ vertexColors: true }));
    add(this.glass, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false }));
    return this.group;
  }
}

function drawing(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [w, h];
  draw(canvas.getContext('2d')!);
  const art = new THREE.CanvasTexture(canvas);
  art.colorSpace = THREE.SRGBColorSpace;
  art.anisotropy = 8;
  art.generateMipmaps = true;
  return art;
}

/** White tiles, laid like bricks. */
function tileArt(): THREE.Texture {
  const art = drawing(256, 256, (c) => {
    c.fillStyle = '#c9cdcc';
    c.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 8; row++) for (let i = -1; i < 4; i++) {
      c.fillStyle = ['#ffffff', '#fafbfa', '#f4f6f5'][(row * 5 + i + 1) % 3];
      c.fillRect(i * 64 + (row % 2) * 32 + 1, row * 32 + 1, 62, 30);
    }
  });
  art.wrapS = art.wrapT = THREE.RepeatWrapping;
  return art;
}

const FONT = "'Segoe UI', system-ui, sans-serif";
/** A hanging sign: the platform, its lines and where they go. */
const signArt = ({ mark, lines, to }: (typeof SIGNS)[keyof typeof SIGNS], arrow: string) => drawing(1024, 160, (c) => {
  c.fillStyle = '#f3f4f3';
  c.fillRect(0, 0, 1024, 160);
  c.textBaseline = 'middle';
  c.fillStyle = '#16191d';
  c.fillRect(0, 0, 250, 160);
  c.fillStyle = '#fff';
  c.font = `700 56px ${FONT}`;
  c.fillText(`${arrow} ${mark}`, 14, 84, 228);
  let x = 296;
  c.textAlign = 'center';
  for (const l of lines) {
    c.beginPath();
    c.arc(x, 46, 30, 0, 7);
    c.fillStyle = COLORS[l];
    c.fill();
    c.fillStyle = inkOn(COLORS[l]);
    c.font = `700 40px ${FONT}`;
    c.fillText(l, x, 49);
    x += 72;
  }
  c.textAlign = 'left';
  c.fillStyle = '#16191d';
  c.font = `600 40px ${FONT}`;
  c.fillText(to, 268, 118, 740);
});
const nameArt = () => drawing(512, 96, (c) => {
  c.fillStyle = '#1c2a6b';
  c.fillRect(0, 0, 512, 96);
  c.fillStyle = '#fff';
  c.font = `700 56px ${FONT}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('Trindade', 256, 50);
});

const lift = (p: Place, by: number): Place => [p[0], p[1], p[2] + by];

/** Steps on the left and an escalator on the right, on the way up, between two walls. `roof` closes it above. */
function flight(b: Builder, f: Flight, roof: boolean): void {
  const half = WIDE / 2;
  const n = 32;
  const rise = FLOOR / n;
  const run = Math.hypot(f.top[0] - f.foot[0], f.top[1] - f.foot[1]) / n;
  const turn = Math.atan2(f.top[1] - f.foot[1], f.top[0] - f.foot[0]);
  const step = half - 0.05 - (LANE * 2 - half);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = onFlight(f, (i + 0.5) / n, LANE);
    const edge = i === 0 || i === n - 1 || i === n / 2;
    b.box([x, y, z - rise * 1.5], [run + 0.02, step, rise * 2], i % 2 ? STONE : 0x7b7f82, turn);
    if (edge) {
      const [ex, ey] = onFlight(f, (i + 0.12) / n, LANE);
      b.box([ex, ey, z + rise / 2], [0.09, step, 0.012], YELLOW, turn);
    }
    const [mx, my] = onFlight(f, (i + 0.5) / n, -1.35);
    b.box([mx, my, z - rise * 1.5], [run + 0.02, 0.9, rise * 2], i % 2 ? 0x2a2d30 : 0x3b3f43, turn);
  }
  const slope = Math.atan2(FLOOR, run * n);
  const bar = (left: number, up: number, thick: number, high: number, color: number) => {
    const mid = onFlight(f, 0.5, left);
    b.solid(new THREE.BoxGeometry((run * n) / Math.cos(slope), thick, high).rotateY(-slope).rotateZ(turn).translate(mid[0], mid[1], mid[2] + up), color);
  };
  for (const left of [-0.8, -1.9]) {
    bar(left, 0.42, 0.05, 0.85, 0xa7adb2);
    bar(left, 0.9, 0.1, 0.09, 0x141619);
  }
  bar(half - 0.12, 0.92, 0.05, 0.05, STEEL);
  // Walls that follow the stairs, and a sloping ceiling with a light along it.
  const side = (left: number): [Place, Place] => [onFlight(f, 0, left), onFlight(f, 1, left)];
  const [l0, l1] = side(half);
  const [r0, r1] = side(-half);
  const over = roof ? ROOM : 0;
  const upper = (p: Place) => (roof ? p[2] + over : f.top[2]);
  b.wall([l1[0], l1[1]], [l0[0], l0[1]], f.foot[2], [upper(l1), upper(l0)]);
  b.wall([r0[0], r0[1]], [r1[0], r1[1]], f.foot[2], [upper(r0), upper(r1)]);
  if (!roof) return;
  b.cover(lift(l0, over), lift(l1, over), lift(r1, over), lift(r0, over));
  b.light(lift(onFlight(f, 0, half - 0.25), over - 0.02), lift(onFlight(f, 1, half - 0.25), over - 0.02));
}

/** A grey post with a yellow reader. */
function validator(b: Builder, x: number, y: number, z: number, facing: 1 | -1): void {
  b.box([x, y, z], [0.12, 0.16, 1.12], 0x8d9398);
  b.box([x - 0.03 * facing, y, z + 0.95], [0.2, 0.22, 0.36], 0x2b2f33);
  b.box([x - 0.14 * facing, y, z + 1.0], [0.03, 0.17, 0.2], YELLOW);
  b.box([x - 0.14 * facing, y, z + 1.22], [0.03, 0.1, 0.05], 0x29c46a);
}

function rails(b: Builder, line: Flat[], z: number): void {
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1], line[i]];
    const turn = Math.atan2(by - ay, bx - ax);
    const long = Math.hypot(bx - ax, by - ay);
    for (const o of [-0.75, 0.75]) b.box([(ax + bx) / 2 - Math.sin(turn) * o, (ay + by) / 2 + Math.cos(turn) * o, z - DROP + 0.02], [long + 0.1, 0.07, 0.08], 0x8a8f94, turn);
  }
}

/** How much higher than the street, and so the tracks, the platforms are. */
export const DROP = 0.265;

/** The middle between line D's two tracks, from either end of the platforms on into the tunnels. */
const TO_SOUTH: Flat[] = [[-33.05, SOUTH], [-33.05, -53], [-34.2, -73], [-36.2, -93], [-40.2, -113], [-46.2, -132], [-53.3, -150]];
const TO_NORTH: Flat[] = [[-33, NORTH], [-32.85, 107], [-32.8, 170]];
/** From the middle of a tunnel to its walls, up to where its vault begins and up to its crown. */
const VAULT = { half: 3.95, spring: 3.3, crown: 5.9 };
/** Its walls and vault, from the right to the left of whoever goes in. */
const ARCH: Flat[] = [[VAULT.half, -DROP], [VAULT.half, 1.6], ...Array.from({ length: 13 }, (_, i): Flat => {
  const a = (i / 12) * Math.PI;
  return [Math.cos(a) * VAULT.half, VAULT.spring + Math.sin(a) * (VAULT.crown - VAULT.spring)];
}), [-VAULT.half, 1.6], [-VAULT.half, -DROP]];
/** Metres between its lamps. */
const LAMPS = 12;

/** A tunnel for both tracks, from its mouth at the end of the platforms to where it is too dark to see. */
function tunnel(b: Builder, middle: Flat[]): void {
  // A ring every few metres, square to the way it goes.
  const cum = middle.map((_, i) => middle.slice(1, i + 1).reduce((sum, p, k) => sum + Math.hypot(p[0] - middle[k][0], p[1] - middle[k][1]), 0));
  const long = cum[cum.length - 1];
  const at = (m: number): Flat => {
    const i = Math.max(1, cum.findIndex((c) => c >= m - 1e-6));
    const f = (m - cum[i - 1]) / (cum[i] - cum[i - 1]);
    return [middle[i - 1][0] + (middle[i][0] - middle[i - 1][0]) * f, middle[i - 1][1] + (middle[i][1] - middle[i - 1][1]) * f];
  };
  const step = LAMPS / 4;
  const count = Math.floor(long / step);
  const rings = Array.from({ length: count + 1 }, (_, i) => {
    const [p, q] = [at(Math.max(0, i * step - 2)), at(Math.min(long, i * step + 2))];
    const reach = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const right: Flat = i ? [(q[1] - p[1]) / reach, -(q[0] - p[0]) / reach] : [Math.sign(q[1] - p[1]), 0];
    const [x, y] = at(i * step);
    return (side: number, up: number): Place => [x + right[0] * side, y + right[1] * side, up];
  });
  const shade = (color: number, light: number) => new THREE.Color(color).multiplyScalar(light).getHex();
  const { half } = VAULT;
  for (let i = 0; i < count; i++) {
    const [near, far] = [rings[i], rings[i + 1]];
    // Darker the farther in, but for the light around each lamp.
    const deep = 1 - 0.8 * Math.min(1, (i * step) / 100);
    const lit = i % 4 === 1 || i % 4 === 2;
    const light = deep * (lit ? 1 : 0.72);
    for (let k = 1; k < ARCH.length; k++) {
      const [[s0, u0], [s1, u1]] = [ARCH[k - 1], ARCH[k]];
      const above = Math.max(0, (u0 + u1) / 2 - 2.6) / 3.3;
      b.cover(far(s0, u0), near(s0, u0), near(s1, u1), far(s1, u1), shade(u1 <= 1.6 && u0 <= 1.6 ? 0x858a8c : 0xa9adab, light * (1 - 0.45 * above)));
    }
    b.cover(near(-half, 0.01 - DROP), near(half, 0.01 - DROP), far(half, 0.01 - DROP), far(-half, 0.01 - DROP), shade(0x4b4f52, light));
    for (const side of [1, -1]) {
      // A ledge to walk on, and the two rails.
      const [inner, outer] = [side * (half - 0.55), side * half];
      const [l, r] = side > 0 ? [inner, outer] : [outer, inner];
      b.cover(near(l, 0.35), near(r, 0.35), far(r, 0.35), far(l, 0.35), shade(0x9b9ea1, light));
      const [a, c] = side > 0 ? [near, far] : [far, near];
      b.cover(c(inner, -DROP), a(inner, -DROP), a(inner, 0.35), c(inner, 0.35), shade(0x6f7376, light));
      for (const o of [-0.75, 0.75]) {
        const rail = side * 1.85 + o;
        b.cover(near(rail - 0.05, 0.08 - DROP), near(rail + 0.05, 0.08 - DROP), far(rail + 0.05, 0.08 - DROP), far(rail - 0.05, 0.08 - DROP), shade(0xb4babf, light));
      }
      if (i % 4 !== 1) continue;
      const lamp = side * (half - 0.06);
      b.cover(c(lamp, 2.55), a(lamp, 2.55), a(lamp, 2.75), c(lamp, 2.75), 0xfff3d6);
    }
  }
  const last = rings[count];
  b.cover(last(-half, -DROP), last(half, -DROP), last(half, VAULT.crown), last(-half, VAULT.crown), 0x15171a);

  // The wall around its mouth, with a rim.
  const [mx, my] = middle[0];
  const north = middle[1][1] > my;
  const outline = (by: number) => ARCH.map(([x, up]) => new THREE.Vector2(x === 0 ? 0 : x + Math.sign(x) * by, up + (up > VAULT.spring ? by : 0)));
  // Drawn facing south, and turned round for the other end.
  const [left, right] = north ? [BACK2 - mx, BACK1 - mx] : [mx - BACK1, mx - BACK2];
  const face = new THREE.Shape([[left, -DROP], [right, -DROP], [right, BOX], [left, BOX]].map(([x, y]) => new THREE.Vector2(x, y)));
  face.holes.push(new THREE.Path(outline(0)));
  const rim = new THREE.Shape([...outline(0.4), ...outline(0).reverse()]);
  const put = (shape: THREE.Shape, out: number, color: number) =>
    b.solid(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, -out, 0).rotateZ(north ? 0 : Math.PI).translate(mx, my, 0), color);
  put(face, 0, 0xc4c8c7);
  put(rim, 0.03, STONE);
}

/** Line D's platforms and the hall above them. */
function downstairs(): THREE.Group {
  const b = new Builder();
  const [e1, e2] = [-31.2 + EDGE, -34.9 - EDGE];
  b.floor([[e2, SOUTH], [e1, SOUTH], [e1, NORTH], [e2, NORTH]], -DROP + 0.01, 0x54585b);
  rails(b, [[-31.2, SOUTH], [-31.2, NORTH]], 0);
  rails(b, [[-34.9, SOUTH], [-34.9, NORTH]], 0);
  b.floor([[e1, SOUTH], [BACK1, SOUTH], [BACK1, NORTH], [e1, NORTH]], 0, GRANITE);
  b.floor([[BACK2, SOUTH], [e2, SOUTH], [e2, NORTH], [BACK2, NORTH]], 0, GRANITE);
  b.wall([e1, SOUTH], [e1, NORTH], -DROP, 0, false, STONE);
  b.wall([e2, NORTH], [e2, SOUTH], -DROP, 0, false, STONE);
  for (const x of [e1 + 0.45, e2 - 0.45]) b.box([x, (SOUTH + NORTH) / 2, 0], [0.12, NORTH - SOUTH, 0.012], YELLOW);

  /** A wall along a line from south to north, with doorways in it. */
  const back = (x: number, gaps: [number, number][], left: boolean) => {
    const piece = (a: number, c: number, low: number, high: number) => (left ? b.wall([x, a], [x, c], low, high) : b.wall([x, c], [x, a], low, high));
    let y = SOUTH;
    for (const [from, to] of gaps) {
      piece(y, from, 0, BOX);
      // The hall goes through higher up than the stairs.
      const hall = from === HALL.south;
      if (hall) piece(from, to, 0, FLOOR - 0.35);
      piece(from, to, hall ? FLOOR + ROOM : ROOM, BOX);
      y = to;
    }
    piece(y, NORTH, 0, BOX);
  };
  const { D1north, D1south, D2 } = FLIGHTS;
  const LANDING = 3.2;
  back(BACK1, [[-0.4 - LANDING, -0.4], [HALL.south, HALL.north], [36.3, 36.3 + LANDING]], true);
  back(BACK2, [[HALL.south, HALL.north], [36.6, 36.6 + LANDING]], false);
  // Landings at the feet of the stairs.
  for (const [f, way] of [[D1north, 1], [D1south, -1], [D2, 1]] as const) {
    const [x, y] = f.foot;
    const far = y + LANDING * way;
    const [s, n] = [Math.min(y, far), Math.max(y, far)];
    b.floor([[x - 2, s], [x + 2, s], [x + 2, n], [x - 2, n]], 0, GRANITE);
    b.ceiling([x - 2, s], [x + 2, n], ROOM);
    if (way > 0) b.wall([x + 2, far], [x - 2, far], 0, ROOM);
    else b.wall([x - 2, far], [x + 2, far], 0, ROOM);
    if (x > -30) b.wall([x + 2, s], [x + 2, n], 0, ROOM);
    else b.wall([x - 2, n], [x - 2, s], 0, ROOM);
    b.light([x, s + 0.4, ROOM - 0.02], [x, n - 0.4, ROOM - 0.02]);
    flight(b, f, true);
  }
  // The box around the tracks, with the mouths of the tunnels.
  b.ceiling([BACK2, SOUTH], [BACK1, NORTH], BOX);
  tunnel(b, TO_SOUTH);
  tunnel(b, TO_NORTH);
  for (const x of [-28.6, -37.6]) for (const [s, n] of [[SOUTH, HALL.south - 1], [HALL.north + 1, NORTH]]) b.light([x, s, 4.6], [x, n, 4.6], 0.28);
  for (const y of [-14, 8, 30, 52]) {
    b.panel(nameArt(), 2.6, 0.5, [BACK1 - 0.03, y, 2.3], 270);
    b.panel(nameArt(), 2.6, 0.5, [BACK2 + 0.03, y, 2.3], 90);
  }
  for (const y of [-12, 12, 46]) for (const x of [BACK1 - 0.35, BACK2 + 0.35]) b.box([x, y, 0.3], [0.5, 3.4, 0.14], 0xd4d7d8);

  // The hall: over the tracks it is a bridge with glass sides.
  const z = FLOOR;
  const { west, east, south, north } = HALL;
  b.floor([[west, south], [east, south], [east, north], [west, north]], z, GRANITE);
  b.ceiling([BACK2, south], [BACK1, north], z - 0.35);
  b.ceiling([west, south], [east, north], z + ROOM);
  for (const [y, way] of [[south, 1], [north, -1]] as const) {
    // Openings from west to east, where stairs come in.
    const doors: Flat[] = (way > 0 ? [D1south.top, FLIGHTS[3].foot, FLIGHTS[2].foot, FLIGHTS[1].foot] : [D2.top, D1north.top]).map(([x]) => [x - 2, x + 2]);
    if (way > 0) doors[1] = [-20.6, -16.6];
    const piece = (a: number, c: number) => {
      if (c - a < 0.05) return;
      const [from, to]: [Flat, Flat] = way > 0 ? [[a, y], [c, y]] : [[c, y], [a, y]];
      b.wall(from, to, z, z + ROOM);
    };
    let x = west;
    for (const [from, to] of [...doors, [BACK2, BACK1] as Flat].sort((p, q) => p[0] - q[0])) {
      piece(x, Math.max(x, from));
      x = Math.max(x, to);
    }
    piece(x, east);
    b.pane([BACK2, y], [BACK1, y], z, 1.1);
    b.pane([BACK2, y], [BACK1, y], z + 1.15, ROOM - 1.2);
  }
  b.wall([west, north], [west, south], z, z + ROOM);
  b.wall([east, south], [east, north], z, z + ROOM);
  for (const y of [19.3, 20.5]) b.light([west + 1, y, z + ROOM - 0.02], [east - 1, y, z + ROOM - 0.02], 0.16);
  // The passage to the stairs of platform 3.
  const passage: Flat[] = [[-20.6, south], [-16.65, 2.45], [-12.7, 3.5], [-16.6, south]];
  b.floor(passage, z, GRANITE);
  b.wall(passage[0], passage[1], z, z + ROOM);
  b.wall(passage[2], passage[3], z, z + ROOM);
  b.cover([...passage[0], z + ROOM], [...passage[3], z + ROOM], [...passage[2], z + ROOM], [...passage[1], z + ROOM]);
  for (const k of [1, 2, 3] as const) {
    flight(b, FLIGHTS[k], true);
    // Daylight at the top.
    const f = FLIGHTS[k];
    const [l, r] = [onFlight(f, 1, 2), onFlight(f, 1, -2)];
    b.face([l[0], l[1], TOP - 1], [r[0], r[1], TOP - 1], [r[0], r[1], TOP + ROOM], [l[0], l[1], TOP + ROOM], 0xffffff);
  }
  for (const x of VALIDATORS.rows) for (const off of VALIDATORS.off) validator(b, x, (south + north) / 2 + off, z, off < 0 ? 1 : -1);
  // Lockers and ticket machines, as there are.
  b.box([-9.5, north - 0.4, z], [5, 0.7, 2.1], 0xc3c7ca);
  b.box([-9.5, north - 0.4, z + 2.1], [5, 0.72, 0.4], 0x1c2a9b);
  for (const x of [1.2, 2.5, 3.8]) {
    b.box([x + 2.6, south + 0.35, z], [0.9, 0.6, 1.9], 0x1c2a6b);
    b.box([x + 2.6, south + 0.66, z + 1.15], [0.45, 0.03, 0.35], 0x9fd8ff);
  }
  const sign = (s: keyof typeof SIGNS, arrow: string, x: number, y: number, facing: number) => b.panel(signArt(SIGNS[s], arrow), 3.4, 0.53, [x, y, z + ROOM - 0.42], facing);
  sign('up1', '↑', 13.3, south + 0.1, 0);
  sign('up2', '↑', -1.3, south + 0.1, 0);
  sign('up3', '↑', -18.6, south + 0.1, 0);
  sign('down1', '↓', -24.1, north - 0.1, 180);
  sign('down1', '↓', -24.1, south + 0.1, 0);
  sign('down2', '↓', -42, north - 0.1, 180);
  return b.done();
}

/** Platforms 1, 2 and 3. */
function upstairs(): THREE.Group {
  const b = new Builder();
  const z = TOP;
  const hole = (f: Flight): Flat[] => ([[0, 2], [1, 2], [1, -2], [0, -2]] as const).map(([p, left]) => onFlight(f, p, left).slice(0, 2) as unknown as Flat);
  const one: Flat[] = [...beside(TRACK1, EDGE), [5.8, 75.8], [9.6, 51], [13.2, 51.5], [20.6, 4.5], [23.8, -16.7], [15.5, -18.2]];
  const west2 = beside(TRACK2, -EDGE);
  const east3 = beside(TRACK3, EDGE);
  const west3 = beside(TRACK3, -EDGE);
  const two: Flat[] = [...west2, [-12.4, 70.5], ...[...east3].reverse().slice(1), [-2.6, 1.7], [-5.5, 1.7], ...west3.slice(1), [-20, 70], [-13.6, 36], [-10.6, 12], [-20, 9], [-17, -5.8], [-14.7, -13.2], [-11.9, -22], [4.3, -19.8]];
  // Tracks lie at the level of the street.
  const bed = (line: Flat[]) => {
    const [l, r] = [beside(line, -EDGE), beside(line, EDGE)];
    b.floor([...r, ...l.reverse()], z - DROP + 0.01, 0x54585b);
    rails(b, line, z);
  };
  for (const line of [TRACK1, TRACK2, TRACK3]) bed(line);
  const edge = (line: Flat[], side: 1 | -1) => {
    const at = beside(line, EDGE * side);
    const mark = beside(line, (EDGE + 0.45) * side);
    for (let i = 1; i < at.length; i++) {
      if (side > 0) b.wall(at[i - 1], at[i], z - DROP, z, false, STONE);
      else b.wall(at[i], at[i - 1], z - DROP, z, false, STONE);
      const [[ax, ay], [bx, by]] = [mark[i - 1], mark[i]];
      b.box([(ax + bx) / 2, (ay + by) / 2, z], [Math.hypot(bx - ax, by - ay), 0.12, 0.012], YELLOW, Math.atan2(by - ay, bx - ax));
    }
  };
  b.floor(one, z, GRANITE, [hole(FLIGHTS[1])]);
  b.floor(two, z, GRANITE, [hole(FLIGHTS[2]), hole(FLIGHTS[3])]);
  edge(TRACK1, 1);
  edge(TRACK2, -1);
  edge(TRACK3, 1);
  edge(TRACK3, -1);
  for (const k of [1, 2, 3] as const) {
    const f = FLIGHTS[k];
    flight(b, f, false);
    // What one sees of the hall at the bottom.
    const [l, r] = [onFlight(f, 0, 2), onFlight(f, 0, -2)];
    const flat = (p: Place): Flat => [p[0], p[1]];
    const far = (left: number): Place => { const [x, y] = onFlight(f, -0.42, left); return [x, y, FLOOR]; };
    const at = (p: Place, up: number): Place => [p[0], p[1], FLOOR + up];
    const [fl, fr] = [far(4), far(-4)];
    const [nl, nr] = [onFlight(f, 0, 4), onFlight(f, 0, -4)];
    b.face(fl, fr, nr, nl, GRANITE);
    b.cover(at(nl, ROOM), at(nr, ROOM), at(fr, ROOM), at(fl, ROOM));
    b.wall(flat(l), flat(r), FLOOR + ROOM, TOP);
    b.wall(flat(fl), flat(fr), FLOOR, FLOOR + ROOM);
    b.wall(flat(fr), flat(nr), FLOOR, FLOOR + ROOM);
    b.wall(flat(nl), flat(fl), FLOOR, FLOOR + ROOM);
    const [l1, r1] = [onFlight(f, 1, 2), onFlight(f, 1, -2)];
    b.pane(flat(l), flat(l1), z);
    b.pane(flat(r), flat(r1), z);
    b.pane(flat(l), flat(r), z);
  }
  // What is below the street is seen through the openings only: the ground hides the rest, though it draws nothing itself.
  const ground = new THREE.Shape(([[-150, -150], [150, -150], [150, 150], [-150, 150]] as Flat[]).map(([x, y]) => new THREE.Vector2(x, y)));
  for (const k of [1, 2, 3] as const) ground.holes.push(new THREE.Path(hole(FLIGHTS[k]).map(([x, y]) => new THREE.Vector2(x, y))));
  const cover = new THREE.Mesh(new THREE.ShapeGeometry(ground).translate(0, 0, z - DROP - 0.02), new THREE.MeshBasicMaterial({ colorWrite: false }));
  cover.renderOrder = -1;
  b.group.add(cover);
  // The wall behind platform 1, seen from the tracks.
  b.wall([20.6, 4.5], [13.2, 51.5], z, z + 3.4);
  b.wall([13.2, 51.5], [9.6, 51], z, z + 3.4);
  for (const f of [0.12, 0.5, 0.85]) b.panel(nameArt(), 2.6, 0.5, [20.55 - 7.4 * f, 4.5 + 47 * f, z + 2.3], 261);
  // Round columns, benches and the orange buffers of platform 3.
  for (const [x, y] of [[1.6, 21], [-1.6, 41], [-4.5, 58], [2.4, -5]]) {
    b.solid(new THREE.CylinderGeometry(0.42, 0.42, 3.4, 24).rotateX(Math.PI / 2).translate(x, y, z + 1.7), 0xcfd3d5);
    b.box([x, y + 1.6, z], [0.55, 1.9, 0.44], STEEL, 0.15);
  }
  b.box([-4.05, 3.7, z - DROP], [2, 0.5, 1.1], 0xe8661b);
  b.box([-4.05, 4.1, z + 0.45], [2.2, 0.25, 0.3], 0x202326);
  for (const [x, y] of [[-7.6, -3.4], [-1.6, -4.2], [3.6, -3.6], [17.8, 2], [9.4, 37.2]]) validator(b, x, y, z, 1);
  b.panel(signArt(SIGNS.up1, ''), 3.4, 0.53, [18, 21, z + 2.75], 261);
  return b.done();
}

/** The inside of Trindade, of which one floor or the other stands at the level of the street. */
export class Trindade {
  readonly group = new THREE.Group();
  private floors: { low: THREE.Group; high: THREE.Group } | null = null;

  show(floor: 'low' | 'high' | null): void {
    this.group.visible = !!floor;
    if (!floor) return;
    if (!this.floors) {
      this.floors = { low: downstairs(), high: upstairs() };
      this.group.add(this.floors.low, this.floors.high);
    }
    this.floors.low.visible = floor === 'low';
    this.floors.high.visible = floor === 'high';
    this.group.position.z = heightOf(floor, 0);
  }
}

/** Metres above the street of a place in the station, while one of its floors is shown. */
export const heightOf = (floor: 'low' | 'high', up: number) => DROP + up - (floor === 'low' ? 0 : TOP);
