import { expect, it } from 'vitest';
import { calmName } from '../src/server/network.ts';

it.each([
  ['HOMEM DO LEME', 'Homem do Leme'],
  ['PR. CID. SALVADOR', 'Pr. Cid. Salvador'],
  ['HOSP. S. JOÃO (CIRCUNVAL.)', 'Hosp. S. João (Circunval.)'],
  ['JOÃO XXIII', 'João XXIII'],
  ['IPO', 'IPO'],
  ['Matosinhos (Merc.)', 'Matosinhos (Merc.)'],
])('writes %s as %s', (from, to) => expect(calmName(from)).toBe(to));
