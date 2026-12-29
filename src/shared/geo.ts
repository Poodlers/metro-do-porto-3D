import type { LonLat } from './types.ts';

const R = 6371008.8;
const RAD = Math.PI / 180;

/** Metres between two points; flat-earth, accurate to well under 0.1% at city scale. */
export function distance(a: LonLat, b: LonLat): number {
  const x = (b[0] - a[0]) * RAD * Math.cos(((a[1] + b[1]) / 2) * RAD);
  const y = (b[1] - a[1]) * RAD;
  return Math.hypot(x, y) * R;
}

/** Is this a believable place for a bus of Porto? Broken GPS reports often are not. */
export const nearPorto = (lon: number, lat: number) => Math.abs(lon + 8.6) < 0.5 && Math.abs(lat - 41.15) < 0.5;

/** Is a place, in metres along a shape, inside one of its tunnels? */
export const inTunnel = (tunnels: [number, number][], m: number) => tunnels.some(([a, b]) => a <= m && m <= b);

/** Degrees clockwise from north. */
export function bearing(a: LonLat, b: LonLat): number {
  const x = (b[0] - a[0]) * Math.cos(((a[1] + b[1]) / 2) * RAD);
  return (Math.atan2(x, b[1] - a[1]) / RAD + 360) % 360;
}

export interface Projection {
  /** Metres along the path. */
  m: number;
  /** Metres away from the path. */
  off: number;
  /** Direction of the path there, degrees clockwise from north. */
  bearing: number;
}

/** Segments to a box. */
const RUN = 24;

/** A polyline measured in metres. */
export class Path {
  readonly cum: number[] = [0];

