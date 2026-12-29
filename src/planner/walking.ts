import type { LonLat } from '../shared/types.ts';
import type { Network } from './walkfile.ts';

export interface Walk {
  metres: number;
  pts: LonLat[];
}

/** The nearest place on the walking network to somewhere else. */
export interface Snap {
  at: LonLat;
  edge: number;
  /** Metres along the path from its start. */
  along: number;
  /** Metres from the place itself to the path. */
  off: number;
  on: LonLat;
}

const UNIT = 1e5;
/** Metres in a hundred-thousandth of a degree, at Porto. */
const MY = 1.1119;
const MX = MY * Math.cos((41.17 * Math.PI) / 180);
/** Size of a cell of the index, in hundred-thousandths of a degree. */
const CELL = 150;
/** Metres from a path beyond which a place cannot be walked to. */
const FAR = 400;

/** Walks from one place to all others within some distance. */
export interface Reach {
  /** Metres to a place, or Infinity. */
  to(s: Snap): number;
  walk(s: Snap): Walk | null;
}

export class Walks {
  private length: Float32Array;
  /** Paths at each junction: those of junction n are ends[first[n]] to ends[first[n + 1]]. */
  private first: Uint32Array;
  private ends: Uint32Array;
  private cells = new Map<number, number[]>();
  private best: Float64Array;
  private via: Int32Array;
  private touched: number[] = [];

  constructor(private net: Network) {
    const { from, to, start, px, py } = net;
    const n = net.x.length;
    this.length = new Float32Array(from.length);
    this.first = new Uint32Array(n + 1);
    for (let e = 0; e < from.length; e++) {
      this.first[from[e] + 1]++;
      this.first[to[e] + 1]++;
      const seen = new Set<number>();
      for (let i = start[e]; i < start[e + 1] - 1; i++) {
        this.length[e] += Math.hypot((px[i + 1] - px[i]) * MX, (py[i + 1] - py[i]) * MY);
        // Every cell the piece may touch.
        for (let cx = Math.floor(Math.min(px[i], px[i + 1]) / CELL); cx <= Math.floor(Math.max(px[i], px[i + 1]) / CELL); cx++)
          for (let cy = Math.floor(Math.min(py[i], py[i + 1]) / CELL); cy <= Math.floor(Math.max(py[i], py[i + 1]) / CELL); cy++) seen.add(cx * 1e6 + cy);
      }
      for (const c of seen) {
        const list = this.cells.get(c);
        if (list) list.push(e);
        else this.cells.set(c, [e]);
      }
    }
    for (let i = 0; i < n; i++) this.first[i + 1] += this.first[i];
    const fill = this.first.slice();
    this.ends = new Uint32Array(from.length * 2);
    for (let e = 0; e < from.length; e++) {
      this.ends[fill[from[e]]++] = e;
      this.ends[fill[to[e]]++] = e;
    }
    this.best = new Float64Array(n).fill(Infinity);
    this.via = new Int32Array(n).fill(-1);
  }

