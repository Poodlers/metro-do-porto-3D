import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { addDays, inPorto } from '../shared/dates.ts';
import type { Gtfs } from './gtfs.ts';
import { readRuling, type GuaranteedDays } from './cpstrike.ts';
import { datesIn, isStrike, OPERATORS, strikeDays, type Article, type Operator } from './strikenews.ts';
import { readStrikePdf } from './strikepdf.ts';
import { BY_HAND, type StrikeTimetables } from './strikes.ts';
import { politeFetch, type Fetch } from './timetables.ts';

/** The strikes known of: the days each operator has one announced, and what the metro and CP run on them. */
export interface Strikes {
  announced: Record<Operator, string[]>;
  metro: StrikeTimetables;
  cp: GuaranteedDays;
}

/** With what is written by hand added, which wins as someone has checked it. */
function withHand(announced: Record<Operator, string[]>, found: StrikeTimetables, cp: GuaranteedDays = {}): Strikes {
  const metro = { days: { ...found.days, ...BY_HAND.days }, timetables: { ...found.timetables, ...BY_HAND.timetables } };
  // A timetable for a few days only is itself a sign of a strike, but it could be for a feast too.
  return { announced: { ...announced, metro: [...new Set([...announced.metro, ...Object.keys(BY_HAND.days)])].sort() }, metro, cp };
}
export const ONLY_BY_HAND = withHand({ metro: [], stcp: [], unir: [], cp: [] }, { days: {}, timetables: {} });

/** The days of the strike on a date and of those after it. Days in a row are taken for one strike. */
export function strikeFrom(days: string[], date: string): string[] {
  let from = date;
  while (days.includes(addDays(from, -1))) from = addDays(from, -1);
  return days.filter((d) => d >= from);
}

/** Leaves out strikes that are over, but keeps the first days of one that is still on. */
function notOver(days: string[], today: string): string[] {
  const recent = addDays(today, -2);
  const first = days.find((d) => d >= recent);
  return first ? strikeFrom(days, first) : [];
}

const METRO = 'https://www.metrodoporto.pt';
/** News sites that answer a search with a feed. */
const FEEDS = [
  ...['greve', 'greve+metro', 'greve+stcp', 'greve+unir', 'greve+comboios'].map((q) => `https://viva-porto.pt/?s=${q}&feed=rss2`),
  ...['greve+comboios', 'greve+metro+porto', 'greve+autocarros'].map((q) => `https://ominho.pt/?s=${q}&feed=rss2`),
];
/** A calendar of strikes put together from official notices, with a page for each of these operators. */
const CALENDAR: [Operator, string][] = [['cp', 'cp'], ['stcp', 'stcp'], ['metro', 'metro-porto']];
const calendarPage = (page: string) => `https://greveshoje.pt/greve-${page}/`;
const SHORT_MONTHS: Record<string, string> = {
  jan: 'janeiro', fev: 'fevereiro', mar: 'março', abr: 'abril', mai: 'maio', jun: 'junho', jul: 'julho', ago: 'agosto', set: 'setembro', out: 'outubro', nov: 'novembro', dez: 'dezembro',
};
/** Strikes that leave the vehicles running. */
const ASIDE = /cafetaria|bilheteira/i;
const CALLED_OFF = /desconvocad|cancelad|suspens/i;
/** Strikes need two weeks' notice, and older news only confuses. */
const NEWS_DAYS = 45;
const HOUR = 3_600_000;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', ldquo: '“', rdquo: '”', ordm: 'º', ordf: 'ª' };
/** &ccedil; and the like: a letter and the name of its accent. */
const ACCENTS: Record<string, string> = { acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', cedil: '\u0327', uml: '\u0308' };
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : (ENTITIES[name] ?? accented(name) ?? all)));
const accented = (name: string) => {
  const accent = ACCENTS[name.slice(1)];
  return accent && (name[0] + accent).normalize('NFC');
};
/** The words of a page, with a new line where a block ends. */
export const wordsOf = (html: string) =>
  decode(html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<\/?(?:p|div|br|li|h\d|ul|tr)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, '')).replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();

