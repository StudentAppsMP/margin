// Makes site/ ready for GitHub Pages. Run it after `npm run site`. Pages can't send our headers, so the page carries the rules itself.
import { readFile, rm, writeFile } from 'node:fs/promises';
import { headers } from './headers.js';
import { HOSTS } from './site.js';
const at = new URL('../site/', import.meta.url), page = await readFile(new URL('index.html', at), 'utf8');
const rules = headers(HOSTS)['Content-Security-Policy'].replace(/; frame-ancestors [^;]+/, '');   // the one rule that only works as a header
await writeFile(new URL('index.html', at), page.replace(/<meta charset[^>]*>/i, (m) => `${m}\n<meta http-equiv="Content-Security-Policy" content="${rules}">\n<meta name="referrer" content="no-referrer">`));
await writeFile(new URL('.nojekyll', at), ''); await rm(new URL('_headers', at), { force: true });
