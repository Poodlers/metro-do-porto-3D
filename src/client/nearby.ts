import { distance } from '../shared/geo.ts';
import type { LonLat, Network, Stop } from '../shared/types.ts';

/** Metres within which a stop is nearby. */
const NEAR = 1000;
/** Stops listed until more are asked for. In the centre over a hundred are near. */
const FEW = 15;
/** Metres to move before the list is put in order again, so that rows do not shuffle under a finger. */
const MOVED = 30;
/** The nearest station of each is always listed, as buses would crowd it out. */
const STATIONS: Network[] = ['metro', 'cp'];

export interface NearStop {
  stop: Stop;
  metres: number;
}

export interface Nearby {
  /** Nearest first. */
  stops: NearStop[];
  /** How many more are near. */
  more: number;
  /** There are stops, but all are hidden from the map. */
  hidden: boolean;
}

/** The stops close to where someone is, in a straight line. `signAt` says where the sign of each stands. */
export function nearby(at: LonLat, stops: Stop[], shown: (s: Stop) => boolean, all = false, signAt = (s: Stop) => s.at): Nearby {
  const every = stops.map((stop) => ({ stop, metres: distance(at, signAt(stop)) })).sort((a, b) => a.metres - b.metres);
  const seen = every.filter((s) => shown(s.stop));
  const near = seen.filter((s) => s.metres <= NEAR);
  if (!near.length) {
    const hidden = every.length > 0 && (!seen.length || every[0].metres <= NEAR);
    return { stops: hidden ? [] : seen.slice(0, 1), more: 0, hidden };
  }
  const stations = STATIONS.map((n) => near.find((s) => s.stop.network === n));
  const listed = all ? near : near.filter((s, i) => i < FEW || stations.includes(s));
  return { stops: listed, more: near.length - listed.length, hidden: false };
}

/** Is someone far enough from where the list was last put in order? */
export const hasMoved = (from: LonLat | null, to: LonLat) => !from || distance(from, to) >= MOVED;
