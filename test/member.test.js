import test from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { Member } from '../app/member.js';
import { Accounts } from '../app/accounts.js';

const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
function setup(answers) {
  const accounts = new Accounts({ file: '/nowhere', lock: {} }), seen = []; accounts.write = async () => {};
  const get = async (url, o) => { const what = `${o.method} ${new URL(url).pathname}`; seen.push({ what, token: o.headers.Authorization, body: o.body && JSON.parse(o.body) }); return answers[what](seen.at(-1)); };
  return { accounts, seen, member: new Member({ box: accounts.member, accounts, get, home: 'https://margin.test', browse: async (url) => { member.opened = url; } }) }; let member;
}
test('the page never gets the sign-in, and it is added to what the page asks', async () => {
  const { member, seen, accounts } = setup({ 'POST /enter': () => json({ token: 'T0KEN', email: 'a@b.it' }), 'GET /me': () => json({ email: 'a@b.it' }), 'POST /out': () => json({}) });
  const r = await member.relay('/enter', new Request('https://x/', { method: 'POST', body: '{}' })), text = await r.text(); assert.deepEqual(JSON.parse(text), { email: 'a@b.it' });
  await member.relay('/me', new Request('https://x/')); assert.equal(seen.at(-1).token, 'Bearer T0KEN'); await member.relay('/out', new Request('https://x/', { method: 'POST', body: '{}' })); assert.equal(accounts.member.get(), null);
  assert.equal((await member.relay('/ai', new Request('https://x/'))).status, 404);
});
test('the API keys go into the account and come back on another computer in their order, unseen by the page', async () => {
  let kept; const one = setup({ 'PUT /ai': ({ body }) => { kept = body.ai; return json({ at: 5 }); } }), two = setup({ 'GET /ai': () => json({ at: 5, ai: kept }) });
  one.accounts.data.list = [{ ref: 'k1', id: 'groq', key: 'gsk_one' }, { ref: 'k2', id: 'gemini', key: 'AIzatwo' }]; assert.deepEqual(await one.member.share([{ ref: 'k1', title: 'Uni', name: 'Groq', models: { quick: 'm' } }]), { at: 5 }); assert.deepEqual(kept.keys.map((k) => k.key), ['gsk_one', 'AIzatwo']);
  two.accounts.data.list = [{ ref: 'k9', id: 'claude', key: 'mine' }, { ref: 'k8', id: 'gemini', key: 'AIzatwo' }]; const got = await two.member.adopt(true); assert.doesNotMatch(JSON.stringify(got), /gsk_one|AIzatwo/); assert.equal(got.more, true); assert.equal(got.state.use, 'keys'); assert.deepEqual(two.accounts.data.list.map((k) => k.key), ['gsk_one', 'AIzatwo', 'mine']); assert.equal(two.accounts.data.list[1].ref, 'k8'); assert.equal(got.facts[0].name, 'Groq'); assert.equal(got.facts[0].title, 'Uni');
  await two.member.adopt(false); assert.deepEqual(two.accounts.data.list.map((k) => k.id), ['groq', 'gemini']);
  kept = { id: 'groq', key: 'gsk_old', name: 'Groq' }; await two.member.adopt(false); assert.deepEqual(two.accounts.data.list.map((k) => k.key), ['gsk_old']);
});
test('Google: only the answer to this sign-in counts, and it comes with the secret', async () => {
  const s = setup({ 'POST /google': () => json({ url: 'https://accounts.google.com/x', login: 'abc-1' }), 'POST /enter': ({ body }) => json(body.code === 'good' ? { token: 'T', email: 'g@b.it' } : {}, body.code === 'good' ? 200 : 400) });
  const visit = (at, q) => new Promise((ok) => { request(at + q, (r) => { r.resume(); ok(r.statusCode); }).end(); });
  let back; s.member.browse = async () => { back = s.seen[0].body.back; setTimeout(async () => { assert.equal(await visit(back, '?in=other.good'), 404); await visit(back, '?in=abc-1.good'); }, 20); };
  assert.deepEqual(await s.member.google(), { email: 'g@b.it' }); assert.match(back, /^http:\/\/127\.0\.0\.1:\d+\/$/); assert.equal(s.seen.at(-1).body.secret, s.seen[0].body.secret);
});