export function readFeed(xml: string): Article[] {
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].flatMap(([item]) => {
    const field = (name: string) => wordsOf((new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/^\s*&lt;/, '<'));
    const at = Date.parse(field('pubDate'));
    // The end of each summary says the title again.
    return Number.isNaN(at) ? [] : [{ title: field('title'), text: field('description').replace(/O conteúdo [\s\S]*$/, ''), published: inPorto(at).date }];
  });
}

/** The strike days on an operator's page of the calendar: a card per strike, with days such as "31 dez – 1 jan" or "2–8 jan". */
export function readCalendar(html: string, today: string): string[] {
  if (!/Há greve/.test(html)) throw new Error('not a page of the calendar');
  const days = [...html.matchAll(/<article class="greve[\s\S]*?<\/article>/g)].flatMap(([card]) => {
    const title = wordsOf(/<h3>([\s\S]*?)<\/h3>/.exec(card)?.[1] ?? '');
    const state = /data-estado="([^"]*)"/.exec(card)?.[1];
    // The first card only says whether there is a strike today, and has today's date either way.
    if (!title || !state) return [];
    const when = wordsOf(/<p class="meta">([\s\S]*?)<\/p>/.exec(card)?.[1] ?? '').split(' · ')[1] ?? '';
    // One without an end is a strike on overtime or the like, and would warn for ever.
    if (ASIDE.test(title) || CALLED_OFF.test(state) || /^desde/.test(when)) return [];
    return datesIn(when.replace(/\s*[–-]\s*/g, ' a ').replace(/ ([a-z]{3})\b/g, (all, m: string) => (SHORT_MONTHS[m] ? ` de ${SHORT_MONTHS[m]}` : all)).replace(/ (20\d\d)/g, ' de $1'), today);
  });
  return [...new Set(days)].sort();
}

/** Metro do Porto's latest news in full, as the titles seldom mention the strike. */
async function metroNews(get: Fetch): Promise<Article[]> {
  const list = await (await get(`${METRO}/pages/862`)).text();
  const ids = [...new Set([...list.matchAll(/news_id=(\d+)/g)].map((m) => m[1]))].slice(0, 6);
  if (!ids.length) throw new Error('no news on metrodoporto.pt');
  return Promise.all(ids.map(async (id) => {
    const text = wordsOf(await (await get(`${METRO}/pages/863?news_id=${id}`)).text());
    const [, d, m, y] = /^(\d{1,2})\s+(\p{L}+)\s+(20\d\d)$/mu.exec(text) ?? [];
    const [published] = d ? datesIn(`${d} de ${m} de ${y}`, `${y}-06-30`) : [];
    if (!published) throw new Error(`no date on news ${id}`);
    return { title: '', text, published };
  }));
}

/** What CP's page of notices is made from. */
const CP_NOTICES = 'https://www.cp.pt/bei/getContentsList?path=PWA/Homepage/Avisos&itensPage=50&page=1&order=priority:desc';
interface CpNotice {
  taxonomyCategoryBriefs?: { taxonomyCategoryName: string }[];
  contentFields?: unknown;
  [other: string]: unknown;
}
/** Services that come near Porto. */
const CP_HERE = /Porto|Alfa|Intercidades|Internacional|Regional|Minho|Douro/;

/** The days CP itself expects a strike to stop trains. Its cafés and ticket offices strike too, and the trains still run. */
export function readCpNotices({ item }: { item: CpNotice[] }, today: string): string[] {
  const days = item.flatMap((notice) => {
    const about = (notice.taxonomyCategoryBriefs ?? []).map((c) => c.taxonomyCategoryName);
    if (about.length && !about.some((c) => CP_HERE.test(c))) return [];
    const fields = portuguese(notice);
    const said = (label: string) => wordsOf(fields.find((f) => f.label === label)?.contentFieldValue?.data ?? '');
    const title = said('Título conteúdo');
    const text = said('Texto');
    if (!isStrike(title) || ASIDE.test(title) || CALLED_OFF.test(title)) return [];
    let dates = datesIn(title, today);
    if (!dates.length) dates = datesIn(said('Lead'), today);
    if (!dates.length) {
      const [from, to] = [said('Data de início'), said('Data de fim')].map((d) => d.slice(0, 10));
      dates = from && to ? datesBetween(from, to) : from ? [from] : [];
    }
    if (dates.length && /véspera e (?:no )?dia seguinte/i.test(text)) dates = [addDays(dates[0], -1), ...dates, addDays(dates.at(-1)!, 1)];
    return dates;
  });
  return [...new Set(days)].sort();
}

