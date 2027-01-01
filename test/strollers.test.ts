import { expect, test } from 'vitest';
import JOAO from '../src/client/joao.json';
import LADEIRA from '../src/client/ladeira.json';
import LEOES from '../src/client/leoes.json';
import GAIA from '../src/client/gaia.json';
import { hanging, ROUND } from '../src/client/gondolas.ts';
import RIBEIRA from '../src/client/ribeira.json';
import TRINDADE from '../src/client/trindade.json';
import SQUARE from '../src/client/batalha.json';
import STREET from '../src/client/catarina.json';
import { hillAt } from '../src/client/ground.ts';
import { SCENES, upStreet } from '../src/client/scenes.ts';
import { guitarist, people, Round, singer, SPEED, walker, type Spot } from '../src/client/strollers.ts';
import { Path } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';

const apart = ([a, b]: Spot, [c, d]: Spot) => Math.hypot(a - c, b - d);
const inside = ([x, y]: Spot, ring: number[][]) => ring.reduce((odd, [x0, y0], i) => {
  const [x1, y1] = ring[(i + 1) % ring.length];
  return y0 > y !== y1 > y && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0) ? !odd : odd;
}, false);
const nobody = { skin: '#fff', top: '#fff', trousers: '#fff', shoes: '#fff', hair: '#fff' };

test('Walks end where they begin, and nobody jumps or spins on the way', () => {
  for (const scene of Object.values(SCENES)) for (const loop of scene().loops) {
    const round = new Round(loop);
    const step = 0.1;
    for (let t = 0; t < round.lasts + 1; t += step) {
      const [a, b] = [round.when(t), round.when(t + step)];
      expect(apart(a.at, b.at)).toBeLessThan(SPEED * step * 1.05 + 1e-6);
      expect(Math.abs(Math.atan2(Math.sin(a.facing - b.facing), Math.cos(a.facing - b.facing)))).toBeLessThan(0.75);
    }
    // Whoever stops has gone on before the next ones come.
    for (const s of loop.stops) expect(s.seconds).toBeLessThan(round.lasts / loop.groups);
  }
});

test('People in the Rua de Santa Catarina keep clear of the houses, the carts, the lamps, the benches and the musicians', () => {
  const houses = [...STREET.houses, ...SQUARE.houses].map((h) => h.ring);
  const things: [Spot, number][] = [
    ...(STREET.carts as Spot[]).map(([m, v]): [Spot, number] => [upStreet(m, v), 1.3]),
    ...(STREET.lamps as Spot[]).map(([m, v]): [Spot, number] => [upStreet(m, v), 0.3]),
    ...(STREET.benches as Spot[]).map(([m, v]): [Spot, number] => [upStreet(m, v), 0.45]),
    ...(STREET.buskers as Spot[]).map(([m, v]): [Spot, number] => [upStreet(m, v), 0.9]),
  ];
  const all = people(SCENES.catarina());
  expect(all.length).toBeGreaterThan(50);
  const bumps: string[] = [];
  for (const one of all) for (let t = 0; t < 200; t += 1.3) {
    const { at } = one.now(t);
    houses.forEach((ring, i) => inside(at, ring) && bumps.push(`house ${i} at ${at.map(Math.round)}`));
    things.forEach(([p, room], i) => apart(at, p) < room && bumps.push(`thing ${i}, ${apart(at, p).toFixed(2)} m`));
  }
  expect([...new Set(bumps)]).toEqual([]);
});

test('People on the Praça da Batalha keep clear of the trees, the benches, the fountain and the king', () => {
  const things: [Spot, number][] = [...(SQUARE.trees as Spot[]).map((p): [Spot, number] => [p, 0.4]), ...(SQUARE.benches as Spot[]).map((p): [Spot, number] => [p, 1]), [[-44.5, -274.6], 3.3], [[-68.3, -227], 2.5]];
  const bumps: string[] = [];
  for (const one of people(SCENES.batalha())) for (let t = 0; t < 160; t += 0.7) {
    const { at: [x, y] } = one.now(t);
    const at: Spot = [x + SQUARE.start[0], y + SQUARE.start[1]];
    SQUARE.houses.forEach(({ ring }, i) => inside(at, ring) && bumps.push(`house ${i}`));
    for (const [p, room] of things) if (apart(at, p) < room) bumps.push(`${p}, ${apart(at, p).toFixed(2)} m`);
  }
  expect([...new Set(bumps)]).toEqual([]);
});

test('People at the Clérigos and on the Praça dos Leões keep out of houses, trees and the fountain', () => {
  const bumps: string[] = [];
  for (const [name, place, things] of [['ladeira', LADEIRA, []], ['leoes', LEOES, [[LEOES.fountain, 6.6]]], ['joao', JOAO, [[JOAO.tent, 2]]]] as [string, { start: number[]; houses: { ring: number[][] }[]; trees?: number[][] }, [Spot, number][]][])
    for (const one of people(SCENES[name]())) for (let t = 0; t < 160; t += 0.9) {
      const { at: [x, y] } = one.now(t);
      const at: Spot = [x + place.start[0], y + place.start[1]];
      place.houses.forEach(({ ring }, i) => inside(at, ring) && bumps.push(`${name}, house ${i}`));
      for (const [p, room] of [...things, ...(place.trees ?? []).map((p): [Spot, number] => [p as Spot, 0.4])]) if (apart(at, p) < room) bumps.push(`${name}, ${p}`);
    }
  expect([...new Set(bumps)]).toEqual([]);
});

