import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { dayInReach, inPorto } from '../shared/dates.ts';
import { Days } from './days.ts';
import { siteFiles } from './files.ts';
import { LiveFeeds, readArrivals } from './live.ts';
import { shareAnswers } from './shared-answer.ts';
import { BusStream } from './stream.ts';
import { fetchWithin } from './timetables.ts';

/** With --public: the built site, for everyone. Without: the source files, for this computer only. */
const open = process.argv.includes('--public');
const PORT = Number(process.env.PORT ?? 5180);
const root = fileURLToPath(new URL('../..', import.meta.url));
const today = () => inPorto(Date.now()).date;

const days = new Days();
const quick = fetchWithin(10_000);
const feeds = new LiveFeeds(quick, new BusStream());
const live = shareAnswers(async () => gzipSync(JSON.stringify(await feeds.read())), 2000);
/** Next buses at an STCP stop, from STCP itself. */
const arrivals = shareAnswers(async (stop) => {
  const res = await quick(`https://stcp.pt/api/stops/${stop}/realtime`);
  return gzipSync(JSON.stringify(readArrivals((await res.json()) as Parameters<typeof readArrivals>[0], Date.now())));
}, 10_000);

const json = (res: ServerResponse, body: Buffer | object, status = 200, headers = {}) => {
  const zipped = Buffer.isBuffer(body);
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(zipped && { 'content-encoding': 'gzip' }), ...headers });
  res.end(zipped ? body : JSON.stringify(body));
};

async function api(url: URL, req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (url.pathname === '/api/day') {
    const date = url.searchParams.get('date') ?? '';
    if (!dayInReach(date, today())) return json(res, { error: 'no timetable for this date' }, 400);
    const { body, etag } = await days.get(date);
    if (req.headers['if-none-match'] === etag) return void res.writeHead(304, { etag, 'cache-control': 'no-cache' }).end();
    return json(res, body, 200, { etag, 'cache-control': 'no-cache' });
  }
  if (url.pathname === '/api/live') return json(res, await live(''));
  if (url.pathname === '/api/arrivals') {
    const stop = url.searchParams.get('stop') ?? '';
    if (!days.ready(today())?.stops.includes(stop)) return json(res, { error: 'unknown stop' }, 404);
    return json(res, await arrivals(stop));
  }
  // For the host: a new version takes over once it can show today.
  if (url.pathname === '/api/health') return json(res, {}, days.ready(today()) ? 200 : 503);
  return json(res, { error: 'not found' }, 404);
}

const POLICY = [
  "default-src 'self'", "connect-src 'self' blob: data: https://tiles.openfreemap.org", "img-src 'self' blob: data: https://tiles.openfreemap.org",
  "style-src 'self' 'unsafe-inline'", "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'self'",
].join('; ');

const http = createServer();
let page: (path: string, req: IncomingMessage, res: ServerResponse) => void;
if (open) {
  const files = siteFiles(`${root}dist/site`);
  page = (path, req, res) => {
    res.setHeader('content-security-policy', POLICY);
    if (!files(path, req, res)) res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
  };
} else {
  const vite = await (await import('vite')).createServer({ root, appType: 'spa', server: { middlewareMode: true, hmr: { server: http } } });
  page = (_, req, res) => vite.middlewares(req, res);
}

http.on('request', async (req, res) => {
  try {
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    if (open && req.method !== 'GET' && req.method !== 'HEAD') return void res.writeHead(405, { allow: 'GET, HEAD' }).end();
    if (!URL.canParse(req.url ?? '/', 'http://localhost')) return void res.writeHead(400).end();
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname.startsWith('/api/')) await api(url, req, res);
    else page(url.pathname, req, res);
  } catch (e) {
    console.log(`${req.url?.split('?')[0]}: ${(e as Error).message}`);
    if (res.headersSent) res.end();
    else json(res, { error: 'not available right now' }, 502);
  }
});

const keep = () => days.keep(today()).catch((e: Error) => console.log(e.message));
http.listen(PORT, open ? undefined : 'localhost', () => console.log(`Transportes do Porto 3D: http://localhost:${PORT}\nChecking timetables…`));
void keep().then(() => console.log('Ready'));
setInterval(keep, 3_600_000);
// Hosts stop a program this way before starting its next version.
process.on('SIGTERM', () => process.exit(0));
