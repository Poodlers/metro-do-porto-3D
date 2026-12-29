import { bearing, distance, type Path } from './geo.ts';
import { inStreet, type Day, type LonLat, type Network } from './types.ts';

/** Where the sign of a stop stands. */
export interface Stand {
  id: string;
  network: Network;
  at: LonLat;
  /** Direction of the track or lane beside it, degrees clockwise from north. */
  along: number;
}

/** Metres a sign keeps from the middle of any track, or lane, of its own network. */
const CLEAR: Partial<Record<Network, number>> = { metro: 4, cp: 4.5, metrobus: 5 };

const metresEast = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);
/** A place some metres away, in a direction in degrees clockwise from north. */
export function away([lon, lat]: LonLat, m: number, direction: number): LonLat {
  const a = (direction * Math.PI) / 180;
  return [lon + (Math.sin(a) * m) / metresEast(lat), lat + (Math.cos(a) * m) / 111_200];
}

/** Stations are mapped on their tracks, so their signs move to the side of them. Stops in the street have their own place. */
export function standsOf(day: Day, paths: Path[]): Map<string, Stand> {
  const out = new Map<string, Stand>();
  const calling = new Map<string, number[]>();
  const tracks = new Map<Network, Set<number>>();
  day.patterns.forEach((p) => {
    if (inStreet(p.network)) return;
    tracks.set(p.network, (tracks.get(p.network) ?? new Set()).add(p.shape));
    for (const s of p.stops) if (calling.get(s)?.at(-1) !== p.shape) calling.set(s, [...(calling.get(s) ?? []), p.shape]);
  });
  for (const s of Object.values(day.stops)) {
    if (inStreet(s.network)) {
      out.set(s.id, { id: s.id, network: s.network, at: s.at, along: 0 });
      continue;
    }
    const own = calling.get(s.id);
    if (!own) continue;
    const path = paths[own[0]];
    const { m } = path.project(s.at);
    const on = path.at(m);
    const along = bearing(path.at(Math.max(0, m - 15)), path.at(Math.min(path.length, m + 15)));
    // Only tracks that come near the station can be in the way.
    const near = [...tracks.get(s.network)!].map((i) => paths[i]).filter((p) => p.near(on, 40));
    const clear = CLEAR[s.network]!;
    let at = away(on, clear, along + 90);
    search: for (let far = clear; far < 36; far += 1.5)
      for (const side of [90, -90]) {
        const p = away(on, far, along + side);
        if (near.some((t) => t.near(p, clear))) continue;
        at = p;
        break search;
      }
    out.set(s.id, { id: s.id, network: s.network, at: distance(at, s.at) < 60 ? at : s.at, along });
  }
  return out;
}
