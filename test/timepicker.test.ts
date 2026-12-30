import { afterEach, expect, it } from 'vitest';
import { setLanguage } from '../src/client/i18n.ts';
import { dayText, momentText, typedNumber, weeks } from '../src/client/timepicker.ts';

afterEach(() => setLanguage('en'));

it('lays out the days to pick from in whole weeks from Monday, across the new year', () => {
  const grid = weeks('2026-12-29', '2027-01-13');
  expect(grid.map((w) => [w[0], w[6]])).toEqual([['2026-12-28', '2027-01-03'], ['2027-01-04', '2027-01-10'], ['2027-01-11', '2027-01-17']]);
  expect(grid.every((w) => w.length === 7)).toBe(true);
});

it('needs no week before when the first day is a Monday, nor one after when the last is a Sunday', () => {
  expect(weeks('2026-12-28', '2027-01-03')).toHaveLength(1);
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
