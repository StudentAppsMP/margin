// The connected AI, against stand-ins for the services and for OpenAI's sign-in.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, createSign, generateKeyPairSync } from 'node:crypto';
import { spawn } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NO_KEY, PROVIDERS, address, connect, cost, diagnose, failure, inOrder, suit } from '../public/providers.js';
import { Usage, dayOf, money, tokens } from '../public/usage.js';
import { APK, AppDownload, fetchApp, kindOf, systemOf } from '../public/download.js';
import { brainOf } from '../public/brain.js';
import { Accounts } from '../app/accounts.js';
import { Grok } from '../app/grok.js';
import { ChatGPT, identity } from '../app/chatgpt.js';
import { headers } from '../scripts/headers.js';

const closers = []; after(() => closers.forEach((f) => f()));
const sse = (...e) => new Response(e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join(''), { status: 200 }), json = (status, b) => new Response(JSON.stringify(b), { status });
const ANSWERS = {
  claude: (t) => sse({ type: 'message_start', message: { usage: { input_tokens: 100, cache_read_input_tokens: 900, cache_creation_input_tokens: 0 } } }, { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hm' } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: t.slice(0, 2) } }, { type: 'content_block_delta', delta: { type: 'text_delta', text: t.slice(2) } }, { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 50 } }),
  openai: (t) => sse({ type: 'response.output_text.delta', delta: t.slice(0, 2) }, { type: 'response.output_text.delta', delta: t.slice(2) }, { type: 'response.completed', response: { usage: { input_tokens: 1000, input_tokens_details: { cached_tokens: 900 }, output_tokens: 50 } } }),
  gemini: (t) => sse({ candidates: [{ content: { parts: [{ text: 'hm', thought: true }] } }] }, { candidates: [{ content: { parts: [{ text: t }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1000, cachedContentTokenCount: 900, candidatesTokenCount: 30, thoughtsTokenCount: 20 } }),
};
ANSWERS.grok = ANSWERS.openai;
const KEY = { grok: 'xai-' + 'd'.repeat(60), claude: 'sk-ant-' + 'a'.repeat(40), openai: 'sk-proj-' + 'b'.repeat(40), gemini: 'AIza' + 'c'.repeat(35) };
const what = { task: 'chat', tier: 'good', system: 'Be brief.', messages: [{ role: 'user', content: 'Hi' }, { role: 'assistant', content: 'Hello' }, { role: 'user', content: 'Why?' }] };

const OWN = Object.keys(KEY), COMMON = Object.keys(PROVIDERS).filter((id) => PROVIDERS[id].common);   // OWN: services with a language of their own
for (const id of OWN) test(`${id}: answers arrive, tokens are counted, and the key goes in a header only`, async () => {
  const seen = [], used = [], grew = []; const ai = connect({ provider: id, key: KEY[id] }, (u) => used.push(u), async (url, o) => { seen.push({ url, ...o }); return ANSWERS[id]('Because.'); });
  assert.equal(await ai.say(what, undefined, (t) => grew.push(t)), 'Because.'); assert.equal(grew.at(-1), 'Because.');
  assert.ok(!seen[0].url.includes(KEY[id]) && !seen[0].body.includes(KEY[id])); assert.ok(JSON.stringify(seen[0].headers).includes(KEY[id])); assert.ok(seen[0].url.startsWith(PROVIDERS[id].site)); assert.match(seen[0].body, /Be brief/);
  const u = used[0], p = PROVIDERS[id].prices[u.model]; assert.deepEqual([u.in, u.cached, u.out, u.task], [1000, 900, 50, 'chat']); assert.ok(Math.abs(u.usd - (100 * p[0] + 900 * p[1] + 50 * p[2]) / 1e6) < 1e-12);
  for (const m of Object.values(PROVIDERS[id].models)) assert.ok(PROVIDERS[id].prices[m], `${m} has a price`);
  assert.ok(PROVIDERS[id].looks.test(KEY[id])); for (const other of Object.keys(KEY)) if (other !== id) assert.ok(!PROVIDERS[id].looks.test(KEY[other]), `${other} key is not taken for ${id}`);
});
test('an answer that was cut off or broke down is an error, never half an answer', async () => {
  for (const [reply, code] of [[() => sse({ type: 'response.output_text.delta', delta: 'Half' }), 'down'], [() => sse({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } }), 'limit'], [() => json(429, { error: { code: 'insufficient_quota' } }), 'credit'], [() => json(401, { error: { code: 'invalid_api_key' } }), 'key'], [() => { throw new TypeError('no net'); }, 'offline']]) {
    await assert.rejects(connect({ provider: 'openai', key: KEY.openai }, null, async () => reply()).say(what), (e) => { assert.equal(e.code, code); assert.ok(e.message.length > 10); return true; });
  }
  assert.equal(diagnose(400, { error: { message: 'Your credit balance is too low' } }), 'credit'); assert.equal(diagnose(400, { error: { details: [{ reason: 'API_KEY_INVALID' }] } }), 'key'); assert.equal(diagnose(529), 'busy');
});
test('a reached plan limit is asked about again later, and never speaks of keys or credit', async () => {
  const say = (reply) => connect({ provider: 'openai', plan: true, base: 'http://x' }, null, async () => reply()).say(what);
  for (const reply of [() => json(429, { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'Too much' } }), () => sse({ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } } }), () => json(429, { error: { code: 'insufficient_quota' } })])
    await assert.rejects(say(reply), (e) => { assert.equal(e.code, 'limit'); assert.ok(e.wait > 0 && !e.permanent); assert.match(e.message, /App limits/); assert.ok(e.own); return true; });
  for (const [status, code] of [[401, 'login'], [403, 'plan'], [503, 'busy']]) await assert.rejects(say(() => json(status, { detail: 'No.' })), { code });
});
test('a model the account doesn’t have is replaced by its closest one, once', async () => {
  const asked = []; const get = async (url, o) => { if (!o.method) return json(200, { data: [{ id: 'gpt-7-terra' }, { id: 'gpt-7-terra-live' }] }); const m = JSON.parse(o.body).model; asked.push(m); return m === 'gpt-7-terra' ? ANSWERS.openai('Yes.') : json(404, { error: { code: 'model_not_found' } }); };
  const ai = connect({ provider: 'openai', key: KEY.openai }, null, get); assert.equal(await ai.say(what), 'Yes.'); assert.equal(await ai.say(what), 'Yes.'); assert.deepEqual(asked, ['gpt-6.1-terra', 'gpt-7-terra', 'gpt-7-terra']);
});
test('a plan that refuses the thinking setting is asked without it', async () => {
  const bodies = []; const ai = connect({ provider: 'openai', base: './relay/openai', plan: true }, null, async (url, o) => { const b = JSON.parse(o.body); bodies.push(b); return b.reasoning ? json(400, { error: { code: 'invalid_request' } }) : ANSWERS.openai('Yes.'); });
  assert.equal(await ai.say(what), 'Yes.'); assert.equal(bodies.length, 2); assert.equal(bodies[1].store, false); assert.ok(!('max_output_tokens' in bodies[1]));
});
test('unreadable notes are an error the lecture can go on from', async () => {
  const brain = brainOf({ name: 'Gemini', say: async () => 'sorry' }); await assert.rejects(brain.notes({ segments: [{ id: 's1', text: 'Hello there.', time: '0:01', isNew: true }] }), /Gemini didn’t answer/);
});
test('usage adds up by day, month, service and kind of work', () => {
  const mem = {}, u = new Usage({ get: (k, d) => structuredClone(mem[k]) ?? d, set: (k, v) => { mem[k] = v; } }), t = new Date(2026, 11, 24, 12).getTime();
  u.add({ provider: 'claude', task: 'chat', in: 1000, cached: 200, out: 100, usd: 0.01 }, t); u.add({ provider: 'claude', task: 'notes', in: 500, out: 50, usd: 0.02 }, t - 864e5); u.add({ provider: 'gemini', task: 'chat', in: 9, out: 1, usd: 0 }, t); u.add({ provider: 'claude', task: 'chat', in: 1, out: 1, usd: 0 }, t - 40 * 864e5);
  assert.equal(u.sum('claude', dayOf(t)).in, 1000); const m = u.sum('claude', '2026-12'); assert.equal(m.in, 1500); assert.equal(m.n, 2); assert.ok(Math.abs(m.usd - 0.03) < 1e-9); assert.equal(m.tasks.notes.out, 50); assert.equal(u.sum('claude').n, 3); assert.equal(u.sum('gemini').in, 9);
  assert.deepEqual([tokens(950), tokens(12340), tokens(120000), tokens(1234567), money(0.004), money(1.5)], ['950', '12.3k', '120k', '1.23M', 'under $0.01', '$1.50']);
  assert.ok(cost('claude', 'claude-opus-5-6', { in: 1e6, cached: 0, out: 0 }) === 4 && cost('claude', 'other', { in: 1, cached: 0, out: 0 }) === null);
});

/* ---------- the app's side: keys, and the sign-in with ChatGPT ---------- */
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const sign = (body, head = { alg: 'RS256', kid: 'k1' }) => { const s = [head, body].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.'); return `${s}.${createSign('RSA-SHA256').update(s).sign(privateKey).toString('base64url')}`; };
/** A small stand-in for auth.openai.com. */
async function openai() {
  const s = { seen: [], scope: 'openid resource.invoke chatgpt.tokens.use.direct', n: 0, revoked: 0, dead: false };
  const server = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c; const f = Object.fromEntries(new URLSearchParams(b)), say = (status, o) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.url.includes('openid-configuration')) return say(200, { issuer: s.at, authorization_endpoint: `${s.at}/authorize`, token_endpoint: `${s.at}/token`, jwks_uri: `${s.at}/keys`, revocation_endpoint: `${s.at}/revoke` });
    if (req.url === '/keys') return say(200, { keys: [jwk] }); if (req.url === '/revoke') { s.revoked++; return say(200, {}); }
    s.seen.push(f); if (s.dead) return say(400, { error: 'invalid_grant' });
    if (f.grant_type === 'authorization_code') { assert.equal(createHash('sha256').update(f.code_verifier).digest('base64url'), s.q.code_challenge); assert.equal(f.redirect_uri, s.q.redirect_uri); }
    s.n++; say(200, { access_token: `at${s.n}`, refresh_token: `rt${s.n}`, token_type: 'Bearer', expires_in: 3600, scope: s.scope, id_token: sign({ iss: s.at, aud: f.client_id, sub: 'u1', email: 'student@example.org', nonce: s.q.nonce, exp: Date.now() / 1000 + 600 }) });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); closers.push(() => { server.close(); server.closeAllConnections(); }); s.at = `http://127.0.0.1:${server.address().port}`;
  /** What the person's browser does. */
  s.browse = async (url) => { s.q = Object.fromEntries(new URL(url).searchParams); const back = (o) => fetch(`${s.q.redirect_uri}?${new URLSearchParams(o)}`); if (s.wrong) { assert.equal((await back({ state: 'x', code: 'c', client_id: 'app1' })).status, 400); } back(s.deny ? { state: s.q.state, error: 'access_denied' } : { state: s.q.state, code: 'c1', client_id: 'app1' }); };
  return s;
}
const plain = { encrypt: (t) => Buffer.from(Buffer.from(t).toString('base64')), decrypt: (b) => Buffer.from(b.toString(), 'base64').toString() };
function desk(s, get) { const file = join(mkdtempSync(join(tmpdir(), 'margin-')), 'accounts'), a = new Accounts({ file, lock: plain, get }); a.chatgpt = new ChatGPT({ box: a.box, browse: s?.browse, issuer: s?.at, port: 0 }); return a; }
const asks = (method, body) => new Request('http://x/', { method, body, headers: { 'anthropic-beta': 'b1' } });

