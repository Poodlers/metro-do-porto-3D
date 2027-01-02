import type { LonLat } from '../shared/types.ts';
import ARCH from './arrabida.json';
import SQUARE from './batalha.json';
import BRIDGE from './bridge.json';
import STREET from './catarina.json';
import LADEIRA from './ladeira.json';
import LEOES from './leoes.json';
import GAIA from './gaia.json';
import JOAO from './joao.json';
import RIBEIRA from './ribeira.json';
import TRINDADE from './trindade.json';
import CAMPANHA from './campanha.json';
import UP_THE_RIVER from './spans.json';

export interface Landmark {
  /** Its file in public/models. */
  name: string;
  at: LonLat;
  /** Degrees counter-clockwise from the way it lies in its file. */
  turned: number;
  /** Times life size. */
  larger: number;
  /** Buildings of the map with their middle in one of these are what it stands for. */
  ground?: LonLat[][];
  /** Metres it reaches from `at`, if far. */
  wide?: number;
  /** Is it made for the slope of the hill? Then it only comes once that has risen, and brings the bridge that the hill waits for. */
  hilly?: boolean;
}

export const PONTE = 'ponte-luis';
export const ARRABIDA = 'arrabida';
/** The one that carries the trains of CP. */
export const RAILWAY = 'sao-joao';
/** The hills only rise together with all of these. */
export const BRIDGES: string[] = [PONTE, ARRABIDA, ...Object.keys(UP_THE_RIVER)];
/** Metres east and north of the middle of the bridge. */
const beside = (x: number, y: number): LonLat => [BRIDGE.at[0] + x / (111_320 * Math.cos((BRIDGE.at[1] * Math.PI) / 180)), BRIDGE.at[1] + y / 111_200];

/** A ring in metres along and to the left of a model that starts at `at`. */
const ring = ([lon, lat]: LonLat, turned: number, pts: [number, number][]): LonLat[] => {
  const t = (turned * Math.PI) / 180;
  return pts.map(([x, y]) => [lon + (x * Math.cos(t) - y * Math.sin(t)) / (111_320 * Math.cos((lat * Math.PI) / 180)), lat + (x * Math.sin(t) + y * Math.cos(t)) / 111_200]);
};
const square = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const [ALIADOS, CAMARA, BENTO, SE, QUEIJO, DRAGAO, ARENA, BOLHAO]: LonLat[] = [[-8.611, 41.148], [-8.610714, 41.149853], [-8.6102, 41.1457], [-8.61115, 41.14285], [-8.69, 41.1686], [-8.583696, 41.16177], [-8.625889, 41.146818], [-8.607123, 41.14934]];

