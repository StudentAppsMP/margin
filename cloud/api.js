// Margin accounts. Runs as a Neon Function next to the database (schema.sql).
// Neon Auth proves whose email address it is, by a code sent there or by Google. Everything after that happens here.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

const { DATABASE_URL, NEON_AUTH_BASE_URL: AUTH, MARGIN_SECRET, SITE, NEON_BRANCH_ID, NEON_FUNCTION_HOST_SUFFIX } = process.env;
const SELF = `https://${NEON_BRANCH_ID}-api${NEON_FUNCTION_HOST_SUFFIX}`, WEB = new URL(SITE).origin, DAYS = 180;
const SQL = `https://${new URL(DATABASE_URL).hostname.replace(/^[^.]+\./, 'api.')}/sql`;
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/, UUID = /^[0-9a-f-]{36}$/;

/** One or several statements, in one transaction. Gives the rows of the last one. */
async function sql(...queries) {
  const r = await fetch(SQL, { method: 'POST', headers: { 'Neon-Connection-String': DATABASE_URL }, body: JSON.stringify({ queries: queries.map(([query, ...params]) => ({ query, params })) }) }), d = await r.json();
  if (!r.ok) throw new Error(`Database: ${d.message}`);
  return d.results.at(-1).rows;
}
/** As one person: row level security shows nobody else's rows. */
const as = (person, query, ...params) => sql(['set local role margin_member'], ["select set_config('margin.person', $1, true)", person], [query, ...params]);
class Refusal extends Error { constructor(status, code) { super(code); Object.assign(this, { status, code }); } }
const no = (status, code) => { throw new Refusal(status, code); };
const hash = (t) => createHash('sha256').update(t).digest('hex'), random = () => randomBytes(32).toString('base64url');
const may = async (who, most, minutes) => (await sql(['select margin.may($1, $2, $3) as ok', hash(who), most, minutes]))[0].ok || no(429, 'often');

