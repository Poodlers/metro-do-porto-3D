import type { RideLeg } from '../planner/journey.ts';
import { bearing, distance, Path } from './geo.ts';
import { eastOf, platformAt } from './trindade.ts';
import type { LonLat } from './types.ts';

/** Stations with one platform between their tracks, as mapped in OpenStreetMap in December 2026 or known from being there; some only have it for certain lines. */
const BETWEEN: Record<string, string[] | 'all'> = { 'D. João II': 'all', 'João de Deus': 'all', 'Pólo Universitário': 'all', Verdes: ['B'] };

const directionAt = (path: Path, m: number) => bearing(path.at(Math.max(0, m - 6)), path.at(Math.min(path.length, m + 6)));

/** Metres between the platforms of two rides at the station where one changes. */
export function platformsApart(from: RideLeg, to: RideLeg): number {
  if (from.shape.pts.length < 2 || to.shape.pts.length < 2) return 0;
  const edge = (leg: RideLeg, end: 'on' | 'off'): LonLat => {
    const [path, m] = [new Path(leg.shape.pts), leg.pattern.at[leg[end]]];
    const way = ((directionAt(path, m) + (platformOnRight(leg, end) ? 90 : -90)) * Math.PI) / 180;
    const [x, y] = path.at(m);
    return [x + (3 * Math.sin(way)) / (111_320 * Math.cos((y * Math.PI) / 180)), y + (3 * Math.cos(way)) / 111_195];
  };
  return distance(edge(from, 'off'), edge(to, 'on'));
}

/** Is the platform to the right of a metro train that calls there? It nearly always is, as trains keep to the right and platforms are outside the tracks. */
export function platformOnRight(leg: RideLeg, end: 'on' | 'off'): boolean {
  const { pattern, stops, shape } = leg;
  const trindade = platformAt(leg, end);
  // There the trains go more or less north or south.
  if (trindade) return eastOf(trindade) === Math.cos((directionAt(new Path(shape.pts), pattern.at[leg[end]]) * Math.PI) / 180) > 0;
  const lines = BETWEEN[stops[leg[end]]?.name ?? ''];
  return !(lines === 'all' || lines?.includes(pattern.line));
}
