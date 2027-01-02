import type { Map as MapLibre } from 'maplibre-gl';
import type { LonLat } from '../shared/types.ts';
import type { Spot } from './camera.ts';
import { ground } from './ground.ts';
import { splitOff, veilBuildings } from './map.ts';
import { inside, type Part, type Roofs } from './roofs.ts';

/** From where a Playback looks, and the places that it shows. Heights are above the sea. */
export interface Look {
  eye: Spot;
  at: Spot[];
}

/** Milliseconds between two looks at what is in the way. */
export const AGAIN = 90;
/** Milliseconds a building stays see-through once it is no longer in the way, or gaps between houses would have them flicker. */
export const LINGER = 700;
/** Seconds it takes to become so, and back. */
export const FADING = 0.25;

/** Does a building that reaches up to `top` stand between the two, or around what is looked at? */
export function hides(rings: LonLat[][], top: number, eye: Spot, at: Spot): boolean {
  const [ex, ey] = eye.at;
  const [dx, dy] = [at.at[0] - ex, at.at[1] - ey];
  // How far along the way there it leaves the building for the last time. It is lowest there.
  let last = inside(at.at, rings) ? 1 : -1;
  for (const ring of last < 1 ? rings : [])
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = [ring[j], ring[i]];
      const [sx, sy] = [b[0] - a[0], b[1] - a[1]];
      const across = dx * sy - dy * sx;
      if (!across) continue;
      const t = ((a[0] - ex) * sy - (a[1] - ey) * sx) / across;
      const s = ((a[0] - ex) * dy - (a[1] - ey) * dx) / across;
      if (t >= 0 && t <= 1 && s >= 0 && s <= 1) last = Math.max(last, t);
    }
  return last >= 0 && eye.up + (at.up - eye.up) * last < top;
}

/** How see-through something is, from 0 to 1, a moment later. */
export const faded = (now: number, hiding: boolean, passed: number): number => Math.min(1, Math.max(0, now + (hiding ? passed : -passed) / FADING));

/** Makes the buildings of the map see-through that stand before what a Playback shows, and only those. */
export class Veil {
  private on = false;
  private looked = 0;
  private faint = new Map<number, { amount: number; seen: number }>();

  constructor(private map: MapLibre) {}

  begin(): void {
    if (this.on) return;
    this.on = true;
    veilBuildings(this.map, true);
  }

  end(): void {
    if (!this.on) return;
    this.on = false;
    for (const id of this.faint.keys()) this.map.removeFeatureState({ source: 'apart', id });
    this.faint.clear();
    veilBuildings(this.map, false);
  }

  update(roofs: Roofs | null, look: Look | null, now: number, passed: number): void {
    if (roofs && look && now - this.looked >= AGAIN) {
      this.looked = now;
      const whole = new Set<number>();
      for (const p of this.before(roofs, look)) {
        // The map data has joined it to others, which are to stay as they are.
        if (!roofs.ids.has(p.properties.of)) whole.add(p.properties.of);
        const known = this.faint.get(p.id);
        if (known) known.seen = now;
        else this.faint.set(p.id, { amount: 0, seen: now });
      }
      if (whole.size) void splitOff(this.map, roofs, [...whole]);
    }
    for (const [id, f] of this.faint) {
      const amount = faded(f.amount, now - f.seen < LINGER, passed);
      if (amount !== f.amount) this.map.setFeatureState({ source: 'apart', id }, { faint: amount });
      f.amount = amount;
      if (!amount && now - f.seen >= LINGER) this.faint.delete(id);
    }
  }

  private before(roofs: Roofs, { eye, at }: Look): Set<Part> {
    const found = new Set<Part>();
    for (const spot of at)
      for (const p of roofs.along(eye.at, spot.at)) {
        const { coordinates } = p.geometry;
        if (!found.has(p) && hides(coordinates, ground(coordinates[0][0]) + p.properties.height, eye, spot)) found.add(p);
      }
    return found;
  }
}
