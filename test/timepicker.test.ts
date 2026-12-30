import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../src/client/i18n.ts';
import { dayText, momentText, monthDays, monthText, typedNumber } from '../src/client/timepicker.ts';

afterEach(() => setLanguage('en'));

it('lays out a month in six whole weeks from Monday, with the days around it', () => {
  const december = monthDays('2026-12-30');
  expect([december[0], december[1], december[30], december[41]]).toEqual(['2026-11-30', '2026-12-01', '2026-12-30', '2027-01-10']);
  expect(december).toHaveLength(42);
});

it('gives a short month that starts on a Monday as many weeks', () => {
  const february = monthDays('2027-02-01');
  expect([february[0], february[27], february.length]).toEqual(['2027-02-01', '2027-02-28', 42]);
});

it('names a month in either language', () => {
  expect(monthText('2027-01-13')).toBe('January 2027');
  setLanguage('pt');
  expect(monthText('2027-03-01')).toBe('Março de 2027');
});

it('names a day in either language', () => {
  expect(dayText('2026-12-30')).toBe('Wed, 30 Dec');
  setLanguage('pt');
  expect(dayText('2027-02-07')).toBe('Dom, 7 fev');
});

it('says a time in full but briefly, with today as such', () => {
  const at = { date: '2026-12-30', sec: 14 * 3600 + 42 * 60 };
  expect(momentText(at, '2026-12-30')).toBe('Today, 14:42');
  expect(momentText(at, '2026-12-29')).toBe('30 Dec, 14:42');
  setLanguage('pt');
  expect(momentText(at, '2026-12-30')).toBe('Hoje, 14:42');
});

it('takes what is typed for hours and minutes, within reach', () => {
  expect(['8', '08', '99', '', 'x7'].map((s) => typedNumber(s, 23))).toEqual([8, 8, 23, 0, 7]);
});