test('sign-in with ChatGPT: registered once, plan used, renewed once for many requests, and ended', async () => {
  const s = await openai(); s.wrong = true; const sent = []; const a = desk(s, async (url, o) => { sent.push([url, o.headers]); return ANSWERS.openai('Yes.'); });
  const st = await a.signIn(); assert.deepEqual(st, { plans: { openai: { who: 'student@example.org' } }, keys: [], use: 'openai' }); assert.doesNotMatch(JSON.stringify(st), /at1|rt1/);
  assert.equal(s.q.client_id, 'dynamic_agent_client'); assert.equal(s.q.agent_name_hint, 'Margin'); assert.match(s.q.ext_agent_host_id, /^urn:uuid:[0-9a-f-]{36}$/); assert.match(s.q.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  const r = await a.relay('openai', '/v1/responses', '', asks('POST', '{}')); assert.match(await r.text(), /response\.completed/); assert.equal(sent[0][1].Authorization, 'Bearer at1');
  a.data.chatgpt.until = 0; assert.deepEqual(await Promise.all([a.chatgpt.token(), a.chatgpt.token(), a.chatgpt.token()]), ['at2', 'at2', 'at2']); assert.equal(s.n, 2); assert.equal(s.seen.at(-1).refresh_token, 'rt1');
  const host = s.q.ext_agent_host_id; assert.deepEqual(await a.signOut('openai'), { plans: {}, keys: [], use: null, kept: false }); assert.equal(s.revoked, 1); assert.doesNotMatch(plain.decrypt(readFileSync(a.file)), /at2|rt2/);
  // Ended by the person: registered anew. Ended by OpenAI: the same registration is used again.
  await a.signIn(); assert.equal(s.q.client_id, 'dynamic_agent_client'); assert.equal(s.q.ext_agent_host_id, host);
  s.dead = true; a.data.chatgpt.until = 0; assert.equal((await a.relay('openai', '/v1/responses', '', asks('POST', '{}'))).status, 401); assert.deepEqual(a.status().plans, {});
  s.dead = false; await a.signIn(); assert.equal(s.q.client_id, 'app1'); assert.ok(!('agent_name_hint' in s.q));
});
test('a refused, incomplete or cancelled sign-in connects nothing', async () => {
  const s = await openai(), a = desk(s); s.deny = true; assert.equal((await a.signIn()).error, 'denied'); s.deny = false; s.scope = 'openid'; assert.equal((await a.signIn()).error, 'denied'); assert.deepEqual(a.status(), { plans: {}, keys: [], use: null });
  a.chatgpt.browse = async () => { setTimeout(() => a.chatgpt.cancel(), 30); }; assert.equal((await a.signIn()).error, 'cancelled');
});
test('a forged identity is refused', () => {
  const o = { keys: [jwk], issuer: 'i', audience: 'a', nonce: 'n' }, good = { iss: 'i', aud: 'a', sub: 'u', nonce: 'n', exp: Date.now() / 1000 + 60 }; assert.equal(identity(sign(good), o).sub, 'u');
  for (const bad of [sign({ ...good, aud: 'b' }), sign({ ...good, iss: 'x' }), sign({ ...good, nonce: 'm' }), sign({ ...good, exp: 1 }), sign(good, { alg: 'none', kid: 'k1' }), sign(good).slice(0, -6) + 'AAAAAA', 'x']) assert.throws(() => identity(bad, o));
});
test('the app checks a key, keeps it encrypted, and lets the page reach nothing else', async () => {
  const sent = []; const a = desk(null, async (url, o) => { sent.push([url, o]); return url.includes('/models?') ? json(o.headers['x-api-key'] === KEY.claude ? 200 : 401, { data: [] }) : ANSWERS.claude('Yes.'); });
  assert.deepEqual(await a.connect('claude', 'nonsense'), { error: 'key' }); assert.deepEqual(await a.connect('claude', `${KEY.claude}x`), { error: 'key' }); const { ref, state } = await a.connect('claude', KEY.claude); assert.deepEqual(state.keys, [{ ref, id: 'claude', site: undefined, end: 'aaaa' }]); assert.deepEqual(await a.connect('claude', KEY.claude), { error: 'twice' });
  assert.ok(!readFileSync(a.file, 'utf8').includes(KEY.claude)); assert.equal((await new Accounts({ file: a.file, lock: plain }).open()).data.list[0].key, KEY.claude);
  const b = desk(null, a.get); b.lock = { encrypt: async () => { throw new Error('no'); } }; assert.deepEqual(await b.connect('claude', KEY.claude), { error: 'keep' }); assert.deepEqual(b.status().keys, []);
  sent.length = 0; assert.equal((await a.relay(ref, '/v1/messages', '', asks('POST', '{}'))).status, 200); assert.equal(sent[0][1].headers['anthropic-beta'], 'b1'); assert.ok(!('anthropic-dangerous-direct-browser-access' in sent[0][1].headers));
  for (const [id, path, m] of [[ref, '/v1/files', 'POST'], [ref, '/v1/messages', 'DELETE'], [ref, '/v1/messages/../files', 'POST'], ['other', '/v1/messages', 'POST'], ['claude', '/v1/messages', 'POST']]) assert.equal((await a.relay(id, path, '', asks(m))).status, 404);
  assert.equal(sent.length, 1); assert.equal((await a.relay('openai', '/v1/models', '', asks('GET'))).status, 401);
});

/* ---------- the website ---------- */
test('the server gives out the page and nothing beside it', async () => {
  const port = 20000 + Math.floor(Math.random() * 20000), k = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: { PATH: process.env.PATH, PORT: port } }); closers.push(() => k.kill());
  await new Promise((ok, no) => { k.stdout.on('data', ok); k.on('exit', () => no(new Error('it stopped'))); }); const at = `http://127.0.0.1:${port}`, r = await fetch(at); assert.equal(r.status, 200); assert.match(await r.text(), /Margin/);
  const csp = r.headers.get('content-security-policy'); assert.equal(csp, headers()['Content-Security-Policy']); assert.match(csp, /script-src 'self' 'wasm-unsafe-eval';/); assert.match(headers(null)['Content-Security-Policy'], /connect-src 'self';/);
  for (const path of ['/..%2fpackage.json', '/%2e%2e/server.js', '/package.json', '/nothing.js']) assert.equal((await fetch(at + path)).status, 404); assert.equal((await fetch(at, { method: 'POST' })).status, 405);
  const js = await fetch(`${at}/app.js`), again = await fetch(`${at}/app.js`, { headers: { 'If-None-Match': js.headers.get('etag') } }); assert.match(js.headers.get('content-encoding'), /br|gzip/); assert.equal(again.status, 304);
});

