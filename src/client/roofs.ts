import type { Map as MapLibre } from 'maplibre-gl';
import { inTunnel, type Path } from '../shared/geo.ts';
import type { Day, LonLat } from '../shared/types.ts';

const CELL = 0.001;
const STEP = 5;

type Ring = LonLat[];

interface Part {
  type: 'Feature';
  properties: { height: number; roof: boolean };
  geometry: { type: 'Polygon'; coordinates: Ring[] };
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

/** Finds "buildings" that Vehicles drive through: station roofs and covered terminals, which should not be solid. */
export class Roofs {
  private grid = new Map<string, LonLat[]>();
  private seen = new Set<string>();
  private parts = new Map<number, Part[]>();
  /** Map features with at least one roof in them. */
  readonly ids = new Set<number>();

  constructor(
    private day: Day,
    private paths: Path[],
  ) {}

  /** Notes where every route runs, a few milliseconds at a time so that the map keeps moving. */
  async prepare(): Promise<void> {
    // Hundreds of routes share the main streets: one point every few metres is enough.
    const known = new Set<number>();
    let since = performance.now();
    for (const [i, path] of this.paths.entries()) {
      if (performance.now() - since > 6) {
        await new Promise((done) => setTimeout(done));
        since = performance.now();
      }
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
   * The map data joins neighbouring buildings of equal height into one feature, so a feature with a roof in it
   * is taken off the map whole, and `buildings` has what to draw instead.
   */
  scan(map: MapLibre): boolean {
    const changed = new Set<number>();
    for (const f of map.querySourceFeatures('openmaptiles', { sourceLayer: 'building' })) {
      if (typeof f.id !== 'number') continue;
      const g = f.geometry;
      const parts = (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []) as Ring[][];
      for (const rings of parts) {
        const key = `${f.id}:${rings[0][0]}:${rings[0].length}`;
        if (this.seen.has(key)) continue;
        this.seen.add(key);
        const roof = this.crossed(rings);
        const part: Part = { type: 'Feature', properties: { height: Number(f.properties.render_height) || 6, roof }, geometry: { type: 'Polygon', coordinates: rings } };
        const known = this.parts.get(f.id);
        if (known) known.push(part);
        else this.parts.set(f.id, [part]);
        if (roof) this.ids.add(f.id);
        changed.add(f.id);
      }
    }
    return [...changed].some((id) => this.ids.has(id));
  }

  /** Every building of the features taken off the map, marked as `roof` or not. */
  get buildings(): Part[] {
    return [...this.ids].flatMap((id) => this.parts.get(id)!);
  }
}
