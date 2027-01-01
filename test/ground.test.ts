import { expect, test } from 'vitest';
import ARRABIDA from '../src/client/arrabida.json';
import BRIDGE from '../src/client/bridge.json';
import { deckAt, DEM, facesHill, ground, HEIGHTS, heights, hillAt, onArrabida, onLowerDeck, overArrabida, overDeck, overWater, risen, standing } from '../src/client/ground.ts';
import HEIGHTS_OF_ARRABIDA from '../src/client/hill-arrabida.json';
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

test('The deck is level, and the hills take over at both ends', () => {
  const [from, to] = BRIDGE.ends;
  expect(deckAt(rails(from - 1))).toBeNull();
  expect(deckAt(rails(0))).toBe(BRIDGE.high);
  expect(deckAt(rails(0, 15))).toBeNull();
  expect(Math.abs(hillAt(rails(from)) - BRIDGE.high)).toBeLessThan(0.6);
  for (let x = to; x < 292; x += 5) expect(Math.abs(hillAt(rails(x)) - BRIDGE.high)).toBeLessThan(0.6);
  // Nothing steep further on, and flat again before General Torres.
  for (let x = 292; x < 690; x += 10) expect(Math.abs(hillAt([rails(292)[0], rails(x)[1]]) - hillAt([rails(292)[0], rails(x + 10)[1]]))).toBeLessThan(2.5);
});

test('Line D rides down to São Bento without a jump, and Aliados and the quays are flat', () => {
  for (let x = BRIDGE.ends[0]; x > -545; x -= 5) {
    const step = hillAt(rails(x)) - hillAt(rails(x - 5));
    expect(step).toBeGreaterThan(-0.4);
    expect(step / 5).toBeLessThan(0.13);
  }
  // Aliados, Clérigos, the quay at the foot of the bridge, and far away.
  for (const p of [[-8.61109, 41.1487], [-8.6146, 41.1457], [-8.6126, 41.1405], [-8.6, 41.5]] as LonLat[]) expect(hillAt(p)).toBeLessThan(0.3);
});

test('Trains go over the top once the bridge is there, and buses below', () => {
  const p = rails(20);
  Object.assign(risen, { hill: 0, bridge: 0 });
  expect(standing({ network: 'metro' }, p)).toBe(0);
  risen.bridge = 0.5;
  expect(standing({ network: 'metro' }, p)).toBe(BRIDGE.high / 2);
  Object.assign(risen, { hill: 1, bridge: 1 });
  expect(standing({ network: 'metro' }, p)).toBe(BRIDGE.high);
  expect(standing({ network: 'stcp' }, p)).toBe(0);
  expect(ground(rails(250))).toBeGreaterThan(43);
  Object.assign(risen, { hill: 0, bridge: 0 });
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
  // Over the river at the Ponte da Arrábida, and north of both bridges.
  expect(facesHill([-8.6403, 41.1475], 90, 60, 800)).toBe(true);
  expect(facesHill([-8.629, 41.178], 0, 60, 800)).toBe(false);
  // From Marquês, looking away from it.
  expect(facesHill([-8.6043, 41.1610], 0, 60, 500)).toBe(false);
});

test('Tiles of heights hold the hill, in steps too small for spikes', () => {
  const { redFactor, greenFactor } = HEIGHTS;
  const z = 14;
  let top = 0;
  for (let x = 7799; x <= 7801; x++) for (let y = 6133; y <= 6137; y++) {
    const tile = heights(z, x, y);
    let off = 0;
    for (let p = 0; p < DEM * DEM; p += 7) {
      const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + (Math.floor(p / DEM) + 0.5) / DEM)) / 2 ** z))) * 180) / Math.PI;
      const up = tile[p * 4] * redFactor + tile[p * 4 + 1] * greenFactor;
      off = Math.max(off, Math.abs(up - hillAt([((x + ((p % DEM) + 0.5) / DEM) / 2 ** z) * 360 - 180, lat])));
      top = Math.max(top, up);
    }
    expect(off).toBeLessThan(0.001);
  }
  expect(top).toBeGreaterThan(50);
  // No place is higher than a tile can say.
  expect(Math.max(...HEIGHTS_OF_ARRABIDA.high) / 10).toBeLessThan(255 * redFactor);
  expect(redFactor + greenFactor).toBeLessThan(0.3);
});

