import type { LonLat } from '../shared/types.ts';

export interface Landmark {
  /** Its file in public/models. */
  name: string;
  at: LonLat;
  /** Degrees counter-clockwise from the way it lies in its file. */
  turned: number;
  /** Times life size. */
  larger: number;
  /** Buildings of the map with their middle in here are what it stands for. */
  ground?: LonLat[];
}

export const LANDMARKS: Landmark[] = [
  {
    // The Monument to the Heroes of the Peninsular War, in the middle of the Rotunda da Boavista (way 484585764).
    // Its front, with Victory, looks down the axis of its base. Larger, so that it stands out among the buildings.
    name: 'monument', at: [-8.6291391, 41.1579193], turned: -12.5, larger: 2,
  },
  {
    name: 'casa-da-musica', at: [-8.6307, 41.1589], turned: 0, larger: 1,
    ground: [[-8.63127, 41.15855], [-8.63027, 41.15855], [-8.63027, 41.1592], [-8.63127, 41.1592]],
  },
  {
    // The church, its house and the tower.
    name: 'clerigos', at: [-8.6143868, 41.145722], turned: 19.6, larger: 1,
    ground: [[-8.614646, 41.145547], [-8.613781, 41.145780], [-8.613869, 41.145966], [-8.614734, 41.145734]],
  },
];
