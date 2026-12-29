import { plain } from '../shared/names.ts';
import type { LonLat, Network, Stop } from '../shared/types.ts';

/** Somewhere a Journey can start or end. */
export interface Place {
  name: string;
  kind: string;
  /** The part of town it is in. */
  area: string;
  at: LonLat;
  /** The stop it is, if it is one. */
  stop?: { id: string; network: Network };
}

/** The list of Places as it is stored. Coordinates are in hundred-thousandths of a degree. */
export interface PlaceData {
  kinds: string[];
  areas: string[];
  /** Name, kind, area, longitude, latitude, how well known it is, from 0 to 9, and any other names. */
  places: [string, number, number, number, number, number, string?][];
  /** Doors by the index of their street: the number, and how far it is from the street's own place. */
  numbers: Record<number, [number, number, number][]>;
}

interface Entry {
  place: Place;
  words: string[];
  key: string;
  fame: number;
  /** Where its street's doors are. */
  street?: number;
}

const wordsOf = (s: string) => plain(s).split(/[^a-z0-9]+/).filter(Boolean);
const SMALL = new Set(['a', 'as', 'o', 'os', 'da', 'das', 'de', 'do', 'dos', 'e', 'em', 'no', 'na']);
/** How well known stops are, beside other Places. */
const FAME: Record<Network, number> = { metro: 7, cp: 7, metrobus: 4, tram: 4, stcp: 2, unir: 1 };

export class Places {
  private entries: Entry[];

  constructor(private data: PlaceData, stops: Iterable<Stop>) {
    this.entries = data.places.map(([name, kind, area, x, y, fame, others], i) =>
      entry({ name, kind: data.kinds[kind], area: data.areas[area], at: [x / 1e5, y / 1e5] }, fame, i, others));
    const seen = new Set<string>();
    for (const s of stops) {
      // Most street stops come in pairs, one on each side. Either will do.
      const key = `${s.network}|${s.name}|${s.at.map((x) => Math.round(x * 300)).join()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      this.entries.push(entry({ name: s.name, kind: 'stop', area: '', at: s.at, stop: { id: s.id, network: s.network } }, FAME[s.network]));
    }
  }

  search(text: string, most = 8): Place[] {
    const all = wordsOf(text);
    const number = all.length > 1 && /^\d+$/.test(all[all.length - 1]) ? +all[all.length - 1] : null;
    const found = this.match(all, most);
    if (number === null) return found.map((e) => e.place);
    // "Rua de Santa Catarina 312"
    const streets = this.match(all.slice(0, -1), most).filter((e) => e.street !== undefined && e.place.kind === 'street');
    const doors: Place[] = [];
    for (const { place, street } of streets) {
      const door = this.data.numbers[street!]?.find(([n]) => n === number);
      if (door) doors.push({ ...place, kind: 'address', name: `${place.name} ${number}`, at: [+(place.at[0] + door[1] / 1e5).toFixed(5), +(place.at[1] + door[2] / 1e5).toFixed(5)] });
    }
    return [...doors, ...found.map((e) => e.place), ...streets.map((e) => e.place)].slice(0, most);
  }

  private match(typed: string[], most: number): Entry[] {
    const telling = typed.filter((w, i) => !SMALL.has(w) || i === typed.length - 1);
    if (!telling.length) return [];
    const whole = typed.join(' ');
    const out: { e: Entry; score: number }[] = [];
    for (const e of this.entries) {
      if (!telling.every((t) => e.words.some((w) => w.startsWith(t)))) continue;
      const score = e.fame + (e.key === whole ? 5 : e.key.startsWith(whole) ? 3 : 0) + (e.words[0].startsWith(telling[0]) ? 1 : 0) - Math.min(3, Math.abs(e.key.split(' ').length - typed.length) * 0.4);
      out.push({ e, score });
    }
    return out.sort((a, b) => b.score - a.score || a.e.key.length - b.e.key.length).slice(0, most).map((x) => x.e);
  }
}

const entry = (place: Place, fame: number, street?: number, others = ''): Entry => {
  const words = wordsOf(place.name);
  return { place, words: [...(words.length ? words : ['?']), ...wordsOf(others)], key: words.join(' '), fame, street };
};
