import { expect, it } from 'vitest';
import { stopSearch } from '../src/client/search.ts';
import type { Network, Stop } from '../src/shared/types.ts';

const stop = (id: string, name: string): Stop => ({ id, name, network: id.split(':')[0] as Network, at: [0, 0] });
const stops = [stop('stcp:TRD5', 'Trindade'), stop('unir:gon-126', 'Varziela'), stop('unir:gon-1260', 'Areosa'), stop('metro:5726', 'Trindade'), stop('stcp:AV1', 'Rua da Trindade'), stop('stcp:SJ1', 'São João')];
const find = (query: string, shown = (_: Stop) => true) => stopSearch(stops, shown)(query).map((s) => s.id);

it('finds a stop by its code, as written at the stop', () => {
  expect(find('gon:126')).toEqual(['unir:gon-126']);
  expect(find(' trd5 ')).toEqual(['stcp:TRD5']);
});

it('finds stops by name whatever the accents, stations first and names that start with it before others', () => {
  expect(find('trindade')).toEqual(['metro:5726', 'stcp:TRD5', 'stcp:AV1']);
  expect(find('sao joao')).toEqual(['stcp:SJ1']);
});

it('leaves out what is not shown on the map', () => {
  expect(find('trindade', (s) => s.network !== 'metro')).toEqual(['stcp:TRD5', 'stcp:AV1']);
});
