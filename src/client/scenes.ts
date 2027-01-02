import type { LonLat } from '../shared/types.ts';
import SQUARE from './batalha.json';
import LADEIRA from './ladeira.json';
import LEOES from './leoes.json';
import JOAO from './joao.json';
import TRINDADE from './trindade.json';
import STREET from './catarina.json';
import GAIA from './gaia.json';
import RIBEIRA from './ribeira.json';
import { hillAt } from './ground.ts';
import type { Act, Band, Loop, Scene, Spot, Stop } from './strollers.ts';

/** Where people stroll in the landmarks, and what they stop for. Each in the metres of its model. */

/** How high the ground is beside a place, both counted from the latter. */
function slope([lon, lat]: LonLat, pavement: number): Scene['high'] {
  const east = 111_320 * Math.cos((lat * Math.PI) / 180);
  const from = hillAt([lon, lat]);
  return (x, y) => hillAt([lon + x / east, lat + y / 111_200]) - from + pavement;
}

/** So many metres up the Rua de Santa Catarina, and to the left of its middle. */
export function upStreet(m: number, aside: number): Spot {
  const line = STREET.line as Spot[];
  for (let i = 1; ; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (m > long && i < line.length - 1) {
      m -= long;
      continue;
    }
    const [x, y] = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
    return [a[0] + x * m - y * aside, a[1] + y * m + x * aside];
  }
}

/** From where to where up the street people go round, how far aside along the shops, and how far on the way back. */
const WALKS = [
  [100, 133, 5.2, 1.5], [124, 153, -3.6, -1.2], [166, 207, 5.3, 1.5], [164, 231, -3.7, -1.4], [221, 266, 5.2, 1.4], [253, 284, -5.5, -1.5],
  [284, 336, 6.2, 1.4], [299, 337, -5.5, -1.5], [353, 405, -4.7, -1.4], [343, 385, 6.1, 1.3], [399, 446, 5.2, 1.3], [170, 268, 0.3, -0.4],
];

function street(): Scene {
  const loops = WALKS.map(([from, to, shops, back], k): Loop => {
    const corners: Spot[] = [];
    for (let m = from; m < to; m += 8) corners.push(upStreet(m, shops));
    corners.push(upStreet(to, shops));
    for (let m = to; m > from; m -= 8) corners.push(upStreet(m, back));
    corners.push(upStreet(from, back));
    const stops: Stop[] = [];
    const stop = (m: number, aside: number, act: Act, on: number, to: number, seconds: number) => stops.push({ at: upStreet(m, aside), act, towards: upStreet(m + on, to), seconds });
    const long = to - from;
    if (Math.abs(shops) > 1) for (let m = from + 7 + (k % 3); m < to - 5; m += 13) stop(m, shops, 'look', 0, shops * 3, 5 + ((m * 7) % 4));
    // A picture of the other side, or down the street.
    stop(from + long * 0.62, back, 'photo', k % 2 ? 9 : -12, -shops, 8);
    return { corners, stops, groups: Math.max(3, Math.round(long / 13)) };
  });
  const bands = (STREET.buskers as Spot[]).map(([m, aside]): Band => ({ at: upStreet(m, aside), towards: upStreet(m, 0) }));
  return { loops, bands, high: slope(STREET.at as LonLat, 0.2) };
}

/** The courtyard of the Bolhão, in metres from its southern end and to the right, as in models/bolhao.py. */
const MARKET = (() => {
  const long = Math.hypot(22.4, 58.3);
  const [u, v] = [22.4 / long, 58.3 / long];
  return (along: number, aside: number): Spot => [(-32.3 - 8.2) / 2 + u * along + v * aside, (-48.6 - 58.3) / 2 + v * along - u * aside];
})();
/** The middle of an aisle between the rows of stalls. */
const aisle = (i: number) => -12.2 + (i + 0.5) * (24.4 / 6);

