import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { NetworkBuilder } from './network.ts';
import { Timetables, type Key } from './timetables.ts';

/**
 * The heavy work, run as a program of its own that ends when done: timetables take over a gigabyte
 * to read and a day takes seconds to build, which would hold up everyone looking at the map.
 */
const send = (message: unknown) => new Promise<void>((done, fail) => process.send!(message, (e: Error | null) => (e ? fail(e) : done())));

const timetables = new Timetables(fileURLToPath(new URL('../../data/cache', import.meta.url)));
const [task, ...dates] = process.argv.slice(2);

if (task === 'refresh') await send(await timetables.refresh());
else {
  const builder = new NetworkBuilder();
  const load = (key: Key) => timetables.load(key);
  for (const date of dates) {
    const built = builder.build(date, { metro: load('metro'), stcp: load('stcp'), unir: load('unir'), cp: load('cp') });
    const stops = Object.values(built.stops).filter((s) => s.network === 'stcp').map((s) => s.id.split(':')[1]);
    await send({ date, body: gzipSync(JSON.stringify({ ...built, construction: builder.construction }), { level: 6 }), stops });
  }
}
process.disconnect?.();
