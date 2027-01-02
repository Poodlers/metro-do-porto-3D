import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Display, type Board } from './display.ts';
import { CAFE, ENTRANCE, FLIGHTS, FLOOR, floorOf, HALL, KIOSK, onFlight, TICKETS, VALIDATORS, type Flight, type Place, type PlatformId } from '../shared/trindade.ts';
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
export const EDGE = 1.42;

/** Upstairs: the tracks of platforms 1, 2 and 3, where trains stand. */
const TRACK1: Flat[] = [[13.5, -19], [9.7, 9], [3.6, 50], [0.2, 75]];
const TRACK2: Flat[] = [[10.5, -19], [6.8, 8.5], [0.6, 50], [-2.2, 69]];
const TRACK3: Flat[] = [[-4, 3.2], [-4.6, 7.5], [-9, 36], [-14.3, 71]];
const beside = (line: Flat[], by: number): Flat[] => line.map(([x, y]) => [x + by, y + by * 0.15]);

/** What hangs from the ceiling: rows of arrows, of `@` and a line, of `+` and something in green, and of names. After `>`
 * all is at the right, and after `<` in the middle. A sign says on its back what is right for who comes from there. */
const SIGNS: Record<string, { front: string[][]; back: string[][] }> = {
  foot: {
    front: [['↑', '@A', '@B', '@E', 'Estádio do Dragão', '@C', 'Campanhã', '@F', 'Fânzeres'], ['↑', 'Cais 2 · 3', '+↑', '+Saída Exit', '>', '@D', 'Hospital São João', '↘']],
    back: [['↙', '@D', 'Hospital São João', '>', '@A', '@B', '@C', '@F', 'Cais 1', '→'], ['↖', '@D', "Vila d'Este"]],
  },
  west: {
    front: [['+↑', '+Saída Exit', 'Largo Tito Fontes', '>', '↑', '@A', '@B', '@C', '@F', 'Cais 1'], ['←', '@A', '@B', 'Estádio do Dragão', '@C', 'Campanhã', '@E', 'Aeroporto', '@F', 'Fânzeres', '→']],
    back: [['<', '↑', '@D', 'Hospital São João', '@D', "Vila d'Este", '↑'], ['+↖', '+Saída Exit', 'Rua da Trindade · STCP · UNIR']],
  },
  one: {
    front: [['@A', 'Senhor de Matosinhos', '@B', 'Póvoa de Varzim', '@C', 'ISMAI', '@F', 'Senhora da Hora', '>', '↗'], ['>', 'Cais 1', '↗']],
    back: [['↑', '@D', 'Hospital São João', '@D', "Vila d'Este", '>', '+Saída Exit', '+↑'], ['↑', '@A', '@B', 'Estádio do Dragão', '@C', 'Campanhã', '@E', 'Aeroporto', '@F', 'Fânzeres', '↑']],
  },
  // Towards line D: the first stairs on either side are for the north, the second for the south.
  line: {
    front: [['<', '↑', '@D', "Vila d'Este", '↑'], ['↙', '@D', 'Hospital São João', '>', '@D', 'Hospital São João', '↘']],
    back: [['<', '↑', '@A', '@B', '@C', '@E', '@F', 'Cais 1 · 2 · 3', '↑'], ['>', '+Saída Exit', '+→']],
  },
  second: {
    front: [['↙', '@D', "Vila d'Este", '>', '@D', "Vila d'Este", '↘']],
    back: [['+↑', '+Saída Exit', '@A', '@B', '@C', '@E', '@F', '>', '@D', 'Hospital São João', '↑']],
  },
  north1: { front: [['↓', 'Cais 1', '@D', 'Hospital São João']], back: [['+←', '+Saída Exit', '>', '@D', "Vila d'Este", '→']] },
  north2: { front: [['↓', 'Cais 2', '@D', "Vila d'Este"]], back: [['+←', '+Saída Exit', '@D', 'Hospital São João']] },
  south1: { front: [['↓', 'Cais 1', '@D', 'Hospital São João']], back: [['↖', '@D', "Vila d'Este", '>', '+Saída Exit', '+→']] },
  south2: { front: [['↓', 'Cais 2', '@D', "Vila d'Este"]], back: [['>', '@D', 'Hospital São João', '+Saída Exit', '+→']] },
  top: {
    front: [['↓', '@A', 'Senhor de Matosinhos', '@B', 'Póvoa de Varzim', '@C', 'ISMAI', '@F', 'Senhora da Hora'], ['↓', '@D', 'Hospital São João', '@D', "Vila d'Este", '>', '@E', 'Aeroporto', '→']],
    back: [['+↑', '+Saída Exit', 'Rua da Trindade · STCP · UNIR'], ['←', '@A', '@B', 'Estádio do Dragão', '@C', 'Campanhã', '@E', 'Aeroporto', '@F', 'Fânzeres']],
  },
  // Between platforms 2 and 3: on the way south platform 2 is on the left, and on the way north on the right.
  island: {
    front: [['↙', '@A', '@B', 'Estádio do Dragão', '@C', 'Campanhã', '@F', 'Fânzeres', '>', '@E', 'Aeroporto', '↗']],
    back: [['↖', '@E', 'Aeroporto', '>', '@A', '@B', 'Estádio do Dragão', '@C', 'Campanhã', '@F', 'Fânzeres', '↘']],
  },
  first: {
    front: [['@A', 'Senhor de Matosinhos', '@B', 'Póvoa de Varzim', '@C', 'ISMAI', '@F', 'Senhora da Hora']],
    back: [['@A', 'Senhor de Matosinhos', '@B', 'Póvoa de Varzim', '@C', 'ISMAI', '@F', 'Senhora da Hora']],
  },
  out: {
    front: [['+↑', '+Saída Exit', 'Rua da Trindade · STCP · UNIR']],
    back: [['↑', '@D', '@A', '@B', '@C', '@E', '@F', 'Cais 1 · 2 · 3']],
  },
};
const COLORS: Record<string, string> = { A: '#199FDA', B: '#C63920', C: '#A3BE31', D: '#EBBC14', E: '#736EB0', F: '#EE731C' };