function market(): Scene {
  const round = (from: number, to: number, i: number, k: number): Loop => {
    const [a, b] = [aisle(i), aisle(i + 1)];
    const stops: Stop[] = [];
    for (let u = from + 6 + 2 * k; u < to - 4; u += 12) {
      stops.push({ at: MARKET(u, a), act: 'look', towards: MARKET(u, b), seconds: 5 });
      stops.push({ at: MARKET(u - 3, b), act: k % 2 ? 'photo' : 'look', towards: k % 2 ? MARKET(u - 12, b) : MARKET(u - 3, a), seconds: 6 });
    }
    return { corners: [MARKET(from, a), MARKET(to, a), MARKET(to, b), MARKET(from, b)], stops, groups: Math.round((to - from) / 9) };
  };
  // At the open ends, where one sees them from above: around the fountain, and before the stairs.
  const ends: Loop[] = [
    { corners: [[0.9, -6.5], [6.6, -6.5], [6.6, 6.5], [0.9, 6.5]].map(([u, v]) => MARKET(u, v)), stops: [{ at: MARKET(6.6, 3.5), act: 'photo', towards: MARKET(4, 0), seconds: 7 }], groups: 4 },
    { corners: [[97.6, -9], [101, -9], [101, 9], [97.6, 9]].map(([u, v]) => MARKET(u, v)), stops: [{ at: MARKET(101, -3), act: 'photo', towards: MARKET(80, -3), seconds: 7 }], groups: 4 },
  ];
  // Along the shops upstairs.
  const upstairs = [-1, 1].map((side): Loop => ({
    corners: [[6, 14.3], [98, 14.3], [98, 15.7], [6, 15.7]].map(([u, v]) => MARKET(u, side * v)),
    stops: [30, 74].map((u): Stop => ({ at: MARKET(u, side * 14.3), act: 'photo', towards: MARKET(u + 9, 0), seconds: 7 })), groups: 8, up: 7.03,
  }));
  return { loops: [round(8, 58.6, 0, 0), round(8, 58.6, 2, 1), round(8, 58.6, 4, 2), round(63, 95.6, 1, 1), round(63, 95.6, 3, 0), ...ends, ...upstairs], bands: [], high: () => 0.06 };
}

/** Where a model starts, if it has its houses in metres from `at`. */
const from = ({ at: [lon, lat], start: [x, y] }: { at: number[]; start: number[] }): LonLat => [lon + x / (111_320 * Math.cos((lat * Math.PI) / 180)), lat + y / 111_200];

/** The two edges of the Praça da Batalha from north to south, as in models/batalha.py. */
const EDGES: Spot[][] = [[[-71.5, -221], [-76.5, -234], [-66, -256], [-55, -278], [-50, -291]], [[-65.5, -219.5], [-62.4, -221], [-50.5, -242], [-37, -269], [-27.5, -287.5]]];
const KING: Spot = [-44.5, -274.6];

/** So far down the square, and across it from the tram to the palace, both from 0 to 1. */
export function onSquare(down: number, across: number): Spot {
  const [[a, b], [c, d]] = EDGES.map((line): Spot => {
    const long = line.slice(1).map((p, i) => Math.hypot(p[0] - line[i][0], p[1] - line[i][1]));
    let m = down * long.reduce((x, y) => x + y);
    const i = Math.max(0, long.findIndex((l, i) => m <= l || i === long.length - 1 || ((m -= l), false)));
    const f = Math.min(1, m / long[i]);
    return [line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f];
  });
  return [a + (c - a) * across, b + (d - b) * across];
}

