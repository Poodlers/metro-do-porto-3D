import { expect, test } from 'vitest';
import BRIDGE from '../src/client/bridge.json';
import { deckAt, facesHill, ground, hillAt, onLowerDeck, overDeck, risen, standing } from '../src/client/ground.ts';
import { stretches } from '../src/client/lines.ts';
import { Path } from '../src/shared/geo.ts';
import type { LonLat } from '../src/shared/types.ts';

/** A place on the rails, in metres from the middle of the bridge towards Gaia. */
const rails = (x: number, aside = 0): LonLat => {
  const k = Math.max(1, BRIDGE.middle.findIndex(([m]) => m >= x));
  const [[a, u], [b, v]] = [BRIDGE.middle[k - 1], BRIDGE.middle[k]];
  const y = u + ((v - u) * (x - a)) / (b - a) + aside;
  const turn = (BRIDGE.turned * Math.PI) / 180;
  const [east, north] = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  return [BRIDGE.at[0] + east / (111320 * Math.cos((BRIDGE.at[1] * Math.PI) / 180)), BRIDGE.at[1] + north / 111200];
};
const line = (from: number, to: number) => {
  const pts: LonLat[] = [];
  for (let x = from; x <= to; x += 10) pts.push(rails(x));
  return new Path(pts);
};

test('The deck climbs from São Bento without a jump, and is level over the river', () => {
  expect(deckAt(rails(-535))).toBeNull();
  expect(deckAt(rails(-529))).toBeLessThan(0.1);
  for (let x = -528; x < -80; x += 4) {
    const step = deckAt(rails(x + 4))! - deckAt(rails(x))!;
    expect(step).toBeGreaterThanOrEqual(0);
    expect(step / 4).toBeLessThan(0.14);
  }
  expect(deckAt(rails(0))).toBe(BRIDGE.high);
  expect(deckAt(rails(0, 15))).toBeNull();
});

test('The hill takes over where the bridge ends', () => {
  for (let x = BRIDGE.ends[1]; x < 292; x += 5) expect(Math.abs(hillAt(rails(x)) - BRIDGE.high)).toBeLessThan(0.6);
  // Nothing steep further on, and flat again before General Torres.
  for (let x = 292; x < 690; x += 10) expect(Math.abs(hillAt([rails(292)[0], rails(x)[1]]) - hillAt([rails(292)[0], rails(x + 10)[1]]))).toBeLessThan(2.5);
  expect(hillAt([-8.6107, 41.1452])).toBe(0);
  expect(hillAt([-8.6, 41.5])).toBe(0);
});

test('Trains go over the top once the bridge is there, and buses below', () => {
  const p = rails(20);
  Object.assign(risen, { hill: false, bridge: 0 });
  expect(standing({ network: 'metro' }, p)).toBe(0);
  risen.bridge = 0.5;
  expect(standing({ network: 'metro' }, p)).toBe(BRIDGE.high / 2);
  Object.assign(risen, { hill: true, bridge: 1 });
  expect(standing({ network: 'metro' }, p)).toBe(BRIDGE.high);
  expect(standing({ network: 'stcp' }, p)).toBe(0);
  expect(ground(rails(250))).toBeGreaterThan(43);
  Object.assign(risen, { hill: false, bridge: 0 });
});

test('Only the part of a line on the bridge is taken off the ground, in both directions', () => {
  const south = line(-550, 210);
  for (const path of [south, new Path([...south.slice(0, south.length)].reverse())]) {
    const [from, to] = overDeck(path)!;
    expect(to - from).toBeCloseTo(BRIDGE.ends[1] - BRIDGE.ends[0], -1);
    const parts = stretches(path, [], 0, path.length);
    expect(parts.filter((s) => s.bridge)).toHaveLength(1);
    expect(parts.length).toBeGreaterThan(1);
  }
  expect(overDeck(new Path([[-8.63, 41.15], [-8.62, 41.15]]))).toBeNull();
});

test('A route is painted on the lower deck only if it crosses there', () => {
  const across = onLowerDeck([rails(-200), rails(20), rails(150)]);
  expect(across[0][0]).toBeCloseTo(-95);
  expect(across.at(-1)![0]).toBeCloseTo(95);
  const back = onLowerDeck([rails(150), rails(-200)]);
  expect(back[0][0]).toBeCloseTo(95);
  // Along the quay, past the end of it.
  expect(onLowerDeck([rails(-93, 80), rails(-93, -80)])).toEqual([]);
  expect(onLowerDeck([rails(-200, 30), rails(200, 30)])).toEqual([]);
});

test('The hill is raised only when the camera may see it', () => {
  expect(facesHill([-8.6079, 41.1376], 0, 60, 800)).toBe(true);
  // From the Ribeira towards the east, with the horizon in view.
  expect(facesHill([-8.6125, 41.1392], 105, 74, 800)).toBe(true);
  expect(facesHill([-8.629, 41.158], 0, 60, 800)).toBe(false);
  expect(facesHill([-8.6093, 41.1521], 0, 60, 500)).toBe(false);
});
