// Refreshes what the Trip Planner searches: public/planner/places.json.gz and walk.bin.gz (© OpenStreetMap contributors, ODbL).
// Run by hand: npx tsx scripts/fetch-planner.ts. Answers are kept for a day in data/cache/planner.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import type { PlaceData } from '../src/planner/places.ts';
import { pack, type Footpath } from '../src/planner/walkfile.ts';
import { distance, simplify } from '../src/shared/geo.ts';
import { plain } from '../src/shared/names.ts';
import type { LonLat } from '../src/shared/types.ts';
import { overpass } from './overpass.ts';

const BOX = '40.95,-8.75,41.45,-8.2';
const CACHE = 'data/cache/planner';
const QUERIES = {
  foot: `way["highway"]["highway"!~"^(motorway|motorway_link|trunk|trunk_link|construction|proposed|raceway|platform|abandoned|razed|bridleway)$"]["area"!="yes"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"](${BOX});out tags geom qt;`,
  places: `(nwr["name"][~"^(amenity|shop|tourism|leisure|historic|place|railway|office|healthcare)$"~"."](${BOX});nwr["name"]["aeroway"~"^(aerodrome|terminal)$"](${BOX}););out tags center qt;`,
  streets: `way["highway"]["name"](${BOX});out tags center qt;`,
  numbers: `nwr["addr:housenumber"]["addr:street"](${BOX});out tags center qt;`,
};

interface Element {
  type: string;
  id: number;
  lon?: number;
  lat?: number;
  center?: { lon: number; lat: number };
  geometry?: { lon: number; lat: number }[];
  tags: Record<string, string>;
}

async function get(name: keyof typeof QUERIES): Promise<Element[]> {
  const file = `${CACHE}/${name}.json`;
  if (existsSync(file) && Date.now() - statSync(file).mtimeMs < 86_400_000) return JSON.parse(readFileSync(file, 'utf8')).elements;
  const elements = await overpass(QUERIES[name], 180);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify({ elements }));
  return elements;
}
const placeOf = (e: Element): LonLat => [e.lon ?? e.center!.lon, e.lat ?? e.center!.lat];

// ---------- footpaths ----------

const key = (p: LonLat) => `${Math.round(p[0] * 1e5)},${Math.round(p[1] * 1e5)}`;

function footpaths(ways: Element[]): Footpath[] {
  const lines = ways.map((w) => ({ name: w.tags.name ?? '', pts: w.geometry!.map((g): LonLat => [g.lon, g.lat]).filter((p, i, all) => !i || key(p) !== key(all[i - 1])) })).filter((l) => l.pts.length > 1);
  const uses = new Map<string, number>();
  for (const { pts } of lines) pts.forEach((p, i) => uses.set(key(p), (uses.get(key(p)) ?? 0) + (i && i < pts.length - 1 ? 1 : 2)));
  const pieces: Footpath[] = [];
  for (const { name, pts } of lines) {
    let from = 0;
    for (let i = 1; i < pts.length; i++) {
      if (uses.get(key(pts[i]))! < 2) continue;
      pieces.push({ name, pts: simplify(pts.slice(from, i + 1), 1) });
      from = i;
    }
  }
  // Islands no one can walk to are left out.
  const root = new Map<string, string>();
  const find = (k: string): string => {
    let r = k;
    while ((root.get(r) ?? r) !== r) r = root.get(r)!;
    root.set(k, r);
    return r;
  };
  for (const { pts } of pieces) root.set(find(key(pts[0])), find(key(pts.at(-1)!)));
  const size = new Map<string, number>();
  for (const { pts } of pieces) size.set(find(key(pts[0])), (size.get(find(key(pts[0]))) ?? 0) + 1);
  return pieces.filter(({ pts }) => size.get(find(key(pts[0])))! > 300);
}

// ---------- places ----------

const KINDS = ['landmark', 'park', 'area', 'health', 'education', 'mall', 'shop', 'food', 'lodging', 'office', 'worship', 'sport', 'parking', 'transport', 'other', 'street'];

