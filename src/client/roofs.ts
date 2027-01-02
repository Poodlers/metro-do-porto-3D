import type { Map as MapLibre } from 'maplibre-gl';
import { inTunnel, type Path } from '../shared/geo.ts';
import type { Day, LonLat } from '../shared/types.ts';
import { LANDMARKS } from './sights.ts';

const CELL = 0.001;
const STEP = 5;
/** From this zoom up the map data has every building. Below it, whole streets are one, which are no roof even where a bus goes through. */
const EACH = 14;
/** Milliseconds to work before letting the map draw. */
const SLICE = 4;

type Ring = LonLat[];

export interface Part {
  type: 'Feature';
  id: number;
  /** `of` is the feature of the map that it was part of. */
  properties: { height: number; roof: boolean; landmark: string; of: number };
  geometry: { type: 'Polygon'; coordinates: Ring[] };
}

/** Lets the map draw if it is time to. Browsers make repeated timeouts wait longer than that. */
const rest = () =>
  new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      done();
    };
    port2.postMessage(null);
  });

/** Returns a function to call often in long work, which now and then waits a moment so that the map keeps moving. */
function breather(): () => Promise<void> | null {
  let since = performance.now();
  return () =>
    performance.now() - since < SLICE ? null : rest().then(() => {
      since = performance.now();
    });
}

/** The squares of the map that some points, and all between them, are in. */
function* cells(pts: LonLat[]): Iterable<string> {
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
  const [x1, y1] = [Math.max(...xs) / CELL, Math.max(...ys) / CELL];
  for (let x = Math.floor(Math.min(...xs) / CELL); x <= x1; x++) for (let y = Math.floor(Math.min(...ys) / CELL); y <= y1; y++) yield `${x},${y}`;
}

/** Is a point inside a polygon with holes? */
export function inside([x, y]: LonLat, rings: Ring[]): boolean {
  let within = false;
  for (const ring of rings)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[i], ring[j]];
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) within = !within;
    }
  return within;
}

/** The name of the landmark that a building of the map is a plain version of, or ''. */
function landmarkOf([outline]: Ring[]): string {
  const middle = (i: 0 | 1) => (Math.min(...outline.map((p) => p[i])) + Math.max(...outline.map((p) => p[i]))) / 2;
  return LANDMARKS.find((l) => l.ground?.some((ring) => inside([middle(0), middle(1)], [ring])))?.name ?? '';
}

/** Finds "buildings" that Vehicles drive through: station roofs and covered terminals, which should not be solid. And those
 * that stand for a landmark we have a model of. */
export class Roofs {
  private grid = new Map<string, LonLat[]>();
  private seen = new Set<string>();
  /** Features looked at already, by tile. Reading their outlines again would take most of the time. */
  private done = new Set<string>();
  private parts = new Map<number, Part[]>();
  /** Parts that are no roofs, by the squares of the map they reach into. */
  private near = new Map<string, Part[]>();
  /** Parts of features with a roof or landmark in them, not yet taken to be drawn. */
  private waiting: Part[] = [];
  /** Map features with at least one roof or landmark in them. */
  readonly ids = new Set<number>();

  constructor(
    private day: Day,
    private paths: Path[],
  ) {}

  /** Notes where every route runs, a few milliseconds at a time so that the map keeps moving. */
  async prepare(): Promise<void> {
    // Hundreds of routes share the main streets: one point every few metres is enough.
    const known = new Set<number>();
    const breathe = breather();
    for (const [i, path] of this.paths.entries()) {
      await breathe();
      const { tunnels } = this.day.shapes[i];
      let next = 0;
      for (let k = 1; k < path.pts.length; k++) {
        const [a, b, from, to] = [path.pts[k - 1], path.pts[k], path.cum[k - 1], path.cum[k]];
        for (; next < to; next += STEP) {
          const f = (next - from) / (to - from);
          const p: LonLat = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
          const spot = Math.round((p[0] + 10) / 4e-5) * 1e6 + Math.round((p[1] - 40) / 3e-5);
          if (known.has(spot) || (tunnels.length && inTunnel(tunnels, next))) continue;
          known.add(spot);
          const key = p.map((v) => Math.floor(v / CELL)).join();
          const list = this.grid.get(key);
          if (list) list.push(p);
          else this.grid.set(key, [p]);
        }
      }
    }
  }

  private crossed(rings: Ring[]): boolean {
    const xs = rings[0].map((p) => p[0]);
    const ys = rings[0].map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    for (let x = Math.floor(x0 / CELL); x <= x1 / CELL; x++)
      for (let y = Math.floor(y0 / CELL); y <= y1 / CELL; y++)
        for (const p of this.grid.get(`${x},${y}`) ?? []) if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1 && inside(p, rings)) return true;
    return false;
  }

  /**
   * Looks at buildings that have loaded since last time. Returns true when there is something new to draw.
   * The map data joins neighbouring buildings of equal height into one feature, so a feature with one of these in it
   * is to be taken off the map whole, and `take` has what to draw instead. One scan at a time.
   */
  async scan(map: MapLibre): Promise<boolean> {
    const breathe = breather();
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
      if (typeof f.id !== 'number') continue;
      // MapLibre notes the tile on each feature, though its types do not say so.
      const { tile } = f as { tile?: { z: number; x: number; y: number } };
      if (tile && tile.z < EACH) continue;
      const place = tile && `${tile.z}/${tile.x}/${tile.y}:${f.id}`;
      if (place && this.done.has(place)) continue;
      const g = f.geometry;
      const parts = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Ring[][];
      for (const rings of parts) {
        const wait = breathe();
        if (wait) await wait;
        const key = `${f.id}:${rings[0][0]}:${rings[0].length}`;
        if (this.seen.has(key)) continue;
        this.seen.add(key);
        const roof = this.crossed(rings);
        const landmark = landmarkOf(rings);
        const part: Part = { type: 'Feature', id: this.seen.size, properties: { height: Number(f.properties.render_height) || 6, roof, landmark, of: f.id }, geometry: { type: 'Polygon', coordinates: rings } };
        const known = this.parts.get(f.id) ?? [];
        known.push(part);
        this.parts.set(f.id, known);
        if (!roof && !landmark) this.note(part);
        if (this.ids.has(f.id)) this.waiting.push(part);
        else if (roof || landmark) {
          this.ids.add(f.id);
          this.waiting = this.waiting.concat(known);
        }
      }
      if (place) this.done.add(place);
    }
    return this.waiting.length > 0;
  }

  private note(part: Part): void {
    const [outline] = part.geometry.coordinates;
    for (const key of cells(outline)) {
      const list = this.near.get(key);
      if (list) list.push(part);
      else this.near.set(key, [part]);
    }
  }

  /** Buildings that may stand between two places. */
  *along(a: LonLat, b: LonLat): Iterable<Part> {
    for (const key of cells([a, b])) yield* this.near.get(key) ?? [];
  }

  /** Has a feature drawn in its parts from now on, as if there were a roof among them. */
  split(id: number): void {
    if (this.ids.has(id)) return;
    this.ids.add(id);
    this.waiting = this.waiting.concat(this.parts.get(id) ?? []);
  }

  /** The buildings, marked as `roof` or not, of the features in `ids` that were not taken before. */
  take(): Part[] {
    const taken = this.waiting;
    this.waiting = [];
    return taken;
  }
}
