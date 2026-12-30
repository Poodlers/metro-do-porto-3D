import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { addDays } from '../shared/dates.ts';
import { plain } from '../shared/names.ts';
import { servicesOn, usableDate, type Gtfs, type GtfsTrip } from './gtfs.ts';

/** The sections the lists come in, as far as they matter around Porto. */
export type Service = 'long' | 'regional' | 'urban';
const SECTIONS: [RegExp, Service | null][] = [[/^LONGO CURSO$/, 'long'], [/^REGIONAL$/, 'regional'], [/^URBANOS PORTO$/, 'urban'], [/^URBANOS /, null]];
const SERVICE: Record<string, Service> = { AP: 'long', IC: 'long', IN: 'long', IR: 'regional', R: 'regional', U: 'urban' };

/** What a ruling says of one service on one day. Some trains change number on the way, and are listed under both. */
export interface Guaranteed {
  /** Whether the strike touches every train, so that only those in `run` are sure. Otherwise all but those in `cut` are. */
  all: boolean;
  run: string[][];
  cut: string[][];
  /** Trains that run only part of the way, with the stations they run between, or null where that could not be read. */
  part: Record<string, [string, string] | null>;
}
export type GuaranteedDay = Partial<Record<Service, Guaranteed>>;
/** The trains guaranteed on strike days, by date. */
export type GuaranteedDays = Record<string, GuaranteedDay>;

interface Cell { str: string; x: number; mid: number; y: number }

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Points a mark may be off the middle of its column. */
const OFF = 15;

/** "18-dez" or "30/out", in the year that puts it after the ruling. The eve of a strike may come just before. */
function dateOf(words: string, published: string): string | undefined {
  const [, day, month] = /^(\d{1,2})[-/]([a-z]{3})\.?$/i.exec(words) ?? [];
  const m = MONTHS.indexOf(month?.toLowerCase()) + 1;
  if (!m) return undefined;
  const date = (year: number) => `${year}-${String(m).padStart(2, '0')}-${day.padStart(2, '0')}`;
  const year = +published.slice(0, 4);
  return date(year) < addDays(published, -30) ? date(year + 1) : date(year);
}

/**
 * Reads the documents of one ruling on the minimum service at CP: the decision, and a list of trains with a column
 * for each day, "SM" marking those that must run. Returns nothing when there is no such list, as many are scans or
 * put it in words, and throws when it does not add up.
 */
export async function readRuling(documents: Uint8Array[], published: string): Promise<GuaranteedDays> {
  const days: GuaranteedDays = {};
  let said = '';
  for (const bytes of documents) {
    // It takes the bytes for itself, so it gets a copy.
    const doc = await getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
    try {
      const list = new List(days, published);
      for (let n = 1; n <= doc.numPages; n++) {
        const { items } = await (await doc.getPage(n)).getTextContent();
        const cells = items.flatMap((i): Cell[] => ('str' in i && i.str.trim() ? [{ str: i.str.trim(), x: i.transform[4], mid: i.transform[4] + i.width / 2, y: i.transform[5] }] : []));
        if (!list.page(cells)) said += ` ${cells.map((c) => c.str).join(' ')}`;
      }
      for (const date of list.unclear) delete days[date];
    } finally {
      await doc.loadingTask.destroy();
    }
  }
  if (!Object.keys(days).length) return {};
  said = said.replace(/\s+/g, ' ');
  if (!/anex[oa]/i.test(said)) throw new Error('the decision could not be read, only its list');
  // Before the decision itself come the arguments, which quote other rulings.
  said = said.slice(Math.max(0, said.lastIndexOf('DECISÃO')));
  // The list is what the company proposed, and the court may have changed it.
  if (/exce[cp]?[cç][aã]o d[aeo]s? seguintes|não (?:fixar|definir)[^.]{0,30}serviços mínimos/i.test(said)) throw new Error('the decision departs from its list');
  return days;
}

