// Makes site/: everything a static host such as Netlify needs. Run it after `npm run page-engine`.
// The speech model (70 MB) comes from Hugging Face, where it is published, so that a visit costs the host only a few megabytes.
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { headers } from './headers.js';
import { FILES, MODEL, VOICES } from './model.js';

export const HOSTS = ['https://huggingface.co', 'https://*.hf.co'];
async function make() {
  const root = fileURLToPath(new URL('..', import.meta.url)), from = join(root, 'public'), to = join(root, 'site'), engine = join(to, 'engine');
  await stat(join(from, 'engine', 'runtime.wasm')).catch(() => { throw new Error('Run `npm run page-engine` first.'); });
  await rm(to, { recursive: true, force: true }); await cp(from, to, { recursive: true, filter: (f) => !/\.wasm$/.test(f) }); await mkdir(engine, { recursive: true });
  const packed = gzipSync(await readFile(join(from, 'engine', 'runtime.wasm')), { level: 9 }); await writeFile(join(engine, 'runtime.bin'), packed);
  const parts = [{ name: 'runtime', file: 'runtime.bin', packed: true, skip: 0, size: packed.length }], old = JSON.parse(await readFile(join(from, 'engine', 'parts.json')));
  for (const [file, sha] of Object.entries(FILES)) { const name = file.split('.')[0]; parts.push({ name, url: MODEL + file, sha, skip: 0, size: old.filter((p) => p.name === name).reduce((n, p) => n + p.size, 0) }); }
  await writeFile(join(engine, 'parts.json'), JSON.stringify(parts));
  const program = gzipSync(await readFile(join(from, 'engine', 'voices.wasm')), { level: 9 }), was = JSON.parse(await readFile(join(from, 'engine', 'voices.json'))); await writeFile(join(engine, 'voices.bin'), program);
  await writeFile(join(engine, 'voices.json'), JSON.stringify([{ name: 'runtime', file: 'voices.bin', packed: true, skip: 0, size: program.length }, ...Object.entries(VOICES).map(([name, v]) => ({ name, ...v, skip: 0, size: was.filter((p) => p.name === name).reduce((n, p) => n + p.size, 0) }))]));
  // Hints for claude.ai mean nothing on a page of its own.
  const page = await readFile(join(to, 'index.html'), 'utf8'); await writeFile(join(to, 'index.html'), page.replace(/<meta name="claude:search"[^>]*>\n/, '').replace(/ *<claude-share><\/claude-share>\n/, ''));
  const rule = (path, h) => `${path}\n${Object.entries(h).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n`;
  await writeFile(join(to, '_headers'), rule('/*', headers(HOSTS)) + rule('/engine/*.bin', { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'public, max-age=2592000' }) + rule('/fonts/*', { 'Cache-Control': 'public, max-age=2592000' }));
  console.log(`site/ is ready. Try it with: node server.js site`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await make();
