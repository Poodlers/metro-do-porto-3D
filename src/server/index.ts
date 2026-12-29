import { createServer, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createServer as createVite } from 'vite';
import { LiveFeeds, readArrivals } from './live.ts';
import { BusStream } from './stream.ts';
import { NetworkBuilder } from './network.ts';
import { politeFetch, Timetables } from './timetables.ts';

const PORT = Number(process.env.PORT ?? 5180);
const root = fileURLToPath(new URL('../..', import.meta.url));

const timetables = new Timetables(fileURLToPath(new URL('../../data/cache', import.meta.url)));
const builder = new NetworkBuilder();
const live = new LiveFeeds(politeFetch, new BusStream());
const days = new Map<string, Buffer>();

function day(date: string): Buffer {
  let body = days.get(date);
  if (!body) {
    const built = builder.build(date, { metro: timetables.load('metro'), stcp: timetables.load('stcp'), unir: timetables.load('unir'), cp: timetables.load('cp') });
    body = gzipSync(JSON.stringify({ ...built, construction: builder.construction }), { level: 4 });
    days.set(date, body);
    if (days.size > 4) days.delete(days.keys().next().value!);
  }
  return body;
}

async function refresh() {
  if (await timetables.refresh()) days.clear();
}

/** Next buses at an STCP stop, from STCP itself. */
async function arrivals(stop: string) {
  const res = await politeFetch(`https://stcp.pt/api/stops/${stop}/realtime`);
  return readArrivals((await res.json()) as Parameters<typeof readArrivals>[0], Date.now());
}

const json = (res: ServerResponse, body: Buffer | object, status = 200) => {
  const zipped = Buffer.isBuffer(body);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(zipped && { 'content-encoding': 'gzip' }) });
  res.end(zipped ? body : JSON.stringify(body));
};

console.log('Checking timetables…');
await refresh();
setInterval(() => void refresh(), 3_600_000).unref();

const http = createServer();
const vite = await createVite({ root, appType: 'spa', server: { middlewareMode: true, hmr: { server: http } } });

http.on('request', async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/api/')) return vite.middlewares(req, res);
  try {
    if (url.pathname === '/api/day') {
      const date = url.searchParams.get('date') ?? '';
      if (!/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(date)) return json(res, { error: 'date must be YYYY-MM-DD' }, 400);
      return json(res, day(date));
    }
    if (url.pathname === '/api/live') return json(res, await live.read());
    if (url.pathname === '/api/arrivals') {
      const stop = url.searchParams.get('stop') ?? '';
      if (!/^[A-Za-z0-9]{2,8}$/.test(stop)) return json(res, { error: 'unknown stop' }, 400);
      return json(res, await arrivals(stop));
    }
    return json(res, { error: 'not found' }, 404);
  } catch (e) {
    return json(res, { error: (e as Error).message }, 502);
  }
});

http.listen(PORT, 'localhost', () => console.log(`Transportes do Porto 3D is ready at http://localhost:${PORT}`));