test('São Bento station and the square of the Sé stand on level ground', () => {
  const places: [LonLat[], number][] = [
    [[[-8.6102, 41.1457], [-8.6105, 41.1453], [-8.6088, 41.1455]], 17.5],
    [[[-8.61115, 41.14285], [-8.6118, 41.1425], [-8.6109, 41.1427]], 40],
  ];
  for (const [spots, high] of places) for (const p of spots) expect(hillAt(p)).toBeCloseTo(high, 1);
});

/** A place in metres from the middle of the Ponte da Arrábida: towards Gaia, and to the left of that. */
const arch = (x: number, y = 0): LonLat => {
  const turn = (ARRABIDA.turned * Math.PI) / 180;
  const [east, north] = [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  return [ARRABIDA.at[0] + east / (111320 * Math.cos((BRIDGE.at[1] * Math.PI) / 180)), ARRABIDA.at[1] + north / 111200];
};

test('The land meets the deck of the Ponte da Arrábida, and leaves room for the roads below', () => {
  const [from, to] = ARRABIDA.ends;
  for (const y of [-6, 0, 6]) for (const x of [from - 30, from, to, to + 30]) expect(Math.abs(hillAt(arch(x, y)) - ARRABIDA.high)).toBeLessThan(0.6);
  for (const x of [-221, 237]) expect(hillAt(arch(x))).toBeLessThan(ARRABIDA.high - 10);
  // The river, and the road along each quay.
  for (const p of [arch(0), arch(-118), arch(120)]) expect(hillAt(p)).toBeLessThan(0.3);
  // The motorway goes down gently, and is on the flat map again in the end.
  for (let x = to; x < 1180; x += 10) expect(Math.abs(hillAt(arch(x)) - hillAt(arch(x + 10)))).toBeLessThan(1.3);
  expect(hillAt(arch(1185))).toBeLessThan(0.3);
});

test('A bus that loops under the Ponte da Arrábida before it crosses is only on the deck as it crosses', () => {
  const pts = [arch(-221, 90), arch(-221, -60), arch(-330, -120), arch(-420, -40), arch(-300, -6), arch(300, -6)];
  const path = new Path(pts);
  const on = overArrabida(path)!;
  expect(on[1] - on[0]).toBeCloseTo(ARRABIDA.ends[1] - ARRABIDA.ends[0], 0);
  Object.assign(risen, { hill: 1, bridge: 1 });
  const bus = { network: 'stcp', path } as const;
  const up = (m: number) => standing(bus, path.at(m), m);
  expect(up(90)).toBeLessThan(ARRABIDA.high - 10);
  expect(up((on[0] + on[1]) / 2)).toBe(ARRABIDA.high);
  // No step where the deck starts and ends.
  for (const m of on) expect(Math.abs(up(m + 1) - up(m - 1))).toBeLessThan(0.7);
  Object.assign(risen, { hill: 0, bridge: 0 });
  expect(up((on[0] + on[1]) / 2)).toBe(0);
  const painted = onArrabida(pts);
  expect(painted[0][0]).toBeCloseTo(ARRABIDA.ends[0], 0);
  expect(painted.at(-1)![1]).toBeCloseTo(-6, 0);
  expect(stretches(path, [], 0, path.length, overWater(path)).map((s) => s.bridge)).toEqual([false, true, false]);
});

test('Buses and trams along the quay pass below the Ponte da Arrábida', () => {
  const quay = new Path([arch(-118, 300), arch(-118, -300)]);
  expect(overArrabida(quay)).toBeNull();
  Object.assign(risen, { hill: 1, bridge: 1 });
  expect(standing({ network: 'tram', path: quay }, quay.at(300), 300)).toBeLessThan(0.3);
  Object.assign(risen, { hill: 0, bridge: 0 });
});