/** The list of trains in one document, which runs over many pages. */
class List {
  private service: Service | null = null;
  /** Marks since the last sums, to check against the next ones. */
  private tally: Record<string, { run: number; cut: number }> = {};
  private affected: Record<string, [planned: number, affected: number]> = {};
  private planned: Record<string, number> = {};
  readonly unclear = new Set<string>();

  constructor(private days: GuaranteedDays, private published: string) {}

  /** Whether the page is part of the list. */
  page(cells: Cell[]): boolean {
    const columns = cells.flatMap((c) => {
      const date = dateOf(c.str, this.published);
      return date ? [{ date, mid: c.mid, y: c.y }] : [];
    });
    const head = Math.max(...cells.filter((c) => c.str.startsWith('Número')).map((c) => c.y));
    if (!columns.length || !Number.isFinite(head) || columns.some((c) => Math.abs(c.y - head) > 20)) return false;
    const end = Math.max(...columns.map((c) => c.mid)) + OFF;
    const of = (row: Cell[]) => columns.map(({ date, mid }) => ({ date, cell: row.find((c) => Math.abs(c.mid - mid) < OFF)?.str }));
    const rows: Cell[][] = [];
    for (const c of [...cells].sort((a, b) => b.y - a.y)) {
      if (rows.length && rows.at(-1)![0].y - c.y < 3) rows.at(-1)!.push(c);
      else rows.push([c]);
    }
    // Notes at the right go with the train nearest to them, over as many lines as they need.
    const trains: { y: number; numbers: string[]; note: string }[] = [];
    for (const row of rows) {
      row.sort((a, b) => a.x - b.x);
      const section = SECTIONS.find(([name]) => name.test(row.map((c) => c.str).join(' ')));
      if (section) this.service = section[1];
      const sum = /^(%? ?Comboios|% ?SM)/.exec(row[0].str) ? row[0].str : '';
      if (sum) this.sum(sum, of(row));
      if (!/^\d{2,5}$/.test(row[0].str) || row[0].y > head) continue;
      const numbers = row.slice(0, 2).map((c) => c.str).filter((n) => /^\d{2,5}$/.test(n));
      trains.push({ y: row[0].y, numbers, note: '' });
      for (const { date, cell } of of(row)) {
        const mark = cell === 'SM' ? 'run' : /^greve$/i.test(cell ?? '') ? 'cut' : null;
        const tally = (this.tally[date] ??= { run: 0, cut: 0 });
        if (mark) tally[mark]++;
        if (!this.service) continue;
        const known = ((this.days[date] ??= {})[this.service] ??= { all: true, run: [], cut: [], part: {} });
        if (mark) known[mark].push(numbers);
      }
    }
    for (const c of [...cells].sort((a, b) => b.y - a.y || a.x - b.x)) {
      if (c.x < end || c.y > head - 5 || !trains.length) continue;
      const near = trains.reduce((a, b) => (Math.abs(a.y - c.y) <= Math.abs(b.y - c.y) ? a : b));
      if (Math.abs(near.y - c.y) < 12) near.note += ` ${c.str}`;
    }
    if (this.service) {
      for (const { numbers, note } of trains) {
        if (!/apenas/i.test(note)) continue;
        const [, from, to] = /entre\s+(.+?)\s*(?:-|–|\be\b)\s*(.+?)\s*$/i.exec(note) ?? [];
        for (const { date } of columns) for (const n of numbers) this.days[date][this.service]!.part[n] = from ? [from, to] : null;
      }
    }
    return true;
  }

