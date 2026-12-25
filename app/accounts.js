// Keeps the person's keys and logins, encrypted by the operating system, and sends the page's requests on with the right one.
// The page can only reach the few addresses named here, and never gets to see a key.
import { randomBytes } from 'node:crypto';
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

const fine = (key) => typeof key === 'string' && /^[!-~]{1,400}$/.test(key), ref = () => `k${randomBytes(6).toString('hex')}`;
/** Where a key belongs. A service of the person's own brings its address. */
const place = (id, at) => PROVIDERS[id]?.site ?? (PROVIDERS[id] && typeof at === 'string' ? address(at) : null);
/** Before version 2.3 there was one key for each service, and one service in use. */
function tidy({ keys, active, site, ...d }) {
  if (!keys) return { ...d, list: d.list ?? [], use: d.use ?? null };
  const list = Object.entries(keys).sort(([a], [b]) => (b === active) - (a === active)).map(([id, key]) => ({ ref: ref(), id, key, ...(PROVIDERS[id]?.site ? {} : { site }) }));
  return { ...d, list, use: active && !keys[active] ? active : active ? 'keys' : null };
}

/** `lock`: { encrypt(text) gives a Buffer, decrypt(Buffer) gives the text }, both later. Call open() first. */
export class Accounts {
  constructor({ file, lock, get = fetch }) { Object.assign(this, { file, lock, get }); this.data = { list: [], use: null }; this.saved = Promise.resolve(); this.member = { get: () => this.data.member, set: (v) => { this.data.member = v; return this.write(); } }; this.box = { get: () => this.data.chatgpt, set: (v) => { this.data.chatgpt = v; return this.write(); } }; }
  async open() { try { if (existsSync(this.file)) { const was = JSON.parse(await this.lock.decrypt(await readFile(this.file))); this.data = tidy(was); if (was.keys) await this.write().catch(() => {}); } } catch { /* from another computer or user: it can't be opened, so start anew */ } return this; }
  /** One after the other, and beside the old file first, so that a crash never leaves half a file. */
  write() {
    const text = JSON.stringify(this.data), next = `${this.file}.new`;
    const done = this.saved.catch(() => {}).then(async () => { await writeFile(next, await this.lock.encrypt(text), { mode: 0o600 }); await rename(next, this.file); });
    this.saved = done; done.catch(() => {}); return done;
  }