test('People at the Ribeira keep out of the houses, the river, the fountain and the pine', () => {
  const bumps: string[] = [];
  const edge = RIBEIRA.edge;
  for (const one of people(SCENES.ribeira())) for (let t = 0; t < 200; t += 0.9) {
    const { at: [x, y] } = one.now(t);
    const at: Spot = [x + RIBEIRA.start[0], y + RIBEIRA.start[1]];
    RIBEIRA.houses.forEach(({ ring }, i) => inside(at, ring) && bumps.push(`house ${i} at ${at.map(Math.round)}`));
    for (const [p, room] of [[RIBEIRA.cube, 5.1], [RIBEIRA.pine, 0.7]] as [Spot, number][]) if (apart(at, p) < room) bumps.push(String(p));
    const k = edge.findIndex(([m], i) => i > 0 && m >= at[0] && edge[i - 1][0] <= at[0]);
    if (k > 0 && at[1] < Math.max(edge[k][1], edge[k - 1][1])) if (at[1] < edge[k - 1][1] + ((edge[k][1] - edge[k - 1][1]) * (at[0] - edge[k - 1][0])) / (edge[k][0] - edge[k - 1][0] || 1) + 2) bumps.push(`river at ${at.map(Math.round)}`);
  }
  expect([...new Set(bumps)]).toEqual([]);
});

test('People on the quay of Gaia keep between the river and the houses', () => {
  const walls = GAIA.houses.map((h) => h.ring);
  for (const one of people(SCENES.gaia())) for (let t = 0; t < 120; t += 1.1) {
    const { at: [x, y] } = one.now(t);
    const at: Spot = [x + GAIA.start[0], y + GAIA.start[1]];
    expect(walls.some((ring) => inside(at, ring)), String(at)).toBe(false);
    const k = GAIA.edge.findIndex(([m]) => m >= at[0]);
    const [[a, b], [c, d]] = [GAIA.edge[k - 1], GAIA.edge[k]];
    expect(at[1]).toBeLessThan(b + ((d - b) * (at[0] - a)) / (c - a) - 6);
  }
});

test('The cabins of the cable car go round without a jump, over the roofs and out of the hill', () => {
  let before = hanging(0);
  const highest = [0, 0];
  for (let m = 0.5; m <= ROUND + 1; m += 0.5) {
    const now = hanging(m);
    expect(Math.hypot(...now.at.map((v, i) => v - before.at[i])), String(m)).toBeLessThan(0.62);
    const turn = now.facing - before.facing;
    expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), String(m)).toBeLessThan(0.25);
    const [x, y, z] = now.at;
    const ground = hillAt([GAIA.at[0] + x / (111_320 * Math.cos((GAIA.at[1] * Math.PI) / 180)), GAIA.at[1] + y / 111_200]);
    if (x < -285) expect(z - 4 - ground, String(now.at)).toBeGreaterThan(3);
    highest[0] = Math.max(highest[0], z);
    before = now;
  }
  expect(highest[0]).toBeLessThan(45);
});

test('People at Trindade stay on the square and the platforms, off the tracks', () => {
  const track = new Path(([[-243, 598], [-234, 532], [-227, 487]] as Spot[]).map(([x, y]): LonLat => [x / 83_836, y / 111_200]));
  for (const one of people(SCENES.trindade())) for (let t = 0; t < 160; t += 0.9) {
    const { at: [x, y] } = one.now(t);
    const at: Spot = [x + TRINDADE.start[0], y + TRINDADE.start[1]];
    expect(track.near([at[0] / 83_836, at[1] / 111_200], 1.7), String(at)).toBeFalsy();
    for (const p of TRINDADE.trees as Spot[]) expect(apart(at, p), String(p)).toBeGreaterThan(0.4);
  }
});

test('They stand on the slope of the street', () => {
  const { high } = SCENES.catarina();
  const [lon, lat] = STREET.at as LonLat;
  const [x, y] = upStreet(150, 1);
  const there = hillAt([lon + x / (111_320 * Math.cos((lat * Math.PI) / 180)), lat + y / 111_200]);
  expect(high(x, y)).toBeCloseTo(there - hillAt([lon, lat]) + 0.2, 6);
  expect(high(...upStreet(100, 0))).toBeGreaterThan(high(...upStreet(400, 0)) + 5);
});

test('Feet stay on the ground and do not slide', () => {
  for (let step = 0; step < 1; step += 0.05) for (const pace of [0, 0.5, 1]) {
    const figure = walker(nobody, { step, pace, snap: 0, wave: 0, point: 0, clap: null });
    for (const { a, b, wide } of figure.bars) if (wide) expect(Math.min(a.z, b.z)).toBeGreaterThanOrEqual(0.04);
    // One foot at least is down.
    expect(Math.min(...figure.bars.slice(0, 12).filter((b) => b.wide === 0.1).map((b) => b.a.z))).toBeCloseTo(0.05, 1);
  }
  const parts = (d: Partial<Parameters<typeof walker>[1]>, who = {}) => walker({ ...nobody, ...who }, { step: 0, pace: 0, snap: 0, wave: 0, point: 0, clap: null, ...d }).bars.length;
  expect(new Set([parts({}), parts({ snap: 1 }), parts({ clap: 1 }), parts({ wave: 1 }, { cap: '#fff', longHair: true, pack: '#fff' })]).size).toBe(1);
  for (let t = 0; t < 6; t += 0.1) for (const f of [guitarist(t), singer(t)]) for (const { a, b } of f.bars) expect(Math.min(a.z, b.z)).toBeGreaterThanOrEqual(0);
});
