import { addDays } from '../shared/dates.ts';
import { plain } from '../shared/names.ts';

/** Works out from Portuguese news which operators are on strike, and on which days. */

export type Operator = 'metro' | 'stcp' | 'unir' | 'cp';
export const OPERATORS: Operator[] = ['metro', 'stcp', 'unir', 'cp'];

export interface Article {
  title: string;
  text: string;
  /** YYYY-MM-DD */
  published: string;
}

export interface Report {
  operators: Operator[];
  dates: string[];
  /** The strike was called off. Without dates, all of it. */
  off: boolean;
}

const STRIKE = /\b(greves?|paralisa[cç](?:ao|ão|oes|ões))\b/i;
export const isStrike = (text: string) => STRIKE.test(text);
/** Lisbon has a metro too. Unir is also a verb, so only as a name. */
const NAMES: Record<Operator, string> = {
  metro: String.raw`Metro d[oe] Porto|metro d[oe] Porto|metro no Porto|Via ?Porto|[Mm]etro(?! de Lisboa| do Sul| Sul| Transportes)(?!politan)`,
  stcp: 'STCP',
  unir: String.raw`UNIR|(?:rede|Rede|da|na) Unir`,
  cp: 'CP|Comboios de Portugal',
};
const named = (op: Operator) => new RegExp(String.raw`(?<![\p{L}])(?:${NAMES[op]})(?![\p{L}])`, 'u');
/** "greve dos maquinistas do Metro do Porto", "greve vai afetar o percurso do Metro": the operator it is said to hit. */
const hit = (op: Operator) => new RegExp(String.raw`(?:[Gg]reves?|[Pp]aralisaç(?:ão|ões))(?![\p{L}])[^.;:]{0,70}?(?<![\p{L}])(?:n[ao]s?|d[ao]s?)\s+(?:\d+\s+)?(?:${NAMES[op].replace('|(?:rede|Rede|da|na) Unir', '|(?:rede |Rede )?Unir')})(?![\p{L}])`, 'u');
/** Another operator helping out is not on strike itself. */
const HELPS = /refor[cç]|garant|alternativa|toda a noite/i;
const OFF = /\b(desconvoc(?:ad[ao]s?|ou|aram|am)|suspend(?:e|em|eu|eram)|suspensas?|cancelad[ao]s? a greve|greves? cancelad[ao]s?|levantad[ao] a greve)\b/i;
/** Only wishing it were: "pede que greve seja desconvocada". */
const WISH = /\b(pede|pedem|apela|apelam|quer|querem|tenta|tentam|seja|sejam|se for|caso|podera|poderá|admite|nao|não)\b/i;

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
/** Longer than this and it was misread. */
const LONGEST = 92;

const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
/** 31 February is not. */
const real = (date: string) => !Number.isNaN(Date.parse(date)) && addDays(date, 0) === date;

/** Every day from one to the other, both included. */
function through(from: string, to: string): string[] {
  const out = [from];
  while (out.at(-1)! < to && out.length < LONGEST) out.push(addDays(out.at(-1)!, 1));
  return out.at(-1) === to ? out : [];
}

