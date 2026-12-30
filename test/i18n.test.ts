import { afterEach, expect, it } from 'vitest';
import { setLanguage, t } from '../src/client/i18n.ts';

afterEach(() => setLanguage('en'));

it('says how late a vehicle is in both languages', () => {
  expect([t.late(185), t.late(-40)]).toEqual(['3 min 5 s late', '40 s early']);
  setLanguage('pt');
  expect([t.late(185), t.late(-40)]).toEqual(['3 min 5 s de atraso', '40 s adiantado']);
});

it('counts stops and stations in both languages', () => {
  expect([t.more(1, false, 'X'), t.more(2, true, 'X')]).toEqual(['1 more stop to X', '2 more stations to X']);
  setLanguage('pt');
  expect([t.more(1, false, 'X'), t.more(2, false, 'X'), t.more(1, true, 'X'), t.more(2, true, 'X')]).toEqual(['Mais 1 paragem até X', 'Mais 2 paragens até X', 'Mais 1 estação até X', 'Mais 2 estações até X']);
});

it('explains a stand-in timetable in both languages', () => {
  const notice = { kind: 'reused', timetable: 'UNIR (Gaia/Espinho)', date: '2026-12-29', used: '2026-12-15' } as const;
  expect(t.notice(notice)).toBe('The UNIR (Gaia/Espinho) timetable does not cover 2026-12-29, so 2026-12-15 is used instead.');
  setLanguage('pt');
  expect(t.notice(notice)).toBe('O horário UNIR (Gaia/Espinho) não abrange 2026-12-29, por isso é usado o de 2026-12-15.');
});

it('warns of a strike, with or without its timetable, in both languages', () => {
  const metro = { kind: 'strike', network: 'metro', timetable: true, text: { en: 'Line D only.', pt: 'Só a linha D.' } } as const;
  const stcp = { kind: 'strike', network: 'stcp', timetable: false } as const;
  expect(t.notice(metro)).toBe('Metro: running with the strike timetable. Line D only.');
  expect(t.notice(stcp)).toBe("STCP: strike announced, but we couldn't get a strike timetable. Some buses shown may not run.");
  setLanguage('pt');
  expect(t.notice(metro)).toBe('Metro: a circular com o horário de greve. Só a linha D.');
  expect(t.notice(stcp)).toBe('STCP: greve anunciada, mas não conseguimos obter o horário de greve. Alguns autocarros apresentados podem não circular.');
});
