import { COLORS } from '../shared/names.ts';
import { recall, remember, words } from './storage.ts';
import type { Day, LonLat, Network, Pattern } from '../shared/types.ts';

/** Networks whose lines can be picked one by one. The others are only on or off. */
export const FILTERED = ['metro', 'stcp', 'unir', 'cp'] as const;
export type Filtered = (typeof FILTERED)[number];
export const canFilter = (n: Network): n is Filtered => (FILTERED as readonly Network[]).includes(n);

/** CP does not say which line a train runs on, so it is told from the tracks it uses. */
const CP_LINES = ['Aveiro', 'Braga', 'Guimarães', 'Marco', 'Leixões'];
const NORTH = ['Braga', 'Guimarães'];

/** The CP lines that share the track at a place. */
export function cpLinesAt([lon, lat]: LonLat): string[] {
  if (lon > -8.54 && lat < 41.28) return ['Marco'];
  // South of the river. The track out of São Bento comes close to it.
  if (lat < 41.139) return ['Aveiro'];
  // Between São Bento and Campanhã.
  if (lat < 41.152) return CP_LINES;
  if (lat > 41.36) return ['Braga'];
  if (lat > 41.225) return NORTH;
  if (lon < -8.592) return ['Leixões'];
  return [...NORTH, 'Marco', 'Leixões'];
}

/** The CP lines a route belongs to. Trains across Porto belong to two. */
export function cpLines(pts: LonLat[]): string[] {
  const only = new Set<string>();
  let north = false;
  for (const p of pts) {
    const here = cpLinesAt(p);
    if (here.length === 1) only.add(here[0]);
    north ||= here === NORTH;
  }
  // North of Trofa the two part: trains that never go beyond are Guimarães's.
  if (north && !only.has('Braga')) only.add('Guimarães');
  return only.size ? CP_LINES.filter((l) => only.has(l)) : CP_LINES;
}

/** "2xx" for 200 to 299, "M" for the night lines; anything else stands alone. */
export const stcpGroup = (line: string) => (/^\d{3}$/.test(line) ? `${line[0]}xx` : /^\d+M$/.test(line) ? 'M' : line);

/** "5xxx" for 5000 to 5999. */
export const unirGroup = (line: string) => (/^\d{4}$/.test(line) ? `${line[0]}xxx` : line);

const KEY = 'lines';

export interface Choice {
  id: string;
  color: string;
}

/** Which lines the map is narrowed down to. Nothing picked means everything. */
export class LineFilter {
  private picked: Record<Filtered, Set<string>> = { metro: new Set(), stcp: new Set(), unir: new Set(), cp: new Set() };
  private day: Day | null = null;
  private trains = new Map<Pattern, string[]>();

  /** Starts with what was picked last time. */
  constructor() {
    const saved = recall(KEY) as Partial<Record<Filtered, unknown>> | null;
    for (const n of FILTERED) this.picked[n] = new Set(words(saved?.[n]));
  }

  private save(): void {
    remember(KEY, Object.fromEntries(FILTERED.map((n) => [n, [...this.picked[n]]])));
  }

  useDay(day: Day): void {
    this.day = day;
    this.trains = new Map(day.patterns.filter((p) => p.network === 'cp').map((p) => [p, cpLines(day.shapes[p.shape].pts)]));
  }

  /** Is anything narrowed down, on one network or on any? */
  active(n?: Network): boolean {
    return n ? canFilter(n) && this.picked[n].size > 0 : FILTERED.some((f) => this.picked[f].size > 0);
  }

  has(n: Filtered, id: string): boolean {
    return this.picked[n].has(id);
  }

  toggle(n: Filtered, id: string): void {
    const set = this.picked[n];
    if (!set.delete(id)) set.add(id);
    // A group takes its lines along.
    else if (n === 'stcp') for (const line of [...set]) if (stcpGroup(line) === id) set.delete(line);
    this.save();
  }

  clear(): void {
    for (const n of FILTERED) this.picked[n].clear();
    this.save();
  }

  /** Should this route's track and stops be drawn? */
  route(p: Pattern): boolean {
    const n = p.network;
    if (!canFilter(n) || !this.picked[n].size) return true;
    const set = this.picked[n];
    if (n === 'metro') return set.has(p.line[0]);
    if (n === 'cp') return (this.trains.get(p) ?? []).every((l) => set.has(l));
    if (n === 'unir') return set.has(unirGroup(p.name));
    const group = stcpGroup(p.name);
    if (!set.has(group)) return false;
    return set.has(p.name) || ![...set].some((l) => l !== group && stcpGroup(l) === group);
  }

  /** Should a Vehicle here be drawn? Trains across Porto only are while on a line that is picked. */
  vehicle(p: Pattern, at: LonLat): boolean {
    if (p.network !== 'cp' || !this.picked.cp.size) return this.route(p);
    const on = (l: string) => this.picked.cp.has(l);
    return (this.trains.get(p) ?? []).some(on) && cpLinesAt(at).some(on);
  }

  /** What can be picked: metro lines, STCP and UNIR groups, CP lines. */
  choices(n: Filtered): Choice[] {
    const found = new Map<string, string>();
    const ids = (p: Pattern) => (n === 'cp' ? (this.trains.get(p) ?? []) : [n === 'metro' ? p.line[0] : n === 'unir' ? unirGroup(p.name) : stcpGroup(p.name)]);
    for (const p of this.patterns(n)) for (const id of ids(p)) if (!found.has(id)) found.set(id, n === 'cp' ? COLORS.cp : p.color);
    // What was picked on another day stays within reach.
    for (const id of this.picked[n]) if (!found.has(id) && (n !== 'stcp' || stcpGroup(id) === id)) found.set(id, '#555555');
    const list = [...found].map(([id, color]) => ({ id, color }));
    if (n === 'cp') return CP_LINES.flatMap((id) => list.filter((c) => c.id === id));
    // Letters after numbers.
    return list.sort((a, b) => +/^\D/.test(a.id) - +/^\D/.test(b.id) || a.id.localeCompare(b.id));
  }

  /** The single STCP lines of the groups picked, to narrow down further. */
  lines(): Choice[] {
    const found = new Map<string, string>();
    for (const p of this.patterns('stcp')) if (stcpGroup(p.name) !== p.name && this.picked.stcp.has(stcpGroup(p.name))) found.set(p.name, p.color);
    for (const id of this.picked.stcp) if (stcpGroup(id) !== id && !found.has(id)) found.set(id, '#555555');
    return [...found].map(([id, color]) => ({ id, color })).sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  }

  private patterns(n: Filtered): Pattern[] {
    return this.day?.patterns.filter((p) => p.network === n) ?? [];
  }
}