/** What a Place is, and how well known such a thing is on its own; null for what nobody plans a Journey to. */
function kindOf(t: Record<string, string>): [string, number] | null {
  const { amenity: a = '', shop: s = '', tourism: to = '', leisure: l = '', historic: h = '', place: p = '', office: o = '', healthcare: hc = '', railway: r = '', aeroway = '' } = t;
  if (aeroway) return ['transport', aeroway === 'aerodrome' ? 6 : 1];
  // Stops and stations come from the timetables.
  if (r && !(a || to || h)) return null;
  if (/^(charging_station|recycling|bicycle_parking|parking_entrance|atm|drinking_water|toilets|bench|vending_machine|taxi|parking_space|waste.*|shelter|lavoir|fountain|motorcycle_parking|bicycle_rental|clock|post_box|telephone)$/.test(a) || s === 'vacant' || to === 'information') return null;
  if (to === 'artwork' || /^(wayside_.*|memorial|boundary_stone|milestone)$/.test(h)) return ['landmark', 0];
  if (/^(theatre|concert_hall|arts_centre|marketplace|exhibition_centre|conference_centre|cinema)$/.test(a) || /^(museum|attraction|viewpoint|gallery|zoo|aquarium|theme_park)$/.test(to) || (h && h !== 'yes')) return ['landmark', 4];
  if (l === 'stadium') return ['sport', 5];
  if (/^(park|garden|nature_reserve|beach_resort)$/.test(l)) return ['park', 3];
  if (/^(city|town)$/.test(p)) return ['area', 6];
  if (/^(suburb|quarter|village|square)$/.test(p)) return ['area', 4];
  if (/^(neighbourhood|hamlet|locality)$/.test(p)) return ['area', 1];
  if (p) return null;
  if (a === 'hospital') return ['health', 5];
  if (a === 'bus_station') return ['transport', 3];
  if (/^(clinic|doctors|dentist|pharmacy|veterinary)$/.test(a) || hc) return ['health', 1];
  if (a === 'university') return ['education', 4];
  if (/^(school|college|kindergarten|library|music_school|language_school|driving_school)$/.test(a)) return ['education', 2];
  if (s === 'mall' || s === 'department_store') return ['mall', 4];
  if (/^(restaurant|cafe|bar|pub|fast_food|ice_cream|food_court|biergarten|nightclub)$/.test(a)) return ['food', 1];
  if (/^(hotel|hostel|guest_house|apartment|motel|camp_site|chalet)$/.test(to)) return ['lodging', 1];
  if (a === 'place_of_worship') return ['worship', 2];
  if (/^(townhall|courthouse|police|fire_station|post_office|embassy|bank|public_building|community_centre|social_facility)$/.test(a) || o) return ['office', /^(townhall|courthouse)$/.test(a) ? 3 : 1];
  if (/^parking$/.test(a)) return ['parking', 0];
  if (l) return ['sport', 1];
  if (s) return ['shop', 1];
  return ['other', 1];
}

const five = (at: LonLat): [number, number] => [Math.round(at[0] * 1e5), Math.round(at[1] * 1e5)];

