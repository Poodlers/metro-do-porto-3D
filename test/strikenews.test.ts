import { describe, expect, it } from 'vitest';
import { datesIn, readArticle, strikeDays, type Article } from '../src/timetables/strikenews.ts';

const PUBLISHED = '2026-12-29'; // A Tuesday

describe('the days a sentence speaks of', () => {
  it.each([
    ['nos dias 31 de dezembro e 1 de janeiro', ['2026-12-31', '2027-01-01']],
    ['entre os dias 31 de dezembro e 2 de janeiro', ['2026-12-31', '2027-01-01', '2027-01-02']],
    ['de 4 a 6 de janeiro', ['2027-01-04', '2027-01-05', '2027-01-06']],
    ['de 30 de dezembro a 1 de janeiro de 2027', ['2026-12-30', '2026-12-31', '2027-01-01']],
    ['nos dias 4, 6 e 8 de janeiro', ['2027-01-04', '2027-01-06', '2027-01-08']],
    ['entre as 04h00 de 31 de dezembro e as 04h00 de 2 de janeiro', ['2026-12-31', '2027-01-01']],
    ['greve parcial até às 04h00 de 1 de janeiro', ['2026-12-29', '2026-12-30', '2026-12-31']],
    ['para o dia 02 de janeiro e do dia 04 ao dia 06', ['2027-01-02', '2027-01-04', '2027-01-05', '2027-01-06']],
    ['nos dias 31 de dezembro (quinta-feira) e 01 de janeiro (sexta-feira)', ['2026-12-31', '2027-01-01']],
    ['a 31 de dezembro e 1 de janeiro de 2027', ['2026-12-31', '2027-01-01']],
    ['greve esta sexta-feira', ['2027-01-01']],
    ['greve amanhã', ['2026-12-30']],
    ['greve cancela 333 comboios até às 19:00', []],
    ['anunciou na segunda-feira que há greve', []],
    ['greve de 50 horas com adesão de 85%', []],
  ])('%s', (text, dates) => expect(datesIn(text, PUBLISHED)).toEqual(dates));
});

describe('who is on strike', () => {
  const read = (title: string, text = '') => readArticle({ title, text, published: PUBLISHED });

  it.each([
    ['Greve condiciona circulação do Metro do Porto esta sexta-feira', ['metro']],
    ['STCP circula toda a noite com linhas reforçadas, num dia de greve no Metro. No Porto', ['metro']],
    ['STCP vai fazer 2 greves a partir de 4 de janeiro', ['stcp']],
    ['Greve dos maquinistas da CP suprime 147 comboios', ['cp']],
    ['Greve ameaça serviços da rede Unir em Gaia', ['unir']],
    ['Greve geral de 7 de janeiro convocada pela CGTP', ['metro', 'stcp', 'unir', 'cp']],
  ])('%s', (title, operators) => expect(read(title)?.operators).toEqual(operators));

  it.each(['Greve no Metro de Lisboa', 'Greve da Ryanair no aeroporto do Porto', 'Trabalhadores querem unir forças na greve', 'Metro do Porto abre nova estação'])('nobody here: %s', (title) =>
    expect(read(title)).toBeNull());

  it('knows Unir by its name alone once the network is mentioned', () =>
    expect(read('Unir muda paragens, mas greve ameaça serviços', 'As paragens da rede Unir vão mudar.')?.operators).toEqual(['unir']));

  it('takes the dates from sentences about the strike only', () =>
    expect(read('Vai haver greve no Metro do Porto', 'A greve decorre a 31 de dezembro. O anúncio foi feito a 14 de dezembro.')?.dates).toEqual(['2026-12-31']));
});

describe('all news together', () => {
  const announced: Article = { title: 'Greve na CP a 7 e 8 de janeiro', text: '', published: '2026-12-20' };
  const cp = (...more: Article[]) => strikeDays([announced, ...more]).cp;

  it('forgets a strike that is called off', () => expect(cp({ title: 'Desconvocada greve na CP', text: '', published: '2026-12-28' })).toEqual([]));
  it('or only some of its days', () => expect(cp({ title: 'Suspensa greve na CP de 8 de janeiro', text: '', published: '2026-12-28' })).toEqual(['2027-01-07']));
  it('but not because someone wishes it were', () => expect(cp({ title: 'CP pede que greve seja desconvocada', text: '', published: '2026-12-28' })).toEqual(['2027-01-07', '2027-01-08']));
});