/** Gathers shapes by what they are made of, so that all of it is drawn in a few goes. */
export class Builder {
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

  clear(g: THREE.BufferGeometry): void {
    this.glass.push(Builder.paint(g, 0xbfe0e2));
  }

  /** A floor with holes in it. */
  floor(outline: Flat[], z: number, color: number, holes: Flat[][] = []): void {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(...holes.map((o) => new THREE.Path(o.map(([x, y]) => new THREE.Vector2(x, y)))));
    this.solid(new THREE.ShapeGeometry(shape).translate(0, 0, z), color);
  }

  /** The other side of a floor, of any outline. */
  lid(outline: Flat[], z: number): void {
    const g = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, -y)))).rotateX(Math.PI).translate(0, 0, z);
    this.lights.push(Builder.paint(g, 0xcfd2d1));
  }

  /** The other side of a floor. */
  ceiling([x0, y0]: Flat, [x1, y1]: Flat, z: number): void {
    this.cover([x0, y1, z], [x1, y1, z], [x1, y0, z], [x0, y0, z]);
  }

  /** A ceiling with any four corners. Light from above would leave it dark. */
  cover(a: Place, b: Place, c: Place, d: Place, color = 0xcfd2d1): void {
    this.lights.push(Builder.paint(Builder.face(a, b, c, d), color));
  }

  panel(texture: THREE.Texture, wide: number, high: number, at: Place, facing: number, clear = false): void {
    // `facing` is in degrees clockwise from north.
    const g = new THREE.PlaneGeometry(wide, high).rotateX(Math.PI / 2).rotateZ(Math.PI - (facing * Math.PI) / 180).translate(...at);
    this.group.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: texture, transparent: clear, depthWrite: !clear, side: clear ? THREE.DoubleSide : THREE.FrontSide })));
  }

  done(art?: THREE.Texture): THREE.Group {
    const add = (list: THREE.BufferGeometry[], m: THREE.Material) => {
      if (!list.length) return;
      for (const g of list) for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      const mesh = new THREE.Mesh(mergeGeometries(list), m);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      for (const g of list) g.dispose();
    };
    add(this.solids, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xffffff, emissiveIntensity: 0.03 }));
    add(this.tiles, new THREE.MeshLambertMaterial({ vertexColors: true, map: art ?? tileArt() }));
    add(this.lights, new THREE.MeshBasicMaterial({ vertexColors: true }));
    add(this.glass, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.28, depthWrite: false }));
    return this.group;
  }
}

