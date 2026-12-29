import { expect, it } from 'vitest';
import { calmName } from '../src/shared/names.ts';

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
