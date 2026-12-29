import { distance, Path, simplify } from '../shared/geo.ts';
import type { LonLat, Shape } from '../shared/types.ts';

export interface Way {
  id: number;
  pts: LonLat[];
  tunnel?: boolean;
  oneway?: boolean;
  /** Multiplies the length when choosing a route; below 1 is preferred. */
  cost?: number;
}

interface Edge {
  to: number;
  len: number;
  cost: number;
  tunnel: boolean;
}

/** A network of tracks or roads that routes can be traced through. */
export class Track {
  private nodes: LonLat[] = [];
  private ids = new Map<string, number>();
  private edges: Edge[][] = [];
  /** Nodes on track that is not to be avoided. */
  private own = new Set<number>();

  constructor(ways: Way[]) {
    for (const w of ways) {
      const pts = dense(w.pts, 25);
      for (let i = 1; i < pts.length; i++) {
        const a = this.node(pts[i - 1]);
        const b = this.node(pts[i]);
        if ((w.cost ?? 1) <= 1) this.own.add(a).add(b);
        const len = distance(pts[i - 1], pts[i]);
        const cost = len * (w.cost ?? 1);
        this.edges[a].push({ to: b, len, cost, tunnel: !!w.tunnel });
        if (!w.oneway) this.edges[b].push({ to: a, len, cost, tunnel: !!w.tunnel });
      }
    }
  }

  private node(p: LonLat): number {
    const key = p.join();
    let id = this.ids.get(key);
    if (id === undefined) {
      id = this.nodes.push(p) - 1;
      this.ids.set(key, id);
      this.edges.push([]);
    }
    return id;
  }

  /** Track points near a stop, nearest first, with their distance. Other lines' track is used only when there is no other. */
  private near(p: LonLat, within: number): [number, number][] {
    const all = this.nodes
      .map((n, i): [number, number] => [i, distance(p, n)])
      .filter(([, d]) => d <= within)
      .sort((a, b) => a[1] - b[1]);
    const own = all.filter(([i]) => this.own.has(i));
    return (own.length ? own : all).slice(0, 12);
  }

  /**
   * Traces the cheapest continuous route past every stop in order.
   * Throws when the stops are not connected.
   */
  trace(stops: LonLat[], within = 150): { shape: Shape; at: number[] } {
    // Each stop may sit beside several tracks; carry the best way of reaching each of them.
    let reach = new Map<number, { cost: number; path: number[]; marks: number[] }>();
    for (const [n, d] of this.near(stops[0], within)) reach.set(n, { cost: d * 8, path: [n], marks: [0] });
    if (!reach.size) throw new Error('no track near stop 0');
    for (let i = 1; i < stops.length; i++) {
      const goals = new Map(this.near(stops[i], within));
      if (!goals.size) throw new Error(`no track near stop ${i}`);
      const next: typeof reach = new Map();
      const { cost, prev } = this.search(new Map([...reach].map(([n, r]) => [n, r.cost])), goals);
      for (const [goal, off] of goals) {
        const c = cost.get(goal);
        if (c === undefined) continue;
        const tail: number[] = [];
        let n = goal;
        while (prev.has(n)) {
          tail.push(n);
          n = prev.get(n)!;
        }
        const start = reach.get(n)!;
        const path = [...start.path, ...tail.reverse()];
        next.set(goal, { cost: c + off * 8, path, marks: [...start.marks, path.length - 1] });
      }
      if (!next.size) throw new Error(`stop ${i} is not connected to the one before`);
      reach = next;
    }
    const best = [...reach.values()].reduce((a, b) => (b.cost < a.cost ? b : a));
    return this.finish(best.path, best.marks);
  }

  private search(from: Map<number, number>, goals: Map<number, number>) {
    const cost = new Map(from);
    const prev = new Map<number, number>();
    const done = new Set<number>();
    const heap = new Heap();
    for (const [n, c] of from) heap.push(c, n);
    let left = goals.size;
    while (left > 0) {
      const n = heap.pop();
      if (n === undefined) break;
      if (done.has(n)) continue;
      done.add(n);
      if (goals.has(n)) left--;
      for (const e of this.edges[n]) {
        const c = cost.get(n)! + e.cost;
        if (c < (cost.get(e.to) ?? Infinity)) {
          cost.set(e.to, c);
          prev.set(e.to, n);
          heap.push(c, e.to);
        }
      }
    }
    return { cost, prev };
  }

  private finish(path: number[], marks: number[]): { shape: Shape; at: number[] } {
    const pts = path.map((n) => this.nodes[n]);
    const cum = [0];
    const tunnels: [number, number][] = [];
    for (let i = 1; i < path.length; i++) {
      const e = this.edges[path[i - 1]].filter((x) => x.to === path[i]).reduce((a, b) => (b.cost < a.cost ? b : a));
      cum.push(cum[i - 1] + e.len);
      const last = tunnels[tunnels.length - 1];
      if (e.tunnel && last && last[1] === cum[i - 1]) last[1] = cum[i];
      else if (e.tunnel) tunnels.push([cum[i - 1], cum[i]]);
    }
    return { shape: { pts, tunnels }, at: marks.map((k) => cum[k]) };
  }
}

export class Heap {
  private items: [number, number][] = [];

  push(key: number, value: number): void {
    const a = this.items;
    a.push([key, value]);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop(): number | undefined {
    const a = this.items;
    const top = a[0];
    const end = a.pop();
    if (a.length && end) {
      a[0] = end;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[i][0] <= a[c][0]) break;
        [a[c], a[i]] = [a[i], a[c]];
        i = c;
      }
    }
    return top?.[1];
  }
}

/** Adds points so that none are more than `step` metres apart. */
export function dense(pts: LonLat[], step: number): LonLat[] {
  const out: LonLat[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.ceil(distance(a, b) / step);
    for (let k = 1; k < n; k++) out.push([+(a[0] + ((b[0] - a[0]) * k) / n).toFixed(7), +(a[1] + ((b[1] - a[1]) * k) / n).toFixed(7)]);
    out.push(b);
  }
  return out;
}

/** Underground stretches of a shape that runs along any of the given tunnels. */
export function tunnelsAlong(path: Path, tunnels: LonLat[][]): [number, number][] {
  const found: [number, number][] = [];
  for (const t of tunnels) {
    const a = path.project(t[0]);
    const b = path.project(t[t.length - 1]);
    if (a.off < 15 && b.off < 15 && Math.abs(a.m - b.m) > 10) found.push(a.m < b.m ? [a.m, b.m] : [b.m, a.m]);
  }
  found.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const f of found) {
    const last = merged[merged.length - 1];
    if (last && f[0] <= last[1] + 5) last[1] = Math.max(last[1], f[1]);
    else merged.push([...f]);
  }
  return merged;
}

/** A lighter copy of a shape, with stop and tunnel positions carried over. */
export function lighten(shape: Shape, at: number[], tolerance: number): { shape: Shape; at: number[] } {
  const before = new Path(shape.pts);
  const pts = simplify(shape.pts, tolerance).map(([x, y]): LonLat => [+x.toFixed(6), +y.toFixed(6)]);
  const after = new Path(pts);
  const k = after.length / before.length;
  const move = (m: number) => after.project(before.at(m), m * k - 60, m * k + 60).m;
  const moved = at.map(move);
  for (let i = 1; i < moved.length; i++) moved[i] = Math.max(moved[i], moved[i - 1]);
  return { shape: { pts, tunnels: shape.tunnels.map(([a, b]) => [move(a), move(b)]) }, at: moved };
}
