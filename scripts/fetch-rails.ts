// Refreshes data/osm/rails.json, the railway tracks around Porto and where trains stand on each, from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Run by hand: npx tsx scripts/fetch-rails.ts
import { writeFileSync } from 'node:fs';
import { overpass } from './overpass.ts';

const AREA = '(41.12,-8.65,41.245,-8.51)';
/** CP's platform for each track number on the map. Ermesinde is numbered from the other side there. */
const STATIONS: Record<string, { name: string; platform?: (ref: number) => number }> = {
  '94_1008': { name: 'Porto São Bento' },
  '94_2006': { name: 'Porto Campanhã' },
  '94_3004': { name: 'Contumil' },
  '94_4002': { name: 'Ermesinde', platform: (ref) => 7 - ref },
};
const round = (g: { lon: number; lat: number }) => [+g.lon.toFixed(6), +g.lat.toFixed(6)];
// One at a time: the public servers turn away parallel queries.
const ways = await overpass(`way["railway"="rail"]${AREA};out tags geom;`);
const nodes = await overpass(`node["railway"="stop"]["ref"]["name"~"^(${Object.values(STATIONS).map((s) => s.name).join('|')})$"]${AREA};out;`);
const stations = Object.fromEntries(
  Object.entries(STATIONS).map(([id, s]) => {
    const own = nodes.filter((n) => n.tags.name === s.name && /^\d+$/.test(n.tags.ref)).map((n) => [s.platform?.(+n.tags.ref) ?? +n.tags.ref, round(n)]);
    if (!own.length) throw new Error(`no platforms at ${s.name}`);
    return [id, Object.fromEntries(own)];
  }),
);
writeFileSync('data/osm/rails.json', JSON.stringify({ ways: ways.map((w) => ({ id: w.id, ...(w.tags.service && { siding: true }), pts: w.geometry.map(round) })), stations }));
console.log(`${ways.length} ways; ${Object.entries(stations).map(([k, v]) => `${k}: ${Object.keys(v).join(' ')}`).join(', ')}`);
