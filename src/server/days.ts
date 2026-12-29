import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, dayInReach } from '../shared/dates.ts';

export interface BuiltDay {
  date: string;
  /** The Day as gzipped JSON. */
  body: Buffer;
  /** Codes of the STCP stops served. */
  stops: string[];
}

/** Runs job.ts and returns all it sends. */
export function runJob<T>(...args: string[]): Promise<T[]> {
  return new Promise((done, fail) => {
    const child = fork(fileURLToPath(new URL(`./job${extname(import.meta.url)}`, import.meta.url)), args, {
      serialization: 'advanced',
      timeout: 5 * 60_000,
      // Tidies its memory early enough to fit, with the server, in 512 MB.
      execArgv: [...process.execArgv, '--max-old-space-size=230', '--max-semi-space-size=8'],
    });
    const sent: T[] = [];
    child.on('message', (m) => sent.push(m as T));
    child.on('error', fail);
    child.on('exit', (code) => (code === 0 ? done(sent) : fail(new Error(`${args.join(' ')} failed`))));
  });
}

export type Held = BuiltDay & { etag: string };

/** The days people can look at, built when first asked for. One job runs at a time, whatever is asked. */
export class Days {
  private held = new Map<string, Held>();
  private pending = new Map<string, Promise<Held>>();
  private last: Promise<unknown> = Promise.resolve();

  constructor(
    private build: (date: string) => Promise<BuiltDay[]> = (date) => runJob('days', date),
    private refresh: () => Promise<boolean[]> = () => runJob('refresh'),
  ) {}

  private queue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.last.then(job);
    this.last = run.catch(() => {});
    return run;
  }

  /** A day already built. */
  ready(date: string): Held | undefined {
    return this.held.get(date);
  }

  get(date: string): Promise<Held> {
    const held = this.held.get(date);
    return held ? Promise.resolve(held) : this.make(date);
  }

  private make(date: string): Promise<Held> {
    let making = this.pending.get(date);
    if (!making) {
      making = this.queue(async () => {
        const [built] = await this.build(date);
        if (!built) throw new Error(`${date} was not built`);
        const day = { ...built, body: Buffer.from(built.body), etag: `"${createHash('sha1').update(built.body).digest('base64url')}"` };
        this.held.set(date, day);
        return day;
      }).finally(() => this.pending.delete(date));
      this.pending.set(date, making);
    }
    return making;
  }

  /** Checks the timetables, and has today and tomorrow ready. Today's old version is served until the new one is. */
  async keep(today: string): Promise<void> {
    const changed = (await this.queue(this.refresh).catch(() => [false]))[0];
    const soon = [today, addDays(today, 1)];
    for (const date of this.held.keys()) if (!dayInReach(date, today) || (changed && !soon.includes(date))) this.held.delete(date);
    for (const date of soon) if (changed || !this.held.has(date)) await this.make(date);
  }
}
