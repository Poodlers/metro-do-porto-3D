// Refreshes data/platforms.json: the platform each CP train usually has, from two months of joaodcp/cp-gtfs-enhanced.
// Run by hand: npx tsx scripts/fetch-platforms.ts [folder with older copies]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGtfs } from '../src/timetables/gtfs.ts';
import { politeFetch } from '../src/timetables/timetables.ts';

const REPO = 'joaodcp/cp-gtfs-enhanced';
const STATIONS = ['94_1008', '94_2006', '94_3004', '94_4002'];
const COPIES = 8;

const folder = process.argv[2] ?? 'data/cache/platforms';
mkdirSync(folder, { recursive: true });
const releases = (await (await politeFetch(`https://api.github.com/repos/${REPO}/releases?per_page=60`)).json()) as { tag_name: string; assets: { name: string; size: number }[] }[];
// Now and then CP leaves the platforms out, which halves the file.
const full = releases.filter((r) => r.assets.some((a) => a.name === 'cp_gtfs_enhanced.zip' && a.size > 7e6)).map((r) => r.tag_name);
const wanted = full.filter((_, i) => i % Math.ceil(full.length / COPIES) === 0);

type Votes = Map<string, Map<string, number>>;
const [trains, routes]: Votes[] = [new Map(), new Map()];
const vote = (votes: Votes, key: string, platform: string) => {
  const v = votes.get(key) ?? new Map<string, number>();
  votes.set(key, v.set(platform, (v.get(platform) ?? 0) + 1));
};
for (const tag of wanted) {
  const file = join(folder, `${tag}.zip`);
  if (!existsSync(file)) writeFileSync(file, new Uint8Array(await (await politeFetch(`https://github.com/${REPO}/releases/download/${tag}/cp_gtfs_enhanced.zip`)).arrayBuffer()));
  const seen = new Set<string>();
  for (const t of parseGtfs(readFileSync(file)).trips) {
    const [train] = t.id.split('_');
    const ends = [t.stops[0], t.stops[t.stops.length - 1]].map((s) => s.split('_')[1]).join('>');
    for (const s of t.stops) {
      const [, station, platform] = /^(\d+_\d+)_(\d+)$/.exec(s) ?? [];
      if (!STATIONS.includes(station) || platform === '0' || seen.has(`${train} ${station}`)) continue;
      seen.add(`${train} ${station}`);
      vote(trains, `${station} ${train}`, platform);
      vote(routes, `${station} ${ends}`, platform);
    }
  }
}
/** The newest copy was counted first, so it wins a tie. */
const most = (votes: Votes, station: string) =>
  Object.fromEntries([...votes].filter(([k]) => k.startsWith(`${station} `)).map(([k, v]) => [k.slice(station.length + 1), [...v].reduce((a, b) => (b[1] > a[1] ? b : a))[0]]));
writeFileSync('data/platforms.json', JSON.stringify(Object.fromEntries(STATIONS.map((s) => [s, { trains: most(trains, s), routes: most(routes, s) }]))));
console.log(`${wanted.join(', ')}: ${trains.size} trains at stations, ${routes.size} routes`);
