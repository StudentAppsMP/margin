// Keeps the person's keys and logins, encrypted by the operating system, and sends the page's requests on with the right one.
// The page can only reach the few addresses named here, and never gets to see a key.
import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { PROVIDERS, address, diagnose } from '../public/providers.js';

const MAY = {
  claude: { GET: /^\/v1\/models$/, POST: /^\/v1\/messages$/ },
  openai: { GET: /^\/v1\/models$/, POST: /^\/v1\/responses$/ },
  gemini: { GET: /^\/v1beta\/models$/, POST: /^\/v1beta\/models\/[\w.-]+:streamGenerateContent$/ },
  grok: { GET: /^\/v1\/models$/, POST: /^\/v1\/responses$/ },
};
for (const [id, p] of Object.entries(PROVIDERS)) if (p.common) MAY[id] = { GET: /^\/models$/, POST: /^\/chat\/completions$/ };
const answer = (status, code) => new Response(JSON.stringify({ error: { code } }), { status, headers: { 'Content-Type': 'application/json' } });

/** `lock`: { encrypt(text) gives a Buffer, decrypt(Buffer) gives the text }, both later. Call open() first. */
export class Accounts {
  constructor({ file, lock, get = fetch }) { Object.assign(this, { file, lock, get }); this.data = { keys: {}, active: null }; this.saved = Promise.resolve(); this.member = { get: () => this.data.member, set: (v) => { this.data.member = v; return this.write(); } }; this.box = { get: () => this.data.chatgpt, set: (v) => { this.data.chatgpt = v; return this.write(); } }; }
  async open() { try { if (existsSync(this.file)) this.data = JSON.parse(await this.lock.decrypt(await readFile(this.file))); } catch { /* from another computer or user: it can't be opened, so start anew */ } return this; }
  /** One after the other, and beside the old file first, so that a crash never leaves half a file. */
  write() {
    const text = JSON.stringify(this.data), next = `${this.file}.new`;
    const done = this.saved.catch(() => {}).then(async () => { await writeFile(next, await this.lock.encrypt(text), { mode: 0o600 }); await rename(next, this.file); });
    this.saved = done; done.catch(() => {}); return done;
  }

  /** What the page may know. */
  status() {
    const on = Object.fromEntries(Object.keys(this.data.keys).map((id) => [id, { by: 'key' }]));
    if (this.data.grok && this.grok) on.grok = { by: 'plan' };
    if (this.chatgpt?.on) on.openai = { by: 'plan', who: this.chatgpt.who };
    return { on, active: on[this.data.active] ? this.data.active : null };
  }
  /** `at`: where the service is, if it is one of the person's own. The key only ever goes there. */
  async connect(id, key, at) {
    const p = PROVIDERS[id], site = p?.site ?? (typeof at === 'string' ? address(at) : null); if (!p || !site || typeof key !== 'string' || !/^[!-~]{1,400}$/.test(key)) return { error: 'key' };
    let r; try { r = await this.get(site + p.list, { redirect: 'error', headers: p.head(key) }); } catch { return { error: 'offline' }; }
    // Whether it may also ask is what the page finds out next, with a real question.
    if (!r.ok) { const error = diagnose(r.status, await r.json().catch(() => ({}))); if (['key', 'region', 'busy', 'down'].includes(error)) return { error }; }
    if (id === 'openai' && this.chatgpt?.on) await this.chatgpt.signOut();
    if (id === 'grok') this.data.grok = false;
    if (!p.site) this.data.site = site; this.data.keys[id] = key; return this.settle(id);
  }
  /** `id`: the service whose plan is to be used, OpenAI or Grok. */
  async signIn(id = 'openai') {
    try { await (id === 'grok' ? this.grok : this.chatgpt).signIn(); } catch (e) { return { error: ['denied', 'cancelled', 'timeout', 'install', 'offline', 'browser'].includes(e.code) ? e.code : 'down', said: String(e.code ?? e.message ?? '').slice(0, 120) }; }
    if (id === 'grok') this.data.grok = true; delete this.data.keys[id]; return this.settle(id);
  }
  /** A key from the person's Margin account, where it was tried out before. It goes only to its own service. */
  async keep(id, key, at) {
    const p = PROVIDERS[id], site = p?.site ?? (typeof at === 'string' ? address(at) : null); if (!p || !site || typeof key !== 'string' || !/^[!-~]{1,400}$/.test(key)) return { error: 'key' };
    if (!p.site) this.data.site = site; this.data.keys[id] = key; return this.settle(id);
  }
  siteOf(id) { return PROVIDERS[id]?.site ? undefined : this.data.site; }
  async settle(id) { try { return await this.choose(id); } catch { delete this.data.keys[id]; if (id === 'openai') this.chatgpt?.forget(); if (id === 'grok') this.data.grok = false; this.data.active = null; return { error: 'keep' }; } }
  async choose(id) { if (PROVIDERS[id]) { this.data.active = id; await this.write(); } return this.status(); }
  async disconnect(id) {
    let kept = false; if (id === 'openai' && this.chatgpt?.on) kept = !(await this.chatgpt.signOut());
    if (id === 'grok') this.data.grok = false;
    delete this.data.keys[id]; if (this.data.active === id) this.data.active = null; await this.write().catch(() => {}); return { ...this.status(), kept };
  }

  /** `path`: what follows the service's name, such as /v1/messages. */
  async relay(id, path, query, request) {
    if (!MAY[id]?.[request.method]?.test(path)) return answer(404, 'not_allowed');
    const p = PROVIDERS[id], plan = id === 'openai' && this.chatgpt?.on, body = request.method === 'POST' ? await request.text() : undefined, beta = request.headers.get('anthropic-beta');
    if (id === 'grok' && this.data.grok) return path.endsWith('/models') ? new Response('{"data":[]}') : this.grok.ask(body, request.signal);
    const go = async (key) => { const { 'anthropic-dangerous-direct-browser-access': _, ...head } = p.head(key); return this.get((p.site ?? this.data.site) + path + query, { method: request.method, body, signal: request.signal, redirect: 'error', headers: { ...head, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(id === 'claude' && beta ? { 'anthropic-beta': beta } : {}) } }); };
    try {
      let key = plan ? await this.chatgpt.token() : this.data.keys[id]; if (!key) return answer(401, 'signed_out');
      let r = await go(key); if (plan && r.status === 401) { key = await this.chatgpt.token(key); r = await go(key); }
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('content-type') ?? 'text/event-stream', 'Cache-Control': 'no-store' } });
    } catch (e) { return e.code === 'signed_out' ? answer(401, 'signed_out') : answer(502, 'offline'); }
  }
}
