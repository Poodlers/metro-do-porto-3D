import { beforeEach, expect, it, vi } from 'vitest';
import { favourites, isFavourite, toggleFavourite } from '../src/client/favourites.ts';

const stop = (id: string) => ({ id, name: id.toUpperCase(), network: 'stcp' as const, at: [0, 0] });
let saved: Record<string, string> = {};
beforeEach(() => {
  saved = {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v) });
});

it('adds and removes stops, and keeps them in the browser', () => {
  toggleFavourite(stop('a'));
  toggleFavourite(stop('b'));
  expect(favourites().map((f) => f.id)).toEqual(['a', 'b']);
  expect(JSON.parse(saved.favourites)[0]).toEqual({ id: 'a', name: 'A', network: 'stcp' });
  toggleFavourite(stop('a'));
  expect([isFavourite('a'), isFavourite('b')]).toEqual([false, true]);
});

it('ignores rubbish in the browser', () => {
  for (const rubbish of ['{', '{}', '[null, 3, {"id": 1}]']) {
    saved.favourites = rubbish;
    if (rubbish !== '{') expect(favourites()).toEqual([]);
    expect(() => toggleFavourite(stop('a'))).not.toThrow();
  }
});
