import { bearing, distance, Path, turn } from '../shared/geo.ts';
import type { LonLat, Shape } from '../shared/types.ts';

export interface Road {
  pts: LonLat[];
  /** 1 when traffic only follows the order of the points, -1 when only against it. */
  oneway?: 1 | -1;
  tunnel?: boolean;
  /** Service roads, such as those inside bus stations. */
  minor?: boolean;
}

/** One straight piece of road, in one direction. */
interface Piece {
  from: number;
  to: number;
  len: number;
  bearing: number;
  tunnel: boolean;
  /** Added when a route is thought to use it: against a one-way street (bus lanes do that), or a service road. */
  odd: number;
}

interface Candidate {
  /** Index of a Piece, or -1 for staying on the drawn line, off any known road. */
  piece: number;
  /** Metres along the piece. */
  m: number;
  cost: number;
}

/** Metres between the points of a route that are matched to a road. */
const STEP = 18;
/** Farthest a road may be from the drawn line. */
const REACH = 32;
/** What a point off the road costs, and what leaving or rejoining the road costs. */
const OFF_ROAD = 14;
const SWITCH = 16;
/** Farthest looked for a way from one matched point to the next. */
const SEARCH = 110;
/** A drawing that leaves the road and comes back is taken to be careless if driving there is at most this much longer,
 * and it is never farther than so many metres from the road. */
const CARELESS = { longer: 1.7, off: 60, search: 400, tries: 5 };
/** Metres of driving that turning round in the road counts as. Buses rarely do. */
const TURN_BACK = 55;
const CELL = 0.0005;

/** The street network, for putting roughly drawn bus routes onto the real streets. */
export class Streets {
  private nodes: LonLat[] = [];
  private pieces: Piece[] = [];
  private leaving: number[][] = [];
  private grid = new Map<string, number[]>();
  private reached = new Map<number, Map<number, { far: number; by: number }>>();

  constructor(roads: Road[]) {
    const ids = new Map<string, number>();
    const node = (p: LonLat) => {
      const key = p.join();
      let id = ids.get(key);
      if (id === undefined) {
        id = this.nodes.push(p) - 1;
        ids.set(key, id);
        this.leaving.push([]);
      }
      return id;
    };
    for (const r of roads)
      for (let i = 1; i < r.pts.length; i++) {
        const [a, b] = [node(r.pts[i - 1]), node(r.pts[i])];
        if (a === b) continue;
        this.add(a, b, r, r.oneway === -1);
        this.add(b, a, r, r.oneway === 1);
      }
  }

