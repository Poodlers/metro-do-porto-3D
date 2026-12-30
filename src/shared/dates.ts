/** Adds days to a YYYY-MM-DD date. */
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** How far from today a day may be to be shown. Each day is a file of up to 4 MB, made with the site. */
export const DAYS_BACK = 1;
export const DAYS_AHEAD = 30;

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

/** Holidays in Porto: the national ones and the city's own, São João. */
export const isHoliday = (date: string): boolean => date.endsWith('-06-24') || isNationalHoliday(date);

/** National holidays with a fixed date, plus those that follow Easter. */
export function isNationalHoliday(date: string): boolean {
  const [y, m, d] = date.split('-').map(Number);
  const fixed = ['1-1', '4-25', '5-1', '6-10', '8-15', '10-5', '11-1', '12-1', '12-8', '12-25'];
  if (fixed.includes(`${m}-${d}`)) return true;
  const a = y % 19;
  const c = Math.floor(y / 100);
  const h = (c - Math.floor(c / 4) - Math.floor((8 * c + 13) / 25) + 19 * a + 15) % 30;
  const i = h - Math.floor(h / 28) * (1 - Math.floor(29 / (h + 1)) * Math.floor((21 - a) / 11));
  const j = (y + Math.floor(y / 4) + i + 2 - c + Math.floor(c / 4)) % 7;
  const l = i - j;
  const month = 3 + Math.floor((l + 40) / 44);
  const easter = `${y}-${String(month).padStart(2, '0')}-${String(l + 28 - 31 * Math.floor(month / 4)).padStart(2, '0')}`;
  return [-2, 0, 60].some((n) => addDays(easter, n) === date);
}
