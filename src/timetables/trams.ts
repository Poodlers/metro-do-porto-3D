import { distance, Path } from '../shared/geo.ts';
import { plain } from '../shared/names.ts';
import type { LonLat, Shape, Stop } from '../shared/types.ts';
import { Track, type Way } from './track.ts';

export interface OsmTrams {
  ways: { id: number; pts: LonLat[] }[];
  routes: { line: string; to: string; ways: number[]; stops: { id: number; name: string; at: LonLat }[] }[];
}

/** One way along a tram line. */
export interface TramRun {
  line: string;
  to: string;
  stops: Stop[];
  placed: { shape: Shape; at: number[] };
}

/** Metres within which two platforms of the same name are one stop. */
const SAME = 60;
/** Metres from the middle of the track to a stop's post. */
const KERB = 2.8;
/** Where line 22, mapped as one loop from Carmo, waits before heading back. */
const HALFWAY = 'Batalha-Guindais';

/** The kerb to the right of a place on the track. The map has stops between the rails. */
function beside(path: Path, m: number): LonLat {
  const [a, b] = [path.at(Math.max(0, m - 4)), path.at(Math.min(path.length, m + 4))];
  const narrow = Math.cos((a[1] * Math.PI) / 180);
  const [x, y] = [(b[0] - a[0]) * narrow, b[1] - a[1]];
  const k = KERB / 111_200 / Math.hypot(x, y);
  const [lon, lat] = path.at(m);
  return [+(lon + (y * k) / narrow).toFixed(6), +(lat - x * k).toFixed(6)];
}

/** The historic trams' lines, along their real track. */
export function tramRuns(osm: OsmTrams): TramRun[] {
  const stops = new Map<string, Stop>();
  const stopAt = ({ name, at }: { name: string; at: LonLat }): Stop => {
    const slug = plain(name).replace(/[^a-z0-9]+/g, '-');
    for (let n = 1; ; n++) {
      const id = `tram:${slug}${n > 1 ? `-${n}` : ''}`;
      const known = stops.get(id);
      if (known && distance(known.at, at) > SAME) continue;
      if (!known) stops.set(id, { id, name, network: 'tram', at });
      return stops.get(id)!;
    }
  };
  return osm.routes.flatMap((r) => {
    const own = new Set(r.ways);
    const track = new Track(osm.ways.filter((w) => own.has(w.id)).map((w): Way => ({ ...w })));
    const run = (to: string, list: typeof r.stops): TramRun => {
      const placed = track.trace(list.map((s) => s.at), 40);
      const path = new Path(placed.shape.pts);
      return { line: r.line, to, stops: list.map((s, i) => stopAt({ name: s.name, at: beside(path, placed.at[i]) })), placed };
    };
    const half = r.stops.findIndex((s) => s.name === HALFWAY);
    return half < 0 ? [run(r.to, r.stops)] : [run('Batalha', r.stops.slice(0, half + 1)), run(r.to, r.stops.slice(half))];
  });
}

const at = (h: number, m = 0) => h * 3600 + m * 60;

/**
 * When trams set off, in seconds after midnight, and how long they take. STCP publishes no timetable file for them,
 * so this follows the hours and frequencies in the press and in travel guides; see the README.
 */
export function tramService(line: string, to: string, date: string): { starts: number[]; ride: number } {
  const month = +date.slice(5, 7);
  const winter = month >= 11 || month <= 3;
  const every = (minutes: number, first: number, last: number) => {
    const out: number[] = [];
    for (let t = first; t <= last; t += minutes * 60) out.push(t);
    return out;
  };
  if (line === '1')
    return { ride: 23 * 60, starts: to === 'Infante' ? every(20, at(9, 30), winter ? at(19, 10) : at(20, 10)) : every(20, at(9), winter ? at(19, 20) : at(20, 20)) };
  if (line === '18') return { ride: 28 * 60, starts: every(30, at(9, 15), at(18, 45)) };
  return { ride: 14 * 60, starts: to === 'Batalha' ? every(30, at(9, 15), at(19, 15)) : every(30, at(9, 30), at(19, 30)) };
}
