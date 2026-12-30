import { tripName, type RideLeg } from '../planner/journey.ts';
import { tripKey } from './fleet.ts';

/** A bus STCP expects at a stop. `time` is in milliseconds. */
export interface Prediction {
  line: string;
  trip: string;
  time: number;
}

/** Seconds a bus may be before and after a Trip's own time and still be taken for it. */
const EARLY = 180;
const LATE = 12 * 60;
/** The same when it has the name of the Trip. */
const NAMED = 30 * 60;

/**
 * Seconds late of the Trips to be ridden, by `tripName`, going by when STCP expects its buses at the stops to get on at.
 * STCP often runs another timetable than the one it publishes, so buses are told apart by line and time before name.
 * `midnight` is when the day of the Trips starts.
 */
export function awaited(rides: RideLeg[], expected: Map<string, Prediction[]>, midnight: number): Record<string, number> {
  const pairs: { name: string; bus: Prediction; late: number; cost: number }[] = [];
  for (const r of rides) {
    if (r.pattern.network !== 'stcp') continue;
    for (const bus of expected.get(r.stops[r.on].id) ?? []) {
      if (bus.line !== r.pattern.name) continue;
      const late = Math.round((bus.time - midnight) / 1000 - r.trip.dep[r.on]);
      const named = tripKey(bus.trip) === tripKey(r.trip.id);
      if (named ? Math.abs(late) <= NAMED : late >= -EARLY && late <= LATE) pairs.push({ name: tripName(r.trip), bus, late, cost: named ? 0 : Math.abs(late) + 1 });
    }
  }
  const out: Record<string, number> = {};
  const taken = new Set<Prediction>();
  for (const { name, bus, late } of pairs.sort((a, b) => a.cost - b.cost)) {
    if (name in out || taken.has(bus)) continue;
    out[name] = late;
    taken.add(bus);
  }
  return out;
}