/* ---------- limits and refusals ---------- */
const spent = (id) => json(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.', ...(id ? { details: [{ violations: [{ quotaId: id }] }] } : {}) } });
test('a free Gemini key: when the better model is used up the light one takes over', async () => {
  for (const quota of ['GenerateRequestsPerDayPerProjectPerModel-FreeTier', null]) {
    let t = 0; const asked = [], get = async (url) => { const m = /models\/([^:]+):/.exec(url)[1]; asked.push(m); return m.includes('lite') ? ANSWERS.gemini('Yes.') : spent(quota); };
    const ai = connect({ provider: 'gemini', key: KEY.gemini }, null, get, () => t);
    assert.equal(await ai.say({ ...what, tier: 'best' }), 'Yes.'); assert.equal(await ai.say({ ...what, tier: 'best' }), 'Yes.');
    assert.deepEqual(asked, ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']); t = 4e6; await ai.say({ ...what, tier: 'best' }); assert.equal(asked[3], 'gemini-3.8-flash');
  }
  await assert.rejects(connect({ provider: 'gemini', key: KEY.gemini }, null, async () => spent('X-PerDay-Y')).say(what), (e) => e.code === 'day' && e.wait > 0);
});
test('a setting a model doesn’t know is left out for every service, and the service’s own reason is shown', async () => {
  for (const id of OWN) {
    const settings = (b) => b.reasoning ?? b.output_config ?? b.generationConfig?.thinkingConfig; let n = 0;
    const ai = connect({ provider: id, key: KEY[id] }, null, async (url, o) => { n++; return settings(JSON.parse(o.body)) ? json(400, { error: { message: 'Level not supported' } }) : ANSWERS[id]('Yes.'); });
    assert.equal(await ai.say(what), 'Yes.'); assert.equal(await ai.say(what), 'Yes.'); assert.equal(n, 3);
    await assert.rejects(connect({ provider: id, key: KEY[id] }, null, async () => json(400, { error: { message: 'Strange thing' } })).say(what), /Strange thing/);
  }
});
test('the check when connecting asks for real, so a valid key without credit or rights is noticed', async () => {
  const check = (id, reply) => connect({ provider: id, key: KEY[id] }, null, async () => reply()).test(); await check('openai', () => ANSWERS.openai('ready'));
  await assert.rejects(check('openai', () => json(429, { error: { type: 'insufficient_quota', code: 'insufficient_quota' } })), /ChatGPT subscription/);
  await assert.rejects(check('openai', () => json(403, { error: { message: 'You have insufficient permissions for this operation. Missing scopes: model.request.' } })), (e) => e.code === 'scope');
  await assert.rejects(check('grok', () => json(400, { code: 'invalid-argument', error: 'Incorrect API key provided.' })), (e) => e.code === 'key');
  await assert.rejects(check('grok', () => json(403, { code: 'permission-denied', error: 'Your newly created team doesn’t have any credits yet.' })), (e) => e.code === 'credit');
});
test('fast models answer without thinking first; others get a level they know', () => {
  const level = (id, model, tier) => { const b = PROVIDERS[id].ask({ model, tier, system: '', messages: [], max: 1 }).body; return b.reasoning?.effort ?? b.generationConfig.thinkingConfig.thinkingLevel; };
  assert.deepEqual([level('gemini', 'gemini-3.5-flash-lite', 'quick'), level('gemini', 'gemini-3.8-flash', 'quick'), level('openai', 'gpt-6-luna', 'quick'), level('openai', 'gpt-6.2-sol', 'quick'), level('grok', 'grok-4.3', 'quick'), level('grok', 'grok-4.7', 'quick')], ['MINIMAL', 'LOW', 'none', 'low', 'none', 'low']);
});
test('a model that is slow to start makes room for a lighter one, and stopping still stops', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] }); const asked = [];
  const get = (url, o) => { const m = /models\/([^:]+):/.exec(url)[1]; asked.push(m); return m.includes('lite') ? Promise.resolve(ANSWERS.gemini('Yes.')) : new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('stopped', 'AbortError')))); };
  const ai = connect({ provider: 'gemini', key: KEY.gemini }, null, get), first = ai.say({ ...what, tier: 'best' }); t.mock.timers.tick(7001); assert.equal(await first, 'Yes.');
  assert.equal(await ai.say({ ...what, tier: 'best' }), 'Yes.'); assert.deepEqual(asked, ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']);
  const stop = new AbortController(), other = connect({ provider: 'gemini', key: KEY.gemini }, null, get).say({ ...what, tier: 'best' }, stop.signal); stop.abort(); await assert.rejects(other, { name: 'AbortError' }); assert.equal(asked.length, 4);
});

