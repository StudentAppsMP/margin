// The rules the browser is given with every file: only our own code runs, and the page can talk to the AI services, and ask GitHub for the newest version of the app.
import { PROVIDERS } from '../public/providers.js';
/** `more`: other places files may come from. */
export const headers = (more = []) => ({
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Content-Security-Policy': `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ${[...Object.values(PROVIDERS).map((p) => p.site), 'https://api.github.com', ...more].join(' ')}; object-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
});
