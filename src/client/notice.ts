import { addDays } from '../shared/dates.ts';
import { COLORS } from '../shared/names.ts';
import type { Notice, StrikeNotice } from '../shared/types.ts';
import { h, icon } from './dom.ts';
import { t } from './i18n.ts';
import { inkOn } from './overlay.ts';
import { dayText } from './timepicker.ts';

const OPERATOR = { metro: 'Metro', stcp: 'STCP', unir: 'UNIR', cp: 'CP' };

/** Days in order, with those in a row as one: "Thu, 31 Dec – Fri, 8 Jan · Mon, 18 Jan". */
export function daysText(days: string[]): string {
  const runs: [string, string][] = [];
  for (const d of days) {
    const last = runs.at(-1);
    if (last && addDays(last[1], 1) === d) last[1] = d;
    else runs.push([d, d]);
  }
  return runs.map(([from, to]) => (from === to ? dayText(from) : `${dayText(from)} – ${dayText(to)}`)).join(' · ');
}

const pill = (n: StrikeNotice) => h('span', { class: 'badge', '--c': COLORS[n.network], '--on': inkOn(COLORS[n.network]) }, OPERATOR[n.network]);

/** A strike in a few words, for a Journey or, without the operator, for one of its rides. */
export const strikeFlag = (n: StrikeNotice, named = true) => h('span', { class: 'strike-flag' }, icon('warning'), named && pill(n), t.strike.short(n.timetable));

/** What the user should know about the timetables. A strike stands out, and says whose it is and when. */
export function noticeBox(n: Notice): HTMLElement {
  if (n.kind !== 'strike') return h('p', { class: 'notice' }, t.notice(n));
  return h('div', { class: 'notice strike' }, icon('warning'), h('div', {},
    h('p', { class: 'who' }, pill(n), t.strike.title),
    !!n.days?.length && h('p', { class: 'dates' }, daysText(n.days)),
    h('p', {}, t.strike.text(n))));
}
