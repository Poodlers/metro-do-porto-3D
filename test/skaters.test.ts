import * as THREE from 'three';
import { expect, test } from 'vitest';
import { BENCH, cheering, joint, LEDGE, LOOP, ride, SITTERS, sitter, skater, type Ride } from '../src/client/skaters.ts';

const LONG = 2 * LOOP.straight + 2 * Math.PI * LOOP.radius;
const look = { skin: '#fff', top: '#fff', trousers: '#fff', shoes: '#fff', hair: '#fff', deck: '#fff' };
const apart = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

test('The loop of the skaters has no jump in it, and ends where it begins', () => {
  const step = 0.02;
  for (let m = 0; m < LONG + 1; m += step) {
    const [a, b] = [ride(m), ride(m + step)];
    expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])).toBeCloseTo(step, 3);
    expect(apart(a.heading, b.heading)).toBeLessThan(0.01);
    expect(apart(a.flip, b.flip)).toBeLessThan(0.1);
    for (const k of ['lean', 'up', 'crouch', 'nose', 'arms'] as (keyof Ride)[]) expect(Math.abs((a[k] as number) - (b[k] as number))).toBeLessThan(0.06);
  }
  expect(ride(LONG + 3).at[0]).toBeCloseTo(ride(3).at[0], 6);
});

test('They clear the ledge, and land on their wheels', () => {
  const middle = LOOP.straight / 2;
  expect(ride(middle).at[0]).toBeCloseTo(0, 9);
  expect(ride(middle).at[1]).toBe(LOOP.away - LOOP.radius);
  for (let x = -LEDGE.long / 2 - 0.5; x <= LEDGE.long / 2 + 0.5; x += 0.05) expect(ride(middle + x).up).toBeGreaterThan(LEDGE.high + 0.1);
  for (const m of [middle - 1.8, middle + 1.8, LONG / 2 + middle + 1.8]) {
    expect(ride(m).up).toBe(0);
    expect(apart(ride(m).flip, 0)).toBeLessThan(1e-9);
  }
});

test('No part of a skater sinks into the ground, and his bones keep their length', () => {
  for (let m = 0; m < LONG; m += 0.1) {
    const { bars, balls } = skater(ride(m), look);
    for (const { a, b } of bars) for (const p of [a, b]) expect(p.z).toBeGreaterThan(0.03);
    expect(balls[0].at.z).toBeGreaterThan(1);
  }
  const [a, b] = [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0.2, 0, 0.4)];
  const knee = joint(a, b, 0.43, 0.43, new THREE.Vector3(0, 1, 0));
  expect(knee.distanceTo(a)).toBeCloseTo(0.43, 6);
  expect(knee.distanceTo(b)).toBeCloseTo(0.43, 6);
});

test('Those who watch sit clear of the loop, and cheer after a jump', () => {
  for (const s of SITTERS) {
    expect(s.at[1]).toBeLessThan(LOOP.away - LOOP.radius - 1.5);
    if (s.how === 'bench') expect(Math.abs(s.at[0] - BENCH.at[0])).toBeLessThan(BENCH.long / 2 - 0.3);
    for (const { a, b } of sitter(s, 1, 2).bars) expect(Math.min(a.z, b.z)).toBeGreaterThanOrEqual(0);
  }
  expect(cheering([LOOP.straight / 2 + 1])).toBe(1);
  expect(cheering([LOOP.straight / 2 - 5])).toBe(0);
  expect(cheering([LONG / 2 + LOOP.straight / 2])).toBe(0);
});
