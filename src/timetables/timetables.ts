import { existsSync, mkdirSync, readFileSync, renameSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inPorto } from '../shared/dates.ts';
import { parseGtfs, type Gtfs } from './gtfs.ts';

export type Key = 'metro' | 'stcp' | 'unir' | 'cp';
export type Fetch = (url: string) => Promise<Response>;

const HOUR = 3_600_000;
const CKAN = 'https://opendata.porto.digital/api/3/action/package_show?id=';
const METRO_PAGE = 'https://www.metrodoporto.pt/pages/337';

export const politeFetch: Fetch = async (url) => {
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (metro-map/0.1)' }, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res;
};

/** The newest file of a dataset on the city's open data portal. */
async function newest(dataset: string, get: Fetch): Promise<string> {
  const { result } = (await (await get(CKAN + dataset)).json()) as { result: { resources: { url: string; created: string }[] } };
  const list = result.resources.filter((r) => /\.zip$/i.test(r.url)).sort((a, b) => b.created.localeCompare(a.created));
  if (!list.length) throw new Error(`no file in ${dataset}`);
  return list[0].url;
}

/** Where each timetable may be found, best first. */
const SOURCES: Record<Key, ((get: Fetch) => Promise<string>)[]> = {
  metro: [
    async (get) => {
      const page = await (await get(METRO_PAGE)).text();
      const link = /href="([^"]*google_transit[^"]*\.zip)"/i.exec(page)?.[1];
      if (!link) throw new Error('no timetable link on metrodoporto.pt');
      return new URL(link, METRO_PAGE).href;
    },
    (get) => newest('horarios-paragens-e-rotas-metro-porto', get),
  ],
  stcp: [(get) => newest('horarios-paragens-e-rotas-stcp', get)],
  // Built daily from the transport authority's own plans, with the trip names its live feed uses.
  // The second is a mirror of the same file, up to half a day behind.
  unir: [
    async () => 'https://raw.githubusercontent.com/bquelhas/gtfs-pt/main/unir/unir-tml.zip',
    async () => 'https://cdn.jsdelivr.net/gh/bquelhas/gtfs-pt@main/unir/unir-tml.zip',
  ],
  cp: [
    async () => 'https://github.com/joaodcp/cp-gtfs-enhanced/releases/latest/download/cp_gtfs_enhanced.zip',
    async () => 'https://publico.cp.pt/gtfs/gtfs.zip',
  ],
};

/** Timetables kept on disk, checked daily; a failed or broken download leaves the last good copy in place. */
export class Timetables {
  private tried = new Map<Key, number>();

  constructor(
    private dir: string,
    private get: Fetch = politeFetch,
    private log: (message: string) => void = console.log,
  ) {
    mkdirSync(dir, { recursive: true });
  }

  /** Tries again after each pause for as long as a timetable has no copy at all. */
  async insist(pauses: number[]): Promise<void> {
    await this.refresh();
    for (const pause of pauses) {
      if ((Object.keys(SOURCES) as Key[]).every((key) => existsSync(this.file(key)))) return;
      await new Promise((r) => setTimeout(r, pause));
      this.tried.clear();
      await this.refresh();
    }
  }

  private file(key: Key): string {
    return join(this.dir, `${key}.zip`);
  }

  /** Downloads whatever is over 20 hours old. Returns true if any timetable changed. */
  async refresh(now = Date.now()): Promise<boolean> {
    const changed = await Promise.all((Object.keys(SOURCES) as Key[]).map((key) => this.refreshOne(key, now)));
    return changed.some(Boolean);
  }

  private async refreshOne(key: Key, now: number): Promise<boolean> {
    const file = this.file(key);
    if (existsSync(file) && now - statSync(file).mtimeMs < 20 * HOUR) return false;
    if (now - (this.tried.get(key) ?? -Infinity) < HOUR) return false;
    this.tried.set(key, now);
    for (const source of SOURCES[key]) {
      try {
        const url = await source(this.get);
        const bytes = new Uint8Array(await (await this.get(url)).arrayBuffer());
        if (existsSync(file) && Buffer.compare(readFileSync(file), bytes) === 0) {
          utimesSync(file, now / 1000, now / 1000);
          return false;
        }
        // Fails if the file is broken.
        parseGtfs(bytes, inPorto(now).date);
        writeFileSync(`${file}.new`, bytes);
        renameSync(`${file}.new`, file);
        this.log(`${key}: new timetable`);
        return true;
      } catch (e) {
        this.log(`${key}: ${(e as Error).message}`);
      }
    }
    return false;
  }

  /** A timetable, or just the part needed to show a date. */
  load(key: Key, date?: string): Gtfs | undefined {
    try {
      return parseGtfs(readFileSync(this.file(key)), date);
    } catch {
      return undefined;
    }
  }
}
