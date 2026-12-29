import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import type { Shape } from '../shared/types.ts';
import { NetworkBuilder } from './network.ts';
import { Timetables, type Key } from './timetables.ts';

/**
 * The heavy work, run as a program of its own that ends when done: reading timetables takes hundreds
 * of megabytes and a day takes seconds to build, which would hold up everyone looking at the map.
 */
const send = (message: unknown) => new Promise<void>((done, fail) => process.send!(message, (e: Error | null) => (e ? fail(e) : done())));

const cache = new URL('../../data/cache/', import.meta.url);
const timetables = new Timetables(fileURLToPath(cache));
const [task, date] = process.argv.slice(2);

/** Bus routes already put on the streets, which takes most of the time. They hold for one street map. */
const file = new URL('routes.json', cache);
const streets = createHash('sha1').update(readFileSync(new URL('../../data/osm/roads.json', import.meta.url))).digest('hex');
function savedRoutes(): Map<string, Shape> {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as { streets: string; routes: [string, Shape][] };
    return new Map(saved.streets === streets ? saved.routes : []);
  } catch {
    return new Map();
  }
}

if (task === 'refresh') await send(await timetables.refresh());
else {
  const builder = new NetworkBuilder(savedRoutes());
  const known = builder.snapped.size;
  const load = (key: Key) => timetables.load(key, date);
  const day = builder.build(date, {
    get metro() { return load('metro'); },
    get stcp() { return load('stcp'); },
    get unir() { return load('unir'); },
    get cp() { return load('cp'); },
  });
  if (builder.snapped.size > known) writeFileSync(file, JSON.stringify({ streets, routes: [...builder.snapped] }));
  const stops = Object.values(day.stops).filter((s) => s.network === 'stcp').map((s) => s.id.split(':')[1]);
  await send({ date, body: gzipSync(JSON.stringify({ ...day, construction: builder.construction }), { level: 6 }), stops });
}
process.disconnect?.();