function square(): Scene {
  const [x0, y0] = SQUARE.start;
  const here = ([x, y]: Spot): Spot => [x - x0, y - y0];
  const at = (down: number, across: number) => here(onSquare(down, across));
  const way = (from: number, to: number, across: number) => Array.from({ length: 13 }, (_, i) => at(from + ((to - from) * i) / 12, across));
  const loops: Loop[] = [
    {
      corners: [...way(0.295, 0.45, 0.1), ...way(0.45, 0.295, 0.4)],
      // The huts with crafts, and the theatre.
      stops: [{ at: at(0.42, 0.4), act: 'look', towards: at(0.42, 0.8), seconds: 6 }, { at: at(0.34, 0.4), act: 'photo', towards: here([-83, -299]), seconds: 8 }],
      groups: 3,
    },
    {
      corners: [...way(0.6, 0.9, 0.1), at(0.9, 0.45), at(0.9, 0.8), at(0.75, 0.8), at(0.68, 0.55), at(0.6, 0.48)],
      stops: [{ at: at(0.8, 0.1), act: 'photo', towards: here(KING), seconds: 8 }, { at: at(0.9, 0.5), act: 'photo', towards: here([-83, -299]), seconds: 8 }],
      groups: 5,
    },
  ];
  return { loops, bands: [], high: slope(from(SQUARE), 0.17) };
}

/** Around the mirror of water on the Praça de Dom João I, which is level. */
function horses(): Scene {
  const here = ([x, y]: Spot): Spot => [x - JOAO.start[0], y - JOAO.start[1]];
  const loop: Loop = {
    corners: ([[-232.3, 16.4], [-205.8, 9], [-200.4, 21], [-227.6, 29.9]] as Spot[]).map(here),
    stops: [{ at: here([-220, 13]), act: 'photo', towards: here([-234, 42]), seconds: 8 }, { at: here([-216, 26.1]), act: 'look', towards: here(JOAO.tent as Spot), seconds: 7 }], groups: 5,
  };
  return { loops: [loop], bands: [], high: () => 1.64 };
}

/** Up and down the pavements of the Rua dos Clérigos, and before the Livraria Lello, where people queue. */
function clerigos(): Scene {
  const here = ([x, y]: Spot): Spot => [x - LADEIRA.start[0], y - LADEIRA.start[1]];
  const line: Spot[] = [[-498, -169], [-510, -170], [-585, -180], [-598, -180]];
  const beside = (by: number) => line.map(([x, y]): Spot => here([x + by * 0.13, y + by * 0.99]));
  const pavement = (a: number, b: number, stops: Stop[]): Loop => ({ corners: [...beside(a), ...beside(b).reverse()], stops, groups: 7 });
  const lello: Loop = {
    corners: ([[-704, -84], [-722, -69.5], [-723.2, -71], [-705.2, -85.5]] as Spot[]).map(here),
    stops: [{ at: here([-711.5, -79.4]), act: 'photo', towards: here([-711.3, -77.4]), seconds: 8 }, { at: here([-716, -76.8]), act: 'look', towards: here([-711.3, -77.4]), seconds: 8 }], groups: 4,
  };
  return {
    loops: [
      pavement(9.6, 6.9, [{ at: here([-540, -164.4]), act: 'look', towards: here([-540, -160]), seconds: 7 }, { at: here([-560, -169.8]), act: 'photo', towards: here([-640, -186]), seconds: 8 }]),
      pavement(-3.4, -5.6, [{ at: here([-550, -180.9]), act: 'look', towards: here([-550, -186]), seconds: 7 }]),
      lello,
    ],
    bands: [], high: slope(from(LADEIRA), 0.05),
  };
}

/** Around the square before the rectory. A tuna plays there, with the fountain behind it. */
function lions(): Scene {
  const here = ([x, y]: Spot): Spot => [x - LEOES.start[0], y - LEOES.start[1]];
  const [x, y] = LEOES.fountain;
  const loop: Loop = {
    corners: ([[-798, -61], [-761, -67.2], [-760, -61.6], [-774, -59.4], [-779, -51], [-797, -50]] as Spot[]).map(here),
    stops: [{ at: here([-777, -55]), act: 'photo', towards: here([x, y]), seconds: 8 }, { at: here([-790, -50]), act: 'photo', towards: here([-828, -10]), seconds: 8 }, { at: here([-778, -63.8]), act: 'photo', towards: here([x, y]), seconds: 8 }],
    groups: 8,
  };
  const church: Loop = {
    corners: ([[-850, -26.5], [-822, -23.5], [-821.5, -25], [-850, -28]] as Spot[]).map(here),
    stops: [{ at: here([-834, -26.3]), act: 'photo', towards: here([-834.4, -20]), seconds: 8 }], groups: 3,
  };
  return { loops: [loop, church], bands: [{ at: here([-766.5, -53.2]), towards: here([-756, -54.6]), tuna: true }], high: slope(from(LEOES), 0.07) };
}

