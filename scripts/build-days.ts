import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { addDays, DAYS_AHEAD, DAYS_BACK, inPorto } from '../src/shared/dates.ts';
import { NetworkBuilder } from '../src/timetables/network.ts';
import { strikesNow } from '../src/timetables/strikewatch.ts';
import { Timetables, type Key } from '../src/timetables/timetables.ts';

/**
 * Writes a file for each day the map can show: `tsx scripts/build-days.ts <folder> [date]`.
 * Without a date, every day in reach, and it fails if a timetable is missing, so that the site online stays as it was.
 */
const [folder, only] = process.argv.slice(2);
const timetables = new Timetables('data/cache');
await timetables.insist(only ? [] : [15_000, 60_000, 180_000]);
const today = inPorto(Date.now()).date;
// Two more than can be picked, so that a day or two without a new build goes unnoticed.
const dates = only ? [only] : Array.from({ length: DAYS_BACK + DAYS_AHEAD + 3 }, (_, i) => addDays(today, i - DAYS_BACK));
const load = (key: Key) => timetables.load(key, only);
const sources = { metro: load('metro'), stcp: load('stcp'), unir: load('unir'), cp: load('cp') };
const missing = Object.entries(sources).filter(([, g]) => !g).map(([key]) => key);
if (missing.length && !only) throw new Error(`no timetable for ${missing.join(', ')}`);
const strikes = await strikesNow('data/cache', sources.metro);
mkdirSync(folder, { recursive: true });
const builder = new NetworkBuilder();
let bytes = 0;
for (const date of dates) {
  const body = gzipSync(JSON.stringify({ ...builder.build(date, sources, strikes), construction: builder.construction }), { level: 9 });
  writeFileSync(join(folder, `${date}.json.gz`), body);
  bytes += body.length;
}
console.log(`${dates.length} days, ${(bytes / 1e6).toFixed(1)} MB`);
