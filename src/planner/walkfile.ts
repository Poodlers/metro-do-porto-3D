import type { LonLat } from '../shared/types.ts';

/** A street or path one can walk along. Paths meet only at their ends. */
export interface Footpath {
  name: string;
  pts: LonLat[];
}

/** The walking network, ready to search. Coordinates are in hundred-thousandths of a degree. */
export interface Network {
  /** Junctions. */
  x: Int32Array;
  y: Int32Array;
  /** The junctions each path runs between. */
  from: Uint32Array;
  to: Uint32Array;
  /** Points of all paths one after the other, ends included; path i has those from start[i] to start[i + 1]. */
  start: Uint32Array;
  px: Int32Array;
  py: Int32Array;
  /** Index of each path's name. */
  name: Uint32Array;
  names: string[];
}

const UNIT = 1e5;

/** Writes numbers in as few bytes as each needs. */
class Writer {
  private bytes: number[] = [];
  whole(n: number): void {
    for (; n > 127; n = Math.floor(n / 128)) this.bytes.push((n % 128) | 128);
    this.bytes.push(n);
  }
  signed(n: number): void {
    this.whole(n < 0 ? -n * 2 - 1 : n * 2);
  }
  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** Packs footpaths small: neighbours are kept next to each other, so that only small differences need writing. */
export function pack(paths: Footpath[]): Uint8Array {
  const nodes = new Map<string, { x: number; y: number }>();
  const round = (p: LonLat) => ({ x: Math.round(p[0] * UNIT), y: Math.round(p[1] * UNIT) });
  const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
  const own = paths.map(({ name, pts }) => ({ name, pts: pts.map(round) }));
  for (const { pts } of own) for (const p of [pts[0], pts[pts.length - 1]]) nodes.set(key(p), p);
  const CELL = 200;
  const row = (p: { x: number; y: number }) => Math.floor(p.y / CELL);
  const sorted = [...nodes.values()].sort((a, b) => row(a) - row(b) || a.x - b.x || a.y - b.y);
  const index = new Map(sorted.map((p, i) => [key(p), i]));
  const names = [...new Set(own.map((p) => p.name))].sort();
  const nameIndex = new Map(names.map((n, i) => [n, i]));
  const edges = own
    .map(({ name, pts }) => {
      const [a, b] = [index.get(key(pts[0]))!, index.get(key(pts[pts.length - 1]))!];
      return a <= b ? { a, b, name: nameIndex.get(name)!, pts } : { a: b, b: a, name: nameIndex.get(name)!, pts: [...pts].reverse() };
    })
    .sort((p, q) => p.a - q.a || p.b - q.b);
  const w = new Writer();
  w.whole(sorted.length);
  w.whole(edges.length);
  w.whole(edges.reduce((sum, e) => sum + e.pts.length, 0));
  let [x, y] = [0, 0];
  for (const p of sorted) {
    w.signed(p.x - x);
    w.signed(p.y - y);
    [x, y] = [p.x, p.y];
  }
  let [a, name] = [0, 0];
  for (const e of edges) {
    w.whole(e.a - a);
    w.whole(e.b - e.a);
    w.signed(e.name - name);
    w.whole(e.pts.length - 2);
    [a, name] = [e.a, e.name];
    [x, y] = [e.pts[0].x, e.pts[0].y];
    for (const p of e.pts.slice(1, -1)) {
      w.signed(p.x - x);
      w.signed(p.y - y);
      [x, y] = [p.x, p.y];
    }
  }
  const body = w.done();
  const text = new TextEncoder().encode(names.join('\n'));
  const out = new Uint8Array(4 + body.length + text.length);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(body, 4);
  out.set(text, 4 + body.length);
  return out;
}

export function unpack(bytes: Uint8Array): Network {
  const size = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0);
  let i = 4;
  const whole = () => {
    let [n, k] = [0, 1];
    for (; bytes[i] > 127; k *= 128) n += (bytes[i++] & 127) * k;
    return n + bytes[i++] * k;
  };
  const signed = () => {
    const n = whole();
    return n % 2 ? -(n + 1) / 2 : n / 2;
  };
  const [nodes, edges, points] = [whole(), whole(), whole()];
  const net: Network = {
    x: new Int32Array(nodes), y: new Int32Array(nodes), from: new Uint32Array(edges), to: new Uint32Array(edges), start: new Uint32Array(edges + 1),
    px: new Int32Array(points), py: new Int32Array(points), name: new Uint32Array(edges), names: new TextDecoder().decode(bytes.subarray(4 + size)).split('\n'),
  };
  let [x, y] = [0, 0];
  for (let n = 0; n < nodes; n++) {
    net.x[n] = x += signed();
    net.y[n] = y += signed();
  }
  let [a, name, at] = [0, 0, 0];
  for (let e = 0; e < edges; e++) {
    net.from[e] = a += whole();
    net.to[e] = a + whole();
    net.name[e] = name += signed();
    const between = whole();
    net.start[e] = at;
    net.px[at] = x = net.x[a];
    net.py[at++] = y = net.y[a];
    for (let k = 0; k < between; k++) {
      net.px[at] = x += signed();
      net.py[at++] = y += signed();
    }
    net.px[at] = net.x[net.to[e]];
    net.py[at++] = net.y[net.to[e]];
  }
  net.start[edges] = at;
  return net;
}
