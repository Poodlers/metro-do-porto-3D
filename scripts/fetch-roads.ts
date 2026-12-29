// Refreshes data/osm/roads.json: every road within reach of an STCP route (© OpenStreetMap contributors, ODbL).
// Run by hand after npm start has downloaded the timetables: npx tsx scripts/fetch-roads.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { parseGtfs } from '../src/timetables/gtfs.ts';
import type { LonLat } from '../src/shared/types.ts';
import { overpass } from './overpass.ts';

/** About 45 m. */
const CELL = 0.0005;
const near = new Set<string>();
const cell = ([x, y]: LonLat) => [Math.floor(x / CELL), Math.floor(y / CELL)] as const;
let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
for (const pts of parseGtfs(readFileSync('data/cache/stcp.zip')).shapes.values())
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const n = Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) / (CELL / 2)) || 1;
    for (let k = 0; k <= n; k++) {
      const p: LonLat = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n];
      [west, south, east, north] = [Math.min(west, p[0]), Math.min(south, p[1]), Math.max(east, p[0]), Math.max(north, p[1])];
      const [x, y] = cell(p);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) near.add(`${x + i},${y + j}`);
    }
  }

const ROADS = '^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|busway|road)(_link)?$';
const ways = new Map<number, object>();
const N = 3;
for (let i = 0; i < N * N; i++) {
  const [c, r] = [i % N, Math.floor(i / N)];
  const box = [south + ((north - south) * r) / N, west + ((east - west) * c) / N, south + ((north - south) * (r + 1)) / N, west + ((east - west) * (c + 1)) / N];
  const found = await overpass(`(way["highway"~"${ROADS}"](${box});way["highway"="pedestrian"]["bus"](${box}););out tags geom qt;`);
  for (const w of found) {
    const t = w.tags;
    if (/^(parking_aisle|driveway|drive-through)$/.test(t.service ?? '') && !t.bus) continue;
    const pts = w.geometry.map((g: { lon: number; lat: number }): LonLat => [+g.lon.toFixed(6), +g.lat.toFixed(6)]);
    if (!pts.some((p: LonLat) => near.has(cell(p).join()))) continue;
    const oneway = t.oneway === '-1' ? -1 : t.oneway === 'yes' || /roundabout|circular/.test(t.junction ?? '') || (t.highway === 'motorway' && t.oneway !== 'no') ? 1 : 0;
    ways.set(w.id, { pts, ...(oneway && { oneway }), ...(((t.tunnel && t.tunnel !== 'no') || t.covered === 'yes') && { tunnel: true }), ...(t.highway === 'service' && { minor: true }) });
  }
  console.log(`${i + 1} of ${N * N}: ${ways.size} roads`);
}
writeFileSync('data/osm/roads.json', JSON.stringify([...ways.values()]));