export function drawing(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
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
/** A hanging sign, `long` times as wide as each of its rows is high. */
const signArt = (rows: string[][], long: number) => drawing(1536, Math.round((1536 / long) * rows.length), (c) => {
  const high = 1536 / long;
  c.textBaseline = 'middle';
  const write = (word: string, x: number, y: number, draw: boolean): number => {
    const ball = word.startsWith('@');
    const green = word.startsWith('+');
    const text = ball || green ? word.slice(1) : word;
    c.font = `${ball || !'↑↓←→↗↘↙↖'.includes(text) ? 600 : 700} ${high * (ball ? 0.42 : '↑↓←→↗↘↙↖'.includes(text) ? 0.72 : 0.44)}px ${FONT}`;
    const wide = ball ? high * 0.64 : c.measureText(text).width;
    if (!draw) return wide;
    if (ball) {
      c.beginPath();
      c.arc(x + wide / 2, y, wide / 2, 0, 7);
      c.fillStyle = COLORS[text];
      c.fill();
      c.textAlign = 'center';
      c.fillStyle = inkOn(COLORS[text]);
      c.fillText(text, x + wide / 2, y + high * 0.03);
      c.textAlign = 'left';
    } else {
      c.fillStyle = green ? '#12824c' : '#23262c';
      c.fillText(text, x, y + high * 0.03);
    }
    return wide;
  };
  rows.forEach((row, i) => {
    const top = i * high;
    c.fillStyle = '#eceeed';
    c.fillRect(0, top, 1536, high);
    c.fillStyle = '#8d9296';
    if (i) c.fillRect(0, top - 3, 1536, 6);
    const gap = high * 0.2;
    const split = row.indexOf('>');
    const [left, right] = split < 0 ? [row, []] : [row.slice(0, split), row.slice(split + 1)];
    const length = (words: string[]) => words.reduce((sum, w) => sum + write(w, 0, 0, false) + gap, 0);
    // Squeezed where there is a lot to say.
    const fit = Math.min(1, (1536 - gap * 3) / (length(left) + length(right)));
    const put = (words: string[], from: number) => {
      c.save();
      c.translate(from, top + high / 2);
      c.scale(fit, 1);
      let x = 0;
      for (const w of words) x += write(w, x, 0, true) + gap;
      c.restore();
    };
    if (left[0] === '<') return put(left.slice(1), (1536 - length(left.slice(1)) * fit) / 2);
    put(left, gap * 2);
    put(right, 1536 - gap - length(right) * fit);
  });
});
/** The shop for luggage, with cases painted along the bottom. */
const luggageArt = (wide: number) => drawing(wide * 96, 256, (c) => {
  const w = wide * 96;
  c.fillStyle = '#f4f5f4';
  c.fillRect(0, 0, w, 256);
  c.fillStyle = '#1b2a78';
  c.fillRect(0, 0, w, 58);
  c.fillStyle = '#fff';
  c.textBaseline = 'middle';
  c.font = `700 34px ${FONT}`;
  c.fillText('LUGGAGE & CONCIERGE', 22, 31, w - 40);
  ['#1f5fc0', '#e0a81c', '#c5283b', '#1f8f6a'].forEach((color, i) => {
    const x = 24 + i * 74;
    if (x + 54 > w) return;
    c.strokeStyle = '#33373c';
    c.lineWidth = 5;
    c.strokeRect(x + 17, 130, 20, 24);
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, 150, 54, 88, 9);
    c.fill();
    c.fillStyle = 'rgba(0,0,0,0.18)';
    for (const k of [13, 26, 39]) c.fillRect(x + k, 158, 3, 72);
  });
  c.fillStyle = '#1b2a78';
  c.font = `600 22px ${FONT}`;
  if (w > 600) ['Left Luggage', 'Bag Wrap', 'Airport Transfer', 'Parcel Delivery'].forEach((s, i) => c.fillText(s, 350 + Math.floor(i / 2) * 240, 110 + (i % 2) * 50));
});
/** The counter of the café, with its zigzags. */
const counterArt = () => drawing(1024, 160, (c) => {
  c.fillStyle = '#f2f1ec';
  c.fillRect(0, 0, 1024, 160);
  c.strokeStyle = '#4b4742';
  c.lineWidth = 7;
  for (let y = -40; y < 190; y += 24) {
    c.beginPath();
    for (let x = 0; x <= 1024; x += 32) c.lineTo(x, y + (x / 32) % 2 * 32);
    c.stroke();
  }
  c.fillStyle = '#a5794f';
  c.fillRect(0, 0, 1024, 22);
  ['#d9412b', '#efb428', '#2b9f62', '#2277c4'].forEach((color, i) => { c.fillStyle = color; for (let x = i * 32; x < 1024; x += 128) c.fillRect(x, 150, 32, 10); });
});
const screenArt = (text: string, color: string) => drawing(512, 288, (c) => {
  c.fillStyle = '#0d1014';
  c.fillRect(0, 0, 512, 288);
  const g = c.createLinearGradient(0, 0, 512, 288);
  g.addColorStop(0, color);
  g.addColorStop(1, '#e9f3fb');
  c.fillStyle = g;
  c.fillRect(12, 12, 488, 264);
  c.fillStyle = '#fff';
  c.font = `800 46px ${FONT}`;
  c.fillText(text, 36, 84, 440);
});
/** The window of the shop for tickets. */
const ticketsArt = () => drawing(1024, 320, (c) => {
  c.fillStyle = '#12489a';
  c.fillRect(0, 0, 1024, 320);
  c.textBaseline = 'middle';
  c.font = `700 120px ${FONT}`;
  c.fillStyle = '#2f9fe0';
  c.fillText('loja', 120, 84);
  const x = 120 + c.measureText('loja').width;
  c.fillStyle = '#d5ecd6';
  c.fillText('andante', x, 84);
  c.fillStyle = '#9db6bb';
  c.fillRect(0, 160, 1024, 160);
  for (const k of [380, 512, 644]) {
    c.beginPath();
    c.arc(k, 238, 48, 0, 7);
    c.fillStyle = '#123d7d';
    c.fill();
  }
});
/** The name on the glass beside the entrance. */
const glassArt = () => drawing(1024, 256, (c) => {
  c.clearRect(0, 0, 1024, 256);
  c.fillStyle = 'rgba(255,255,255,0.85)';
  c.font = `300 210px ${FONT}`;
  c.textBaseline = 'middle';
  c.fillText('TRINDADE', 30, 138, 964);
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

/** Steps and escalators side by side, between two walls unless it stands free. `roof` closes it above. */
export function flight(b: Builder, f: Flight, roof: boolean, walls = true): void {
  const { half, lanes } = f;
  const n = 32;
  const rise = FLOOR / n;
  const long = Math.hypot(f.top[0] - f.foot[0], f.top[1] - f.foot[1]);
  const run = long / n;
  const turn = Math.atan2(f.top[1] - f.foot[1], f.top[0] - f.foot[0]);
  const slope = Math.atan2(FLOOR, long);
  const bar = (left: number, up: number, thick: number, high: number, color: number | null) => {
    const mid = onFlight(f, 0.5, left);
    const g = new THREE.BoxGeometry(long / Math.cos(slope), thick, high).rotateY(-slope).rotateZ(turn).translate(mid[0], mid[1], mid[2] + up);
    if (color === null) b.clear(g);
    else b.solid(g, color);
  };
  // A slab under all of it, so that one does not see through between the lanes.
  bar(0, -0.42, half * 2, 0.12, 0x5d6164);
  for (const { kind, left, wide } of lanes) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = onFlight(f, (i + 0.5) / n, left);
      if (kind !== 'steps') {
        b.box([x, y, z - rise * 1.5], [run + 0.02, wide, rise * 2], i % 2 ? 0x3a3e42 : 0x565b60, turn);
        continue;
      }
      b.box([x, y, z - rise * 1.5], [run + 0.02, wide, rise * 2], i % 2 ? STONE : 0x7b7f82, turn);
      if (i && i < n - 1) continue;
      const [ex, ey] = onFlight(f, (i + 0.12) / n, left);
      b.box([ex, ey, z + rise / 2], [0.09, wide, 0.012], YELLOW, turn);
    }
    if (kind === 'steps') {
      for (const side of [-1, 1]) bar(left + side * (wide / 2 - 0.06), 0.92, 0.05, 0.05, STEEL);
      continue;
    }
    for (const side of [-1, 1]) {
      const at = left + side * (wide / 2 + 0.07);
      bar(at, 0.14, 0.14, 0.3, 0x9aa0a5);
      bar(at, 0.55, 0.03, 0.66, null);
      bar(at, 0.93, 0.1, 0.09, 0x141619);
      // Level at both ends, and round to the floor.
      for (const [p, out] of [[0, -1], [1, 1]] as const) {
        const spot = (by: number) => onFlight(f, p + (out * by) / long, at);
        const [mx, my] = spot(0.45);
        const { [2]: z } = p ? f.top : f.foot;
        b.box([mx, my, z + 0.89], [0.95, 0.1, 0.09], 0x141619, turn);
        b.box([mx, my, z], [0.9, 0.14, 0.24], 0x9aa0a5, turn);
        b.clear(new THREE.BoxGeometry(0.9, 0.03, 0.66).rotateZ(turn).translate(mx, my, z + 0.55));
        const [ex, ey] = spot(0.95);
        b.solid(new THREE.TorusGeometry(0.34, 0.05, 8, 14, Math.PI).rotateZ(-Math.PI / 2).rotateX(Math.PI / 2).rotateZ(turn + (out > 0 ? 0 : Math.PI)).translate(ex, ey, z + 0.59), 0x141619);
      }
    }
    // Where one steps on and off it: a plate of steel, and a light for the way it goes.
    for (const [p, out] of [[0, -1], [1, 1]] as const) {
      const [x, y] = onFlight(f, p + (out * 0.6) / long, left);
      b.box([x, y, p ? f.top[2] : f.foot[2]], [1.2, wide, 0.012], 0x84898d, turn);
      const [lx, ly] = onFlight(f, p + (out * 0.92) / long, left - wide / 2 - 0.07);
      b.box([lx, ly, (p ? f.top[2] : f.foot[2]) + 0.2], [0.12, 0.16, 0.07], (kind === 'up') === !p ? 0x29c46a : 0xe0263a, turn);
    }
  }
  if (!walls) return;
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

/** A grey post with a yellow reader, which looks north or, turned, south. */
function validator(b: Builder, [x, y, z]: Place, facing: number): void {
  const way = facing ? -1 : 1;
  b.box([x, y, z], [0.16, 0.12, 1.12], 0x8d9398);
  b.box([x, y + 0.03 * way, z + 0.95], [0.22, 0.2, 0.36], 0x2b2f33);
  b.box([x, y + 0.14 * way, z + 1.0], [0.17, 0.03, 0.2], YELLOW);
  b.box([x, y + 0.14 * way, z + 1.22], [0.1, 0.03, 0.05], 0x29c46a);
}

/** Metres from the ceiling to what hangs from it, which the camera must pass below. */
const BELOW = 0.06;

/** A bar that hangs from the ceiling at `up`, to be read from both sides. */
function hang(b: Builder, { front: rows, back }: { front: string[][]; back: string[][] }, wide: number, [x, y, up]: Place, facing: number): void {
  const row = 0.34;
  const high = row * rows.length;
  b.panel(signArt(rows, wide / row), wide, high, [x, y, up - BELOW - high / 2], facing);
  const a = (facing * Math.PI) / 180;
  const [fx, fy] = [Math.sin(a), Math.cos(a)];
  b.panel(signArt(back, wide / row), wide, high, [x - fx * 0.1, y - fy * 0.1, up - BELOW - high / 2], facing + 180);
  b.box([x - fx * 0.05, y - fy * 0.05, up - BELOW - 0.02 - high], [wide + 0.04, 0.07, high + 0.04], 0xb4b9bc, -a);
  for (const s of [-0.38, 0.38]) b.box([x - fx * 0.05 + fy * wide * s, y - fy * 0.05 - fx * wide * s, up - BELOW], [0.04, 0.04, BELOW], STEEL);
}

export function rails(b: Builder, line: Flat[], z: number): void {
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

/** A tunnel for both tracks, from its mouth at the end of the platforms to where it is too dark to see. `backs` are the walls of the station there, to the east and to the west. */
export function tunnel(b: Builder, middle: Flat[], [east, west] = [BACK1, BACK2], box = BOX): void {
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
  const [left, right] = north ? [west - mx, east - mx] : [mx - east, mx - west];
  const face = new THREE.Shape([[left, -DROP], [right, -DROP], [right, box], [left, box]].map(([x, y]) => new THREE.Vector2(x, y)));
  face.holes.push(new THREE.Path(outline(0)));
  const rim = new THREE.Shape([...outline(0.4), ...outline(0).reverse()]);
  const put = (shape: THREE.Shape, out: number, color: number) =>
    b.solid(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2).translate(0, -out, 0).rotateZ(north ? 0 : Math.PI).translate(mx, my, 0), color);
  put(face, 0, 0xc4c8c7);
  put(rim, 0.03, STONE);
}

/** Line D's platforms and the hall above them. */
type Displays = Record<PlatformId, Display>;

function downstairs(displays: Displays): THREE.Group {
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
  const { D1north, D1south, D2north, D2south } = FLIGHTS;
  const LANDING = 3.2;
  back(BACK1, [[-0.4 - LANDING, -0.4], [HALL.south, HALL.north], [36.3, 36.3 + LANDING]], true);
  back(BACK2, [[3.2 - LANDING, 3.2], [HALL.south, HALL.north], [36.6, 36.6 + LANDING]], false);
  // Landings at the feet of the stairs.
  for (const [f, way] of [[D1north, 1], [D1south, -1], [D2north, 1], [D2south, -1]] as [Flight, number][]) {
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
    if (f !== D1south) flight(b, f, true);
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

  for (const y of [-6, 30, 46]) {
    displays.D1.hang(b, 3.2, [-28, y, 2.7], 0, BOX);
    displays.D2.hang(b, 3.2, [-38.1, y, 2.7], 0, BOX);
  }

  // The hall: over the tracks it is a bridge with glass sides. Its outline runs anticlockwise; stairs come in where there is no wall.
  const z = FLOOR;
  const { west, east, south, north, back: inmost, gap, room, shops, end } = HALL;
  const [m0, m1] = [onFlight(FLIGHTS.main, 0, -FLIGHTS.main.half), onFlight(FLIGHTS.main, 0, FLIGHTS.main.half)];
  const outline: Flat[] = [
    [west, south], [BACK1, south], [BACK1, inmost], [room[0], inmost], [m0[0], m0[1]], [m1[0], m1[1]], [room[1], gap[0]], [CAFE.x[0], gap[0]], [CAFE.x[0], CAFE.y[0]], [CAFE.x[1], CAFE.y[0]], [CAFE.x[1], CAFE.y[1]],
    [east, CAFE.y[1]], [east, end], [shops, end], [shops, gap[1]], [-20, gap[1]], [-20, north], [west, north],
  ];
  b.floor(outline, z, GRANITE);
  b.lid(outline, z + ROOM);
  b.ceiling([BACK2, south], [BACK1, north], z - 0.35);
  const open: [Flat, Flat][] = [[FLIGHTS.D1south.top, 2], [FLIGHTS.south.foot, 1.5], [FLIGHTS.north.foot, 1.5], [FLIGHTS.one.foot, 1.7], [D2north.top, 2], [D2south.top, 2], [D1north.top, 2]].map(([p, half]) => {
    const [x, y] = p as Place;
    return [[x - (half as number), y], [x + (half as number), y]];
  });
  open.push([[BACK2, south], [BACK1, south]], [[BACK2, north], [BACK1, north]]);
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length];
    // The foot of the stairs by the entrance is as wide as its side.
    if (i === 4) return;
    if (p[1] !== q[1]) return b.wall(p, q, z, z + ROOM);
    const way = Math.sign(q[0] - p[0]);
    let x = p[0];
    const doors = open.filter(([[, y]]) => Math.abs(y - p[1]) < 0.3).map(([l, r]) => (way > 0 ? [l[0], r[0]] : [r[0], l[0]])).filter(([from, to]) => (from - p[0]) * way > -0.1 && (q[0] - to) * way > -0.1);
    for (const [from, to] of [...doors.sort((a, c) => (a[0] - c[0]) * way), [q[0], q[0]]]) {
      if ((from - x) * way > 0.05) b.wall([x, p[1]], [from, p[1]], z, z + ROOM);
      x = to;
    }
  });
  for (const y of [south, north]) {
    b.pane([BACK2, y], [BACK1, y], z, 1.1);
    b.pane([BACK2, y], [BACK1, y], z + 1.15, ROOM - 1.2);
  }
  for (const y of [21.4, 22.3]) b.light([-19, y, z + ROOM - 0.02], [east - 1, y, z + ROOM - 0.02], 0.2);
  b.light([west + 1, 19.9, z + ROOM - 0.02], [-27, 19.9, z + ROOM - 0.02], 0.16);
  for (const x of [-23.6, -18.6]) for (const y of [11.5, 14.5, 17.5]) b.light([x - 0.25, y, z + ROOM - 0.02], [x + 0.25, y, z + ROOM - 0.02], 0.5);
  for (const k of ['main', 'south', 'north', 'one'] as const) {
    const f: Flight = FLIGHTS[k];
    flight(b, f, true);
    // Daylight at the top.
    const [l, r] = [onFlight(f, 1, f.half), onFlight(f, 1, -f.half)];
    b.cover([l[0], l[1], TOP - 1], [r[0], r[1], TOP - 1], [r[0], r[1], TOP + ROOM], [l[0], l[1], TOP + ROOM], 0xf4f8fb);
  }
  flight(b, D1south, true);
  for (const { at, facing } of VALIDATORS) if (at[2] === z) validator(b, at, facing);
  // Doors of steel between the two flights by the entrance.
  b.box([(room[0] + m0[0]) / 2, inmost + 0.02, z], [1.3, 0.06, 2.3], 0x9da1a4);
  b.box([(room[0] + m0[0]) / 2, inmost + 0.06, z], [0.03, 0.02, 2.3], 0x6a6e71);
  // Shops, with the café across from them.
  const [kw, kd] = [KIOSK.x[1] - KIOSK.x[0], KIOSK.y[1] - KIOSK.y[0]];
  const [kx, ky] = [(KIOSK.x[0] + KIOSK.x[1]) / 2, (KIOSK.y[0] + KIOSK.y[1]) / 2];
  b.box([kx, ky, z], [kw, kd, 2.75], 0xf1f2f1);
  b.panel(luggageArt(kw), kw, 2.67, [kx, KIOSK.y[0] - 0.02, z + 1.36], 180);
  b.panel(luggageArt(3), kd, 2.67, [KIOSK.x[0] - 0.02, ky, z + 1.36], 270);
  const [cw, cx] = [CAFE.x[1] - CAFE.x[0], (CAFE.x[0] + CAFE.x[1]) / 2];
  b.cover([CAFE.x[1], CAFE.y[0] + 0.03, z], [CAFE.x[0], CAFE.y[0] + 0.03, z], [CAFE.x[0], CAFE.y[0] + 0.03, z + ROOM], [CAFE.x[1], CAFE.y[0] + 0.03, z + ROOM], 0x8fdcc4);
  b.box([cx, CAFE.y[1] - 0.45, z], [cw - 0.5, 0.7, 1.05], 0xd8d2c6);
  b.box([cx, CAFE.y[1] - 0.45, z + 1.05], [cw - 0.4, 0.8, 0.05], 0xa5794f);
  b.panel(counterArt(), cw - 0.5, 1.05, [cx, CAFE.y[1] - 0.09, z + 0.53], 0);
  b.clear(new THREE.BoxGeometry(2.6, 0.5, 0.4).translate(cx + 1, CAFE.y[1] - 0.45, z + 1.3));
  for (let i = 0; i < 5; i++) b.box([cx + i * 0.5, CAFE.y[1] - 0.45, z + 1.1], [0.36, 0.34, 0.12], 0xe0a447);
  for (const x of [-2, 0, 2]) b.solid(new THREE.SphereGeometry(0.13, 12, 8).translate(cx + x, CAFE.y[1] - 1.2, z + 2.3), 0xffd58a);
  b.box([cx, CAFE.y[1] - 0.1, z + 2.55], [cw, 0.2, 0.55], 0xeceeed);
  // Screens on the wall at the end, and machines for tickets by the stairs.
  ['NORTE A SUL', 'ANDANTE', 'PORTO.'].forEach((text, i) => b.panel(screenArt(text, ['#1d4f9e', '#b32746', '#1f7f86'][i]), 1.5, 1.5, [east - 0.04, 25.4 - i * 1.52, z + 1.75], 270));
  for (const y of [14.2, 15.4, 16.6]) {
    b.box([room[1] - 0.35, y, z], [0.6, 0.9, 1.9], 0x1c2a6b);
    b.box([room[1] - 0.67, y, z + 1.15], [0.03, 0.45, 0.35], 0x9fd8ff);
  }
  hang(b, SIGNS.foot, 7.6, [-20.2, 11.6, z + ROOM], 0);
  hang(b, SIGNS.west, 6.6, [-6.6, 22.05, z + ROOM], 270);
  hang(b, SIGNS.one, 6.4, [9.4, 22.5, z + ROOM], 270);
  hang(b, SIGNS.line, 4.6, [-19.2, 20.6, z + ROOM], 90);
  hang(b, SIGNS.second, 4.4, [-37.6, 19.9, z + ROOM], 90);
  hang(b, SIGNS.north1, 3.2, [-24.1, north - 0.3, z + ROOM], 180);
  hang(b, SIGNS.north2, 3.2, [-42, north - 0.3, z + ROOM], 180);
  hang(b, SIGNS.south1, 3.2, [-24.1, inmost + 0.3, z + ROOM], 0);
  hang(b, SIGNS.south2, 3.2, [-42, south + 0.3, z + ROOM], 0);
  return b.done();
}

