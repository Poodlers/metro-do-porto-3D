import { bearing, distance, Path, turn } from '../shared/geo.ts';
import type { LonLat } from '../shared/types.ts';
import { dense, Heap } from './track.ts';

export interface OsmRails {
  ways: { id: number; siding?: boolean; pts: LonLat[] }[];
  /** For each station, where trains stand at each of CP's platforms. */
  stations: Record<string, Record<string, LonLat>>;
}

/** A time of arrival, in seconds after midnight, and the platform CP last gave a train at that time. */
export type Listing = [arrival: number, platform: string];
/** For each station, the platforms of every train, newest first, and that of most trains between the same two ends. */
export type Platforms = Record<string, { trains: Record<string, Listing[]>; routes: Record<string, string> }>;

/** Seconds a train's time may differ for its platform to hold. When a new timetable moves it further, it meets other trains. */
export const SAME_TIME = 180;

/** The platform of a train at a station: the one in the timetable, or else the last it had, best at this time of day. */
export function platformOf(platforms: Platforms, train: string, ends: string, stop: string, arrival: number): string | undefined {
  const [, station, given] = /^(\d+_\d+)_(\d+)$/.exec(stop) ?? [];
  if (given && given !== '0') return given;
  const known = platforms[station];
  const own = known?.trains[train];
  return (own?.find(([time]) => Math.abs(time - arrival) <= SAME_TIME) ?? own?.[0])?.[1] ?? known?.routes[ends];
}

interface Edge {
  from: number;
  to: number;
  len: number;
  siding: boolean;
}

/** Metres of a drawn line that may be moved, before the first station with a platform and after the last. */
const REACH = 2200;
/** Metres between the end of a track and the middle of a train standing there. */
const FROM_BUFFERS = 45;
/** Degrees a train can turn from one piece of track to the next. More than that is a switch taken the wrong way. */
const BEND = 40;

/** The railway tracks around Porto, for moving trains from the one line drawn for each route to the tracks of their platforms. */
export class Rails {
  private nodes: LonLat[] = [];
  private edges: Edge[] = [];
  private out: number[][] = [];

  constructor(private osm: OsmRails) {
    const ids = new Map<string, number>();
    const node = (p: LonLat) => {
      let id = ids.get(p.join());
      if (id === undefined) {
        ids.set(p.join(), (id = this.nodes.push(p) - 1));
        this.out.push([]);
      }
      return id;
    };
    for (const w of osm.ways) {
      const pts = dense(w.pts, 15).map(node);
      for (let i = 1; i < pts.length; i++)
        for (const [from, to] of [[pts[i - 1], pts[i]], [pts[i], pts[i - 1]]])
          this.out[from].push(this.edges.push({ from, to, len: distance(this.nodes[from], this.nodes[to]), siding: !!w.siding }) - 1);
    }
  }

  /** Points of the tracks at a place, nearest first, with their distance. */
  private near(p: LonLat): [number, number][] {
    const found: [number, number][] = [];
    this.nodes.forEach((n, i) => {
      // Quicker than measuring all of them.
      if (Math.abs(n[1] - p[1]) > 0.0002 || Math.abs(n[0] - p[0]) > 0.0002) return;
      const d = distance(n, p);
      if (d <= 15) found.push([i, d]);
    });
    if (!found.length) throw new Error(`no track at ${p}`);
    return found.sort((a, b) => a[1] - b[1]);
  }

  /** Where a train stands at a platform, and what is left of the track behind it when that ends in buffers. */
  private stand(at: LonLat): { node: number; end: number[] } {
    const start = this.near(at)[0][0];
    for (const first of this.out[start]) {
      const walked = [start];
      let e = this.edges[first];
      let len = 0;
      for (;;) {
        walked.push(e.to);
        len += e.len;
        const on = this.out[e.to].map((i) => this.edges[i]).filter((x) => x.to !== e.from);
        if (len > FROM_BUFFERS * 1.5 || on.length > 1) break;
        if (on.length) {
          e = on[0];
          continue;
        }
        // Buffers: walk away from them until the train fits.
        const back = [e.to];
        let room = 0;
        let n = e.to;
        let from = -1;
        while (room < FROM_BUFFERS) {
          const next = this.out[n].map((i) => this.edges[i]).filter((x) => x.to !== from);
          if (next.length !== 1) break;
          [from, n] = [n, next[0].to];
          room += next[0].len;
          back.push(n);
        }
        return { node: n, end: back.slice(0, -1) };
      }
    }
    return { node: start, end: [] };
  }

