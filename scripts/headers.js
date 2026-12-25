// The rules the browser is given with every file: only our own code runs, so nobody else's can read a key and send it off.
/** `more`: other places files may come from. The website may talk to any AI service, because the person can name their own. In the app (null) the page talks to the app and nobody else. */
export const headers = (more = []) => ({
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Content-Security-Policy': `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src ${more ? "'self' https: http://localhost:* http://127.0.0.1:*" : "'self'"}; object-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'`,
});
