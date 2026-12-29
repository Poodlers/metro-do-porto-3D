import * as THREE from 'three';
import { SIGN_SHAPE, type Sign } from './consist.ts';
import type { Vehicle } from './fleet.ts';

/** What a Vehicle shows on its destination sign: the line, then where it is going. */
export function signText(v: Pick<Vehicle, 'network' | 'pattern' | 'trip'>): [line: string, destination: string] {
  const { headsign } = v.trip;
  if (v.network === 'metro') return [`${v.pattern.line.charAt(0)} -`, headsign];
  if (v.network === 'stcp') return [v.pattern.name, headsign];
  return ['', headsign];
}

const SIZE = 2048;
const HIGH = 96;
const WIDE = HIGH * SIGN_SHAPE;
const COLUMNS = Math.floor(SIZE / WIDE);
const CELLS = COLUMNS * Math.floor(SIZE / HIGH);

/** One texture holding every sign in view. A sign is drawn the first time it is needed; the longest unused makes room. */
export class SignSheet {
  readonly texture: THREE.CanvasTexture;
  private ctx: CanvasRenderingContext2D;
  private cells = new Map<string, { index: number; used: number }>();
  private frame = 0;

  constructor() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    this.ctx = canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
  }

  nextFrame(): void {
    this.frame++;
  }

  /** Lower left corner of this text's place in the texture, or null when the sheet is full of signs in view. */
  place(line: string, destination: string): [u: number, v: number] | null {
    const key = `${line}|${destination}`;
    let cell = this.cells.get(key);
    if (!cell) {
      let index = this.cells.size;
      if (index >= CELLS) {
        const [oldest, spare] = [...this.cells].reduce((a, b) => (b[1].used < a[1].used ? b : a));
        if (spare.used >= this.frame - 1) return null;
        this.cells.delete(oldest);
        index = spare.index;
      }
      cell = { index, used: 0 };
      this.cells.set(key, cell);
      this.draw(index, line, destination);
    }
    cell.used = this.frame;
    return [((cell.index % COLUMNS) * WIDE) / SIZE, 1 - ((Math.floor(cell.index / COLUMNS) + 1) * HIGH) / SIZE];
  }

  private draw(index: number, line: string, destination: string): void {
    const { ctx } = this;
    const x = (index % COLUMNS) * WIDE;
    const y = Math.floor(index / COLUMNS) * HIGH;
    ctx.fillStyle = '#0d0e10';
    ctx.fillRect(x, y, WIDE, HIGH);
    ctx.fillStyle = '#ffb52e';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    const font = (px: number) => `600 ${px}px 'Segoe UI', system-ui, sans-serif`;
    const text = [line, destination].filter(Boolean).join('  ');
    const room = WIDE - 20;
    ctx.font = font(60);
    const px = Math.min(60, (60 * room) / ctx.measureText(text).width);
    if (px >= 34 || !line) {
      ctx.font = font(Math.max(px, 24));
      ctx.fillText(text, x + WIDE / 2, y + HIGH / 2 + 3, room);
    } else {
      // Too long to read on one line: number on the left, destination over two rows.
      ctx.textAlign = 'left';
      ctx.font = font(56);
      ctx.fillText(line, x + 10, y + HIGH / 2 + 3);
      const from = x + 24 + ctx.measureText(line).width;
      const [a, b] = halves(destination);
      ctx.font = font(38);
      ctx.fillText(a, from, y + HIGH * 0.28, x + WIDE - 10 - from);
      ctx.fillText(b, from, y + HIGH * 0.74, x + WIDE - 10 - from);
    }
    this.texture.needsUpdate = true;
  }
}

/** Splits a name at the space nearest its middle. */
export function halves(name: string): [string, string] {
  const words = name.split(' ');
  let best = 1;
  const uneven = (n: number) => Math.abs(words.slice(0, n).join(' ').length - words.slice(n).join(' ').length);
  for (let n = 2; n < words.length; n++) if (uneven(n) < uneven(best)) best = n;
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** A flat panel for one sign, with room for the place of each copy's text in the sheet. */
export function signPanel(sign: Sign, sheet: SignSheet, capacity: number, ghost: boolean): THREE.InstancedMesh {
  const half = sign.width / 2;
  const tall = sign.width / SIGN_SHAPE / 2;
  let corners: number[][];
  if (sign.face === 'front') {
    const { low: [xl, zl], high: [xh, zh] } = sign;
    corners = [[xl, -half, zl], [xl, half, zl], [xh, half, zh], [xh, -half, zh]];
  } else {
    // Seen from outside, text runs forwards on the right-hand side and backwards on the left.
    const s = sign.face === 'right' ? 1 : -1;
    const y = -s * sign.y;
    corners = [[-half * s, -tall], [half * s, -tall], [half * s, tall], [-half * s, tall]].map(([x, z]) => [sign.x + x, y, sign.z + z]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const material = new THREE.MeshBasicMaterial({ map: sheet.texture, transparent: ghost, opacity: ghost ? 0.7 : 1, depthTest: !ghost });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 place;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = uv * vec2(${(WIDE / SIZE).toFixed(6)}, ${(HIGH / SIZE).toFixed(6)}) + place;`);
  };
  const mesh = new THREE.InstancedMesh(g, material, capacity);
  mesh.frustumCulled = false;
  mesh.renderOrder = ghost ? 2 : 0;
  mesh.count = 0;
  return mesh;
}
