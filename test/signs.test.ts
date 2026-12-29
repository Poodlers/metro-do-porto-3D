import { expect, it } from 'vitest';
import { halves, signText } from '../src/client/signs.ts';
import type { Network, Pattern } from '../src/shared/types.ts';

const sign = (network: Network, line: string, name: string, headsign: string) =>
  signText({ network, pattern: { line, name } as Pattern, trip: { id: '', pattern: 0, headsign, arr: [], dep: [] } });

it('shows the line and the final stop', () => {
  expect(sign('metro', 'D', 'Line D', 'Hospital São João')).toEqual(['D -', 'Hospital São João']);
  expect(sign('metro', 'Bx', 'Line B expresso', 'Póvoa de Varzim')).toEqual(['B -', 'Póvoa de Varzim']);
  expect(sign('stcp', '404', '404', 'Hosp. S. João')).toEqual(['404', 'Hosp. S. João']);
  expect(sign('cp', 'U', 'Urbano', 'Braga')).toEqual(['', 'Braga']);
});

it('splits long names near the middle', () => {
  expect(halves('Santo Ovídio (via Avenida)')).toEqual(['Santo Ovídio', '(via Avenida)']);
  expect(halves('Boavista')).toEqual(['Boavista', '']);
});
