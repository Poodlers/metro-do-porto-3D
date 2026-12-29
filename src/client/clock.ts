import { addDays } from '../shared/dates.ts';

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

/** The time the map shows: the present, or one picked by the user and running on from there. */
export class Clock {
  private picked: { from: Moment; at: number } | null = null;

  get present(): boolean {
    return !this.picked;
  }

  pick(from: Moment): void {
    this.picked = { from, at: Date.now() };
  }

  backToPresent(): void {
    this.picked = null;
  }

  now(): Moment {
    if (!this.picked) return inPorto(Date.now());
    let { date, sec } = this.picked.from;
    sec += (Date.now() - this.picked.at) / 1000;
    for (; sec >= 86400; sec -= 86400) date = addDays(date, 1);
    return { date, sec };
  }
}

export const clockText = (sec: number) => {
  const s = ((Math.floor(sec) % 86400) + 86400) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
};