  /** The sums under a part of the list, which say whether it was read right and whether the strike touches every train. */
  private sum(label: string, values: { date: string; cell?: string }[]): void {
    for (const { date, cell } of values) {
      const value = Number(cell);
      if (Number.isNaN(value)) continue;
      if (/^Comboios Programados/.test(label)) this.planned[date] = value;
      else if (/^Comboios Afec?tados/.test(label)) this.affected[date] = [this.planned[date], value];
      else if (/^Comboios SM$/.test(label)) {
        const { run, cut } = this.tally[date] ?? { run: 0, cut: 0 };
        const [planned, affected] = this.affected[date] ?? [];
        if (run !== value) throw new Error(`${run} trains marked for ${date}, and ${value} in the sum`);
        if (planned !== affected) {
          // A train without a mark is then one that runs, if those with one add up.
          // Else the list doesn't tell those stopped from those left alone, and is of no use for that day.
          if (run + cut !== affected) this.unclear.add(date);
          if (this.service) this.days[date][this.service]!.all = false;
        }
        delete this.tally[date];
      }
    }
  }
}

/** Of the trains guaranteed, how many must be in the timetable for it to be the one the list was made from. */
const KNOWN = 0.9;

export interface CpStrikeDay {
  trips: GtfsTrip[];
  normal: string[];
  notice: { en: string; pt: string };
}

const NAMES: Record<Service, [en: string, pt: string]> = { long: ['long-distance', 'de longo curso'], regional: ['regional', 'regionais'], urban: ['urban', 'urbanos'] };

/** The trains sure to run on a strike day, or undefined if no list says or it does not fit the timetable. */
export function guaranteedOn(g: Gtfs, date: string, days: GuaranteedDays): CpStrikeDay | undefined {
  const day = days[date];
  const used = usableDate(g, date);
  if (!day || !used) return undefined;
  const services = servicesOn(g, used);
  const number = (t: GtfsTrip) => t.id.split('_')[0];
  const usual = g.trips.filter((t) => services.has(t.service));
  const there = new Set(usual.map(number));
  const wanted = Object.values(day).flatMap((s) => s.run);
  if (!wanted.length || wanted.filter((train) => train.some((n) => there.has(n))).length < KNOWN * wanted.length) {
    console.log(`cp: the list of trains for ${date} does not fit the timetable, so it is left out`);
    return undefined;
  }
  const trips = usual.flatMap((t): GtfsTrip[] => {
    const said = day[SERVICE[g.routes.get(t.route)?.name ?? '']];
    if (!said) return [t];
    const n = number(t);
    if (said.all ? !said.run.flat().includes(n) : said.cut.flat().includes(n)) return [];
    if (!(n in said.part)) return [t];
    const part = said.part[n] && between(g, t, said.part[n]);
    return part ? [part] : [];
  });
  const unsaid = (Object.keys(NAMES) as Service[]).filter((s) => !day[s]);
  const all = Object.values(day).every((s) => s.all);
  const notice = all
    ? { en: 'Only the trains guaranteed by the minimum service are shown. Others may still run.', pt: 'Só aparecem os comboios garantidos pelos serviços mínimos. Poderão circular outros.' }
    : { en: 'Trains the strike is expected to stop are left out.', pt: 'Os comboios que a greve deverá suprimir não aparecem.' };
  if (unsaid.length) {
    notice.en += ` No ${unsaid.map((s) => NAMES[s][0]).join(' or ')} trains are guaranteed, so those shown may not run.`;
    notice.pt += ` Não há garantias para os comboios ${unsaid.map((s) => NAMES[s][1]).join(' nem ')}: os que aparecem podem não circular.`;
  }
  return { trips, normal: [], notice };
}

/** The part of a trip between two stations. */
function between(g: Gtfs, t: GtfsTrip, ends: [string, string]): GtfsTrip | null {
  const names = t.stops.map((s) => plain(g.stops.get(s)!.name));
  const [a, b] = ends.map((e) => names.findIndex((n) => n === plain(e) || n.startsWith(`${plain(e)} `) || n.endsWith(` ${plain(e)}`)));
  if (a < 0 || b <= a) return null;
  return { ...t, headsign: g.stops.get(t.stops[b])!.name, stops: t.stops.slice(a, b + 1), arr: t.arr.slice(a, b + 1), dep: t.dep.slice(a, b + 1) };
}
