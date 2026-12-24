// Serves the page on this computer. Nothing else happens here: listening runs inside the page, and the AI is the visitor's own account.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOSTS } from './scripts/site.js';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { headers } from './scripts/headers.js';

// `npm run site` makes the version for the web; node server.js site shows that one.
const web = process.argv[2] === 'site', HEADERS = headers(web ? HOSTS : []), root = join(fileURLToPath(new URL('.', import.meta.url)), web ? 'site' : 'public'), port = Number(process.env.PORT || 4780);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm', '.bin': 'application/octet-stream' };
const files = new Map();
/** Text goes out compressed, and a file the browser already has isn't sent again. */
async function send(req, res, file) {
  const at = (await stat(file)).mtimeMs, ext = extname(file), text = !['.woff2', '.wasm', '.png', '.bin'].includes(ext); let f = files.get(file);
  if (f?.at !== at) { const raw = await readFile(file); f = { at, raw, tag: `"${createHash('sha256').update(raw).digest('base64url').slice(0, 20)}"`, br: text && brotliCompressSync(raw), gzip: text && gzipSync(raw) }; if (raw.length < 1e6) files.set(file, f); }
  const head = { ...HEADERS, 'Content-Type': TYPES[ext], ETag: f.tag, Vary: 'Accept-Encoding', 'Cache-Control': text ? 'no-cache' : 'max-age=604800' };
  if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, head); return res.end(); }
  const how = text && ['br', 'gzip'].find((k) => (req.headers['accept-encoding'] || '').includes(k)), out = how ? f[how] : f.raw;
  res.writeHead(200, { ...head, 'Content-Length': out.length, ...(how ? { 'Content-Encoding': how } : {}) }); res.end(out);
}
const no = (res, status) => { res.writeHead(status, { ...HEADERS, 'Content-Type': 'text/plain' }); res.end(status === 404 ? 'Not found' : 'Not allowed'); };
const server = createServer(async (req, res) => {
  try {
    if (!['GET', 'HEAD'].includes(req.method)) return no(res, 405);
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = normalize(join(root, path === '/' ? 'index.html' : path));
    if (!file.startsWith(root + sep) || !TYPES[extname(file)]) return no(res, 404);
    await send(req, res, file);
  } catch { if (!res.headersSent) no(res, 404); }
});
server.on('error', (e) => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Margin may already be running: open http://localhost:${port}, or start it with another PORT.` : e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => console.log(`Margin is running at http://localhost:${port}`));