/** A stand-in for xAI's program: says what it was asked, or what it is told to say. */
function build(extra = '') {
  const dir = mkdtempSync(join(tmpdir(), 'margin-')), file = join(dir, 'grok'); writeFileSync(file, `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2), at = (k) => a[a.indexOf(k) + 1], flag = '${dir}/in'; fs.appendFileSync('${dir}/calls', JSON.stringify(a) + '\\n');
if (a[0] === '--version') console.log('grok 1.0.0 (abc)'); else if (a[0] === 'models') console.log(fs.existsSync(flag) ? 'Default model: grok-4.6' : 'You are not authenticated.'); else if (a[0] === 'login') fs.writeFileSync(flag, ''); else if (a[0] === 'sessions') {}
else { ${extra}; const text = fs.readFileSync(at('--system-prompt-file'), 'utf8') + '|' + fs.readFileSync(at('--prompt-file'), 'utf8'); for (const data of [text.slice(0, 5), text.slice(5)]) console.log(JSON.stringify({ type: 'text', data })); console.log(JSON.stringify({ type: 'end', stopReason: 'end_turn', usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 2 } })); }
`); chmodSync(file, 0o755); const work = join(dir, 'work'); return { file, work, calls: () => readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)), grok: new Grok({ dir: work, where: ['/bin/ls', file] }) };
}
test('Grok on a plan: signs in through xAI’s program, answers, and leaves nothing behind', { skip: process.platform === 'win32' }, async () => {
  const a = desk(null), b = build(); a.grok = new Grok({ dir: b.work, where: [] }); assert.equal((await a.signIn('grok')).error, 'install'); a.grok = b.grok; assert.deepEqual(await a.signIn('grok'), { plans: { grok: {} }, keys: [], use: 'grok' });
  const used = [], grew = [], ai = connect({ provider: 'grok', base: 'http://m', plan: true }, (u) => used.push(u), (url, o) => a.relay('grok', new URL(url).pathname, '', new Request(url, o)));
  assert.equal(await ai.say({ ...what, messages: [{ role: 'user', content: 'Was heißt „elastisch“?' }] }, undefined, (t) => grew.push(t)), 'Be brief.|Was heißt „elastisch“?'); assert.equal(grew[0], 'Be br'); assert.deepEqual([used[0].in, used[0].cached, used[0].out, used[0].usd], [15, 5, 2, 0]);
  assert.match(await ai.say(what), /Student: Hi\n\nYou: Hello\n\nStudent: Why\?/); await new Promise((r) => setTimeout(r, 300)); assert.deepEqual(readdirSync(b.work), []);
  const asked = b.calls().filter((c) => c[0] === '--prompt-file'); for (const c of asked) { assert.ok(!c.includes('--yolo') && c.includes('dontAsk') && c.includes('Bash')); assert.ok(b.calls().some((d) => d[0] === 'sessions' && d[2] === c[c.indexOf('--session-id') + 1])); }
  assert.deepEqual((await a.signOut('grok')).plans, {}); assert.equal((await a.relay('grok', '/v1/responses', '', asks('POST', '{}'))).status, 401);
});
test('Grok on a plan: a limit, a lost login and a refusal are told apart', { skip: process.platform === 'win32' }, async () => {
  for (const [said, code] of [['You hit your weekly usage limit', 'limit'], ['Not signed in. To authenticate', 'login'], ['HTTP 403 Forbidden', 'plan'], ['unknown effort', 'odd']]) {
    const b = build(`console.log(JSON.stringify({ type: 'error', message: '${said}' })); process.exit(1)`), ai = connect({ provider: 'grok', base: 'http://m', plan: true }, null, (url, o) => b.grok.ask(o.body)); await assert.rejects(ai.say(what), (e) => e.code === code && e.message.length > 20);
  }
});
test('the app comes in parts and is only handed over when it is whole', async () => {
  const bytes = Buffer.from('the whole app'), sha256 = createHash('sha256').update(bytes).digest('hex'), list = { win: { name: 'Margin-Setup.exe', size: bytes.length, sha256, parts: ['a', 'b'] } };
  const from = (b) => async (url) => (url.endsWith('files.json') ? json(200, list) : new Response(url.endsWith('/a') ? bytes.subarray(0, 5) : b)), steps = [], nav = { userAgent: 'Mozilla/5.0 (Windows NT 10.0)' };
  const file = await fetchApp('win', (s) => steps.push(s), from(bytes.subarray(5))); assert.equal(await file.blob.text(), 'the whole app'); assert.equal(steps.at(-1), 1);
  await assert.rejects(fetchApp('win', undefined, from(bytes.subarray(6)))); await assert.rejects(fetchApp('win', undefined, from(Buffer.from('XXXXXXXX'))));
  const saved = [], d = new AppDownload({ nav, get: from(bytes.subarray(5)), save: (f) => saved.push(f.name), changed() {} }); await d.start(); assert.deepEqual([d.state, saved], ['done', ['Margin-Setup.exe']]);
  const f = new AppDownload({ nav, get: async () => json(404, {}), save: () => assert.fail(), changed() {} }); await f.start(); assert.equal(f.label, 'Try again');
  assert.equal(await kindOf({ userAgent: 'Macintosh' }), 'arm'); assert.equal(await kindOf({ userAgent: 'Macintosh', userAgentData: { getHighEntropyValues: async () => ({ architecture: 'x86' }) } }), 'x86'); assert.deepEqual(['iPhone Mobile', 'Linux; Android 16 Mobile', 'KAIOS Mobile'].map((userAgent) => systemOf({ userAgent })), ['ios', 'android', null]);
  const got = [], phone = new AppDownload({ nav: { userAgent: 'Linux; Android 16 Mobile' }, get: () => assert.fail(), save: (f) => got.push(f.url), changed() {} }); await phone.start(); assert.deepEqual(got, [APK]);
});

