import { expect, it } from 'vitest';
import { calmName, stopCode } from '../src/shared/names.ts';
import type { Network } from '../src/shared/types.ts';

it.each([
  ['HOMEM DO LEME', 'Homem do Leme'],
  ['PR. CID. SALVADOR', 'Pr. Cid. Salvador'],
  ['HOSP. S. JOÃO (CIRCUNVAL.)', 'Hosp. S. João (Circunval.)'],
  ['JOÃO XXIII', 'João XXIII'],
  ['IPO', 'IPO'],
  ['AV.ALIADOS*', 'Av.Aliados'],
  ['ROT. A.E.P.*', 'Rot. A.E.P.'],
  ['Matosinhos (Merc.)', 'Matosinhos (Merc.)'],
])('writes %s as %s', (from, to) => expect(calmName(from)).toBe(to));

it('gives a stop the code people know it by, if it has one', () => {
  const codes = (['stcp:TRD5', 'unir:gon-126', 'metro:5726', 'metrobus:0', 'tram:cantareira', 'cp:94_2006'] as const).map((id) => stopCode({ id, network: id.split(':')[0] as Network }));
  expect(codes).toEqual(['TRD5', 'gon:126', null, null, null, null]);
});