/** A place so far east on a line that runs to the east, and so far to the left of it. */
export function beside(line: number[][], x: number, aside = 0): Spot {
  const i = Math.max(1, Math.min(line.length - 1, line.findIndex(([m]) => m >= x)));
  const [[a, b], [c, d]] = [line[i - 1], line[i]];
  const long = Math.hypot(c - a, d - b);
  return [x - ((d - b) / long) * aside, b + ((d - b) * (x - a)) / (c - a) + ((c - a) / long) * aside];
}

/** Along the quay of the Ribeira, where somebody sings, over the old wall and across the square. */
function ribeira(): Scene {
  const here = ([x, y]: Spot): Spot => [x - RIBEIRA.start[0], y - RIBEIRA.start[1]];
  const at = (x: number, aside = 0) => here(beside(RIBEIRA.walk, x, aside));
  const quay = (from: number, to: number, groups: number): Loop => {
    const xs = Array.from({ length: Math.ceil((to - from) / 9) + 1 }, (_, i) => Math.min(to, from + i * 9));
    const mid = (from + to) / 2;
    // The bridge, and the lodges on the other side.
    const stops: Stop[] = [{ at: at(mid, -0.9), act: 'photo', towards: at(mid + 90, -12), seconds: 8 }, { at: at(mid - 12, -0.9), act: 'photo', towards: at(mid - 20, -60), seconds: 8 }];
    return { corners: [...xs.map((x) => at(x, -0.9)), ...xs.reverse().map((x) => at(x, 0.9))], stops, groups };
  };
  const [x, y] = RIBEIRA.busker;
  return {
    loops: [
      quay(-572, -541, 4), quay(-529, -460, 8), quay(-450, -352, 11),
      { corners: ([[-562.5, -784], [-555.5, -783], [-560.2, -757], [-564.3, -758]] as Spot[]).map(here), stops: [{ at: here([-560.5, -758]), act: 'photo', towards: here(RIBEIRA.cube as Spot), seconds: 8 }], groups: 4 },
      { corners: ([[-508, -772.4], [-484, -771.6], [-457, -769.4], [-424, -763.4], [-424.3, -762], [-457, -767.9], [-484, -770.1], [-508, -770.9]].map(([a, b]) => [a, b + 1.9]) as Spot[]).map(here), stops: [{ at: here([-470, -768.6]), act: 'photo', towards: here([-470, -800]), seconds: 8 }], groups: 5, up: 5.25 },
    ],
    bands: [{ at: here([x, y]), towards: here([x + 1.5, y - 9]) }], high: () => 0.1,
  };
}

/** Along the river in Gaia, past the boats and the signs, and before Sandeman. */
function gaia(): Scene {
  const here = ([x, y]: Spot): Spot => [x - GAIA.start[0], y - GAIA.start[1]];
  // So far inland, which is to the right of the way east.
  const at = (x: number, inland: number) => here(beside(GAIA.edge, x, -inland));
  const walk = (from: number, to: number, near: number, far: number, groups: number): Loop => {
    const xs = Array.from({ length: Math.ceil((to - from) / 11) + 1 }, (_, i) => Math.min(to, from + i * 11));
    const mid = (from + to) / 2;
    const stops: Stop[] = [-0.3, 0.05, 0.35].map((f, i): Stop => ({ at: at(mid + f * (to - from), near), act: i === 1 ? 'look' : 'photo', towards: at(mid + f * (to - from) + (i === 0 ? 14 : 0), -40), seconds: 7 }));
    return { corners: [...xs.map((x) => at(x, near)), ...xs.reverse().map((x) => at(x, far))], stops, groups };
  };
  const band = (x: number): Scene['bands'][number] => ({ at: at(x, 5.2), towards: at(x, 14) });
  return {
    loops: [walk(-838, -742, 9.1, 11.4, 8), walk(-690, -613, 9.1, 11.8, 8), walk(-574, -470, 9.1, 11.8, 10), walk(-462, -394, 9.1, 11.8, 8)],
    bands: [band(-512), band(-668)], high: slope(from(GAIA), 0.12),
  };
}

