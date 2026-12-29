import { execFile } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { promisify } from 'node:util';
import { defineConfig, type Connect, type Plugin } from 'vite';

const run = promisify(execFile);
const DAYS = 'data/cache/days';

/** Does here what Vercel does online: answers /api/ with the functions in api/. */
const functions: Connect.NextHandleFunction = async (req, res, next) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const name = /^\/api\/(\w+)$/.exec(url.pathname)?.[1];
  if (!name || !existsSync(`api/${name}.js`)) return next();
  const { GET } = (await import(new URL(`./api/${name}.js`, import.meta.url).href)) as { GET(request: Request): Promise<Response> };
  const answer = await GET(new Request(url));
  res.writeHead(answer.status, Object.fromEntries(answer.headers)).end(Buffer.from(await answer.arrayBuffer()));
};

const building = new Map<string, Promise<unknown>>();
/** Builds days when they are asked for, rather than all of them at the start. */
const days: Connect.NextHandleFunction = async (req, res, next) => {
  const date = /^\/days\/(\d{4}-\d\d-\d\d)\.json\.gz$/.exec(req.url ?? '')?.[1];
  if (!date) return next();
  const file = `${DAYS}/${date}.json.gz`;
  try {
    if (!existsSync(file)) {
      if (!building.has(date)) building.set(date, run(process.execPath, ['--import', 'tsx', 'scripts/build-days.ts', DAYS, date]).finally(() => building.delete(date)));
      await building.get(date);
    }
    send(res, file);
  } catch (e) {
    console.error(e);
    res.writeHead(500).end();
  }
};
const send = (res: ServerResponse, file: string) => res.writeHead(200, { 'content-type': 'application/gzip' }).end(readFileSync(file));

const local: Plugin = {
  name: 'local',
  configureServer(server) {
    rmSync(DAYS, { recursive: true, force: true });
    server.middlewares.use(functions).use(days);
  },
  configurePreviewServer(server) {
    const { headers } = JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0] as { headers: { key: string; value: string }[] };
    server.middlewares.use((_, res, next) => {
      for (const { key, value } of headers) res.setHeader(key, value);
      next();
    });
    server.middlewares.use(functions);
  },
};

export default defineConfig({
  // The tests read this file too, and must leave the days of a running site alone.
  plugins: process.env.VITEST ? [] : [local],
  server: { port: 5180, strictPort: true },
  // MapLibre must not be pre-bundled, or it loses track of its worker file.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2500 },
});
