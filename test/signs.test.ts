import { expect, it } from 'vitest';
import { compose, halves, lettering, LOOKS } from '../src/client/dots.ts';
import { signText } from '../src/client/signs.ts';
import type { Network, Pattern } from '../src/shared/types.ts';

const sign = (network: Network, line: string, name: string, headsign: string) =>
  signText({ network, pattern: { line, name } as Pattern, trip: { id: '', pattern: 0, headsign, arr: [], dep: [] } });

it('shows the line and the final stop', () => {
  expect(sign('metro', 'D', 'Line D', 'Hospital São João')).toEqual(['D', 'Hospital São João']);
  expect(sign('metro', 'Bx', 'Line B expresso', 'Póvoa de Varzim')).toEqual(['B', 'Póvoa de Varzim']);
  expect(sign('metro', 'A', 'Line A', 'Senhor de Matosinhos')).toEqual(['A', 'Sr. de Matosinhos']);
  expect(sign('unir', '[KJTOU]ln:5001:0', '5001', 'Circular | Sete Bicas (Metro) (via Angeiras) (pela Marginal)')).toEqual(['5001', 'Circular Sete Bicas (Metro)']);
  expect(sign('stcp', '404', '404', 'Hosp. S. João')).toEqual(['404', 'Hosp. S. João']);
  expect(sign('cp', 'U', 'Urbano', 'Braga')).toEqual(['', 'Braga']);
});

it('splits long names near the middle', () => {
  expect(halves('Santo Ovídio (via Avenida)')).toEqual(['Santo Ovídio', '(via Avenida)']);
  expect(halves('Boavista')).toEqual(['Boavista', '']);
});

const drawn = (dots: boolean[][]) => dots.map((r) => r.map((d) => (d ? '#' : '.')).join(''));

it('writes accents over letters', () => {
  expect(drawn(lettering('ã', { wide: 1, tall: 1, heavy: 0, gap: 1 }))).toEqual([
    '.....', '..#.#', '.#.#.', '.....', '.###.', '....#', '.####', '#...#', '.####', '.....', '.....',
  ]);
});

it.each(Object.entries(LOOKS))('fits every length of name on the %s sign', (_, look) => {
  for (const name of ['Maia', 'Hospital São João', 'Hosp. S. João (Circunvalação)']) {
    const dots = compose(look, '305', name);
    expect(dots).toHaveLength(look.grid[1]);
    expect(dots.every((r) => r.length === look.grid[0])).toBe(true);
    // Nothing runs into the right-hand edge.
    expect(dots.some((r) => r[look.grid[0] - 1])).toBe(false);
  }
});

it('centres the text', () => {
  const columns = compose(LOOKS.lime, 'C', 'ISMAI').reduce<number[]>((all, r) => [...all, ...r.flatMap((d, x) => (d ? [x] : []))], []);
  expect(Math.abs(Math.min(...columns) - (LOOKS.lime.grid[0] - 1 - Math.max(...columns)))).toBeLessThanOrEqual(1);
});