/* ---------- any other service ---------- */
const common = (...said) => sse(...said.map((t) => ({ choices: [{ delta: { content: t } }] })), { choices: [{ delta: {}, finish_reason: 'stop' }] }, { choices: [], usage: { prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 900 }, cost: 0.002 } });
test('every common service: the answer arrives without the model’s thoughts, and the key goes to that service only', async () => {
  for (const id of COMMON) {
    const seen = [], used = [], grew = [], site = PROVIDERS[id].site ?? 'https://ai.example.org/v1', ai = connect({ provider: id, key: 'k'.repeat(30), site, models: { quick: 'a', good: 'b', best: 'b' } }, (u) => used.push(u), async (url, o) => { seen.push([url, o]); return common('<think>h', 'm</think>', 'Be', 'cause.'); });
    assert.equal(await ai.say(what, undefined, (t) => grew.push(t)), 'Because.'); assert.deepEqual(grew, ['Be', 'Because.']); assert.equal(seen[0][0], `${site}/chat/completions`); assert.equal(seen[0][1].headers.Authorization, `Bearer ${'k'.repeat(30)}`);
    const b = JSON.parse(seen[0][1].body); assert.equal(b.model, 'b'); assert.equal(b.messages[0].role, 'system'); assert.equal(b.messages.length, 4); assert.deepEqual([used[0].in, used[0].cached, used[0].out, used[0].usd], [1000, 900, 50, 0.002]);
  }
  let head; await connect({ provider: 'custom', key: NO_KEY, site: 'http://localhost:11434/v1', models: { quick: 'a', good: 'a', best: 'a' } }, null, async (_, o) => { head = o.headers; return common('Yes.'); }).say(what); assert.ok(!('Authorization' in head));
});
test('a common service that doesn’t know our settings is asked plainly, and an answer that stops halfway is an error', async () => {
  const link = { provider: 'groq', key: 'k', models: { quick: 'gpt-oss-20b', good: 'gpt-oss-120b', best: 'gpt-oss-120b' } }, bodies = [];
  assert.equal(await connect(link, null, async (_, o) => { const b = JSON.parse(o.body); bodies.push(b); return b.max_tokens ? json(422, { detail: 'Extra inputs are not permitted' }) : common('Yes.'); }).say(what), 'Yes.'); assert.deepEqual(Object.keys(bodies[1]).sort(), ['messages', 'model', 'stream']);
  await assert.rejects(connect(link, null, async () => sse({ choices: [{ delta: { content: 'Half' } }] })).say(what), { code: 'down' }); await assert.rejects(connect(link, null, async () => sse({ error: { code: 402, message: 'Insufficient credits' } })).say(what), { code: 'credit' });
});
test('models are picked from the service’s own list, the newest first', () => {
  assert.deepEqual(suit('openrouter', ['openrouter/auto', 'google/gemini-2.5-flash', 'google/gemini-3.8-flash', 'google/gemini-3.5-flash-lite', 'google/gemini-4-flash-preview']), { quick: 'google/gemini-3.5-flash-lite', good: 'google/gemini-3.8-flash', best: 'google/gemini-3.8-flash' });
  assert.deepEqual(suit('groq', ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']), { quick: 'openai/gpt-oss-20b', good: 'openai/gpt-oss-120b', best: 'openai/gpt-oss-120b' }); assert.equal(suit('custom', ['big', 'my-mini']).best, 'my-mini'); assert.equal(suit('custom', ['only']).quick, 'only'); assert.equal(suit('custom', []), null);
  assert.deepEqual(PROVIDERS.together.ids([{ id: 'a/chat' }, { id: 'b/embed-1' }]), ['a/chat']);
});
test('a key is only taken for a service when it shows whose it is', () => {
  const whose = (key) => Object.keys(PROVIDERS).filter((id) => PROVIDERS[id].looks?.test(key)); assert.deepEqual(whose(`sk-${'a1'.repeat(16)}`), []); assert.deepEqual(whose(`sk-or-v1-${'a'.repeat(64)}`), ['openrouter']); assert.deepEqual(whose(`gsk_${'a'.repeat(52)}`), ['groq']); assert.deepEqual(whose(`sk-${'a'.repeat(20)}T3BlbkFJ${'b'.repeat(20)}`), ['openai']);
});
test('an address is made whole, and must be encrypted unless it is this computer', () => {
  for (const [typed, is] of [['api.example.com', 'https://api.example.com/v1'], ['https://x.org/openai/v1/', 'https://x.org/openai/v1'], ['https://x.org/v1/chat/completions', 'https://x.org/v1'], ['localhost:11434', 'http://localhost:11434/v1'], ['http://x.org/v1', null], ['https://me:pw@x.org', null], ['http://localhost.evil.com', null], ['nonsense', null], ['', null]]) assert.equal(address(typed), is, typed);
});
test('the app sends the key of an own service to the address it was given for, and nowhere else', async () => {
  const sent = [], a = desk(null, async (url, o) => { sent.push([url, o.headers.Authorization]); return json(200, { data: [] }); });
  assert.deepEqual(await a.connect('custom', 'mine', 'http://ai.example.org/v1'), { error: 'key' }); const { ref } = await a.connect('custom', 'mine', 'https://ai.example.org'); assert.equal((await a.relay(ref, '/chat/completions', '', asks('POST', '{}'))).status, 200);
  assert.equal((await a.relay(ref, '/files', '', asks('GET'))).status, 404); assert.deepEqual(sent, [['https://ai.example.org/v1/models', 'Bearer mine'], ['https://ai.example.org/v1/chat/completions', 'Bearer mine']]);
  await a.connect('groq', 'gsk', 'https://elsewhere.org'); assert.equal(sent.at(-1)[0], 'https://api.groq.com/openai/v1/models');
});
test('a free Groq key: requests stay small, the other model takes over, and the daily limit is told apart', async () => {
  const link = { provider: 'groq', key: 'k', models: { quick: 'openai/gpt-oss-20b', good: 'openai/gpt-oss-120b', best: 'openai/gpt-oss-120b' } }, full = (per) => json(429, { error: { message: `Rate limit reached for model on tokens per ${per} (TP${per === 'day' ? 'D' : 'M'}): Limit 8000, Used 7000, Requested 3000.`, type: 'tokens', code: 'rate_limit_exceeded' } }), asked = [];
  const ai = connect(link, null, async (_, o) => { const b = JSON.parse(o.body); asked.push(b); return b.model.includes('120b') ? full('minute') : common('Yes.'); }); assert.equal(await ai.say({ ...what, tier: 'best', task: 'notes' }), 'Yes.'); assert.ok(asked[0].max_tokens < 4000); assert.equal(asked[1].model, 'openai/gpt-oss-20b');
  await assert.rejects(connect(link, null, async () => full('day')).say(what), { code: 'day' });
});
test('everything Margin asks for goes to the cheapest model, and stays small', async () => {
  const asked = [], brain = brainOf({ name: 'AI', say: async (q) => { asked.push(q); return '{}'; } }), said = 'word '.repeat(5000), many = Array(200).fill('a term');
  await brain.notes({ summary: said, segments: [{ id: 's1', time: '0:01', text: 'Demand falls.', isNew: true }] }); await brain.answer({ question: 'Why?', recent: said, summary: said }); await brain.proof({ text: 'Demand falls.', before: said, after: said, about: said, known: many, likely: many });
  assert.ok(asked.every((q) => q.tier === 'quick')); const size = (q) => (q.system + q.messages.map((m) => m.content).join('')).length / 4;
  assert.ok(size(asked[0]) < 2600 && size(asked[1]) < 1100 && size(asked[2]) < 800, asked.map(size).join());
});
test('a ChatGPT plan without the models Margin asks for: one it has is used instead', async () => {
  const asked = [], have = ['gpt-6-sol', 'gpt-5.6-luna', 'codex-auto-review'], get = async (url, o) => { if (url.endsWith('/models')) return json(200, { models: have.map((slug) => ({ slug, visibility: 'list' })) }); const { model } = JSON.parse(o.body); asked.push(model); return have.includes(model) ? ANSWERS.openai('Yes.') : json(400, { detail: `The '${model}' model is not supported when using Codex with a ChatGPT account.` }); };
  const ai = connect({ provider: 'openai', base: 'http://m', plan: true }, null, get); assert.equal(await ai.test(), 'Yes.'); assert.deepEqual(asked, ['gpt-6-luna', 'gpt-5.6-luna']);
});
test('a registration that leads nowhere is not used again', async () => {
  const s = await openai(), a = desk(s); a.data.chatgpt = { host: 'h', client: 'old', email: 'other@example.org' }; a.chatgpt.browse = async (url) => { s.q = Object.fromEntries(new URL(url).searchParams); a.chatgpt.cancel(); };
  assert.equal((await a.signIn()).error, 'cancelled'); assert.equal(s.q.client_id, 'old'); a.chatgpt.browse = s.browse; assert.equal((await a.signIn()).use, 'openai'); assert.equal(s.q.client_id, 'dynamic_agent_client'); assert.ok(!('login_hint' in s.q));
});

/* ---------- several keys, in their order ---------- */
/** Keys k1, k2, … that answer with their number, or fail with the code in `bad`. */
function row(n, bad, services = []) { const asked = [], t = { now: 1e6 }, moves = [], rest = new Map(); const list = Array.from({ length: n }, (_, i) => { const ref = `k${i + 1}`; return { ref, service: services[i] ?? 'gemini', ai: { name: ref, async say() { asked.push(ref); if (bad[ref]) throw failure(bad[ref], 'Gemini'); return ref; } } }; }); return { list, asked, t, moves, rest, ai: inOrder(list, rest, (...m) => moves.push(m), () => t.now) }; }
test('ten keys: the next number takes over when one is used up, and key 1 is used again once it can', async () => {
  const bad = {}, { ai, asked, t, moves } = row(10, bad); assert.equal(await ai.say({}), 'k1'); bad.k1 = 'day'; assert.equal(await ai.say({}), 'k2'); assert.deepEqual(moves, [['k1', 'k2']]); assert.equal(ai.turn, 'k2');
  bad.k2 = 'credit'; bad.k3 = 'key'; assert.equal(await ai.say({}), 'k4'); asked.length = 0; assert.equal(await ai.say({}), 'k4'); assert.deepEqual(asked, ['k4']);
  delete bad.k1; t.now += 3600001; assert.equal(await ai.say({}), 'k1');
});
test('all keys used up: it says so, and when the first of them is back', async () => {
  const { ai, t } = row(3, { k1: 'day', k2: 'busy', k3: 'key' }); await assert.rejects(ai.say({}), (e) => e.code === 'busy' && e.wait === 90000 && /used up/.test(e.message)); t.now += 80000; await assert.rejects(ai.say({}), (e) => e.wait === 10000);
  await assert.rejects(row(2, { k1: 'key', k2: 'key' }).ai.say({}), (e) => e.permanent === true);
});
test('a key isn’t given up for what isn’t its fault', async () => {
  const gone = row(3, { k1: 'offline', k2: 'offline', k3: 'offline' }); await assert.rejects(gone.ai.say({}), { code: 'offline' }); assert.deepEqual(gone.asked, ['k1', 'k2', 'k3']); assert.equal(gone.rest.size, 0);
  const down = row(3, { k1: 'down', k2: 'down' }, ['gemini', 'gemini', 'groq']); assert.equal(await down.ai.say({}), 'k3'); assert.deepEqual(down.asked, ['k1', 'k2', 'k3']); assert.equal(await down.ai.say({}), 'k3'); assert.deepEqual(down.asked, ['k1', 'k2', 'k3', 'k3']); down.t.now += 30001; assert.equal(down.ai.turn, 'k1');
  const many = row(10, Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`k${i + 1}`, 'down']))); await assert.rejects(many.ai.say({}), { code: 'down' }); assert.equal(many.asked.length, 3);
  const no = row(2, { k1: 'declined' }); await assert.rejects(no.ai.say({}), { code: 'declined' }); assert.deepEqual(no.asked, ['k1']);
  const stop = new AbortController(), cut = row(2, {}); cut.list[0].ai.say = async () => { stop.abort(); throw failure('down', 'x'); }; await assert.rejects(cut.ai.say({}, stop.signal)); assert.deepEqual(cut.asked, []);
});
test('the app keeps the keys in their order, and takes over what version 2.2 kept', async () => {
  const a = desk(null, async () => json(200, {})); const refs = []; for (const x of ['1', '2', '3']) refs.push((await a.connect('gemini', `${KEY.gemini}${x}`)).ref); await a.choose('keys');
  await a.order([refs[2], refs[0]]); await a.remove(refs[0]); const b = await new Accounts({ file: a.file, lock: plain }).open(); assert.deepEqual(b.status().keys.map((k) => k.end), ['ccc3', 'ccc2']); assert.equal(b.status().use, 'keys');
  await b.remove(refs[1]); assert.equal((await b.remove(refs[2])).use, null);
  writeFileSync(a.file, plain.encrypt(JSON.stringify({ keys: { claude: KEY.claude, custom: 'mine' }, active: 'custom', site: 'https://ai.example.org/v1' }))); const c = await new Accounts({ file: a.file, lock: plain }).open(), was = c.status(); assert.deepEqual(was.keys.map((k) => [k.id, k.site]), [['custom', 'https://ai.example.org/v1'], ['claude', undefined]]); assert.equal(was.use, 'keys');
  assert.deepEqual((await new Accounts({ file: a.file, lock: plain }).open()).status(), was);
});
test('a key that stays silent is dropped for the next one, and the lecture doesn’t wait for it again', async () => {
  const { ai, list, asked, t } = row(2, {}); list[0].patience = 30; list[0].ai.say = (_, signal) => { asked.push('k1'); return new Promise((_, no) => signal.addEventListener('abort', () => no(signal.reason))); };
  const from = Date.now(); assert.equal(await ai.say({}), 'k2'); assert.ok(Date.now() - from < 1000); assert.equal(await ai.say({}), 'k2'); assert.deepEqual(asked, ['k1', 'k2', 'k2']);
  t.now += 30001; list[0].ai.say = async (_, signal, onText) => { onText('Slo'); await new Promise((r) => setTimeout(r, 80)); return 'slow but talking'; }; assert.equal(await ai.say({}), 'slow but talking');
});
test('a key that keeps being busy is tried less and less often', async () => {
  const { ai, rest, t } = row(2, { k1: 'busy' }); const waits = []; for (let i = 0; i < 7; i++) { await ai.say({}); waits.push(rest.get('k1').until - t.now); t.now = rest.get('k1').until + 1; } assert.deepEqual(waits.map((w) => w / 1000), [90, 180, 360, 720, 1440, 2880, 3600]);
});
