import type { Network, StrikeNotice } from '../shared/types.ts';
import type { Journey, RideLeg } from './journey.ts';

/** The strikes on the day asked for, and on the next, which the night's last Journeys run into. */
export interface StrikesAbout {
  today: StrikeNotice[];
  tomorrow: StrikeNotice[];
}

/** STCP's strikes stop the historic trams too, as it runs them. */
const whose = (network: Network) => (network === 'tram' ? 'stcp' : network);

/** The strike a ride may be affected by. Its shift is about a day when it runs tomorrow. */
export const strikeOnRide = (ride: RideLeg, { today, tomorrow }: StrikesAbout): StrikeNotice | undefined =>
  (ride.shift > 43_200 ? tomorrow : today).find((n) => n.network === whose(ride.pattern.network));

/** The strikes a Journey may be affected by, one for each operator. Where one ride may not run at all, that is what counts. */
export function strikesOnJourney(j: Journey, about: StrikesAbout): StrikeNotice[] {
  const found = new Map<string, StrikeNotice>();
  for (const l of j.legs) {
    const n = l.kind === 'ride' && strikeOnRide(l, about);
    if (n && (!found.has(n.network) || !n.timetable)) found.set(n.network, n);
  }
  return [...found.values()];
}

/** Whether a Journey counts on something that a strike may stop. What has a strike timetable is taken to keep to it. */
const mayFail = (j: Journey, about: StrikesAbout) => strikesOnJourney(j, about).some((n) => !n.timetable);

/** Longest walk, in seconds, that is worth calling a way round a strike. */
const FAR_ON_FOOT = 3600;

/**
 * Journeys, with a way round the strikes put second when all of them count on what may not run. `stuck` when there is none.
 * `plan` gets the networks to do without.
 */
export function planAround(plan: (without: Network[]) => Journey[], about: StrikesAbout): { journeys: Journey[]; stuck: boolean } {
  const journeys = plan([]);
  if (!journeys.length || !journeys.every((j) => mayFail(j, about))) return { journeys, stuck: false };
  const met = journeys.flatMap((j) => strikesOnJourney(j, about));
  const struck = [...about.today, ...met].filter((n) => !n.timetable).map((n) => n.network);
  const without: Network[] = [...new Set<Network>([...struck, ...(struck.includes('stcp') ? ['tram' as const] : [])])];
  const round = plan(without).find((j) => !mayFail(j, about) && (j.legs.some((l) => l.kind === 'ride') || j.end - j.start <= FAR_ON_FOOT));
  return { journeys: round ? [journeys[0], round, ...journeys.slice(1)] : journeys, stuck: !round };
}

/** The Journeys that no strike touches, when another one shown may not run. */
export const strikeFree = (journeys: Journey[], about: StrikesAbout): Set<Journey> =>
  new Set(journeys.some((j) => mayFail(j, about)) ? journeys.filter((j) => !strikesOnJourney(j, about).length) : []);

/**
 * The strikes to tell of in full: above the Journeys those that one of them meets, and below them the others of the day,
 * which may be why an operator is missing. With no Journeys at all, that is the first thing to know.
 */
export function strikesToTell(journeys: Journey[], about: StrikesAbout): { above: StrikeNotice[]; below: StrikeNotice[] } {
  const met = new Set(journeys.flatMap((j) => strikesOnJourney(j, about)));
  const known = [...about.today, ...about.tomorrow.filter((n) => met.has(n) && !about.today.some((o) => o.network === n.network && met.has(o)))];
  const first = (n: StrikeNotice) => !journeys.length || met.has(n);
  return { above: known.filter(first), below: known.filter((n) => !first(n)) };
}
