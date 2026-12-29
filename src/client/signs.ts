import * as THREE from 'three';
import { SIGN_SHAPE, type Sign } from './consist.ts';
import { compose, LOOKS, type LookName } from './dots.ts';
import type { Vehicle } from './fleet.ts';
import { isBus } from '../shared/types.ts';

/** What a Vehicle shows on its destination sign: the line, then where it is going. */
export function signText(v: Pick<Vehicle, 'network' | 'pattern' | 'trip'>): [line: string, destination: string] {
  const { headsign } = v.trip;
  if (v.network === 'metro') return [v.pattern.line.charAt(0), headsign.replace(/^Senhor\b/, 'Sr.')];
  if (v.network === 'tram') return [v.pattern.line, headsign];
  // UNIR adds the way there and other remarks, which no sign has room for.
  if (isBus(v.network)) return [v.pattern.name, headsign.replace(/\s*\((?:via|pela|pelo|por) [^)]*\)+/g, '').replace(/\s*\|\s*/g, ' ')];
  return ['', headsign];
}

/** Room for one sign in the sheet, in dots; the largest panel fills it. */
const WIDE = 144;
const HIGH = 24;
const COLUMNS = 8;
const LINES = 42;
const CELLS = COLUMNS * LINES;
const [ACROSS, DOWN] = [COLUMNS * WIDE, LINES * HIGH];

/** One small texture holding every sign in view, a pixel per dot. A sign is composed the first time it is needed; the longest unused makes room. */
export class SignSheet {
  private data = new Uint8Array(ACROSS * DOWN);
  readonly texture = new THREE.DataTexture(this.data, ACROSS, DOWN, THREE.RedFormat);
  private cells = new Map<string, { index: number; used: number }>();
  private frame = 0;

  constructor() {
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.anisotropy = 8;
  }

  nextFrame(): void {
    this.frame++;
  }

  /** First dot of this sign's place in the sheet, or null when the sheet is full of signs in view. */
  place(look: LookName, line: string, destination: string): [x: number, y: number] | null {
    const key = `${look}|${line}|${destination}`;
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
      const [x, y] = corner(index);
      const dots = compose(LOOKS[look], line, destination);
      for (let j = 0; j < HIGH; j++) for (let i = 0; i < WIDE; i++) this.data[(y + j) * ACROSS + x + i] = dots[j]?.[i] ? 255 : 0;
      this.texture.needsUpdate = true;
    }
    cell.used = this.frame;
    return corner(cell.index);
  }
}

const corner = (index: number): [number, number] => [(index % COLUMNS) * WIDE, Math.floor(index / COLUMNS) * HIGH];

const VERTEX = `
attribute vec2 place;
uniform vec2 grid;
varying vec2 dots;
varying vec2 cell;
void main() {
  dots = uv * grid;
  cell = place;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform sampler2D sheet;
uniform vec2 grid;
uniform vec3 lit, unlit, panel;
uniform float radius, glow, opacity;
varying vec2 dots;
varying vec2 cell;
float on(vec2 at) {
  if (at.x < 0.0 || at.y < 0.0 || at.x >= grid.x || at.y >= grid.y) return 0.0;
  return texelFetch(sheet, ivec2(cell + at), 0).r;
}
void main() {
  // How many dots one pixel of the screen covers.
  float spread = max(length(dFdx(dots)), length(dFdy(dots)));
  // Close by, draw round dots, each with its neighbours' spill.
  vec3 near = panel;
  vec2 home = floor(dots);
  float light = 0.0, haze = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 at = home + vec2(i, j);
    float far = distance(dots, at + 0.5);
    float is = on(at);
    float edge = max(spread * 0.7, 0.06);
    float disc = 1.0 - smoothstep(radius - edge, radius + edge, far);
    if (i == 0 && j == 0) near = mix(near, unlit, 1.0 - smoothstep(0.34 - edge, 0.34 + edge, far));
    light = max(light, disc * is);
    haze += is * exp(-far * far * 1.6);
  }
  near = mix(near, lit, min(1.0, haze * 0.3) * glow);
  near = mix(near, lit, light);
  // Far off, dots merge into strokes; a little stronger than their average, so that they still read.
  float mean = texture2D(sheet, (cell + clamp(dots, vec2(0.5), grid - 0.5)) / vec2(${ACROSS.toFixed(1)}, ${DOWN.toFixed(1)})).r;
  vec3 far = mix(mix(panel, unlit, 0.4), lit, min(1.0, mean * 1.25));
  gl_FragColor = vec4(mix(near, far, smoothstep(0.45, 1.0, spread)), opacity);
  #include <colorspace_fragment>
}`;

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
  // Rows of dots count from the top.
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
  g.setAttribute('place', new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const look = LOOKS[sign.look];
  const [lit, unlit, panel] = look.colors.map((c) => new THREE.Color(c));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: ghost, depthTest: !ghost,
    uniforms: {
      sheet: { value: sheet.texture }, grid: { value: new THREE.Vector2(...look.grid) }, lit: { value: lit }, unlit: { value: unlit }, panel: { value: panel },
      radius: { value: look.dot }, glow: { value: look.glow }, opacity: { value: ghost ? 0.7 : 1 },
    },
  });
  const mesh = new THREE.InstancedMesh(g, material, capacity);
  mesh.frustumCulled = false;
  mesh.renderOrder = ghost ? 2 : 0;
  mesh.count = 0;
  return mesh;
}