  /** What the page may know. `use`: what answers, a plan ('openai', 'grok') or the person's 'keys', in their order. */
  status() {
    const plans = { ...(this.chatgpt?.on && { openai: { who: this.chatgpt.who } }), ...(this.data.grok && this.grok && { grok: {} }) }, { list, use } = this.data;
    return { plans, keys: list.map(({ ref, id, site, key }) => ({ ref, id, site, end: key.slice(-4) })), use: plans[use] || (use === 'keys' && list.length) ? use : null };
  }
  /** Writes what `change` does to the data. If this computer can't keep it safely, it never happened. */
  async alter(change) { const before = this.data; this.data = { ...before }; change(this.data); try { await this.write(); return this.status(); } catch { this.data = before; return { error: 'keep' }; } }
  /** Puts a key at the end of the list. `at`: where the service is, if it is one of the person's own. The key only ever goes there. */
  async connect(id, key, at) {
    const p = PROVIDERS[id], site = place(id, at); if (!site || !fine(key)) return { error: 'key' };
    if (this.data.list.some((k) => k.id === id && k.key === key && place(k.id, k.site) === site)) return { error: 'twice' };
    let r; try { r = await this.get(site + p.list, { redirect: 'error', headers: p.head(key) }); } catch { return { error: 'offline' }; }
    // Whether it may also ask is what the page finds out next, with a real question.
    if (!r.ok) { const error = diagnose(r.status, await r.json().catch(() => ({}))); if (['key', 'region', 'down'].includes(error)) return { error }; }
    const k = { ref: ref(), id, key, ...(p.site ? {} : { site }) }, state = await this.alter((d) => { d.list = [...d.list, k]; }); return state.error ? state : { ref: k.ref, state };
  }
  /** `id`: the service whose plan is to be used, OpenAI or Grok. */
  async signIn(id = 'openai') {
    try { await (id === 'grok' ? this.grok : this.chatgpt).signIn(); } catch (e) { return { error: ['denied', 'cancelled', 'timeout', 'install', 'offline', 'browser'].includes(e.code) ? e.code : 'down', said: String(e.code ?? e.message ?? '').slice(0, 120) }; }
    const state = await this.alter((d) => { if (id === 'grok') d.grok = true; d.use = id; }); if (state.error && id === 'openai') this.chatgpt.forget(); return state;
  }
  async signOut(id) {
    const kept = id === 'openai' && this.chatgpt?.on ? !(await this.chatgpt.signOut()) : false;
    if (id === 'grok') this.data.grok = false; if (this.data.use === id) this.data.use = this.data.list.length ? 'keys' : null; await this.write().catch(() => {}); return { ...this.status(), kept };
  }
  choose(use) { return this.alter((d) => { d.use = use; }); }
  remove(ref) { return this.alter((d) => { d.list = d.list.filter((k) => k.ref !== ref); if (!d.list.length && d.use === 'keys') d.use = null; }); }
  /** `refs`: the keys in their new order. */
  order(refs) { return this.alter((d) => { const at = (k) => (refs.indexOf(k.ref) + 1 || Infinity); d.list = [...d.list].sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b))); }); }
  /** The keys of the person's Margin account, where they were tried out before. Each goes only to its own service. `join`: the ones that are only here stay as well. */
  async take(list, join) {
    const good = list.filter((k) => place(k?.id, k?.site) && fine(k.key)), same = (a, b) => a.id === b.id && a.key === b.key, mine = this.data.list;
    const next = good.map((k) => mine.find((m) => same(m, k)) ?? { ref: ref(), id: k.id, key: k.key, ...(PROVIDERS[k.id].site ? {} : { site: place(k.id, k.site) }) }), rest = join ? mine.filter((m) => !good.some((k) => same(m, k))) : [];
    const state = await this.alter((d) => { d.list = [...next, ...rest]; if (d.use === 'keys' || !this.status().use) d.use = d.list.length ? 'keys' : null; });
    return state.error ? state : { state, more: rest.length > 0, facts: good.map(({ title, name, models, own }, i) => ({ ref: next[i].ref, title, name, models, own })) };
  }

  /** `who`: one of the keys, or the service whose plan answers. `path`: what follows, such as /v1/messages. */
  async relay(who, path, query, request) {
    const mine = this.data.list.find((k) => k.ref === who), id = mine?.id ?? (['openai', 'grok'].includes(who) ? who : null); if (!MAY[id]?.[request.method]?.test(path)) return answer(404, 'not_allowed');
    const p = PROVIDERS[id], plan = !mine && id === 'openai' && this.chatgpt?.on, body = request.method === 'POST' ? await request.text() : undefined, beta = request.headers.get('anthropic-beta');
    if (!mine && id === 'grok' && this.data.grok) return path.endsWith('/models') ? new Response('{"data":[]}') : this.grok.ask(body, request.signal);
    const go = async (key) => { const { 'anthropic-dangerous-direct-browser-access': _, ...head } = p.head(key); return this.get(place(id, mine?.site) + path + query, { method: request.method, body, signal: request.signal, redirect: 'error', headers: { ...head, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(id === 'claude' && beta ? { 'anthropic-beta': beta } : {}) } }); };
    try {
      let key = plan ? await this.chatgpt.token() : mine?.key; if (!key) return answer(401, 'signed_out');
      let r = await go(key); if (plan && r.status === 401) { key = await this.chatgpt.token(key); r = await go(key); }
      return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('content-type') ?? 'text/event-stream', 'Cache-Control': 'no-store' } });
    } catch (e) { return e.code === 'signed_out' ? answer(401, 'signed_out') : answer(502, 'offline'); }
  }
}
