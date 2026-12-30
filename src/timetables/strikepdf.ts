import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { plain } from '../shared/names.ts';
import type { Gtfs, GtfsTrip } from './gtfs.ts';
import { seconds, type Line, type StrikeTimetable } from './strikes.ts';

interface Text {
  str: string;
  x: number;
  y: number;
  size: number;
  upright: boolean;
}

/** Minutes a stretch between two stops may differ from the usual before the page is taken to be misread. */
const ODD = 2;

/**
 * Reads a timetable document of Metro do Porto: a page for each line and direction, with a column per station,
 * its name written upwards, and a row per trip. Throws when anything looks different from that, as wrong times
 * are worse than none.
 */
export async function readStrikePdf(bytes: Uint8Array, g: Gtfs): Promise<Pick<StrikeTimetable, 'normal' | 'lines'>> {
  // It takes the bytes for itself, so it gets a copy.
  const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const lines: Line[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      const texts = items.flatMap((i): Text[] => {
        if (!('str' in i) || !i.str.trim()) return [];
        const [a, b, , , x, y] = i.transform as number[];
        return [{ str: i.str.trim(), x, y, size: Math.hypot(a, b), upright: Math.abs(b) > Math.abs(a) }];
      });
      lines.push(...readPage(texts, g, n));
    }
  } finally {
    await doc.loadingTask.destroy();
  }
  if (!lines.length) throw new Error('no trips in the document');
  const letter = (route: string) => g.routes.get(route)!.name[0];
  const covered = new Set(lines.map((l) => letter(l.route)));
  return { lines, normal: [...g.routes.keys()].filter((r) => !covered.has(letter(r))) };
}

function readPage(texts: Text[], g: Gtfs, page: number): Line[] {
  const cells = texts.filter((t) => !t.upright && /^(\d\d:\d\d|-)$/.test(t.str));
  // The cover, or an empty last page.
  if (!cells.some((c) => c.str !== '-')) return [];
  const fail = (why: string) => new Error(`page ${page}: ${why}`);
  const line = texts.find((t) => t.size > 14 && /^[A-F]$/.test(t.str))?.str;
  if (!line) throw fail('no line');
  const top = Math.max(...cells.map((c) => c.y));
  const upright = texts.filter((t) => t.upright && t.size > 5.2 && t.size < 5.8 && t.y > top);
  const base = Math.min(...upright.map((t) => t.y));
  const heads = upright.filter((t) => t.y < base + 2).sort((a, b) => a.x - b.x);

  const names = heads.map((h) => plain(h.str)).join('|');
  const nameOf = (id: string) => plain(g.stops.get(id)!.name);
  const full = g.trips.find((t) => g.routes.get(t.route)!.name === line && t.stops.map(nameOf).join('|') === names);
  if (!full) throw fail(`line ${line} has other stations: ${names}`);

  const rows = new Map<number, string[]>();
  for (const c of cells) {
    const y = [...rows.keys()].find((k) => Math.abs(k - c.y) < 1.5) ?? c.y;
    if (!rows.has(y)) rows.set(y, []);
    const middle = c.x + (c.str === '-' ? 1 : 6.5);
    const column = heads.reduce((best, h, i) => (Math.abs(h.x - 2 - middle) < Math.abs(heads[best].x - 2 - middle) ? i : best), 0);
    if (rows.get(y)![column]) throw fail('two times in one place');
    rows.get(y)![column] = c.str;
  }

  const found = new Map<string, Line>();
  for (const row of [...rows.entries()].sort((a, b) => b[0] - a[0]).map(([, r]) => r)) {
    const at = full.stops.flatMap((_, i) => (row[i] === '-' ? [] : [i]));
    if (at.some((i) => !row[i])) throw fail('a trip with a gap');
    const stops = at.map((i) => full.stops[i]);
    const times = at.map((i) => row[i]);
    const key = stops.join();
    let l = found.get(key);
    if (!l) {
      // Line Bx shares its page with line B, and skips stations in the middle.
      const usual = g.trips.find((t) => g.routes.get(t.route)!.name[0] === line && t.stops.join() === key);
      if (!usual && at.at(-1)! - at[0] !== at.length - 1) throw fail('a trip that skips unusual stations');
      found.set(key, (l = { route: (usual ?? full).route, headsign: g.stops.get(stops.at(-1)!)!.name, stops, trips: [] }));
    }
    l.trips.push(times.join(' '));
  }
  for (const l of found.values()) check(l, g, fail);
  return [...found.values()];
}

const median = (x: number[]) => [...x].sort((a, b) => a - b)[x.length >> 1];
/** Seconds between one stop and the next, for each such pair. */
const hops = (trips: number[][]) => trips[0].slice(1).map((_, i) => median(trips.map((t) => t[i + 1] - t[i])));

/** Compares the times between stops with the usual. */
function check(l: Line, g: Gtfs, fail: (why: string) => Error): void {
  const trips = l.trips.map((t) => t.split(' ').map(seconds));
  if (trips.some((t) => t.some((x, i) => i && x < t[i - 1]))) throw fail('a trip back in time');
  const key = l.stops.join();
  const usual = g.trips.flatMap((t: GtfsTrip) => {
    const from = t.route === l.route ? t.stops.indexOf(l.stops[0]) : -1;
    return from >= 0 && t.stops.slice(from, from + l.stops.length).join() === key ? [t.dep.slice(from, from + l.stops.length)] : [];
  });
  if (!usual.length) throw fail('nothing to compare with');
  const normal = hops(usual);
  if (hops(trips).some((h, i) => Math.abs(h - normal[i]) > ODD * 60)) throw fail('times between stations unlike the usual');
}
