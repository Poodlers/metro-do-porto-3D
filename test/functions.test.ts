import { afterEach, expect, it, vi } from 'vitest';
import { GET as arrivals } from '../api/arrivals.js';
import { GET as trains } from '../api/trains.js';

const upstream = (answer: () => Response) => {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return answer();
  });
  return asked;
};
const get = (path: string) => new Request(`https://x.test${path}`);
afterEach(() => vi.unstubAllGlobals());

it('passes on STCP arrivals, shared for a few seconds', async () => {
  const asked = upstream(() => Response.json({ arrivals: [] }));
  const res = await arrivals(get('/api/arrivals?stop=TRD1'));
  expect([res.status, await res.json(), asked]).toEqual([200, { arrivals: [] }, ['https://stcp.pt/api/stops/TRD1/realtime']]);
  expect(res.headers.get('cache-control')).toContain('s-maxage=10');
});

it('asks STCP about nothing but stops', async () => {
  const asked = upstream(() => Response.json({}));
  for (const stop of ['', '..%2Fadmin', 'A', 'TRD1%3Fx', 'ABCDEFGHI']) expect((await arrivals(get(`/api/arrivals?stop=${stop}`))).status).toBe(400);
  expect(asked).toEqual([]);
});

it('passes on CP delays from either feed, and says when one is down', async () => {
  const asked = upstream(() => new Response(new Uint8Array([1, 2])));
  expect([...new Uint8Array(await (await trains(get('/api/trains'))).arrayBuffer())]).toEqual([1, 2]);
  await trains(get('/api/trains?backup=1'));
  expect(asked.map((u) => new URL(u).host)).toEqual(['rt.gtfs.baguette.pirnet.si', 'cp-gtfsrt.jdcp.workers.dev']);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  upstream(() => new Response('', { status: 500 }));
  expect((await trains(get('/api/trains'))).status).toBe(502);
});
