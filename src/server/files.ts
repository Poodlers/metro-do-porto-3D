import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary',
};

/** Serves the built site from memory. Only files found at the start can be asked for. */
export function siteFiles(dir: string): (path: string, req: IncomingMessage, res: ServerResponse) => boolean {
  const files = new Map(
    readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => {
      const body = readFileSync(join(f.parentPath, f.name));
      const path = join(f.parentPath, f.name).slice(dir.length).replaceAll('\\', '/').replace(/^\/*/, '/');
      return [path, { body, zipped: gzipSync(body), type: TYPES[extname(f.name)] ?? 'application/octet-stream', etag: `"${createHash('sha1').update(body).digest('base64url')}"` }] as const;
    }),
  );
  const index = files.get('/index.html');
  if (!index) throw new Error(`no site in ${dir}: run "npm run build" first`);
  files.set('/', index);
  return (path, req, res) => {
    const file = files.get(path);
    if (!file) return false;
    // Names in /assets/ change with their content.
    res.setHeader('cache-control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    res.setHeader('etag', file.etag);
    res.setHeader('vary', 'accept-encoding');
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304).end();
      return true;
    }
    const zip = /\bgzip\b/.test(String(req.headers['accept-encoding'])) && file.zipped.length < file.body.length;
    const body = zip ? file.zipped : file.body;
    res.writeHead(200, { 'content-type': file.type, 'content-length': body.length, ...(zip && { 'content-encoding': 'gzip' }) });
    res.end(req.method === 'HEAD' ? undefined : body);
    return true;
  };
}
