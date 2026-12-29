import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import { Days } from '../src/server/days.ts';
import { siteFiles } from '../src/server/files.ts';
import { shareAnswers } from '../src/server/shared-answer.ts';
import { dayInReach } from '../src/shared/dates.ts';

const TODAY = '2026-12-29';

it('shows only real dates near today', () => {
  expect(['2026-12-22', TODAY, '2027-01-28'].every((d) => dayInReach(d, TODAY))).toBe(true);
  expect(['2026-12-21', '2027-01-29', '2026-12-32', '2026-02-30', '', 'x'].some((d) => dayInReach(d, TODAY))).toBe(false);
});

describe('days', () => {
  const setup = () => {
    const built: string[] = [];
    let changed = false;
    let busy = 0;
    let most = 0;
    const days = new Days(
      async (date) => {
        most = Math.max(most, ++busy);
        await new Promise((r) => setTimeout(r, 2));
        busy--;
        built.push(date);
        return [{ date, body: Buffer.from(`${date} ${built.length}`), stops: ['TRD1'] }];
      },
      async () => [changed],
    );
    return { days, built, change: (c: boolean) => (changed = c), most: () => most };
  };

  it('are built once each, one at a time', async () => {
    const { days, built, most } = setup();
    await Promise.all([days.get('a'), days.get('a'), days.get('b')]);
    await days.get('a');
    expect([built, most()]).toEqual([['a', 'b'], 1]);
  });

  it('keeps today and tomorrow ready, and rebuilds them for a new timetable', async () => {
    const { days, built, change } = setup();
    await days.keep(TODAY);
    await days.get('2027-01-05');
    await days.keep(TODAY);
    expect(built).toEqual([TODAY, '2026-12-30', '2027-01-05']);
    const before = days.ready(TODAY)!;
    change(true);
    const keeping = days.keep(TODAY);
    expect(days.ready(TODAY)).toBe(before);
    await keeping;
    expect(days.ready(TODAY)!.etag).not.toBe(before.etag);
    expect(days.ready('2027-01-05')).toBeUndefined();
  });

  it('can be asked for again after a failure', async () => {
    let fail = true;
    const days = new Days(async (date) => {
      if (fail) throw new Error('no');
      return [{ date, body: Buffer.from(''), stops: [] }];
    });
    await expect(days.get('a')).rejects.toThrow();
    fail = false;
    expect((await days.get('a')).date).toBe('a');
  });
});

it('asks upstream once for everyone, until the answer is old', async () => {
  let now = 0;
  let asked = 0;
  const ask = shareAnswers(async (k) => `${k}${++asked}`, 10, () => now);
  expect(await Promise.all([ask('a'), ask('a'), ask('b')])).toEqual(['a1', 'a1', 'b2']);
  now = 10;
  expect(await ask('a')).toBe('a3');
});

it('serves the site and nothing around it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  try {
    mkdirSync(join(dir, 'dist/assets'), { recursive: true });
    writeFileSync(join(dir, 'secret.txt'), 'no');
    writeFileSync(join(dir, 'dist/index.html'), 'home '.repeat(100));
    writeFileSync(join(dir, 'dist/assets/a.js'), '1');
    const serve = siteFiles(join(dir, 'dist'));
    const get = (path: string, headers = {}) => {
      const out: { status?: number; headers: Record<string, unknown>; body?: Buffer } = { headers: {} };
      const res = {
        setHeader: (k: string, v: unknown) => (out.headers[k] = v),
        writeHead: (s: number, h = {}) => { out.status = s; Object.assign(out.headers, h); return res; },
        end: (b?: Buffer) => { out.body = b; },
      };
      return serve(path, { method: 'GET', headers } as IncomingMessage, res as unknown as ServerResponse) ? out : null;
    };
    const home = get('/')!;
    expect([home.status, String(home.body).slice(0, 4), home.headers['cache-control']]).toEqual([200, 'home', 'no-cache']);
    expect(get('/', { 'accept-encoding': 'gzip, br' })!.headers['content-encoding']).toBe('gzip');
    expect(get('/', { 'if-none-match': home.headers.etag })!.status).toBe(304);
    expect(get('/assets/a.js')!.headers['cache-control']).toContain('immutable');
    expect(['/../secret.txt', '/secret.txt', '/assets', '/%2e%2e/secret.txt'].map((p) => get(p))).toEqual([null, null, null, null]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
