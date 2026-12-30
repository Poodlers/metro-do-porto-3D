import { recall, remember } from './storage.ts';

/** What the Playback needs to know of an Avatar. Metres, standing. The rest it takes from the joints of its model. */
interface Build {
  /** From the ground to its hips, its eyes and its top. */
  hips: number;
  eyes: number;
  high: number;
  /** Times life size at which it is shown. */
  size: number;
  /** How wide its shadow is, against that of the first figure. */
  wide: number;
}

/**
 * The Avatars there are, by the name of their model in public/models and picture in public/avatars. Every movement works
 * with each, since all have the joints that models/traveller.py lists. For another one, build it there and add it here.
 */
export const AVATARS = {
  alien: { hips: 0.40, eyes: 1.03, high: 1.35, size: 1.15, wide: 0.95 },
  traveller: { hips: 0.78, eyes: 1.625, high: 1.85, size: 1.05, wide: 1 },
  dragon: { hips: 0.62, eyes: 1.435, high: 1.72, size: 1.08, wide: 1.05 },
} satisfies Record<string, Build>;

export type AvatarId = keyof typeof AVATARS;
export const AVATAR_IDS = Object.keys(AVATARS) as AvatarId[];

const KEY = 'avatar';
const known = (id: unknown): id is AvatarId => AVATAR_IDS.includes(id as AvatarId);

/** The one picked on this device, or the alien. */
export const pickedAvatar = (): AvatarId => {
  const id = recall(KEY);
  return known(id) ? id : 'alien';
};
export const pickAvatar = (id: AvatarId): void => remember(KEY, id);