interface CpField { label?: string; contentFieldValue?: { data?: string } }
/** The fields of a notice in Portuguese, wherever in it they are. */
function portuguese(x: unknown): CpField[] {
  if (!x || typeof x !== 'object') return [];
  const own = (x as Record<string, unknown>)['pt-PT'];
  if (Array.isArray(own)) return own as CpField[];
  for (const v of Object.values(x)) {
    const found = portuguese(v);
    if (found.length) return found;
  }
  return [];
}

const datesBetween = (from: string, to: string): string[] => {
  const days = [from];
  while (days.at(-1)! < to && days.length < 31) days.push(addDays(days.at(-1)!, 1));
  return days;
};

/** The timetables Metro do Porto links to that are for certain days only: "Horários (04.01 a 08.01.2027)". */
export function datedPdfs(html: string): { url: string; days: string[] }[] {
  return [...html.matchAll(/<a\b[^>]*href="([^"]+\.pdf)"[^>]*>([\s\S]*?)<\/a>/gi)].flatMap(([, href, label]) => {
    const [, d1, m1, y1, d2, m2, y2] = /\((?:[^()\d]*)(\d\d)\.(\d\d)(?:\.(\d{4}))?(?:\s*(?:a|e|-|–)\s*(\d\d)\.(\d\d)\.(\d{4}))?\)/.exec(wordsOf(label)) ?? [];
    if (!d1 || !(y1 ?? y2)) return [];
    const to = d2 ? `${y2}-${m2}-${d2}` : `${y1}-${m1}-${d1}`;
    const from = `${y1 ?? (m1 > m2 ? +y2 - 1 : y2)}-${m1}-${d1}`;
    return [{ url: new URL(href, METRO).href, days: datesBetween(from, to) }];
  });
}

async function metroTimetables(g: Gtfs, get: Fetch, log: (m: string) => void): Promise<StrikeTimetables> {
  const found: StrikeTimetables = { days: {}, timetables: {} };
  for (const { url, days } of datedPdfs(await (await get(`${METRO}/pages/337`)).text())) {
    try {
      const read = await readStrikePdf(new Uint8Array(await (await get(url)).arrayBuffer()), g);
      const missing = [...new Set(read.normal.map((r) => g.routes.get(r)!.name[0]))].join(', ');
      const name = `found-${days[0]}`;
      found.timetables[name] = {
        ...read,
        ...(missing && { notice: { en: `It says nothing of line ${missing}, which is shown as usual.`, pt: `Nada diz sobre a linha ${missing}, que aparece como habitualmente.` } }),
      };
      for (const day of days) found.days[day] = name;
      log(`metro: read a timetable for ${days[0]} to ${days.at(-1)}`);
    } catch (e) {
      log(`metro: could not read ${url}: ${(e as Error).message}`);
    }
  }
  return found;
}

/** Where the courts of arbitration that set the minimum service in a strike publish what they decide. */
const RULINGS = 'https://ces.pt/?s=greve+CP&feed=rss2';