/** The days a sentence speaks of: "31 de dezembro e 1 de janeiro", "de 4 a 8 de janeiro", "esta sexta-feira". */
export function datesIn(sentence: string, published: string): string[] {
  let s = plain(sentence).replace(/(\d)\s*\.?º/g, '$1');
  // Hours only get in the way, except that a strike until the small hours has ended the day before.
  s = s.replace(/\b(?:(?:as|das|pelas)\s+)?([01]?\d|2[0-3])(?:h[0-5]?\d?|:[0-5]\d)(?:\s*(?:de|do dia|da)\s+(?=\d))?/g, (_, h: string) => (+h <= 6 ? '~' : ''));
  const atom = new RegExp(String.raw`(~?)\s*(?:\bdias?\s+)?\b(\d{1,2})\b(?:\s+de\s+(${MONTHS.join('|')})\b)?(?:\s+de\s+(20\d\d)\b)?`, 'g');
  interface Atom { day: number; month?: number; year?: number; start: number; end: number; said: boolean; early: boolean }
  const atoms = [...s.matchAll(atom)].map((m): Atom => ({
    day: +m[2], month: m[3] ? MONTHS.indexOf(m[3]) + 1 : undefined, year: m[4] ? +m[4] : undefined,
    start: m.index, end: m.index + m[0].length, said: /dias?\s/.test(m[0]), early: !!m[1],
  }));
  /** How two dates in a row are joined: a range, a list or not at all. */
  const joint = (a: Atom, b: Atom): 'to' | 'and' | null => {
    const gap = s.slice(a.end, b.start).trim();
    if (/^(?:a|ao|ate|ate ao?|ate as|as|e ate|ate ao dia)$/.test(gap)) return 'to';
    if (!/^(?:,|e|e de|e do|e o|e as|, e|e no|e a)$/.test(gap)) return null;
    return gap !== ',' && /\bentre\s+(?:~|as|os|o|dias?|\s)*$/.test(s.slice(0, a.start)) ? 'to' : 'and';
  };
  // A bare number is a date only when joined to one: "4 a 8 de janeiro", but not "333 comboios".
  const chains: Atom[][] = [];
  for (const a of atoms) {
    const last = chains.at(-1);
    if (last && joint(last.at(-1)!, a)) last.push(a);
    else chains.push([a]);
  }
  const out = new Set<string>();
  let month: number | undefined;
  let year: number | undefined;
  for (const chain of chains) {
    if (!chain.some((a) => a.month) && !(chain[0].said && month)) continue;
    // The month is mostly said once, after the last day it goes for, or else before.
    [...chain].reverse().forEach((a, i, all) => {
      const next = all[i - 1];
      a.month ??= next?.month;
      // "31 de dezembro e 1 de janeiro de 2027" starts in 2026.
      if (next?.year) a.year ??= next.year - (a.month! > next.month! ? 1 : 0);
    });
    chain.forEach((a, i) => {
      a.year ??= a.month ? undefined : (chain[i - 1]?.year ?? year);
      a.month ??= chain[i - 1]?.month ?? month;
    });
    [month, year] = [chain.at(-1)!.month, chain.at(-1)!.year];
    const dated = chain.map((a) => {
      const y = +published.slice(0, 4);
      // News is about the days around it, so of all years take the nearest.
      const near = [y - 1, y, y + 1].map((c) => iso(c, a.month!, a.day)).sort((p, q) => Math.abs(Date.parse(p) - Date.parse(published)) - Math.abs(Date.parse(q) - Date.parse(published)))[0];
      const own = a.year ? iso(a.year, a.month!, a.day) : near;
      return real(own) ? own : null;
    });
    dated.forEach((d, i) => {
      if (!d) return;
      const before = i ? dated[i - 1] : null;
      const until = i ? joint(chain[i - 1], chain[i]) === 'to' : /\bate\s+(?:~|as?|ao|o|dia|\s)*$/.test(s.slice(0, chain[0].start));
      const last = until && chain[i].early ? addDays(d, -1) : d;
      const from = until ? (before ?? [...out].sort().at(-1) ?? published) : last;
      for (const x of last >= from ? through(from, last) : [d]) out.add(x);
    });
  }
  if (out.size) return [...out].sort();

  // Without a date, the nearest such weekday, as long as it comes after the strike: "greve esta sexta-feira".
  const strike = s.search(/\b(?:greve|paralisac)/);
  const said = strike < 0 ? '' : s.slice(strike);
  const weekday = new RegExp(String.raw`\b(?:est[ae]|n[ao]|para|proxim[ao]|de)\s+(?:proxim[ao]\s+)?(${WEEKDAYS.join('|')})\b`).exec(said)?.[1];
  if (weekday) {
    for (let i = 0; i < 7; i++) {
      const d = addDays(published, i);
      if (new Date(`${d}T12:00:00Z`).getUTCDay() === WEEKDAYS.indexOf(weekday)) return [d];
    }
  }
  if (/\bamanha\b/.test(said)) return [addDays(published, 1)];
  if (/\bhoje\b/.test(said)) return [published];
  return [];
}

const sentences = (text: string) => text.split(/(?<=[.!?…])\s+(?=[\p{Lu}“"«])|\n+/u).filter((s) => s.trim());

/** What an article says of strikes, or null when it is about something else. */
export function readArticle({ title, text, published }: Article): Report | null {
  const about = [title, ...sentences(text)].filter((s) => STRIKE.test(s));
  if (!about.length) return null;
  const all = `${title}. ${text}`;
  const porto = /Porto/.test(all);
  // Once it is clear that the network is meant, its name alone will do.
  const unir = /[Rr]ede Unir/.test(all) && /(?<!\p{L})Unir(?!\p{L})/u;
  const said: { operators: Operator[]; dates: string[] }[] = about.map((s) => {
    const possible = OPERATORS.filter((op) => op !== 'metro' || porto);
    let operators = possible.filter((op) => hit(op).test(s));
    if (!operators.length && !HELPS.test(s)) {
      const there = possible.filter((op) => named(op).test(s) || (op === 'unir' && unir && unir.test(s)));
      if (there.length === 1) operators = there;
      // A general strike is everyone's.
      else if (!there.length && /greve geral/i.test(s) && /CGTP|UGT|nacional/.test(all)) operators = OPERATORS;
    }
    return { operators, dates: datesIn(s, published) };
  });
  const operators = OPERATORS.filter((op) => said.some((x) => x.operators.includes(op)));
  if (!operators.length) return null;
  const dates = new Set(said.flatMap((x) => (x.operators.length || operators.length === 1 ? x.dates : [])));
  const off = [title, ...about].some((s) => OFF.test(plain(s)) && !WISH.test(plain(s)));
  return { operators, dates: [...dates].sort(), off };
}

/** The strike days of each operator, going by all articles together. A newer one may call off what an older one announced. */
export function strikeDays(articles: Article[]): Record<Operator, string[]> {
  const days = Object.fromEntries(OPERATORS.map((op) => [op, new Set<string>()])) as Record<Operator, Set<string>>;
  for (const a of [...articles].sort((p, q) => p.published.localeCompare(q.published))) {
    const r = readArticle(a);
    if (!r) continue;
    for (const op of r.operators) {
      if (!r.off) r.dates.forEach((d) => days[op].add(d));
      else if (r.dates.length) r.dates.forEach((d) => days[op].delete(d));
      else for (const d of days[op]) if (d >= a.published) days[op].delete(d);
    }
  }
  return Object.fromEntries(OPERATORS.map((op) => [op, [...days[op]].sort()])) as Record<Operator, string[]>;
}
