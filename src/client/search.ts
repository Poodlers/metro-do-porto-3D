import { plain, stopCode } from '../shared/names.ts';
import type { Network, Stop } from '../shared/types.ts';

const ORDER: Record<Network, number> = { metro: 0, cp: 1, metrobus: 2, tram: 3, stcp: 4, unir: 5 };
/** Stops listed at most. */
const MOST = 14;

/** Finds stops by name or code, among those shown. */
export function stopSearch(stops: Stop[], shown: (s: Stop) => boolean): (query: string) => Stop[] {
  const list = stops.map((s) => ({ s, key: plain(s.name), code: plain(stopCode(s) ?? s.id.split(':')[1]) }));
  return (query) => {
    const q = plain(query.trim());
    return list
      .filter((x) => shown(x.s) && (x.key.includes(q) || x.code === q))
      .sort((a, b) => +b.key.startsWith(q) - +a.key.startsWith(q) || ORDER[a.s.network] - ORDER[b.s.network] || a.key.localeCompare(b.key))
      .slice(0, MOST)
      .map((x) => x.s);
  };
}
