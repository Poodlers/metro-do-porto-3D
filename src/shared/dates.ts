/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** How far from today a day may be to be shown. Timetables say little beyond that. */
export const DAYS_BACK = 7;
export const DAYS_AHEAD = 30;

/** Whether `date` is a real date that can be shown when it is `today`. */
export function dayInReach(date: string, today: string): boolean {
  for (let n = -DAYS_BACK; n <= DAYS_AHEAD; n++) if (addDays(today, n) === date) return true;
  return false;
}

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Lisbon', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export interface Moment {
  /** YYYY-MM-DD in Porto. */
  date: string;
  /** Seconds after midnight in Porto. */
  sec: number;
}

export function inPorto(epoch: number): Moment {
  const p = Object.fromEntries(parts.formatToParts(epoch).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, sec: +p.hour * 3600 + +p.minute * 60 + +p.second + (epoch % 1000) / 1000 };
}
