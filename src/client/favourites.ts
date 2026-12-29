import type { Stop } from '../shared/types.ts';

/** Enough of a stop to list it on days when no timetable mentions it. */
export type Favourite = Pick<Stop, 'id' | 'name' | 'network'>;

const KEY = 'favourites';
/** Used when the browser keeps nothing. */
let kept: Favourite[] = [];

/** The starred stops, oldest first. Read afresh each time, as another tab may have changed them. */
export function favourites(): Favourite[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((f): f is Favourite => [f?.id, f?.name, f?.network].every((x) => typeof x === 'string')) : [];
  } catch {
    return kept;
  }
}

export const isFavourite = (id: string) => favourites().some((f) => f.id === id);

export function toggleFavourite({ id, name, network }: Favourite): void {
  const list = favourites();
  const rest = list.filter((f) => f.id !== id);
  kept = rest.length < list.length ? rest : [...list, { id, name, network }];
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Remembered until the page closes, then.
  }
}