/** The PDFs of each recent ruling on CP, the newest first. */
export function rulingsIn(xml: string, today: string): { published: string; urls: string[] }[] {
  const seen = new Set<string>();
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/g)].flatMap(([item]) => {
    const title = wordsOf(/<title>([\s\S]*?)<\/title>/.exec(item)?.[1] ?? '');
    const at = Date.parse(/<pubDate>(.*?)<\/pubDate>/.exec(item)?.[1] ?? '');
    if (!/\bCP\b/.test(title) || Number.isNaN(at)) return [];
    const published = inPorto(at).date;
    if (published < addDays(today, -NEWS_DAYS)) return [];
    // Each ruling is published twice, as news and among the decisions.
    const urls = [...new Set([...item.matchAll(/https:\/\/ces\.pt\/[^"'\s<>]+\.pdf/g)].map((m) => m[0]))].filter((u) => !seen.has(u));
    urls.forEach((u) => seen.add(u));
    return urls.length ? [{ published, urls }] : [];
  }).sort((a, b) => b.published.localeCompare(a.published));
}

/** The trains guaranteed on CP's strike days, where a ruling lists them in a way that can be read. */
async function cpTrains(get: Fetch, log: (m: string) => void, today: string): Promise<GuaranteedDays> {
  const xml = await (await get(RULINGS)).text();
  if (!xml.includes('<rss')) throw new Error('not a feed');
  const read = await Promise.all(rulingsIn(xml, today).map(async ({ published, urls }) => {
    try {
      const days = await readRuling(await Promise.all(urls.map(async (u) => new Uint8Array(await (await get(u)).arrayBuffer()))), published);
      log(`cp: the ruling of ${published} ${Object.keys(days).length ? `lists the trains for ${Object.keys(days).join(', ')}` : 'has no list of trains that can be read'}`);
      return days;
    } catch (e) {
      log(`cp: could not use the ruling of ${published}: ${(e as Error).message}`);
      return {};
    }
  }));
  // The newest is first, and wins.
  return Object.assign({}, ...read.reverse()) as GuaranteedDays;
}

/** Looks for strikes. A source that fails is left out, as no strike is worth going without a new site. */
export async function findStrikes(g: Gtfs | undefined, get: Fetch = politeFetch, log: (m: string) => void = console.log, today = inPorto(Date.now()).date): Promise<Strikes | null> {
  let answered = 0;
  const attempt = async <T>(what: string, make: () => Promise<T>, otherwise: T): Promise<T> => {
    for (let left = 1; ; left--) {
      try {
        const got = await make();
        answered++;
        return got;
      } catch (e) {
        if (left) continue;
        log(`strikes: ${what}: ${(e as Error).message}`);
        return otherwise;
      }
    }
  };
  const [own, cp, feeds, calendar, metro, trains] = await Promise.all([
    attempt('Metro do Porto', () => metroNews(get), []),
    attempt('CP', async () => {
      const list = (await (await get(CP_NOTICES)).json()) as { item: CpNotice[] };
      if (!list.item?.length) throw new Error('no notices');
      return readCpNotices(list, today);
    }, null),
    Promise.all(FEEDS.map((url) => attempt(url, async () => {
      const xml = await (await get(url)).text();
      if (!xml.includes('<rss')) throw new Error('not a feed');
      return readFeed(xml);
    }, []))),
    Promise.all(CALENDAR.map(([op, page]) => attempt(`calendar ${op}`, async () => ({ op, days: readCalendar(await (await get(calendarPage(page))).text(), today) }), { op, days: [] }))),
    g ? attempt('timetables', () => metroTimetables(g, get, log), { days: {}, timetables: {} }) : { days: {}, timetables: {} },
    attempt('CP rulings', () => cpTrains(get, log, today), {}),
  ]);
  if (!answered) return null;
  const announced = strikeDays([...own, ...feeds.flat()].filter((a) => a.published >= addDays(today, -NEWS_DAYS)));
  if (cp) announced.cp.push(...cp);
  // CP knows better than the calendar, which counts every day from the first strike to the last.
  for (const { op, days } of calendar) if (op !== 'cp' || !cp) announced[op].push(...days);
  for (const op of OPERATORS) {
    announced[op] = notOver([...new Set(announced[op])].sort(), today);
    if (announced[op].length) log(`strikes: ${op}: ${announced[op].join(', ')}`);
  }
  return withHand(announced, metro, trains);
}

/** The strikes, looked for once a day. What was found is kept in a file, as building single days would ask each time. */
export async function strikesNow(dir: string, g: Gtfs | undefined): Promise<Strikes> {
  const file = join(dir, 'strikes.json');
  const old = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Strikes) : null;
  const again = (s: Strikes) => withHand(s.announced, s.metro, s.cp);
  if (old && Date.now() - statSync(file).mtimeMs < 20 * HOUR) return again(old);
  const found = await findStrikes(g);
  if (found) writeFileSync(file, JSON.stringify(found));
  return found ?? (old ? again(old) : ONLY_BY_HAND);
}
