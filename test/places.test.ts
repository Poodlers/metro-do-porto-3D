import { expect, it } from 'vitest';
import { Places, type PlaceData } from '../src/planner/places.ts';
import type { Stop } from '../src/shared/types.ts';

const at = (i: number): [number, number] => [-861000 + i * 100, 4115000];
const data: PlaceData = {
  kinds: ['landmark', 'parking', 'shop', 'street', 'food'],
  areas: ['', 'Boavista', 'Baixa', 'Maia'],
  // Name, kind, area, place in hundred-thousandths of a degree, and how well known it is.
  places: [
    ['Parque Casa da Música', 1, 1, ...at(0), 0],
    ['Casa da Música', 0, 1, ...at(1), 9],
    ['Mercado do Bolhão', 0, 2, ...at(2), 9],
    ['Bolhão Wine House', 4, 2, ...at(3), 1],
    ['Rua de Santa Catarina', 3, 2, ...at(4), 4],
    ['Rua de Santa Catarina', 3, 3, ...at(900), 4],
  ],
  numbers: { 4: [[310, 5, 5], [312, 10, 12]] },
};
const stops: Stop[] = [{ id: 'metro:cm', name: 'Casa da Música', network: 'metro', at: [-8.628, 41.16] }, { id: 'stcp:CMS1', name: 'Casa da Música (Metro)', network: 'stcp', at: [-8.629, 41.16] }];
const places = new Places(data, stops);
const found = (q: string) => places.search(q).map((p) => `${p.name}${p.stop ? ` [${p.stop.network}]` : ''}`);

it('finds a landmark however its name is typed, before shops, car parks and stops that share it', () => {
  expect(found('casa da musica')).toEqual(['Casa da Música', 'Casa da Música [metro]', 'Casa da Música (Metro) [stcp]', 'Parque Casa da Música']);
  expect(found('MERCADO DO BOL')[0]).toBe('Mercado do Bolhão');
});

it('does not need the little words', () => {
  expect(found('mercado bolhao')).toEqual(['Mercado do Bolhão']);
});

it('tells streets of the same name apart by their area', () => {
  expect(places.search('santa catarina').map((p) => p.area)).toEqual(['Baixa', 'Maia']);
});

it('goes to the door when it knows the number, and to the street when it does not', () => {
  const [door] = places.search('rua de santa catarina 312');
  expect(door).toMatchObject({ name: 'Rua de Santa Catarina 312', at: [-8.6059, 41.15012] });
  expect(places.search('rua de santa catarina 9999')[0].name).toBe('Rua de Santa Catarina');
});

it('answers nothing to nothing', () => {
  expect([found(''), found('  '), found('xyzzy')]).toEqual([[], [], []]);
});

it('knows Places by their other names', () => {
  const p = new Places({ ...data, places: [['Faculdade de Engenharia', 0, 1, ...at(0), 4, 'FEUP']], numbers: {} }, []);
  expect(p.search('feup')[0]?.name).toBe('Faculdade de Engenharia');
});
