import { Path, turn } from './geo.ts';
import { motionAt, timeAt } from './motion.ts';
import type { BusReport, Pattern, Trip } from './types.ts';

/** Farther than this from its route, a bus is not following it. */
const OFF_ROUTE = 120;
/** Seconds over which a bus's own pace is taken, and the least that says anything. */
const [PACE_OVER, PACE_LEAST] = [60, 15];
/** How much the speed at its last report counts for, against its pace until then. */
const SPEED_SHARE = 0.5;
/** Seconds over which an error is closed. */
const CLOSING = 6;
/** Seconds a report may be stretched into the future before the bus is held in place. */
const REACH = 150;
/** Errors beyond either limit are jumped, not absorbed. */
const JUMP_SECONDS = 240;
const JUMP_METRES = 900;

/**
 * How far along its route a report puts a bus, or null when it is off the route.
 * Where the route passes twice, `near` is where the bus was last, or with `guess` only where it is due.
 */
export function locate(path: Path, report: BusReport, near?: number, guess = false): number | null {
  let best: number | null = null;
  let least = Infinity;
  for (const p of path.passes(report.at, 0, Infinity, OFF_ROUTE)) {
    const wrongWay = report.heading !== undefined && report.speed > 1.5 && turn(p.bearing, report.heading) > 100 ? 150 : 0;
    const jump = near === undefined ? 0 : Math.min(guess ? 60 : 200, Math.abs(p.m - near) / (guess ? 50 : 20));
    const cost = p.off + wrongWay + jump;
    if (cost < least) [best, least] = [p.m, cost];
  }
  return best;
}

/**
 * A Live bus. It moves the way its timetabled trip moves, on a clock of its own that is steered towards where the bus
 * must be by now: faster to catch up, slower or stopped to fall back, never in reverse. Reports are some 20 seconds old
 * when used, so that is a guess, from the pace of the bus itself, as traffic does not keep to the timetable.
 */
export class LiveBus {
  private clock = NaN;
  private seen = NaN;
  private anchor = { time: NaN, trip: NaN };
  /** Where its latest reports put it, oldest first. */
  private track: { time: number; m: number }[] = [];
  /** Metres per second it is taken to go on at, or null while it keeps to the timetable at either end. */
  private pace: number | null = null;
  /** The target worked out for a second, and how fast it moves on. */
  private aim = { time: NaN, trip: NaN, rate: 1 };
  private waitsUntil = -Infinity;
  /** Once at its last stop: how late it got there, or undefined when that was not seen. */
  private ended: { late: number | undefined } | null = null;

  constructor(
    readonly trip: Trip,
    readonly pattern: Pattern,
    readonly path: Path,
  ) {}

  /** `time` and `now` are seconds after midnight. Returns false when the bus is not on this route. */
  report(r: BusReport, time: number, now: number): boolean {
    if (time <= this.anchor.time) return true;
    const first = Number.isNaN(this.clock);
    const m = first ? locate(this.path, r, motionAt(this.trip, this.pattern, time).m, true) : locate(this.path, r, this.motion().m);
    if (m === null) return false;
    const atStart = m <= this.pattern.at[0] + 60;
    const atEnd = !atStart && r.speed < 1 && m >= this.pattern.at[this.pattern.at.length - 1] - 60;
    const due = this.trip.arr[this.trip.arr.length - 1];
    if (!atEnd) this.ended = null;
    else this.ended ??= { late: first ? undefined : time - due };
    const trip = atStart && r.speed < 1 ? this.trip.dep[0] : atEnd ? due : timeAt(this.trip, this.pattern, m, r.speed > 1);
    this.anchor = { time, trip };
    this.track.push({ time, m });
    while (time - this.track[0].time > PACE_OVER) this.track.shift();
    const [{ time: since, m: from }] = this.track;
    const own = time - since < PACE_LEAST ? (motionAt(this.trip, this.pattern, trip + PACE_OVER).m - m) / PACE_OVER : (m - from) / (time - since);
    this.pace = atEnd || (atStart && r.speed < 1) ? null : Math.max(0, own) * (1 - SPEED_SHARE) + r.speed * SPEED_SHARE;
    this.aim.time = NaN;
    this.waitsUntil = atStart && r.speed < 1 ? this.trip.dep[0] : -Infinity;
    if (first) {
      this.clock = this.target(now);
      this.seen = now;
    }
    return true;
  }

  private target(now: number): number {
    if (this.pace !== null) {
      if (!(now >= this.aim.time && now < this.aim.time + 1)) {
        const [trip, next] = [now, now + 1].map((t) => this.reach(t));
        this.aim = { time: now, trip, rate: next - trip };
      }
      return this.aim.trip + this.aim.rate * (now - this.aim.time);
    }
    // Waiting at the first stop: leave when the timetable says, not when the report came in.
    const since = Math.max(this.anchor.time, this.waitsUntil);
    return this.anchor.trip + Math.min(REACH, Math.max(0, now - since));
  }

  /** The place in the timetable where its own pace takes it by `now`. */
  private reach(now: number): number {
    const { at } = this.pattern;
    const { time, trip } = this.anchor;
    const m = this.track[this.track.length - 1].m + this.pace! * Math.min(REACH, Math.max(0, now - time));
    return Math.max(trip, timeAt(this.trip, this.pattern, Math.min(m, at[at.length - 1])));
  }

  /** Moves the bus on to `now`. */
  advance(now: number): void {
    const dt = now - this.seen;
    if (!(dt > 0)) return;
    this.seen = now;
    const target = this.target(now);
    const error = target - this.clock;
    const gap = Math.abs(motionAt(this.trip, this.pattern, target).m - this.motion().m);
    if (Math.abs(error) > JUMP_SECONDS || gap > JUMP_METRES || dt > 30) {
      this.clock = target;
      return;
    }
    // Follow the target's own pace, and close the remaining error gradually.
    const pace = this.pace === null ? (target - this.target(now - dt)) / dt : this.aim.rate;
    const rate = Math.min(3, Math.max(0, pace + (error - pace * dt) / CLOSING));
    this.clock += rate * dt;
  }

  motion() {
    return motionAt(this.trip, this.pattern, this.clock);
  }

  /** Its own place in the timetable, seconds after midnight. */
  get time(): number {
    return this.clock;
  }

  /**
   * Seconds this bus is running behind its trip's timetable; negative is early, undefined is unknown.
   * Waiting to start is not early, and standing at the last stop is not late.
   */
  lateness(now: number): number | undefined {
    if (this.ended) return this.ended.late;
    return this.waitsUntil > now ? 0 : now - this.clock;
  }
}
