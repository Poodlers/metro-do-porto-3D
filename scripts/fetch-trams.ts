// Refreshes data/osm/trams.json from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Run by hand: npx tsx scripts/fetch-trams.ts
import { writeFileSync } from 'node:fs';
import { overpass } from './overpass.ts';

const round = (g: { lon: number; lat: number }) => [+g.lon.toFixed(6), +g.lat.toFixed(6)];
const ROUTES = 'relation["route"="tram"]["network:short"="STCP"](41.12,-8.70,41.18,-8.58)';
// One at a time: the public servers turn away parallel queries.
const routes = await overpass(`${ROUTES};out geom;`);
const nodes = await overpass(`${ROUTES};node(r);out tags;`);
const names = new Map(nodes.map((n) => [n.id, n.tags?.name ?? '']));

const ways = new Map<number, unknown>();
for (const r of routes) for (const m of r.members) if (m.type === 'way' && !m.role) ways.set(m.ref, { id: m.ref, pts: m.geometry.map(round) });
writeFileSync(
  'data/osm/trams.json',
  JSON.stringify({
    ways: [...ways.values()],
    routes: routes.map((r) => ({
      line: r.tags.ref,
      to: r.tags.to,
      ways: r.members.filter((m: any) => m.type === 'way' && !m.role).map((m: any) => m.ref),
      stops: r.members.filter((m: any) => m.type === 'node' && m.role.startsWith('stop')).map((m: any) => ({ id: m.ref, name: names.get(m.ref), at: round(m) })),
    })),
  }),
);
console.log(`${ways.size} ways, ${routes.map((r) => `${r.tags.ref} to ${r.tags.to}`).join(', ')}`);