function placeList(found: Element[], streets: Element[], numbers: Element[]): PlaceData {
  const parts = found.filter((e) => /^(city|town|suburb|quarter|village)$/.test(e.tags.place ?? '')).map((e) => ({ name: e.tags.name, at: placeOf(e) }));
  const areas = [''];
  const areaOf = (at: LonLat, own: string): number => {
    let best = '';
    let least = 4000;
    for (const p of parts) {
      if (p.name === own || Math.abs(p.at[1] - at[1]) > 0.04) continue;
      const d = distance(p.at, at);
      if (d < least) [best, least] = [p.name, d];
    }
    if (!areas.includes(best)) areas.push(best);
    return areas.indexOf(best);
  };
  interface Row { name: string; kind: string; at: LonLat; fame: number; others?: string }
  const rows: Row[] = [];
  for (const e of found) {
    const kind = kindOf(e.tags);
    if (!kind) continue;
    const known = e.tags.wikidata || e.tags.wikipedia ? 3 : 0;
    // Names of Places inside another, such as a car park's, do not gain from it.
    rows.push({ name: e.tags.name.trim(), kind: kind[0], at: placeOf(e), fame: Math.min(9, kind[1] + known + (e.type === 'node' || !kind[1] ? 0 : 1)), others: ['short_name', 'alt_name', 'old_name', 'name:en'].map((k) => e.tags[k]).filter(Boolean).join(' ') });
  }
  // The same thing is often mapped twice, as a point and as a building.
  rows.sort((a, b) => b.fame - a.fame);
  const near = new Map<string, Row[]>();
  const kept = rows.filter((r) => {
    const same = near.get(plain(r.name)) ?? [];
    if (same.some((s) => distance(s.at, r.at) < 150 && (s.kind === r.kind || s.fame > r.fame + 2))) return false;
    near.set(plain(r.name), [...same, r]);
    return true;
  });
  // One entry for each street in each part of town: the piece nearest to the middle of them all.
  const pieces = new Map<string, LonLat[]>();
  for (const e of streets) pieces.set(e.tags.name, [...(pieces.get(e.tags.name) ?? []), placeOf(e)]);
  const lanes: Row[] = [];
  for (const [name, all] of pieces) {
    const groups: LonLat[][] = [];
    for (const p of all) {
      const touching = groups.filter((g) => g.some((q) => distance(p, q) < 900));
      for (const g of touching) groups.splice(groups.indexOf(g), 1);
      groups.push([p, ...touching.flat()]);
    }
    for (const g of groups) {
      const mean: LonLat = [g.reduce((s, p) => s + p[0], 0) / g.length, g.reduce((s, p) => s + p[1], 0) / g.length];
      lanes.push({ name, kind: 'street', at: g.reduce((a, b) => (distance(b, mean) < distance(a, mean) ? b : a)), fame: Math.min(5, 2 + Math.log10(g.length) * 2) });
    }
  }
  const all = [...kept, ...lanes];
  const places = all.map((r): PlaceData['places'][number] => [r.name, KINDS.indexOf(r.kind), areaOf(r.at, r.name), ...five(r.at), +r.fame.toFixed(1), ...(r.others ? ([r.others] as [string]) : ([] as []))]);
  const byName = new Map<string, number[]>();
  all.forEach((r, i) => r.kind === 'street' && byName.set(plain(r.name), [...(byName.get(plain(r.name)) ?? []), i]));
  const doors: PlaceData['numbers'] = {};
  for (const e of numbers) {
    const n = parseInt(e.tags['addr:housenumber'], 10);
    const at = placeOf(e);
    const street = (byName.get(plain(e.tags['addr:street'])) ?? []).sort((a, b) => distance(all[a].at, at) - distance(all[b].at, at))[0];
    if (!n || street === undefined || distance(all[street].at, at) > 3000) continue;
    const list = (doors[street] ??= []);
    if (list.some(([m]) => m === n)) continue;
    const [x, y] = five(at);
    list.push([n, x - places[street][3], y - places[street][4]]);
  }
  for (const list of Object.values(doors)) list.sort((a, b) => a[0] - b[0]);
  return { kinds: KINDS, areas, places, numbers: doors };
}

mkdirSync('public/planner', { recursive: true });
const write = (name: string, bytes: Uint8Array) => {
  const zipped = gzipSync(bytes, { level: 9 });
  writeFileSync(`public/planner/${name}.gz`, zipped);
  console.log(`${name}: ${(zipped.length / 1e6).toFixed(2)} MB`);
};
const paths = footpaths(await get('foot'));
console.log(`${paths.length} footpaths`);
write('walk.bin', pack(paths));
const list = placeList(await get('places'), await get('streets'), await get('numbers'));
console.log(`${list.places.length} places, ${Object.values(list.numbers).flat().length} doors`);
write('places.json', new TextEncoder().encode(JSON.stringify(list)));
