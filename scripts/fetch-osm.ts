// Refreshes data/osm/*.json from OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Run by hand: npx tsx scripts/fetch-osm.ts
import { writeFileSync } from 'node:fs';
import { overpass } from './overpass.ts';

const round = (g: { lon: number; lat: number }) => [+g.lon.toFixed(6), +g.lat.toFixed(6)];
const inTunnel = (tags: any) => !!tags?.tunnel && !['no', 'building_passage'].includes(tags.tunnel);

const METRO = '(41.05,-8.80,41.42,-8.40)';
const BOAVISTA = '(41.150,-8.695,41.180,-8.622)';
// One at a time: the public servers turn away parallel queries.
const ways = await overpass(`way["railway"~"^(light_rail|subway|tram)$"]${METRO};out tags geom;`);
const relations = await overpass(`relation["route"~"^(light_rail|subway|tram)$"]["operator"="ViaPorto"]${METRO};out geom;`);
const cpTunnels = await overpass(`way["railway"="rail"]["tunnel"="yes"](40.80,-8.75,41.52,-8.10);out tags geom;`);
const roads = await overpass(
    `(way["highway"="busway"]${BOAVISTA};way["highway"="construction"]["name"="Metrobus"]${BOAVISTA};` +
      `way["highway"]["name"~"^(Avenida da Boavista|Avenida do Marechal Gomes da Costa|Praça do Império|Praça de Mouzinho de Albu.*|Praça de Gonçalves Zarco|Praça da Cidade do Salvador)$"]${BOAVISTA};);out tags geom;`,
  );
const stops = await overpass(`nwr["public_transport"="platform"]["operator"="Metro do Porto"]["bus"="yes"]${BOAVISTA};out center tags;`);

writeFileSync(
  'data/osm/metro.json',
  JSON.stringify({
    ways: ways.map((w) => ({ id: w.id, tunnel: inTunnel(w.tags), pts: w.geometry.map(round) })),
    relations: relations.map((r) => ({
      ref: / Bx:/.test(r.tags.name) ? 'Bx' : r.tags.ref,
      name: r.tags.name,
      ways: r.members.filter((m: any) => m.type === 'way' && !m.role).map((m: any) => m.ref),
      stops: r.members.filter((m: any) => m.type === 'node' && m.role.startsWith('stop')).map(round),
    })),
  }),
);
writeFileSync('data/osm/cp-tunnels.json', JSON.stringify(cpTunnels.map((w) => w.geometry.map(round))));
writeFileSync(
  'data/osm/metrobus.json',
  JSON.stringify({
    ways: roads.map((w) => ({
      id: w.id,
      name: w.tags.name ?? '',
      busway: w.tags.highway === 'busway' || w.tags.construction === 'service',
      oneway: w.tags.oneway === 'yes' || w.tags.junction === 'roundabout',
      pts: w.geometry.map(round),
    })),
    stops: stops.map((n) => ({ name: n.tags.name ?? '', at: round(n.center ?? n) })),
  }),
);
console.log(`metro ${ways.length} ways, ${relations.length} routes; ${cpTunnels.length} CP tunnels; ${roads.length} roads`);