  private add(from: number, to: number, road: Road, against: boolean): void {
    const [a, b] = [this.nodes[from], this.nodes[to]];
    const index =
      this.pieces.push({ from, to, len: distance(a, b), bearing: bearing(a, b), tunnel: !!road.tunnel, odd: (against ? 5 : 0) + (road.minor ? 0.7 : 0) }) - 1;
    this.leaving[from].push(index);
    const [x0, x1] = [a[0], b[0]].sort((p, q) => p - q).map((v) => Math.floor(v / CELL));
    const [y0, y1] = [a[1], b[1]].sort((p, q) => p - q).map((v) => Math.floor(v / CELL));
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const key = `${x},${y}`;
        const list = this.grid.get(key);
        if (list) list.push(index);
        else this.grid.set(key, [index]);
      }
  }

  private candidates(p: LonLat, heading: number): Candidate[] {
    const [x, y] = p.map((v) => Math.floor(v / CELL));
    const seen = new Set<number>();
    const out: Candidate[] = [];
    const kx = 111195 * Math.cos((p[1] * Math.PI) / 180);
    const ky = 111195;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const index of this.grid.get(`${x + i},${y + j}`) ?? []) {
          if (seen.has(index)) continue;
          seen.add(index);
          const piece = this.pieces[index];
          const [a, b] = [this.nodes[piece.from], this.nodes[piece.to]];
          const [ax, ay, dx, dy] = [(a[0] - p[0]) * kx, (a[1] - p[1]) * ky, (b[0] - a[0]) * kx, (b[1] - a[1]) * ky];
          const f = Math.min(1, Math.max(0, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
          const off = Math.hypot(ax + dx * f, ay + dy * f);
          const skew = turn(piece.bearing, heading);
          if (off > REACH || skew > 100) continue;
          out.push({ piece: index, m: f * piece.len, cost: (off / 9) ** 2 + (skew / 45) ** 2 + piece.odd });
        }
    out.sort((a, b) => a.cost - b.cost);
    return [...out.slice(0, 10), { piece: -1, m: 0, cost: OFF_ROAD }];
  }

  /** Every junction within so many metres of driving from the end of a piece, with the last piece on the way there. */
  private around(piece: number, search = SEARCH): Map<number, { far: number; by: number }> {
    let found = search === SEARCH ? this.reached.get(piece) : undefined;
    if (found) return found;
    const start = this.pieces[piece].to;
    found = new Map([[start, { far: 0, by: piece }]]);
    const open = new Set([start]);
    while (open.size) {
      let n = -1;
      for (const o of open) if (n < 0 || found.get(o)!.far < found.get(n)!.far) n = o;
      open.delete(n);
      const { far, by } = found.get(n)!;
      for (const i of this.leaving[n]) {
        const { to, len } = this.pieces[i];
        // The two directions of a piece are stored next to each other.
        const d = far + len + (i === (by ^ 1) ? TURN_BACK : 0);
        if (d > search || d >= (found.get(to)?.far ?? Infinity)) continue;
        found.set(to, { far: d, by: i });
        open.add(to);
      }
    }
    if (search === SEARCH) this.reached.set(piece, found);
    return found;
  }

  /** Metres of driving from one matched point to another, or Infinity. */
  private drive(a: Candidate, b: Candidate, search = SEARCH): number {
    if (a.piece === b.piece && b.m >= a.m - 1) return Math.max(0, b.m - a.m);
    const p = this.pieces[a.piece];
    const way = this.around(a.piece, search).get(this.pieces[b.piece].from);
    if (!way) return Infinity;
    return p.len - a.m + way.far + b.m + (way.by === (b.piece ^ 1) ? TURN_BACK : 0);
  }

  /**
   * Moves a drawn route onto the streets it most likely follows: close to the line, in its direction,
   * and drivable from each point to the next. Where no street fits, the drawn line is kept.
   */
  match(drawn: LonLat[]): Shape {
    // Kept for one route only: for all of them it takes hundreds of megabytes.
    this.reached.clear();
    const path = new Path(drawn);
    const n = Math.max(1, Math.round(path.length / STEP));
    const at = Array.from({ length: n + 1 }, (_, i) => (path.length * i) / n);
    const points = at.map((m) => path.at(m));
    const options = at.map((m, i) => this.candidates(points[i], bearing(path.at(Math.max(0, m - 6)), path.at(Math.min(path.length, m + 6)))));
    let costs = options[0].map((c) => c.cost);
    const back: number[][] = [];
    for (let i = 1; i <= n; i++) {
      const step = distance(points[i - 1], points[i]);
      const from: number[] = [];
      costs = options[i].map((b) => {
        let best = Infinity;
        let pick = 0;
        options[i - 1].forEach((a, k) => {
          let c = costs[k];
          if (c >= best) return;
          if (a.piece < 0 !== b.piece < 0) c += SWITCH;
          else if (a.piece >= 0) c += Math.abs(this.drive(a, b) - step) / 5;
          if (c < best) [best, pick] = [c, k];
        });
        from.push(pick);
        return best + b.cost;
      });
      back.push(from);
    }
    let k = costs.indexOf(Math.min(...costs));
    const chosen: Candidate[] = [];
    for (let i = n; i >= 0; i--) {
      chosen[i] = options[i][k];
      if (i > 0) k = back[i - 1][k];
    }
    return this.keepOn(chosen, points);
  }

  /** Stays on the road where the drawing only seems to leave it, as STCP's do halfway over the Ponte Luís I. */
  private keepOn(chosen: Candidate[], points: LonLat[]): Shape {
    const kept = chosen.map(() => true);
    for (let i = 1; i < chosen.length; i++) {
      if (chosen[i].piece >= 0 || chosen[i - 1].piece < 0) continue;
      let back = i;
      while (back < chosen.length && chosen[back].piece < 0) back++;
      // It may first come back to a wrong road.
      for (let end = back; end < Math.min(chosen.length, back + CARELESS.tries); end++) {
        const [a, b] = [chosen[i - 1], chosen[end]];
        if (b.piece < 0) break;
        const drawn = new Path(points.slice(i - 1, end + 1));
        if (this.drive(a, b, CARELESS.search) > drawn.length * CARELESS.longer) continue;
        const road = new Path(this.join([a, b], [points[i - 1], points[end]]).pts);
        if (!road.length || points.slice(i, end).some((p) => road.project(p).off > CARELESS.off)) continue;
        kept.fill(false, i, end);
        back = end;
        break;
      }
      i = back;
    }
    const on = <T>(list: T[]) => list.filter((_, i) => kept[i]);
    return this.join(on(chosen), on(points));
  }

  private join(chosen: Candidate[], points: LonLat[]): Shape {
    const pts: LonLat[] = [];
    const tunnels: [number, number][] = [];
    let far = 0;
    const go = (p: LonLat, tunnel: boolean) => {
      const last = pts[pts.length - 1];
      const d = last ? distance(last, p) : 0;
      if (last && d < 0.05) return;
      const run = tunnels[tunnels.length - 1];
      if (tunnel && d) {
        if (run && far - run[1] < 1) run[1] = far + d;
        else tunnels.push([far, far + d]);
      }
      far += d;
      pts.push(p);
    };
    const on = (c: Candidate): LonLat => {
      const { from, to, len } = this.pieces[c.piece];
      const [a, b] = [this.nodes[from], this.nodes[to]];
      return [a[0] + ((b[0] - a[0]) * c.m) / len, a[1] + ((b[1] - a[1]) * c.m) / len];
    };
    chosen.forEach((c, i) => {
      if (c.piece < 0) return go(points[i], false);
      const before = chosen[i - 1];
      const piece = this.pieces[c.piece];
      if (before && before.piece >= 0 && !(before.piece === c.piece && c.m >= before.m - 1)) {
        const start = this.pieces[before.piece];
        const near = this.around(before.piece);
        const reach = near.has(piece.from) ? near : this.around(before.piece, CARELESS.search);
        const steps: Piece[] = [];
        for (let node = piece.from; node !== start.to; ) {
          const by = this.pieces[reach.get(node)!.by];
          steps.unshift(by);
          node = by.from;
        }
        go(this.nodes[start.to], start.tunnel);
        for (const s of steps) go(this.nodes[s.to], s.tunnel);
      }
      if (before && before.piece === c.piece && c.m < before.m) return;
      go(on(c), !!before && before.piece >= 0 && piece.tunnel);
    });
    return { pts, tunnels };
  }
}
