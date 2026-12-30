import { expect, it } from 'vitest';
import { setLanguage, t } from '../src/client/i18n.ts';
import { isHoliday, isNationalHoliday } from '../src/shared/dates.ts';
import { servicesOn, usableDate, type Calendar } from '../src/timetables/gtfs.ts';

const WORKDAYS = [false, true, true, true, true, true, false];
const SATURDAY = [false, false, false, false, false, false, true];
const SUNDAY = [true, false, false, false, false, false, false];

/** Runs from 1 December to the date given. `put` moves dates (YYYYMMDD) to another service, or to none. */
function calendar(to: string, put: Record<string, string>): Calendar {
  const by = { work: WORKDAYS, sat: SATURDAY, sun: SUNDAY };
  return {
    calendar: Object.entries(by).map(([service, days]) => ({ service, days, from: '20261201', to })),
    exceptions: new Map(Object.entries(put).map(([date, service]) => [date, new Map([['work', false], ...(service ? [[service, true] as const] : [])])])),
  };
}
const used = (g: Calendar, date: string) => {
  const d = usableDate(g, date)!;
  return [d, [...servicesOn(g, d)].join()];
};

it('does not believe a timetable that has a holiday down as an ordinary day', () => {
  expect(used(calendar('20270131', { '20261225': 'sun' }), '2027-01-01')).toEqual(['2026-12-25', 'sun']);
  expect(used(calendar('20270131', {}), '2027-01-01')).toEqual(['2027-01-03', 'sun']);
});

it('keeps what a timetable has for a holiday', () => {
  const g = calendar('20270131', { '20261225': 'sun', '20270101': 'sat' });
  expect(used(g, '2027-01-01')).toEqual(['2027-01-01', 'sat']);
});

it('gives a holiday past the end of a timetable the last holiday, or a Sunday if that was long ago', () => {
  const put = { '20261225': 'sun' };
  expect(used(calendar('20261231', put), '2027-01-01')).toEqual(['2026-12-25', 'sun']);
  expect(used(calendar('20270228', { ...put, '20270101': 'sun' }), '2027-03-26')).toEqual(['2027-02-28', 'sun']);
});

it('shows nothing on a holiday when a timetable calls everything off', () => {
  expect(used(calendar('20270131', { '20261225': '', '20270101': '' }), '2027-01-01')).toEqual(['2027-01-01', '']);
  // An ordinary day with nothing at all is still taken for a gap.
  expect(used(calendar('20270131', { '20270113': '' }), '2027-01-13')).toEqual(['2027-01-06', 'work']);
});

it('leaves São João to the timetable, as it is a holiday in Porto only', () => {
  expect([isHoliday('2027-06-24'), isNationalHoliday('2027-06-24')]).toEqual([true, false]);
  expect(used(calendar('20270731', {}), '2027-06-24')).toEqual(['2027-06-24', 'work']);
});

it('says when a holiday borrows the timetable of another day, in both languages', () => {
  const notice = { kind: 'reused', timetable: 'STCP', date: '2027-01-01', used: '2026-12-25' } as const;
  expect(t.notice(notice)).toBe('The STCP timetable has no holiday service for 2027-01-01, so that of 2026-12-25 is used instead.');
  setLanguage('pt');
  expect(t.notice(notice)).toBe('O horário STCP não tem serviço de feriado para 2027-01-01, por isso é usado o de 2026-12-25.');
  setLanguage('en');
});
