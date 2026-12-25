// The Margin account in the app: keeps the sign-in, adds it to the page's requests, and moves the AI keys between the account and this computer without the page ever seeing it.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export const HOME = 'https://br-lingering-wind-bhqbo12e-api.compute.c-10.eu-central-1.aws.neon.tech';
const MAY = ['GET /ways', 'POST /code', 'POST /enter', 'GET /me', 'POST /sync', 'PUT /ai', 'POST /out', 'DELETE /me'], oops = (code) => Object.assign(new Error(code), { code });
const answer = (status, d) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const PAGE = '<!doctype html><meta charset="utf-8"><title>Margin</title><style>body{font:18px/1.6 system-ui;max-width:30rem;margin:22vh auto;padding:24px;background:#0b2621;color:#fff}</style><h1>You can go back to Margin and close this tab.</h1>';

/** `box` keeps the sign-in: get() and set(value), encrypted. `accounts`: where this computer's AI keys are. */
export class Member {
  constructor({ box, accounts, browse, get = fetch, home = HOME }) { Object.assign(this, { box, accounts, browse, get, home }); }
  async ask(what, body) {
    const [method, path] = what.split(' '), token = this.box.get(); let r;
    try { r = await this.get(this.home + path, { method, redirect: 'error', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) }, ...(body && { body }) }); } catch { throw oops('offline'); }
    return { status: r.status, d: await r.json().catch(() => ({ error: { code: 'down' } })) };
  }
  /** The page never gets the sign-in itself, only whose it is. */
  async enter(d) { try { await this.box.set(d.token); } catch { this.box.set(null)?.catch?.(() => {}); return { error: { code: 'keep' } }; } return { email: d.email }; }
  async relay(path, request) {
    const what = `${request.method} ${path}`, body = ['GET', 'DELETE'].includes(request.method) ? undefined : await request.text(); if (!MAY.includes(what)) return answer(404, { error: { code: 'path' } });
    try {
      const { status, d } = await this.ask(what, body);
      if (what === 'POST /enter' && status === 200) { const out = await this.enter(d); return answer(out.error ? 500 : 200, out); }
      if (status === 401 || (status === 200 && ['POST /out', 'DELETE /me'].includes(what))) await this.box.set(null)?.catch?.(() => {});
      return answer(status, d);
    } catch (e) { return answer(502, { error: { code: e.code ?? 'down' } }); }
  }
  /** The account's keys become this computer's. Gives the page what it needs to know, without the keys. `join`: keys that are only here stay. */
  async adopt(join) {
    try { const { status, d } = await this.ask('GET /ai'); if (status !== 200) return { error: 'down' }; return await this.accounts.take(d.ai ? d.ai.keys ?? [d.ai] : [], join); } catch { return { error: 'offline' }; }
  }
  /** `facts`: what the page knows of each key. The account gets them together with the keys, in their order. */
  async share(facts) {
    const keys = this.accounts.data.list.map(({ ref, id, key, site }) => { const { title, name, models, own } = facts.find((f) => f.ref === ref) ?? {}; return { id, key, site, title, name, models, own }; });
    const { status, d } = await this.ask('PUT /ai', JSON.stringify({ ai: keys.length ? { keys } : null })); if (status !== 200) throw oops('down'); return d;
  }

  /** Google opens in the person's browser and sends them back to an address that only exists on this computer. */
  async google() {
    this.cancel(); const mine = (this.attempt = new AbortController()), secret = randomBytes(32).toString('base64url'); let done, fail; const code = new Promise((ok, no) => { done = ok; fail = no; }); code.catch(() => {});
    let login = null; const server = createServer((req, res) => {
      const got = /^([\w-]+)\.([\w-]*)$/.exec(new URL(req.url, 'http://127.0.0.1').searchParams.get('in') ?? ''), ours = req.method === 'GET' && /^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '') && got?.[1] === login;
      res.writeHead(ours ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" }); res.end(ours ? PAGE : ''); if (ours) got[2] ? done(got[2]) : fail(oops('cancelled'));
    });
    const late = setTimeout(() => fail(oops('timeout')), 300000); mine.signal.addEventListener('abort', () => fail(oops('cancelled')), { once: true });
    try {
      await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
      const start = await this.ask('POST /google', JSON.stringify({ back: `http://127.0.0.1:${server.address().port}/`, secret })); if (start.status !== 200) return { error: start.d.error?.code ?? 'down' };
      if (new URL(start.d.url).protocol !== 'https:') return { error: 'down' }; login = start.d.login; await this.browse(start.d.url);
      const end = await this.ask('POST /enter', JSON.stringify({ login, code: await code, secret })); if (end.status !== 200) return { error: end.d.error?.code ?? 'down' };
      const out = await this.enter(end.d); return out.error ? { error: 'keep' } : out;
    } catch (e) { return { error: ['cancelled', 'timeout', 'offline'].includes(e.code) ? e.code : 'down' }; } finally { clearTimeout(late); server.close(); server.closeAllConnections(); }
  }
  cancel() { this.attempt?.abort(); this.attempt = null; }
}