  constructor(readonly pts: LonLat[]) {
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + distance(pts[i - 1], pts[i]));
  }

  get length(): number {
    return this.cum[this.cum.length - 1];
  }

  private segment(m: number): number {
    let lo = 0;
    let hi = this.pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.cum[mid] <= m) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  at(m: number): LonLat {
    const i = this.segment(Math.max(0, m));
    const len = this.cum[i + 1] - this.cum[i];
    const f = len > 0 ? Math.min(1, Math.max(0, (m - this.cum[i]) / len)) : 0;
    const [a, b] = [this.pts[i], this.pts[i + 1]];
    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  }

  /** The closest point of each separate pass the path makes near `p`, nearest first. */
  passes(p: LonLat, from = 0, to = Infinity, within = Infinity): Projection[] {
    const kx = Math.cos(p[1] * RAD) * RAD * R;
    const ky = RAD * R;
    const all: Projection[] = [];
    for (let i = 0; i < this.pts.length - 1; i++) {
      if (this.cum[i + 1] < from || this.cum[i] > to) continue;
      const len = this.cum[i + 1] - this.cum[i];
      if (len === 0) continue;
      const ax = (this.pts[i][0] - p[0]) * kx;
      const ay = (this.pts[i][1] - p[1]) * ky;
      const dx = (this.pts[i + 1][0] - this.pts[i][0]) * kx;
      const dy = (this.pts[i + 1][1] - this.pts[i][1]) * ky;
      const f0 = Math.max(0, (from - this.cum[i]) / len);
      const f1 = Math.min(1, (to - this.cum[i]) / len);
      const f = Math.min(f1, Math.max(f0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
      const off = Math.hypot(ax + dx * f, ay + dy * f);
      if (off <= within) all.push({ m: this.cum[i] + len * f, off, bearing: (Math.atan2(dx, dy) / RAD + 360) % 360 });
    }
    all.sort((a, b) => a.off - b.off);
    const kept: Projection[] = [];
    for (const c of all) if (kept.every((k) => Math.abs(k.m - c.m) > 150)) kept.push(c);
    return kept;
  }

  project(p: LonLat, from = 0, to = Infinity): Projection {
    return this.passes(p, from, to)[0] ?? { m: from, off: Infinity, bearing: 0 };
  }

  /** For each run of segments, the box they lie in: west, south, east, north. */
  private boxes: [number, number, number, number][] | null = null;

  /** Does the path come closer than `reach` metres to `p`? */
  near(p: LonLat, reach: number): boolean {
    return this.closest(p, reach) !== null;
  }

  /** The place on the path nearest to `p`, if closer than `reach` metres. Much faster than `project`. */
  closest(p: LonLat, reach: number): LonLat | null {
    let best: LonLat | null = null;
    const { pts, cum } = this;
    if (!this.boxes) {
      this.boxes = [];
      for (let i = 0; i < pts.length - 1; i += RUN) {
        const run = pts.slice(i, i + RUN + 1);
        const [x, y] = [run.map((q) => q[0]), run.map((q) => q[1])];
        this.boxes.push([Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]);
      }
    }
    const kx = Math.cos(p[1] * RAD) * RAD * R;
    const ky = RAD * R;
    const [rx, ry] = [reach / kx, reach / ky];
    for (const [k, b] of this.boxes.entries()) {
      if (p[0] < b[0] - rx || p[0] > b[2] + rx || p[1] < b[1] - ry || p[1] > b[3] + ry) continue;
      for (let i = k * RUN; i < Math.min((k + 1) * RUN, pts.length - 1); i++) {
        if (cum[i + 1] === cum[i]) continue;
        const ax = (pts[i][0] - p[0]) * kx;
        const ay = (pts[i][1] - p[1]) * ky;
        const dx = (pts[i + 1][0] - pts[i][0]) * kx;
        const dy = (pts[i + 1][1] - pts[i][1]) * ky;
        const f = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
        const off = Math.hypot(ax + dx * f, ay + dy * f);
        if (off >= reach) continue;
        reach = off;
        best = [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f];
      }
    }
    return best;
  }

  slice(from: number, to: number): LonLat[] {
    const out: LonLat[] = [this.at(from)];
    for (let i = 0; i < this.pts.length; i++) if (this.cum[i] > from && this.cum[i] < to) out.push(this.pts[i]);
    out.push(this.at(to));
    return out;
  }
}

/** Drops points that move the line by less than `tolerance` metres. */
export function simplify(pts: LonLat[], tolerance: number): LonLat[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    if (b - a < 2) continue;
    const base = new Path([pts[a], pts[b]]);
    let worst = -1;
    let off = tolerance;
    for (let i = a + 1; i < b; i++) {
      const d = base.length > 0 ? base.project(pts[i]).off : distance(pts[a], pts[i]);
      if (d > off) [worst, off] = [i, d];
    }
    if (worst > 0) {
      keep[worst] = 1;
      stack.push([a, worst], [worst, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Smallest angle between two bearings, 0 to 180. */
export function turn(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

/**
 * Where each stop lies along the path, in order, never going backwards.
 * Minimises the total distance between stops and path, so loops and there-and-back routes resolve correctly.
 */
export function placeStops(path: Path, stops: LonLat[]): number[] {
  const options = stops.map((s) => {
    const near = path.passes(s, 0, Infinity, 250);
    return (near.length ? near : [path.project(s)]).slice(0, 6);
  });
  let costs = options[0].map((o) => o.off);
  const back: number[][] = [];
  for (let i = 1; i < options.length; i++) {
    const from: number[] = [];
    const next = options[i].map((o) => {
      let best = Infinity;
      let pick = 0;
      options[i - 1].forEach((p, j) => {
        const c = costs[j] + (o.m > p.m ? 0 : 5000 + p.m - o.m);
        if (c < best) [best, pick] = [c, j];
      });
      from.push(pick);
      return best + o.off;
    });
    back.push(from);
    costs = next;
  }
  let k = costs.indexOf(Math.min(...costs));
  const at = new Array<number>(stops.length);
  for (let i = stops.length - 1; i >= 0; i--) {
    at[i] = options[i][k].m;
    if (i > 0) k = back[i - 1][k];
  }
  for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1]);
  return at;
}
