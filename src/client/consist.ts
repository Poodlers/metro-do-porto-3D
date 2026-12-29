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
  metrobus: couple([['front', 10.1], ['rear', 7.4]], 0.5),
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
export type Sign =
  /** Facing forwards, leaning back from its lower edge to its upper one. */
  | { face: 'front'; low: [x: number, z: number]; high: [x: number, z: number]; width: number }
  | { face: 'left' | 'right'; x: number; y: number; z: number; width: number };

/** How many times wider than tall every sign is. */
export const SIGN_SHAPE = 4;

/** Which nodes carry signs. The trains that show none on the real thing have none here. */
export const SIGNS: Partial<Record<Model, Record<string, Sign[]>>> = {
  bus: {
    body: [
      { face: 'front', low: [5.84, 2.42], high: [5.76, 2.82], width: 1.6 },
      { face: 'right', x: 3.4, y: 1.292, z: 2.26, width: 1.2 },
    ],
  },
  metrobus: {
    front: [
      { face: 'front', low: [4.84, 2.5], high: [4.74, 2.9], width: 1.6 },
      { face: 'right', x: 1.9, y: 1.292, z: 2.32, width: 1.2 },
    ],
  },
  eurotram: {
    cab: [{ face: 'front', low: [1.36, 2.4], high: [1.13, 2.7], width: 1.45 }],
    long: [
      { face: 'right', x: 0, y: 1.342, z: 2.33, width: 1.2 },
      { face: 'left', x: 0, y: 1.342, z: 2.33, width: 1.2 },
    ],
  },
  cp3400: { cab: [{ face: 'front', low: [7.72, 3.1], high: [7.45, 3.45], width: 1.7 }] },
};
