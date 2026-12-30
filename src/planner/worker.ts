import { addDays } from '../shared/dates.ts';
import type { Day, LonLat } from '../shared/types.ts';
import { unzipped } from '../shared/unzip.ts';
import type { Journey } from './journey.ts';
import { Places, type Place, type PlaceData } from './places.ts';
import { Planner, type Question } from './planning.ts';
import { planAround, type StrikesAbout } from './strikes.ts';
import { unpack } from './walkfile.ts';
import { Walks } from './walking.ts';

/** What the Trip Planner's worker can be asked. Everything heavy happens there, so that the map never stutters. */
export interface Requests {
  /** Gets everything ready for a day. */
  prepare: { ask: { date: string }; answer: true };
  search: { ask: { text: string }; answer: Place[] };
  /** The name of the street a place is on, or null. */
  street: { ask: { at: LonLat }; answer: string | null };
  plan: { ask: { date: string; question: Question }; answer: { journeys: Journey[]; strikes: StrikesAbout; stuck: boolean } };
}
export type Kind = keyof Requests;

async function get(url: string): Promise<Response> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return unzipped(res);
}

/** Remembers answers, but not failures. */
function once<T>(make: (key: string) => Promise<T>, most: number): (key: string) => Promise<T> {
  const kept = new Map<string, Promise<T>>();
  return (key) => {
    const known = kept.get(key);
    if (known) return known;
    const made = make(key);
    kept.set(key, made);
    made.catch(() => kept.delete(key));
    if (kept.size > most) kept.delete(kept.keys().next().value!);
    return made;
  };
}

const walks = once(async () => new Walks(unpack(new Uint8Array(await (await get('/planner/walk.bin.gz')).arrayBuffer()))), 1);
const day = once(async (date) => (await get(`/days/${date}.json.gz`)).json() as Promise<Day>, 2);
const list = once(async () => (await get('/planner/places.json.gz')).json() as Promise<PlaceData>, 1);
let places: Promise<Places> | null = null;
const planner = once(async (key) => {
  const [date, next] = key.split('+');
  // The night's last Journeys run into the next day. If that cannot be had, plan without it.
  return new Planner(await day(date), await walks(''), next ? await day(next).catch(() => undefined) : undefined);
}, 2);
/** From when on the next day's Trips may be needed. */
const EVENING = 20 * 3600;

const strikes = async (date: string) => (await day(date)).notices.filter((n) => n.kind === 'strike');

const answers: { [K in Kind]: (ask: Requests[K]['ask']) => Promise<Requests[K]['answer']> } = {
  async prepare({ date }) {
    places ??= Promise.all([list(''), day(date)]).then(([l, d]) => new Places(l, Object.values(d.stops)));
    places.catch(() => (places = null));
    await Promise.all([places, walks('')]);
    return true;
  },
  search: async ({ text }) => (await places)?.search(text) ?? [],
  street: async ({ at }) => (await walks('')).streetAt(at),
  async plan({ date, question }) {
    const evening = question.at >= EVENING;
    const about = { today: await strikes(date), tomorrow: evening ? await strikes(addDays(date, 1)).catch(() => []) : [] };
    const by = await planner(evening ? `${date}+${addDays(date, 1)}` : date);
    return { ...planAround((without) => by.plan({ ...question, without: [...(question.without ?? []), ...without] }), about), strikes: about };
  },
};

addEventListener('message', async ({ data }: MessageEvent<{ id: number; kind: Kind; ask: never }>) => {
  try {
    postMessage({ id: data.id, answer: await answers[data.kind](data.ask) });
  } catch (e) {
    postMessage({ id: data.id, error: (e as Error).message });
  }
});