  /** The nearest place on a path, or on one with a name. */
  snap(at: LonLat, named = false): Snap | null {
    const { start, px, py, name, names } = this.net;
    const [x, y] = [at[0] * UNIT, at[1] * UNIT];
    const [cx, cy] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    let best: Snap | null = null;
    let least = FAR;
    for (let ring = 0; ring * CELL * MX <= FAR + CELL * MX; ring++) {
      // Nothing further out can be nearer than what is found.
      if (best && (ring - 1) * CELL * MX > least) break;
      for (let i = -ring; i <= ring; i++)
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          for (const e of this.cells.get((cx + i) * 1e6 + cy + j) ?? []) {
            if (named && !names[name[e]]) continue;
            let along = 0;
            for (let k = start[e]; k < start[e + 1] - 1; k++) {
              const [dx, dy] = [(px[k + 1] - px[k]) * MX, (py[k + 1] - py[k]) * MY];
              const [ax, ay] = [(x - px[k]) * MX, (y - py[k]) * MY];
              const long = Math.hypot(dx, dy);
              const f = long ? Math.min(1, Math.max(0, (ax * dx + ay * dy) / (long * long))) : 0;
              const off = Math.hypot(ax - dx * f, ay - dy * f);
              if (off < least) {
                least = off;
                best = { at, edge: e, along: along + long * f, off, on: [(px[k] + (px[k + 1] - px[k]) * f) / UNIT, (py[k] + (py[k + 1] - py[k]) * f) / UNIT] };
              }
              along += long;
            }
          }
        }
    }
    return best;
  }

  streetAt(at: LonLat): string | null {
    const s = this.snap(at, true);
    return s && this.net.names[this.net.name[s.edge]];
  }

  /** Everywhere that can be walked to within some metres. Good until the next call. */
  from(at: LonLat | Snap, most: number): Reach {
    const { best, via, net, length, first, ends } = this;
    for (const n of this.touched) {
      best[n] = Infinity;
      via[n] = -1;
    }
    this.touched = [];
    const s = Array.isArray(at) ? this.snap(at) : at;
    const heap = new Heap();
    const reachNode = (n: number, d: number, e: number) => {
      if (d >= best[n] || d > most) return;
      if (best[n] === Infinity) this.touched.push(n);
      best[n] = d;
      via[n] = e;
      heap.push(d, n);
    };
    if (s) {
      reachNode(net.from[s.edge], s.off + s.along, s.edge);
      reachNode(net.to[s.edge], s.off + length[s.edge] - s.along, s.edge);
    }
    for (let top = heap.pop(); top; top = heap.pop()) {
      const [d, n] = top;
      if (d > best[n]) continue;
      for (let i = first[n]; i < first[n + 1]; i++) {
        const e = ends[i];
        reachNode(net.from[e] === n ? net.to[e] : net.from[e], d + length[e], e);
      }
    }
    /** The shortest way: its metres, and the junction it comes in by, or none if it stays on one path. */
    const way = (t: Snap): { metres: number; by: number | null } => {
      if (!s) return { metres: Infinity, by: null };
      const [a, b] = [net.from[t.edge], net.to[t.edge]];
      let out = { metres: best[a] + t.along + t.off, by: a as number | null };
      const other = best[b] + length[t.edge] - t.along + t.off;
      if (other < out.metres) out = { metres: other, by: b };
      const direct = s.off + Math.abs(s.along - t.along) + t.off;
      if (s.edge === t.edge && direct <= out.metres) out = { metres: direct, by: null };
      return out.metres <= most ? out : { metres: Infinity, by: null };
    };
    return {
      to: (t) => way(t).metres,
      walk: (t) => {
        const { metres, by } = way(t);
        if (!s || metres === Infinity) return null;
        if (by === null) return { metres, pts: tidy([s.at, ...this.piece(s.edge, s.along, t.along), t.at]) };
        // Back from the end, junction by junction.
        const pieces: LonLat[][] = [this.piece(t.edge, by === net.from[t.edge] ? 0 : length[t.edge], t.along)];
        let n = by;
        for (let guard = 0; guard < 1e5; guard++) {
          const e = via[n];
          const before = net.from[e] === n ? net.to[e] : net.from[e];
          const end = net.from[e] === n ? 0 : length[e];
          const straight = s.off + Math.abs(end - s.along);
          if (e === s.edge && Math.abs(best[n] - straight) < 0.01) {
            pieces.push(this.piece(e, s.along, end));
            break;
          }
          pieces.push(this.piece(e, length[e] - end, end));
          n = before;
        }
        return { metres, pts: tidy([s.at, ...pieces.reverse().flat(), t.at]) };
      },
    };
  }

  between(a: LonLat, b: LonLat, most: number): Walk | null {
    const end = this.snap(b);
    return end && this.from(a, most).walk(end);
  }

  /** Points of a path between two places along it, in either direction. */
  private piece(e: number, a: number, b: number): LonLat[] {
    const { start, px, py } = this.net;
    const [lo, hi] = [Math.min(a, b), Math.max(a, b)];
    const out: LonLat[] = [];
    let along = 0;
    const at = (k: number, f: number): LonLat => [(px[k] + (px[k + 1] - px[k]) * f) / UNIT, (py[k] + (py[k + 1] - py[k]) * f) / UNIT];
    for (let k = start[e]; k < start[e + 1] - 1; k++) {
      const long = Math.hypot((px[k + 1] - px[k]) * MX, (py[k + 1] - py[k]) * MY);
      if (long && along + long >= lo && along <= hi) {
        if (!out.length) out.push(at(k, Math.max(0, (lo - along) / long)));
        out.push(at(k, Math.min(1, (hi - along) / long)));
      }
      along += long;
    }
    return a <= b ? out : out.reverse();
  }
}

/** Without points that repeat the one before. */
const tidy = (pts: LonLat[]) => pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 2e-6);

/** A queue that gives the smallest first. */
class Heap {
  private keys: number[] = [];
  private items: number[] = [];

  push(key: number, item: number): void {
    const { keys, items } = this;
    let i = keys.length;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up] <= key) break;
      keys[i] = keys[up];
      items[i] = items[up];
      i = up;
    }
    keys[i] = key;
    items[i] = item;
  }

  pop(): [number, number] | null {
    const { keys, items } = this;
    if (!keys.length) return null;
    const top: [number, number] = [keys[0], items[0]];
    const [key, item] = [keys.pop()!, items.pop()!];
    const n = keys.length;
    if (!n) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && keys[c + 1] < keys[c]) c++;
      if (keys[c] >= key) break;
      keys[i] = keys[c];
      items[i] = items[c];
      i = c;
    }
    keys[i] = key;
    items[i] = item;
    return top;
  }
}