/** Platforms 1, 2 and 3. */
function upstairs(displays: Displays): THREE.Group {
  const b = new Builder();
  const z = TOP;
  const hole = (f: Flight): Flat[] => ([[0, f.half], [1, f.half], [1, -f.half], [0, -f.half]] as const).map(([p, left]) => onFlight(f, p, left).slice(0, 2) as unknown as Flat);
  const stairs: Flight[] = [FLIGHTS.main, FLIGHTS.south, FLIGHTS.north, FLIGHTS.one];
  const one: Flat[] = [...beside(TRACK1, EDGE), [5.8, 75.8], [9.6, 51], [13.2, 51.5], [20.6, 4.5], [23.8, -16.7], [15.5, -18.2]];
  const west2 = beside(TRACK2, -EDGE);
  const east3 = beside(TRACK3, EDGE);
  const west3 = beside(TRACK3, -EDGE);
  /** The glass to the square, from the corner by the entrance to where the shop for tickets ends. */
  const FRONT: Flat[] = [[-11.9, -22], [-14.1, -15.2], [-15.3, -11.2], [-17, -5.8], [-21.9, 10.4], [-25, 20.6]];
  const two: Flat[] = [...west2, [-12.4, 70.5], ...[...east3].reverse().slice(1), [-2.6, 1.7], [-5.5, 1.7], ...west3.slice(1), [-20, 70], [-13.6, 36], [-11.4, 21], [-25, 20.6], ...[...FRONT].reverse().slice(1), [4.3, -19.8]];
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
  b.floor(one, z, GRANITE, [hole(FLIGHTS.one)]);
  b.floor(two, z, GRANITE, [hole(FLIGHTS.main), hole(FLIGHTS.south), hole(FLIGHTS.north)]);
  edge(TRACK1, 1);
  edge(TRACK2, -1);
  edge(TRACK3, 1);
  edge(TRACK3, -1);
  for (const f of stairs) {
    flight(b, f, false);
    // What one sees of the hall at the bottom.
    const { half } = f;
    const [l, r] = [onFlight(f, 0, half), onFlight(f, 0, -half)];
    const flat = (p: Place): Flat => [p[0], p[1]];
    const far = (left: number): Place => { const [x, y] = onFlight(f, -0.42, left); return [x, y, FLOOR]; };
    const at = (p: Place, up: number): Place => [p[0], p[1], FLOOR + up];
    const [fl, fr] = [far(half + 2), far(-half - 2)];
    const [nl, nr] = [onFlight(f, 0, half + 2), onFlight(f, 0, -half - 2)];
    b.face(fl, fr, nr, nl, GRANITE);
    b.cover(at(nl, ROOM), at(nr, ROOM), at(fr, ROOM), at(fl, ROOM));
    b.wall(flat(l), flat(r), FLOOR + ROOM, TOP);
    b.wall(flat(fl), flat(fr), FLOOR, FLOOR + ROOM);
    b.wall(flat(fr), flat(nr), FLOOR, FLOOR + ROOM);
    b.wall(flat(nl), flat(fl), FLOOR, FLOOR + ROOM);
    const [l1, r1] = [onFlight(f, 1, half), onFlight(f, 1, -half)];
    b.pane(flat(l), flat(l1), z);
    if (f !== FLIGHTS.one) b.pane(flat(r), flat(r1), z);
    b.pane(flat(l), flat(r), z);
  }
  // What is below the street is seen through the openings only: the ground hides the rest, though it draws nothing itself.
  const ground = new THREE.Shape(([[-150, -150], [150, -150], [150, 150], [-150, 150]] as Flat[]).map(([x, y]) => new THREE.Vector2(x, y)));
  for (const f of stairs) ground.holes.push(new THREE.Path(hole(f).map(([x, y]) => new THREE.Vector2(x, y))));
  const cover = new THREE.Mesh(new THREE.ShapeGeometry(ground).translate(0, 0, z - DROP - 0.02), new THREE.MeshBasicMaterial({ colorWrite: false }));
  cover.renderOrder = -1;
  b.group.add(cover);
  // The wall behind platform 1, seen from the tracks.
  b.wall([20.6, 4.5], [13.2, 51.5], z, z + 3.4);
  b.wall([13.2, 51.5], [9.6, 51], z, z + 3.4);
  for (const f of [0.12, 0.5, 0.85]) b.panel(nameArt(), 2.6, 0.5, [20.55 - 7.4 * f, 4.5 + 47 * f, z + 2.3], 261);
  // Round columns, benches and the orange buffers of platform 3.
  for (const [x, y] of [[0.1, 21.5], [-3.4, 42], [-5.9, 58], [2.4, -8]]) {
    b.solid(new THREE.CylinderGeometry(0.42, 0.42, 3.4, 24).rotateX(Math.PI / 2).translate(x, y, z + 1.7), 0xcfd3d5);
    b.box([x, y + 1.6, z], [0.55, 1.9, 0.44], STEEL, 0.15);
  }
  b.box([-4.05, 3.7, z - DROP], [2, 0.5, 1.1], 0xe8661b);
  b.box([-4.05, 4.1, z + 0.45], [2.2, 0.25, 0.3], 0x202326);
  for (const { at, facing } of VALIDATORS) if (at[2] === z) validator(b, at, facing);
  // Beside the escalators of platform 1, a wall with tiles on both sides.
  const [w0, w1] = [onFlight(FLIGHTS.one, 1.12, -FLIGHTS.one.half - 0.12), onFlight(FLIGHTS.one, 0, -FLIGHTS.one.half - 0.12)];
  const low = (p: Place): Flat => [p[0], p[1]];
  b.wall(low(w0), low(w1), z, z + 1.15, true, 0xd6ebe3);
  b.wall(low(w1), low(w0), z, z + 1.15, true, 0xd6ebe3);
  b.box([(w0[0] + w1[0]) / 2, (w0[1] + w1[1]) / 2, z + 1.15], [Math.hypot(w1[0] - w0[0], w1[1] - w0[1]), 0.16, 0.05], STEEL, Math.atan2(w1[1] - w0[1], w1[0] - w0[0]));
  // The shop for tickets, over the foot of the stairs by the entrance.
  const [[tx0, tx1], [ty0, ty1]] = [TICKETS.x, TICKETS.y];
  b.panel(ticketsArt(), tx1 - tx0, 2.6, [(tx0 + tx1) / 2, ty0, z + 2.1], 180);
  b.face([tx0, ty0, z], [tx1, ty0, z], [tx1, ty0, z + 0.8], [tx0, ty0, z + 0.8], 0xe9ebea);
  b.wall([tx1, ty1], [tx1, ty0], z, z + 3.4, false, 0xd7dadb);
  // Glass to the square, but for the doors, with the name of the station on it.
  FRONT.slice(1).forEach((q, i) => {
    const p = FRONT[i];
    if (i === 1) return;
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const turn = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    b.clear(new THREE.BoxGeometry(long, 0.04, 3.3).rotateZ(turn).translate(x, y, z + 1.65));
    b.box([x, y, z + 3.3], [long, 0.12, 0.12], 0x24282c, turn);
    for (const f of [0, 1]) b.box([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, z], [0.1, 0.1, 3.3], 0x24282c, turn);
    if (i === 3) b.panel(glassArt(), 9, 2.25, [x, y, z + 1.5], 90 - (turn * 180) / Math.PI - 90, true);
  });
  b.solid(new THREE.CylinderGeometry(0.4, 0.4, 3.4, 24).rotateX(Math.PI / 2).translate(ENTRANCE[0] - 1.6, ENTRANCE[1] - 2.6, z + 1.7), 0xcfd3d5);
  // Machines for tickets along the wall to the south.
  for (const x of [-7.7, -5.5, -3.2, 2.6]) {
    b.box([x, -21 + (x + 7.7) * 0.15, z], [0.95, 0.6, 1.9], 0x1c2a6b);
    b.box([x, -20.68 + (x + 7.7) * 0.15, z + 1.15], [0.45, 0.03, 0.35], 0x9fd8ff);
  }
  // High enough for the camera to see him below them when he comes up.
  const up = z + 4.2;
  hang(b, SIGNS.top, 6.6, [-14, -3.6, up], 180);
  hang(b, SIGNS.island, 6.2, [-3.6, 37, up], 8);
  hang(b, { front: SIGNS.island.back, back: SIGNS.island.front }, 6.2, [0.6, 7.5, up], 180);
  hang(b, SIGNS.first, 5, [14.6, 6, up], 180);
  hang(b, SIGNS.out, 3.6, [-12.6, -10.4, up], 60);
  // Across the platforms, which lean to the west.
  for (const [id, x, y] of [['1', 14.6, -4], ['1', 11.3, 20], ['2', 4.9, -4], ['2', 1.9, 21.5], ['3', -4, 21.5]] as [PlatformId, number, number][]) displays[id].hang(b, 2.8, [x, y, z + 2.75], -8, up);
  return b.done();
}

