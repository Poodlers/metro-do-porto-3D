import type { LonLat } from '../shared/types.ts';
import BRIDGE from './bridge.json';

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
}

export const PONTE = 'ponte-luis';
/** Metres east and north of the middle of the bridge. */
const beside = (x: number, y: number): LonLat => [BRIDGE.at[0] + x / (111_320 * Math.cos((BRIDGE.at[1] * Math.PI) / 180)), BRIDGE.at[1] + y / 111_200];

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
    name: 'clerigos', at: [-8.6143868, 41.145722], turned: 19.6, larger: 1,
    ground: [[[-8.614646, 41.145547], [-8.613781, 41.145780], [-8.613869, 41.145966], [-8.614734, 41.145734]]],
  },
  {
    // Its upper deck carries line D from the hill of the Sé to that of Gaia.
    name: PONTE, at: BRIDGE.at as LonLat, turned: BRIDGE.turned, larger: 1, wide: 560,
  },
  {
    // The cliff where it lands in Porto, with the Fernandine wall, its funicular and the mouth of line D's tunnel.
    name: 'guindais', at: BRIDGE.at as LonLat, turned: BRIDGE.turned, larger: 1, wide: 380,
    // The towers of the wall.
    ground: [[[-26, 160], [-23, 146], [-9, 149], [-13, 163]], [[44, 274], [48, 260], [61, 263], [58, 277]], [[61, 336], [64, 322], [78, 326], [75, 339]]].map((ring) => ring.map(([x, y]) => beside(x, y))),
  },
  {
    // The monastery on the hill, a hotel on the slope below it, and the trees of Jardim do Morro.
    name: 'serra-do-pilar', at: BRIDGE.at as LonLat, turned: 0, larger: 1, wide: 420,
    ground: [
      [[90, -207], [128, -221], [193, -197], [187, -180], [152, -166], [285, -120], [279, -99], [105, -155], [90, -172]],
      [[34, -152], [54, -164], [78, -152], [162, -92], [157, -75], [122, -86], [110, -84], [80, -110], [47, -118], [28, -140]],
    ].map((ring) => ring.map(([x, y]) => beside(x, y))),
  },
];
