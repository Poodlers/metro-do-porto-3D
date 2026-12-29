import type { LookName } from './dots.ts';
import type { Model } from '../shared/types.ts';

/** One rigid body of a Vehicle: a bus, a coach, or a section between joints. Metres. */
export interface Section {
  /** Name of the node in the model's GLB file. */
  node: string;
  length: number;
  flipped?: boolean;
  /** Distance of its middle from the middle of the Vehicle; positive is towards the front. */
  offset: number;
}

const GAP = 0.35;

function couple(parts: [node: string, length: number, flipped?: boolean][], gap = GAP): Section[] {
  const total = parts.reduce((sum, p) => sum + p[1], 0) + gap * (parts.length - 1);
  let front = total / 2;
  return parts.map(([node, length, flipped]) => {
    const offset = front - length / 2;
    front -= length + gap;
    return { node, length, flipped, offset };
  });
}

export const CONSISTS: Record<Model, Section[]> = {
  bus: couple([['body', 12]]),
  citybus: couple([['body', 12]]),
  articulated: couple([['front', 10.1], ['rear', 7.4]], 0.5),
  doubledecker: couple([['body', 13.7]]),
  ecity: couple([['body', 12]]),
  zhongtong: couple([['body', 12]]),
  mini: couple([['body', 8.5]]),
  unirbus: couple([['body', 12]]),
  metrobus: couple([['front', 10.1], ['rear', 7.4]], 0.5),
  tram: couple([['body', 9.7]]),
  eurotram: couple([['cab', 3.8], ['long', 7.2], ['short', 2.4], ['long', 7.2], ['short', 2.4], ['long', 7.2], ['cab', 3.8, true]], 0.15),
  cp3400: couple([['cab', 16.6], ['mid', 16.3], ['mid', 16.3], ['cab', 16.6, true]]),
  alfa: couple([['cab', 27.3], ['mid', 25.6], ['mid', 25.6], ['mid', 25.6], ['mid', 25.6], ['cab', 27.3, true]]),
  intercidades: couple([['loco', 19.6], ['coach', 26.1], ['coach', 26.1], ['coach', 26.1], ['coach', 26.1], ['coach', 26.1]], 0.45),
};

export const lengthOf = (model: Model) => {
  const c = CONSISTS[model];
  return c[0].offset - c[c.length - 1].offset + (c[0].length + c[c.length - 1].length) / 2;
};

/** A destination sign on a section, in the section's own metres: x forward from its middle, z up. */
export type Sign = { look: LookName; width: number } & (
  /** Facing forwards, leaning back from its lower edge to its upper one. */
  | { face: 'front'; low: [x: number, z: number]; high: [x: number, z: number] }
  | { face: 'left' | 'right'; x: number; y: number; z: number }
);

/** How many times wider than tall every sign is. */
export const SIGN_SHAPE = 6;

const CITY_SIGNS: Sign[] = [
  { look: 'cream', face: 'front', low: [5.803, 2.61], high: [5.753, 2.86], width: 1.5 },
  { look: 'cream', face: 'right', x: 3.4, y: 1.292, z: 2.26, width: 1.2 },
];

/** Which nodes carry signs. The trains that show none on the real thing have none here. */
export const SIGNS: Partial<Record<Model, Record<string, Sign[]>>> = {
  bus: { body: CITY_SIGNS },
  citybus: { body: CITY_SIGNS },
  articulated: {
    front: [
      { look: 'amber', face: 'front', low: [4.853, 2.61], high: [4.803, 2.86], width: 1.5 },
      { look: 'amber', face: 'right', x: 2.45, y: 1.292, z: 2.26, width: 1.2 },
    ],
  },
  doubledecker: {
    body: [
      { look: 'amber', face: 'front', low: [6.737, 2.167], high: [6.683, 2.433], width: 1.6 },
      { look: 'amber', face: 'right', x: 4.2, y: 1.292, z: 1.86, width: 1.2 },
    ],
  },
  ecity: {
    body: [
      { look: 'white', face: 'front', low: [5.892, 2.546], high: [5.838, 2.854], width: 1.85 },
      { look: 'white', face: 'right', x: 3.4, y: 1.292, z: 2.28, width: 1.2 },
    ],
  },
  zhongtong: {
    body: [
      { look: 'white', face: 'front', low: [5.881, 2.51], high: [5.829, 2.81], width: 1.8 },
      { look: 'white', face: 'right', x: 3.4, y: 1.284, z: 2.28, width: 1.2 },
    ],
  },
  mini: {
    body: [
      { look: 'white', face: 'front', low: [4.131, 2.51], high: [4.079, 2.81], width: 1.8 },
      { look: 'white', face: 'right', x: 1.85, y: 1.284, z: 2.28, width: 1.2 },
    ],
  },
  unirbus: { body: CITY_SIGNS.map((s) => ({ ...s, look: 'amber' as const })) },
  metrobus: {
    front: [
      { look: 'cream', face: 'front', low: [4.823, 2.567], high: [4.757, 2.833], width: 1.6 },
      { look: 'cream', face: 'right', x: 1.9, y: 1.292, z: 2.32, width: 1.2 },
    ],
  },
  // The painted board over the front window.
  tram: { body: [{ look: 'board', face: 'front', low: [4.752, 2.617], high: [4.752, 2.823], width: 1.22 }] },
  eurotram: {
    cab: [{ look: 'lime', face: 'front', low: [1.341, 2.425], high: [1.149, 2.675], width: 1.5 }],
    long: [
      { look: 'orange', face: 'right', x: 0, y: 1.342, z: 2.33, width: 1.2 },
      { look: 'orange', face: 'left', x: 0, y: 1.342, z: 2.33, width: 1.2 },
    ],
  },
  cp3400: { cab: [{ look: 'olive', face: 'front', low: [7.707, 3.117], high: [7.463, 3.433], width: 1.9 }] },
};
