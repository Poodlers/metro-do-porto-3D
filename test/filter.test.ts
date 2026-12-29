import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LineFilter } from '../src/client/filter.ts';
import type { Day, LonLat, Network, Pattern } from '../src/shared/types.ts';

const BENTO: LonLat = [-8.6103, 41.1456];
const CAMPANHA: LonLat = [-8.5848, 41.1487];
const ERMESINDE: LonLat = [-8.5535, 41.2166];
const LOUSADO: LonLat = [-8.5306, 41.3527];
const NINE: LonLat = [-8.5447, 41.4697];
const MARCO: LonLat = [-8.1626, 41.1903];
const OVAR: LonLat = [-8.6286, 40.8636];
const LECA: LonLat = [-8.6352, 41.2103];
const TROFA: LonLat = [-8.5566, 41.3389];
const ROUTES: [Network, string, LonLat[]][] = [
  ['metro', 'A', []], ['metro', 'B', []], ['metro', 'Bx', []], ['stcp', '200', []], ['stcp', '204', []], ['stcp', '305', []], ['stcp', '1M', []], ['stcp', '10M', []], ['stcp', 'ZC', []],
  ['cp', 'marco', [BENTO, CAMPANHA, ERMESINDE, MARCO]], ['cp', 'braga', [BENTO, CAMPANHA, ERMESINDE, TROFA, LOUSADO, NINE]], ['cp', 'guimaraes', [CAMPANHA, ERMESINDE, TROFA, LOUSADO]],
  ['cp', 'aveiro', [CAMPANHA, OVAR]], ['cp', 'leixoes', [LECA, CAMPANHA, OVAR]], ['cp', 'intercidades', [NINE, LOUSADO, TROFA, ERMESINDE, CAMPANHA, OVAR]],
  ['unir', '8027', []], ['unir', '8001', []], ['unir', '5013', []], ['metrobus', 'metroBus', []],
];
const day = {
  shapes: ROUTES.map(([, , pts]) => ({ pts, tunnels: [] })),
  patterns: ROUTES.map(([network, name], shape) => ({ network, name, line: name, color: '#123456', shape })),
} as unknown as Day;

let f: LineFilter;
let saved: Record<string, string>;
beforeEach(() => {
  saved = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v) });
  f = new LineFilter();
  f.useDay(day);
});
const routes = (n: Network) => day.patterns.filter((p) => p.network === n && f.route(p)).map((p) => p.name);
const named = (name: string): Pattern => day.patterns.find((p) => p.name === name)!;

describe('picking lines', () => {
  it('offers what each network has', () => {
    expect(f.choices('metro').map((c) => c.id)).toEqual(['A', 'B']);
    expect(f.choices('stcp').map((c) => c.id)).toEqual(['2xx', '3xx', 'M', 'ZC']);
    expect(f.choices('cp').map((c) => c.id)).toEqual(['Aveiro', 'Braga', 'Guimarães', 'Marco', 'Leixões']);
  });

  it('shows everything until something is picked, and again once cleared', () => {
    expect(day.patterns.every((p) => f.route(p))).toBe(true);
    f.toggle('metro', 'B');
    expect(routes('metro')).toEqual(['B', 'Bx']);
    expect([f.active(), f.active('metro'), f.active('stcp')]).toEqual([true, true, false]);
    expect([routes('stcp').length, routes('unir').length, routes('metrobus').length]).toEqual([6, 3, 1]);
    f.clear();
    expect(f.active()).toBe(false);
    expect(routes('metro')).toEqual(['A', 'B', 'Bx']);
  });

  it('remembers what was picked, until cleared', () => {
    f.toggle('metro', 'A');
    f.toggle('stcp', '2xx');
    f.toggle('stcp', '204');
    const again = new LineFilter();
    again.useDay(day);
    expect(day.patterns.filter((p) => p.network !== 'cp' && again.route(p)).map((p) => p.name)).toEqual(['A', '204', '8027', '8001', '5013', 'metroBus']);
    again.clear();
    expect(new LineFilter().active()).toBe(false);
    for (const rubbish of ['{', '3', '{"metro": 4, "stcp": [1, null]}']) {
      saved.lines = rubbish;
      expect(new LineFilter().active()).toBe(false);
    }
  });

  it('picks UNIR lines by the thousand', () => {
    expect(f.choices('unir').map((c) => c.id)).toEqual(['5xxx', '8xxx']);
    f.toggle('unir', '8xxx');
    expect(routes('unir')).toEqual(['8027', '8001']);
    expect(routes('stcp')).toHaveLength(6);
    const again = new LineFilter();
    expect(again.has('unir', '8xxx')).toBe(true);
    f.toggle('unir', '8xxx');
    expect(routes('unir')).toHaveLength(3);
  });

  it('narrows an STCP group down to single lines', () => {
    f.toggle('stcp', '2xx');
    f.toggle('stcp', 'M');
    expect(routes('stcp')).toEqual(['200', '204', '1M', '10M']);
    expect(f.lines().map((c) => c.id)).toEqual(['1M', '10M', '200', '204']);
    f.toggle('stcp', '204');
    expect(routes('stcp')).toEqual(['204', '1M', '10M']);
    f.toggle('stcp', '2xx');
    expect(routes('stcp')).toEqual(['1M', '10M']);
    expect(f.has('stcp', '204')).toBe(false);
  });
});

describe('CP lines', () => {
  it('are told apart by their tracks', () => {
    const only = (line: string) => {
      f.clear();
      f.toggle('cp', line);
      return routes('cp');
    };
    expect(only('Marco')).toEqual(['marco']);
    expect(only('Braga')).toEqual(['braga']);
    expect(only('Guimarães')).toEqual(['guimaraes']);
    expect(only('Aveiro')).toEqual(['aveiro']);
  });

  it('show a train across Porto only while on a line that is picked', () => {
    f.toggle('cp', 'Braga');
    const at = (p: LonLat) => f.vehicle(named('intercidades'), p);
    expect([at(NINE), at(ERMESINDE), at(CAMPANHA), at(OVAR)]).toEqual([true, true, true, false]);
    expect(f.vehicle(named('marco'), ERMESINDE)).toBe(false);
  });
});