/* ---------- the AI connection: encrypted with a key that is not in the database ---------- */
const lock = (person) => Buffer.from(hkdfSync('sha256', MARGIN_SECRET, person, 'margin ai', 32));
function seal(person, text) { const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', lock(person), iv); return Buffer.concat([iv, c.update(text, 'utf8'), c.final(), c.getAuthTag()]).toString('base64'); }
function unseal(person, sealed) { const b = Buffer.from(sealed, 'base64'), d = createDecipheriv('aes-256-gcm', lock(person), b.subarray(0, 12)); d.setAuthTag(b.subarray(-16)); return d.update(b.subarray(12, -16), undefined, 'utf8') + d.final('utf8'); }

/* ---------- signing in ---------- */
const auth = (path, body, cookie) => fetch(AUTH + path, { method: body ? 'POST' : 'GET', headers: { Origin: SELF, ...(body && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) }, ...(body && { body: JSON.stringify(body) }) });
const address = (t) => { const e = typeof t === 'string' ? t.trim().toLowerCase() : ''; return e.length < 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : no(400, 'email'); };
/** One account for each address, however its owner signs in. */
const person = async (email) => (await sql(['insert into margin.person (email) values ($1) on conflict (email) do update set email = excluded.email returning id, email', email.toLowerCase()]))[0];
async function admit(p) { const token = random(); await sql(['insert into margin.session (hash, person) values ($1, $2)', hash(token), p.id]); return { token, email: p.email }; }
/** Google is offered once Margin's own Google client has been entered at Neon. The one Neon lends out is for trying things only. */
let ways = null;
async function google() {
  if (!ways || Date.now() - ways.at > 300000) ways = { at: Date.now(), on: (await sql(['select social_providers as s from neon_auth.project_config limit 1']))[0]?.s?.some?.((p) => p.id === 'google' && p.type !== 'shared' && !p.isShared && Boolean(p.clientId ?? p.client_id)) ?? false };
  return ways.on;
}

const open = {
  'GET /ways': async () => ({ email: true, google: await google() }),
  'POST /code': async ({ email }, ip) => {
    email = address(email); await may(`ip ${ip}`, 40, 60); await may(`send ${email}`, 4, 15);
    const r = await auth('/email-otp/send-verification-otp', { email, type: 'sign-in' }); if (!r.ok) { console.error('send', r.status, await r.text()); no(r.status === 429 ? 429 : 502, r.status === 429 ? 'often' : 'mail'); }
    return {};
  },
  'POST /enter': async ({ email, code, login, secret }) => {
    if (login) {
      if (!UUID.test(login)) no(400, 'code');
      const [l] = await sql(["delete from margin.login where id = $1 and secret = $2 and code = $3 and made > now() - interval '15 minutes' returning person", login, hash(String(secret)), hash(String(code))]); if (!l?.person) no(400, 'code');
      return admit((await sql(['select id, email from margin.person where id = $1', l.person]))[0]);
    }
    email = address(email); await may(`try ${email}`, 12, 15);
    const r = await auth('/sign-in/email-otp', { email, otp: String(code).trim() }), d = await r.json().catch(() => ({}));
    if (r.status >= 500 || r.status === 429) no(502, 'down'); if (!r.ok || !d.user?.email) no(400, /EXPIRED/.test(d.code) ? 'late' : /ATTEMPTS/.test(d.code) ? 'tries' : 'code');
    return admit(await person(d.user.email));
  },
  // The browser goes to Google and comes back with a code. Only who began the sign-in knows the secret that goes with it.
  'POST /google': async ({ back, secret }, ip) => {
    if (!(await google())) no(404, 'google'); if (typeof secret !== 'string' || secret.length < 40) no(400, 'secret'); await may(`ip ${ip}`, 40, 60);
    let to; try { to = new URL(back); } catch { no(400, 'back'); } if (!back.startsWith(SITE) && !LOCAL.test(to.origin)) no(400, 'back');
    const id = crypto.randomUUID(), r = await auth('/sign-in/social', { provider: 'google', callbackURL: `${SELF}/back?login=${id}`, errorCallbackURL: `${SELF}/back?login=${id}`, disableRedirect: true }), d = await r.json().catch(() => ({}));
    if (!d.url) { console.error('google', r.status, d); no(502, 'down'); }
    await sql(["delete from margin.login where made < now() - interval '1 day'"], ['insert into margin.login (id, secret, back, cookie) values ($1, $2, $3, $4)', id, hash(secret), `${to.origin}${to.pathname}`, r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')]);
    return { url: d.url, login: id };
  },
};
async function back(url) {
  const id = url.searchParams.get('login'), key = url.searchParams.get('neon_auth_session_verifier'); if (!UUID.test(id)) no(400, 'code');
  const [l] = await sql(["select back, cookie from margin.login where id = $1 and code is null and made > now() - interval '15 minutes'", id]); if (!l) no(400, 'late');
  let code = '';
  if (key) {
    const r = await auth(`/get-session?neon_auth_session_verifier=${encodeURIComponent(key)}`, null, l.cookie), d = await r.json().catch(() => null);
    if (d?.user?.email && d.user.emailVerified) { code = random(); await sql(['update margin.login set code = $2, person = $3 where id = $1', id, hash(code), (await person(d.user.email)).id]); } else console.error('back', r.status, d?.code);
  }
  // The app on a computer listens on an address of its own and needs to be sent the code. The website reads it from after the #, which no server sees.
  return new Response(null, { status: 302, headers: { Location: `${l.back}${LOCAL.test(new URL(l.back).origin) && l.back.includes('127.0.0.1') ? '?' : '#'}in=${id}.${code}`, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' } });
}

/* ---------- for somebody who is signed in ---------- */
async function who(request) {
  const token = /^Bearer ([\w-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1]; if (!token) no(401, 'session');
  const h = hash(token), [s] = await sql([`select s.person, s.seen < now() - interval '1 day' as old, p.email from margin.session s join margin.person p on p.id = s.person where s.hash = $1 and s.seen > now() - interval '${DAYS} days'`, h]); if (!s) no(401, 'session');
  if (s.old) await sql(['update margin.session set seen = now() where hash = $1', h]);
  return { id: s.person, email: s.email, hash: h };
}
const KINDS = ['lecture', 'course', 'setting'];
const mine = {
  'GET /me': (me) => ({ email: me.email }),
  'POST /sync': async (me, { since, items }) => {
    if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(items) || items.length > 500) no(400, 'items');
    for (const i of items) if (!KINDS.includes(i?.kind) || typeof i.id !== 'string' || !i.id || i.id.length > 80 || !Number.isSafeInteger(i.changed) || !(i.body === null || (typeof i.body === 'string' && i.body.length < 3e6))) no(400, 'items');
    return (await as(me.id, 'select margin.sync($1, $2) as r', since, JSON.stringify(items)))[0].r;
  },
  'GET /ai': async (me) => { const [p] = await sql(['select ai, ai_at from margin.person where id = $1', me.id]); return { at: Number(p.ai_at ?? 0), ai: p.ai ? JSON.parse(unseal(me.id, p.ai)) : null }; },
  'PUT /ai': async (me, { ai }) => { const text = JSON.stringify(ai); if (ai !== null && (typeof ai !== 'object' || text.length > 4000)) no(400, 'ai'); const at = Date.now(); await sql(['update margin.person set ai = $2, ai_at = $3 where id = $1', me.id, ai && seal(me.id, text), at]); return { at }; },
  'POST /out': async (me) => { await sql(['delete from margin.session where hash = $1', me.hash]); return {}; },
  'DELETE /me': async (me) => { await sql(['delete from neon_auth."user" where lower(email) = $1', me.email], ['delete from margin.person where id = $1', me.id]); return {}; },
};

export default async function handler(request) {
  const url = new URL(request.url), from = request.headers.get('origin'), what = `${request.method} ${url.pathname}`;
  const head = { 'Cache-Control': 'no-store', Vary: 'Origin', ...((from === WEB || LOCAL.test(from ?? '')) && { 'Access-Control-Allow-Origin': from, 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE', 'Access-Control-Max-Age': '86400' }) };
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: head });
  try {
    if (what === 'GET /back') return await back(url);
    if (!open[what] && !mine[what]) no(404, 'path');
    const text = request.method === 'GET' ? '' : await request.text(); if (text.length > 12e6) no(413, 'items');
    let body = {}; try { if (text) body = JSON.parse(text) ?? {}; } catch { no(400, 'json'); }
    return Response.json(open[what] ? await open[what](body, (request.headers.get('x-forwarded-for') ?? '').split(',').at(-1).trim()) : await mine[what](await who(request), body), { headers: head });
  } catch (e) {
    if (!(e instanceof Refusal)) console.error(what, e);
    return Response.json({ error: { code: e.code && e instanceof Refusal ? e.code : 'down' } }, { status: e instanceof Refusal ? e.status : 500, headers: head });
  }
}