export const LANDMARKS: Landmark[] = [
  {
    // The Monument to the Heroes of the Peninsular War, in the middle of the Rotunda da Boavista (way 484585764).
    // Its front, with Victory, looks down the axis of its base. Larger, so that it stands out among the buildings.
    name: 'monument', at: [-8.6291391, 41.1579193], turned: -12.5, larger: 2,
  },
  {
    name: 'casa-da-musica', at: [-8.6307, 41.1589], turned: 0, larger: 1,
    ground: [[[-8.63127, 41.15855], [-8.63027, 41.15855], [-8.63027, 41.1592], [-8.63127, 41.1592]]],
  },
  {
    // The church, its house and the tower.
    name: 'clerigos', at: [-8.6143868, 41.145722], turned: 19.6, larger: 1, hilly: true,
    ground: [[[-8.614646, 41.145547], [-8.613781, 41.145780], [-8.613869, 41.145966], [-8.614734, 41.145734]]],
  },
  {
    // It carries the motorway and many buses, high over the river, and brings the trees and rocks of both banks.
    name: ARRABIDA, at: ARCH.at as LonLat, turned: ARCH.turned, larger: 1, wide: 420,
    ground: [],
  },
  // The bridges farther up: Infante, Maria Pia, São João and Freixo, with everything the map has under them.
  ...Object.entries(UP_THE_RIVER).map(([name, { at, turned, ends }]): Landmark => ({ name, at: at as LonLat, turned, larger: 1, wide: ends[1] + 60, ground: [] })),
  {
    // The trees and rocks on the slopes between them.
    name: 'encostas', at: BRIDGE.at as LonLat, turned: 0, larger: 1, wide: 2000, hilly: true,
  },
  {
    // The railway on its ledge below Rua de Gomes Freire, and the mouth of the tunnel to São Bento.
    name: 'fontainhas', at: BRIDGE.at as LonLat, turned: 0, larger: 1, wide: 1100, hilly: true,
  },
  {
    // Its upper deck carries line D from the hill of the Sé to that of Gaia.
    name: PONTE, at: BRIDGE.at as LonLat, turned: BRIDGE.turned, larger: 1, wide: 560,
    // Its last pier in Porto, which the map has as a building that stands up through the rails.
    ground: [[[-61, 230], [-58, 217], [-47, 219], [-50, 233]].map(([x, y]) => beside(x, y))],
  },
  {
    // The cliff where it lands in Porto, with the Fernandine wall, its funicular and the mouth of line D's tunnel.
    name: 'guindais', at: BRIDGE.at as LonLat, turned: BRIDGE.turned, larger: 1, wide: 380, hilly: true,
    // The towers of the wall.
    ground: [[[-26, 160], [-23, 146], [-9, 149], [-13, 163]], [[44, 274], [48, 260], [61, 263], [58, 277]], [[61, 336], [64, 322], [78, 326], [75, 339]]].map((ring) => ring.map(([x, y]) => beside(x, y))),
  },
  {
    // The monastery on the hill, a hotel on the slope below it, and the trees of Jardim do Morro.
    name: 'serra-do-pilar', at: BRIDGE.at as LonLat, turned: 0, larger: 1, wide: 420, hilly: true,
    ground: [
      [[90, -207], [128, -221], [193, -197], [187, -180], [152, -166], [285, -120], [279, -99], [105, -155], [90, -172]],
      [[34, -152], [54, -164], [78, -152], [162, -92], [157, -75], [122, -86], [110, -84], [80, -110], [47, -118], [28, -140]],
    ].map((ring) => ring.map(([x, y]) => beside(x, y))),
  },
  {
    // Janet Echelman's net over the roundabout by the sea in Matosinhos.
    name: 'anemona', at: [-8.68872, 41.17332], turned: 0, larger: 1,
  },
  {
    name: 'castelo-do-queijo', at: QUEIJO, turned: 0, larger: 1,
    ground: [ring(QUEIJO, 0, square(-20, -36, 34, 26))],
  },
  {
    name: 'dragao', at: DRAGAO, turned: 0, larger: 1, wide: 160,
    ground: [ring(DRAGAO, 0, square(-112, -75, 112, 90))],
  },
  {
    // In the gardens of the Palácio de Cristal (way 35341148).
    name: 'super-bock-arena', at: ARENA, turned: 0, larger: 1,
    ground: [ring(ARENA, 0, square(-52, -52, 52, 52))],
  },
  {
    // The gardens around it: the library, the chapel, the houses, the fountains and the trees.
    name: 'palacio-de-cristal', at: ARENA, turned: 0, larger: 1, wide: 320,
    ground: [
      square(-104, 119, -64, 199), square(-96, -96, -76, -84), square(-102, 50, -93, 66), square(33, -124, 62, -100),
      [[-245, 78], [-216, 66], [-192, 110], [-202, 114], [-236, 124], [-246, 104]], square(-148, -150, -141, -143), square(17, 183, 25, 191), square(58, 170, 66, 177),
    ].map((pts) => ring(ARENA, 0, pts as [number, number][])),
  },
  {
    // The market, with the stalls in its courtyard.
    name: 'bolhao', at: BOLHAO, turned: 0, larger: 1, wide: 100,
    ground: [ring(BOLHAO, 0, [[-52, -56], [-4, -75], [2, -71], [51, 58], [-2, 75]])],
  },
  {
    // The shopping street from the church of Santo Ildefonso to the Capela das Almas, with every house on both sides.
    name: 'catarina', at: STREET.at as LonLat, turned: 0, larger: 1, wide: 380, hilly: true,
    ground: STREET.houses.map((h) => ring(STREET.at as LonLat, 0, h.ring as [number, number][])),
  },
  {
    // The theatre of São João, the cinema and the palace around the Praça da Batalha, and the stairs up to it from the station.
    name: 'batalha', at: ring(SQUARE.at as LonLat, 0, [SQUARE.start as [number, number]])[0], turned: 0, larger: 1, wide: 280, hilly: true,
    ground: SQUARE.houses.map((h) => ring(SQUARE.at as LonLat, 0, h.ring as [number, number][])),
  },
  {
    // The raised square with its horses and a tent, between the theatre Rivoli and the banks.
    name: 'joao', at: ring(JOAO.at as LonLat, 0, [JOAO.start as [number, number]])[0], turned: 0, larger: 1, wide: 170, hilly: true,
    // And the plinths of the horses, which are houses on the map.
    ground: [...JOAO.houses.map((h) => h.ring as [number, number][]), square(-238.5, 38.5, -230.5, 46.5), square(-196.5, 17, -188.5, 25)].map((pts) => ring(JOAO.at as LonLat, 0, pts)),
  },
  {
    // The Rua dos Clérigos with the houses on both sides, the Livraria Lello, and the garden of olive trees before the tower.
    name: 'ladeira', at: ring(LADEIRA.at as LonLat, 0, [LADEIRA.start as [number, number]])[0], turned: 0, larger: 1, wide: 260, hilly: true,
    ground: [...LADEIRA.houses.map((h) => h.ring), LADEIRA.garden, square(-675, -160, -651, -134)].map((pts) => ring(LADEIRA.at as LonLat, 0, pts as [number, number][])),
  },
  {
    // The fountain of the lions, the rectory, and the churches of the Carmo and the Carmelitas with the narrow house between them.
    name: 'leoes', at: ring(LEOES.at as LonLat, 0, [LEOES.start as [number, number]])[0], turned: 0, larger: 1, wide: 180, hilly: true,
    ground: [...LEOES.houses.map((h) => h.ring), square(-747, -27, -741, -12)].map((pts) => ring(LEOES.at as LonLat, 0, pts as [number, number][])),
  },
  {
    // The houses on the old city wall, its arches, the square with the cube, and the quay with its boats.
    name: 'ribeira', at: ring(RIBEIRA.at as LonLat, 0, [RIBEIRA.start as [number, number]])[0], turned: 0, larger: 1, wide: 240,
    ground: [...RIBEIRA.houses.map((h) => h.ring), RIBEIRA.wall, square(-587, -791, -582, -787)].map((pts) => ring(RIBEIRA.at as LonLat, 0, pts as [number, number][])),
  },
  {
    // The quay of Gaia, the lodges of the port houses with their names on the roofs, the boats, and the cable car.
    name: 'gaia', at: ring(GAIA.at as LonLat, 0, [GAIA.start as [number, number]])[0], turned: 0, larger: 1, wide: 400, hilly: true,
    // The squares are for what the edges of tiles cut off some houses, which has its middle outside of them.
    ground: [...GAIA.houses.map((h) => h.ring), square(-722, -1142, -687, -1134), square(-350, -1021, -342, -1015), square(-575, -1123, -569, -1120)].map((pts) => ring(GAIA.at as LonLat, 0, pts as [number, number][])),
  },
  {
    // The metro station with its square, the tunnel that lines A, B, C, E and F come out of, and the cutting where they go down again.
    name: 'trindade', at: ring(TRINDADE.at as LonLat, 0, [TRINDADE.start as [number, number]])[0], turned: 0, larger: 1, wide: 220, hilly: true,
    // And the kiosks beside the cutting.
    ground: [TRINDADE.station, square(-232, 490, -218, 502)].map((pts) => ring(TRINDADE.at as LonLat, 0, pts as [number, number][])),
  },
  {
    // The old station with its platforms, the tower and the terminal Minho e Douro, on ground that models/hill_east.py makes level.
    name: 'campanha', at: CAMPANHA.at as LonLat, turned: CAMPANHA.turned, larger: 1, wide: 420,
    ground: [square(-70, -80, 106, 20), square(106, -80, 250, 20), square(0, 20, 86, 48), square(86, 20, 146, 72), square(170, 62, 202, 84), CAMPANHA.deck, CAMPANHA.stop, CAMPANHA.office.front, CAMPANHA.office.back, CAMPANHA.office.link]
      .map((pts) => ring(CAMPANHA.at as LonLat, CAMPANHA.turned, pts as [number, number][])),
  },
  {
    // The station with its train shed, on ground that models/hill.py makes level.
    name: 'sao-bento', at: BENTO, turned: -5.55, larger: 1, wide: 190,
    ground: [ring(BENTO, -5.55, square(-38, -58, 152, 21))],
  },
  {
    // The cathedral, the house of its chapter, the bishop's palace and the tower of the Casa da Câmara around their square.
    name: 'se', at: SE, turned: 0, larger: 1, wide: 150,
    ground: [
      ring(SE, 0, [[-42, -53], [-10, -53], [-3, -44], [30, -20], [30, 5], [14, 14], [-42, 12]]),
      // To the west wall of the palace, where the edge of a tile of the map cuts a strip off it.
      ring(SE, 0, square(-67, -115, -18, -76)),
      ring(SE, 0, square(-50, 12, -33, 28)),
    ],
  },
  {
    // The city hall at the head of the avenue, with the steps and the letters before it.
    name: 'camara', at: CAMARA, turned: -9.3, larger: 1,
    ground: [ring(CAMARA, -9.3, square(-34, -6, 34, 54))],
  },
  {
    // The fronts on both sides of the Avenida dos Aliados and around the Praça da Liberdade.
    name: 'aliados', at: ALIADOS, turned: 0, larger: 1, wide: 280, hilly: true,
    ground: [
      [[-66, -112], [-46, -112], [-32, -40], [-32, 126], [-64, 126]],
      [[2, -124], [21, -124], [22, -85], [28, -66], [44, -62], [46, -30], [46, 10], [45, 28], [48, 36], [58, 40], [66, 62], [70, 100], [66, 114], [48, 112], [26, 20], [8, -64]],
      square(3, -192, 24, -150), square(26, -152, 40, -138),
      // Banco de Portugal, its neighbours and the Palácio das Cardosas.
      square(-90, -150, -70, -120), square(-92, -205, -74, -172), square(-97, -240, 2, -228),
    ].map((pts) => ring(ALIADOS, 0, pts as [number, number][])),
  },
];