  /** The best way from a node along track to one of the goals, each with a cost of its own. It can start in any direction but not turn back on the way. */
  private way(from: number, goals: Map<number, number>, cost: (e: number) => number): number[] {
    const best = new Map<number, number>();
    const prev = new Map<number, number>();
    const done = new Set<number>();
    const heap = new Heap();
    let found: { cost: number; edge: number } | null = null;
    for (const e of this.out[from]) {
      best.set(e, cost(e));
      heap.push(cost(e), e);
    }
    for (let e = heap.pop(); e !== undefined; e = heap.pop()) {
      if (done.has(e)) continue;
      done.add(e);
      const { from: a, to: b } = this.edges[e];
      if (found && best.get(e)! >= found.cost) break;
      const goal = goals.get(b);
      if (goal !== undefined && best.get(e)! + goal < (found?.cost ?? Infinity)) found = { cost: best.get(e)! + goal, edge: e };
      for (const n of this.out[b]) {
        const c = this.edges[n].to;
        if (c === a || turn(bearing(this.nodes[a], this.nodes[b]), bearing(this.nodes[b], this.nodes[c])) > BEND) continue;
        const total = best.get(e)! + cost(n);
        if (total >= (best.get(n) ?? Infinity)) continue;
        best.set(n, total);
        prev.set(n, e);
        heap.push(total, n);
      }
    }
    if (!found) throw new Error('no way along the track');
    const nodes = [this.edges[found.edge].to];
    for (let x: number | undefined = found.edge; x !== undefined; x = prev.get(x)) nodes.push(this.edges[x].from);
    return nodes.reverse();
  }

  /**
   * Moves a drawn line to the tracks of its trains' platforms, staying on the line drawn wherever it can.
   * Returns it as it was where no platform is known.
   */
  route(pts: LonLat[], at: number[], stops: { station: string; platform?: string }[]): { pts: LonLat[]; at: number[] } {
    const path = new Path(pts);
    const places = stops.map((s) => (s.platform ? this.osm.stations[s.station]?.[s.platform] : undefined));
    const known = places.flatMap((p, i) => (p ? [i] : []));
    if (!known.length) return { pts, at };
    // A line may begin or end at a platform, with nothing drawn beyond.
    const [first, last] = [known[0], known[known.length - 1]];
    const from = first === 0 ? 0 : Math.max(0, at[first] - REACH);
    const to = last === stops.length - 1 ? path.length : Math.min(path.length, at[last] + REACH);
    const costs = new Map<number, number>();
    const cost = (e: number) => {
      let c = costs.get(e);
      if (c === undefined) {
        const { from: a, to: b, len, siding } = this.edges[e];
        const [p, q] = [this.nodes[a], this.nodes[b]];
        const drawn = path.near([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], 1.5);
        costs.set(e, (c = len * (drawn ? 1 : siding ? 2 : 1.5)));
      }
      return c;
    };

    const nodes: number[] = [];
    const marks = new Map<number, number>();
    const go = (goals: Map<number, number>) => {
      const here = nodes[nodes.length - 1];
      if (!goals.has(here)) nodes.push(...this.way(here, goals, cost).slice(1));
    };
    if (first > 0) nodes.push(this.near(path.at(from))[0][0]);
    stops.forEach((_, i) => {
      if (at[i] < from || at[i] > to) return;
      const place = places[i];
      // Elsewhere the way is left open, but for where the train turns back.
      const back = i > 0 && i < stops.length - 1 && distance(path.at(at[i] - 60), path.at(at[i] + 60)) < 60;
      if (!place && !back && i > 0 && i < stops.length - 1) return;
      const { node, end } = place ? this.stand(place) : { node: this.near(path.at(at[i]))[0][0], end: [] };
      if (i === 0) nodes.push(...end, node);
      else go(new Map([[node, 0]]));
      marks.set(i, nodes.length - 1);
      if (i === stops.length - 1) nodes.push(...end.reverse());
    });
    // Whichever track is at the end of the stretch, preferably the one drawn.
    if (last < stops.length - 1) go(new Map(this.near(path.at(to)).map(([n, d]) => [n, d * 20])));

    const moved = nodes.map((n) => this.nodes[n]);
    const joined = [...(first > 0 ? path.slice(0, from).slice(0, -1) : []), ...moved, ...(last < stops.length - 1 ? path.slice(to, path.length).slice(1) : [])];
    const lead = first > 0 ? path.slice(0, from).length - 1 : 0;
    const now = new Path(joined);
    const grown = now.length - path.length;
    if (grown > 1000 || grown < -400) throw new Error(`a detour of ${Math.round(grown)} m`);
    const marked = [...marks].map(([i, k]): [number, number] => [i, now.cum[lead + k]]);
    return {
      pts: joined,
      at: at.map((m, i) => {
        if (m < from) return m;
        if (m > to) return m + grown;
        const own = marked.find(([k]) => k === i);
        if (own) return own[1];
        // Between the platforms before and after it, as the line may pass twice.
        const before = marked.filter(([k]) => k < i).pop()?.[1] ?? 0;
        return now.project(path.at(m), before, marked.find(([k]) => k > i)?.[1]).m;
      }),
    };
  }
}
