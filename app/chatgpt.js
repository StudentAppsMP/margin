// "Continue with ChatGPT": the person's own plan pays for what Margin asks. OpenAI allows this for open-source apps that run on the person's computer.
// Follows https://developers.openai.com/siwc/token-sharing-open-source and OpenAI's own devkit. Nothing here is ever given to the page.
import { createHash, createPublicKey, randomBytes, randomUUID, timingSafeEqual, verify } from 'node:crypto';
import { createServer } from 'node:http';

const RESOURCE = 'https://api.openai.com/v1', SHARE = 'chatgpt.tokens.use.direct', SCOPES = `openid profile email offline_access resource.invoke ${SHARE}`;
const secret = () => randomBytes(32).toString('base64url'), oops = (code) => Object.assign(new Error(code), { code });
const GONE = ['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'];

/** Checks who signed the identity, for whom, and that it belongs to this attempt. */
export function identity(token, { keys, issuer, audience, nonce, now = Date.now() / 1000 }) {
  const [h, p, s] = String(token).split('.'), part = (x) => JSON.parse(Buffer.from(x, 'base64url'));
  try {
    const head = part(h), body = part(p), jwk = keys.find((k) => k.kid === head.kid && k.kty === 'RSA');
    if (head.alg !== 'RS256' || !jwk || !verify('RSA-SHA256', Buffer.from(`${h}.${p}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url'))) throw oops('identity');
    const aud = [body.aud].flat();
    if (body.iss !== issuer || !aud.includes(audience) || (aud.length > 1 && body.azp !== audience) || (body.azp && body.azp !== audience) || !(body.exp > now - 300) || (nonce && body.nonce !== nonce) || !body.sub) throw oops('identity');
    return { sub: body.sub, email: typeof body.email === 'string' ? body.email : '' };
  } catch { throw oops('identity'); }
}

/** `box` keeps the login: get() and set(value), encrypted. `browse(url)` opens the person's browser. */
export class ChatGPT {
  constructor({ box, browse, get = fetch, issuer = 'https://auth.openai.com', port = 1455 }) { Object.assign(this, { box, browse, get, issuer, port }); }
  get on() { const b = this.box.get(); return Boolean(b?.refresh); }
  get who() { return this.box.get()?.email ?? ''; }

  async places() {
    if (this.found) return this.found;
    const r = await this.get(`${this.issuer}/.well-known/openid-configuration`).catch(() => { throw oops('offline'); }), d = await r.json().catch(() => null);
    if (!r.ok || d?.issuer !== this.issuer || [d.authorization_endpoint, d.token_endpoint, d.jwks_uri].some((u) => new URL(u).origin !== new URL(this.issuer).origin)) throw oops('down');
    return (this.found = d);
  }
  async form(fields) {
    const { token_endpoint: url } = await this.places(), r = await this.get(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(fields).toString(), redirect: 'error' }).catch(() => { throw oops('offline'); }), d = await r.json().catch(() => ({}));
    if (!r.ok) throw oops(typeof d.error === 'string' ? d.error : d.error?.code ?? `status ${r.status}`);
    if (!d.access_token || !d.refresh_token || !(d.expires_in > 0)) throw oops('down');
    return d;
  }

  async signIn() {
    this.cancel(); const mine = (this.attempt = new AbortController()), state = secret(), nonce = secret(), verifier = secret(), places = await this.places();
    const old = this.box.get() ?? {}, host = old.host ?? randomUUID(); this.box.set({ ...old, host })?.catch?.(() => {});
    const door = await this.wait(state, old.client, mine.signal); let went = 'It didn’t work. Go back to Margin to see why.';
    try {
      const q = new URLSearchParams({ client_id: old.client ?? 'dynamic_agent_client', response_type: 'code', redirect_uri: door.address, scope: SCOPES, resource: RESOURCE, state, nonce, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'), ext_agent_host_id: `urn:uuid:${host}`, ...(old.client ? {} : { agent_name_hint: 'Margin' }), ...(old.email ? { login_hint: old.email } : {}) });
      try { await this.browse(`${places.authorization_endpoint}?${q}`); } catch { throw oops('browser'); }
      const { code, client } = await door.answer; this.box.set({ ...this.box.get(), client })?.catch?.(() => {});   // kept even if the rest fails, so that Margin isn't registered twice
      const d = await this.form({ grant_type: 'authorization_code', client_id: client, code, code_verifier: verifier, redirect_uri: door.address, resource: RESOURCE });
      const jwks = await (await this.get(places.jwks_uri)).json(), me = identity(d.id_token, { keys: jwks.keys, issuer: this.issuer, audience: client, nonce });
      if (d.scope && !String(d.scope).split(' ').includes(SHARE)) throw oops('denied');   // left out when everything was granted
      if (mine.signal.aborted) throw oops('cancelled');
      this.box.set({ host, client, sub: me.sub, email: me.email, access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 })?.catch?.(() => {}); went = 'You’re logged in. Go back to Margin.';
    } catch (e) {
      // A registration belongs to one ChatGPT account and workspace. With another one it leads nowhere, so the next try registers anew.
      if (old.client && !['denied', 'access_denied', 'offline', 'browser'].includes(e.code)) this.box.set({ host })?.catch?.(() => {});
      throw e.code === 'access_denied' ? oops('denied') : e;
    } finally { door.close(went); }
  }
  cancel() { this.attempt?.abort(); this.attempt = null; }

  /** Listens on this computer only, for the one answer that carries our secret `state`. */
  async wait(state, known, signal) {
    let done, fail, waiting = null; const answer = new Promise((ok, no) => { done = ok; fail = no; }); answer.catch(() => {});
    const server = createServer((req, res) => {
      const say = (status, text) => { res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" }); res.end(`<!doctype html><meta charset="utf-8"><title>Margin</title><style>body{font:18px/1.6 system-ui;max-width:30rem;margin:22vh auto;padding:24px;background:#0b2621;color:#fff}</style><h1>${text}</h1>`); };
      const url = new URL(req.url, 'http://127.0.0.1'), given = Buffer.from(url.searchParams.get('state') ?? ''), want = Buffer.from(state);
      if (req.method !== 'GET' || url.pathname !== '/auth/callback' || !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? '')) return say(404, 'Not found');
      if (given.length !== want.length || !timingSafeEqual(given, want)) return say(400, 'This isn’t the sign-in Margin is waiting for.');
      const error = url.searchParams.get('error'), code = url.searchParams.get('code'), sent = url.searchParams.get('client_id'), client = sent ?? known;
      if (error) { say(200, 'Not connected. You can close this tab.'); return fail(oops(error)); }
      if (!code || !/^[\w-]{1,200}$/.test(client ?? '') || client === 'dynamic_agent_client' || (known && sent && sent !== known)) { say(400, 'The sign-in didn’t work. Go back to Margin and try again.'); return fail(oops('down')); }
      waiting = (text) => say(200, text); done({ code, client });   // the tab says how it went once that is known
    });
    const listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.off('error', no); ok(server.address().port); }); });
    const port = await listen(this.port).catch(() => listen(0)), late = setTimeout(() => fail(oops('timeout')), 300000);
    signal.addEventListener('abort', () => fail(oops('cancelled')), { once: true });
    return { address: `http://127.0.0.1:${port}/auth/callback`, answer, close: (text) => { clearTimeout(late); waiting?.(text); server.close(); setTimeout(() => server.closeAllConnections(), 1000).unref(); } };
  }

  /** A token that still works for a while. Two requests at once share one renewal, because each renewal ends the one before. */
  async token(stale) {
    const b = this.box.get(); if (!b?.refresh) throw oops('signed_out');
    if (b.access !== stale && b.until > Date.now() + 60000) return b.access;
    return (this.renewing ??= this.renew(b).finally(() => { this.renewing = null; }));
  }
  async renew(b) {
    try {
      const d = await this.form({ grant_type: 'refresh_token', client_id: b.client, refresh_token: b.refresh, resource: RESOURCE });
      const now = this.box.get(); if (now?.refresh !== b.refresh) throw oops('signed_out');   // signed out in the meantime
      this.box.set({ ...now, access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 })?.catch?.(() => {}); return d.access_token;
    } catch (e) { if (GONE.includes(e.code)) { this.forget(); throw oops('signed_out'); } throw e; }
  }
  /** What is needed to sign the same person in again without registering Margin anew. */
  forget() { const { host, client, email } = this.box.get() ?? {}; this.box.set({ host, client, email })?.catch?.(() => {}); }
  /**
   * Forgets the login here and ends it at OpenAI. False when OpenAI couldn't be told.
   * The registration goes too: OpenAI can go on reporting a used-up limit for an old one after its access was ended (github.com/openai/codex/issues/61984).
   */
  async signOut() {
    const b = this.box.get(); this.cancel(); this.box.set({ host: b?.host, email: b?.email })?.catch?.(() => {}); if (!b?.refresh) return true;
    try { const { revocation_endpoint: url } = await this.places(); return (await this.get(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: b.refresh, token_type_hint: 'refresh_token', client_id: b.client }).toString() })).status === 200; } catch { return false; }
  }
}
