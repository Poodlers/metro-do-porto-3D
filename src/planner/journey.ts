import type { LonLat, Network, Pattern, Stop, Trip } from '../shared/types.ts';

/** Times are in seconds after midnight of the day the Journey was asked for; metres are walked ones. */
interface Span {
  start: number;
  end: number;
}

/** An end of a walk: a stop, or the Origin or Destination. */
export interface Spot {
  name: string;
  at: LonLat;
  stop?: { id: string; network: Network };
}

export interface WalkLeg extends Span {
  kind: 'walk';
  from: Spot;
  to: Spot;
  metres: number;
  pts: LonLat[];
}

export interface WaitLeg extends Span {
  kind: 'wait';
  at: Spot;
}

export interface RideLeg extends Span {
  kind: 'ride';
  /** The whole Trip, with times as the timetable has them on its own day. */
  trip: Trip;
  pattern: Pattern;
  shape: { pts: LonLat[]; tunnels: [number, number][] };
  /** Every stop of the Trip. */
  stops: Pick<Stop, 'id' | 'name' | 'at'>[];
  /** Which stop to get on at, and which to get off at. */
  on: number;
  off: number;
  /** Add to the Trip's times for when it will really be there: its delay, and a day if it runs tomorrow. */
  shift: number;
  /** Seconds late, when it is Live. */
  late?: number;
}

export type Leg = WalkLeg | WaitLeg | RideLeg;

export interface Journey extends Span {
  /** The same for the same rides. */
  id: string;
  legs: Leg[];
  metres: number;
  transfers: number;
}

/** How a Trip is told apart from others when saying how late it is. */
export const tripName = (t: Pick<Trip, 'id' | 'dep'>) => `${t.id}@${t.dep[0]}`;

/** A Journey as it stands with the delays known now. It is `broken` when a connection can no longer be made. */
export function refreshed(j: Journey, late: Record<string, number>): { journey: Journey; broken: boolean } {
  const legs: Leg[] = [];
  let broken = false;
  let time = j.start;
  j.legs.forEach((leg, i) => {
    if (leg.kind === 'wait') return;
    if (leg.kind === 'walk') {
      legs.push({ ...leg, start: time, end: time + leg.end - leg.start });
      time += leg.end - leg.start;
      return;
    }
    // A Trip that is no longer heard from keeps the delay it had.
    const now = late[tripName(leg.trip)] ?? leg.late;
    const day = leg.shift - (leg.late ?? 0);
    const shift = day + (day ? 0 : (now ?? 0));
    const start = Math.round(leg.trip.dep[leg.on] + shift);
    const end = Math.round(leg.trip.arr[leg.off] + shift);
    if (start < time) broken = true;
    const before = j.legs[i - 1];
    if (start > time && before) legs.push({ kind: 'wait', start: time, end: start, at: before.kind === 'wait' ? before.at : before.kind === 'walk' ? before.to : { name: before.stops[before.off].name, at: before.stops[before.off].at } });
    legs.push({ ...leg, start, end, shift, ...(now !== undefined && !day && { late: now }) });
    time = Math.max(time, end);
  });
  return { journey: { ...j, legs, end: time }, broken };
}