/** Across the square at Trindade, and along its platforms under the roof. */
function trindade(): Scene {
  const here = ([x, y]: Spot): Spot => [x - TRINDADE.start[0], y - TRINDADE.start[1]];
  const loop = (corners: Spot[], groups: number, stops: Stop[] = [], up?: number): Loop => ({ corners: corners.map(here), stops, groups, ...(up && { up }) });
  const wait = (at: Spot, towards: Spot): Stop => ({ at: here(at), act: 'look', towards: here(towards), seconds: 9 });
  return {
    loops: [
      loop([[-284, 581], [-286, 580.8], [-284.3, 500], [-268, 490], [-272.2, 512], [-283.2, 548]], 8, [{ at: here([-284.8, 545]), act: 'photo', towards: here([-262, 520]), seconds: 8 }]),
      // Round the escalators of platform 1, round both stairs between 2 and 3, and behind the entrance.
      loop([[-236, 572], [-227.8, 510], [-222.2, 510], [-230.8, 570]], 6, [wait([-233.3, 552], [-237, 552]), wait([-225.1, 530], [-229, 530])], 0.5),
      loop([[-253.2, 590], [-244.7, 526], [-239.5, 526], [-247.4, 590]], 6, [wait([-245.6, 575.4], [-241, 575]), wait([-250, 566], [-254, 566])], 0.5),
      loop([[-255.3, 510.5], [-250, 508.6], [-243, 509], [-243.4, 515], [-253, 515]], 3, [wait([-246, 508.8], [-247, 505])], 0.5),
    ],
    bands: [], high: () => 0.13,
  };
}

/** Travellers at Campanhã: along the three platforms with roofs all the way, and before the station. In metres along and beside the tracks. */
function campanha(): Scene {
  // Round the columns in the middle, and off the yellow lines.
  const platform = (from: number, to: number, near: number, far: number, groups: number): Loop => ({
    corners: [[from, near], [to, near], [to, far], [from, far]],
    stops: [{ at: [from + (to - from) * 0.3, near], act: 'look', towards: [from + (to - from) * 0.3 + 8, near + 3], seconds: 11 }, { at: [from + (to - from) * 0.7, far], act: 'look', towards: [from + (to - from) * 0.7 - 9, far - 2], seconds: 13 }],
    groups, up: 0.6, cases: true,
  });
  const loops: Loop[] = [
    platform(4, 62, -1.6, -6.3, 5), platform(66, 116, -1.6, -6.3, 5), platform(14, 104, -17.1, -22.6, 7), platform(112, 206, -17.1, -22.6, 6), platform(16, 104, -34.2, -39.4, 6), platform(110, 205, -34.2, -39.4, 5),
    // Along the front, with pictures of the clock.
    { corners: [[2, 14], [34, 14], [36, 17], [68, 17], [70, 14.2], [99, 14.2], [99, 18], [2, 18]], stops: [{ at: [51, 18], act: 'photo', towards: [51, 15], seconds: 8 }, { at: [20, 14], act: 'look', towards: [20, 11], seconds: 6 }], groups: 7, up: 0.07, cases: true },
    { corners: [[106, 18], [143, 18], [143, 30], [106, 30]], stops: [{ at: [143, 24], act: 'look', towards: [147, 24], seconds: 6 }, { at: [110, 18], act: 'photo', towards: [60, 18], seconds: 8 }], groups: 6, up: 0.07, cases: true },
  ];
  return { loops, bands: [], high: () => 0 };
}

export const SCENES: Record<string, () => Scene> = { campanha, catarina: street, bolhao: market, batalha: square, joao: horses, ladeira: clerigos, leoes: lions, trindade, ribeira, gaia };