/** The inside of Trindade, of which one floor or the other stands at the level of the street. */
export class Trindade {
  readonly group = new THREE.Group();
  private displays: Displays = { D1: new Display(), D2: new Display(), 1: new Display(), 2: new Display(), 3: new Display() };
  private floors: { low: THREE.Group; high: THREE.Group } | null = null;

  /** `base` is how high the street is there, and `boards` what the displays over the platforms say. */
  show(floor: 'low' | 'high' | null, base = 0, boards?: Record<PlatformId, Board>): void {
    this.group.visible = !!floor;
    if (!floor) return;
    if (!this.floors) {
      this.floors = { low: downstairs(this.displays), high: upstairs(this.displays) };
      this.group.add(this.floors.low, this.floors.high);
    }
    if (boards) for (const id of Object.keys(boards) as PlatformId[]) if ((floorOf(id) === 0) === (floor === 'low')) this.displays[id].say(boards[id]);
    this.floors.low.visible = floor === 'low';
    this.floors.high.visible = floor === 'high';
    this.group.position.z = base + heightOf(floor, 0);
  }
}

/** Metres above the street of a place in the station, while one of its floors is shown. */
export const heightOf = (floor: 'low' | 'high', up: number) => DROP + up - (floor === 'low' ? 0 : TOP);
