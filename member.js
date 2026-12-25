// The Margin account: signing in with an email address or Google, and the dialog about it. sync.js does the saving.
// On the website the browser keeps the sign-in. In the app the app keeps it, encrypted, and adds it to each request.
import { Sync } from './sync.js';

const HOME = 'https://br-lingering-wind-bhqbo12e-api.compute.c-10.eu-central-1.aws.neon.tech', app = globalThis.marginApp ?? null;
const oops = (code) => Object.assign(new Error(code), { code }), secret = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, (c) => ({ '+': '-', '/': '_', '=': '' })[c]);
const SAY = { email: 'That doesn’t look like an email address.', code: 'That code isn’t right. Check it, or send a new one.', late: 'That code has expired. Send a new one.', tries: 'Too many wrong codes. Send a new one.', often: 'That was a lot of tries. Wait a quarter of an hour, then try again.', mail: 'The email couldn’t be sent. Try again in a moment.', offline: 'Can’t reach Margin. Check your connection and try again.', keep: 'This computer couldn’t keep the sign-in safely. Try again.', google: 'Google isn’t available right now. Use your email address.', cancelled: '', timeout: 'Nothing came back from Google. Try again.' };
const say = (e) => SAY[e.code ?? e] ?? 'That didn’t work. Try again in a moment.';

/** `ai`: the "Your AI" part. `listening()`: a lecture is being recorded. `news()`: something came in from another device. */
export function member({ $, el, store, toast, shelf, courses, open, listening, ai, news, moved }) {
  let me = store.get('member'), step = 'start', email = '', busy = false, error = '', note = '', google = false, state = 'idle', wait = 0, patient = false, quiet = 0;   // state: idle, saving, offline, full
  async function call(path, body, method = body ? 'POST' : 'GET') {
    let r; try { r = await fetch((app ? './relay/margin' : HOME) + path, { method, cache: 'no-store', headers: { ...(body && { 'Content-Type': 'application/json' }), ...(!app && me?.token && { Authorization: `Bearer ${me.token}` }) }, ...(body && { body: JSON.stringify(body) }) }); } catch { throw oops('offline'); }
    const d = await r.json().catch(() => ({})); if (r.ok) return d;
    const code = typeof d.error?.code === 'string' ? d.error.code : 'down'; if (code === 'session' && me) lost(); throw oops(code);
  }
  const sync = new Sync({ store, shelf, courses, call, open }); sync.moved = moved;

  /* ---------- saving ---------- */
  async function save() {
    if (!me) return; clearTimeout(wait); wait = 0; const before = state; state = 'saving'; if (before !== 'full') draw();
    try { const fresh = await sync.run(); if (!me) return; state = 'idle'; if (fresh) news(); await carry(sync.ai ?? 0); }
    catch (e) { if (!me) return; state = e.code === 'full' ? 'full' : 'offline'; if (state === 'full' && before !== 'full') toast('Your Margin account is full. Delete lectures you no longer need'); }
    draw();
  }
  /** Something changed here. While listening, the account gets the lecture every 45 seconds and when it's paused. */
  function soon() { const slow = listening(); if (!me || (wait && (slow || !patient))) return; clearTimeout(wait); patient = slow; wait = setTimeout(save, slow ? 45000 : 3000); }
  function now() { if (me) save(); }
  addEventListener('online', now); document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - quiet > 20000) { quiet = Date.now(); now(); } else if (document.hidden) now(); });
  setInterval(() => { if (!document.hidden && !wait) now(); }, 120000);

  /* ---------- the API keys that go with the account ---------- */
  /** `at`: when the account's keys last changed. They only travel when they did. */
  async function carry(at) {
    const mine = store.get('aiat', 0); if (at === mine) return;
    if (!at) return ai.portable()?.length ? share() : undefined;
    // The first time, the keys that were only here join the ones in the account.
    const got = app ? await app.adopt(!mine) : { list: await call('/ai').then(({ ai: a }) => (a ? a.keys ?? [a] : [])) }; if (!me || got?.error) return;
    const more = ai.adopt(got, !mine); store.set('aiat', at); if (more) await share();
  }
  /** The keys here have changed. A login can't move to another device, and keys that this browser shouldn't keep stay here. `none`: take them out of the account. */
  async function share(none) {
    const keys = none ? [] : ai.portable(); if (!me || !keys) return;
    try { store.set('aiat', (app ? await app.share(keys) : await call('/ai', { ai: keys.length ? { keys } : null }, 'PUT')).at); } catch { /* it still works here */ } draw();
  }

  /* ---------- signing in and out ---------- */
  async function entered(d) {
    const old = store.get('owner'); if (old && old !== d.email) sync.clear();
    if (old !== d.email) store.set('aiat', 0);
    me = { email: d.email, ...(app ? {} : { token: d.token }) }; store.set('member', me); store.set('owner', d.email); step = 'start'; email = ''; error = ''; note = ''; busy = false; draw(); await save();
  }
  /** The account no longer knows this device. What is saved here stays, and goes into the account at the next sign-in. */
  function lost() { me = null; store.set('member', null); state = 'idle'; toast('You’re signed out of Margin. Sign in again to keep saving'); draw(); }
  const attempt = async (f) => { if (busy) return; busy = true; error = ''; draw(); try { await f(); } catch (e) { error = say(e); } busy = false; draw(); };
  const send = () => attempt(async () => { await call('/code', { email }); step = 'code'; $('mcode').value = ''; });
  const enter = () => attempt(async () => entered(await call('/enter', { email, code: $('mcode').value.trim() })));
  const byGoogle = () => attempt(async () => {
    if (app) { const d = await app.google(); if (d.error) throw oops(d.error); return entered(d); }
    if (listening()) throw Object.assign(oops('busy'), {});
    const s = secret(), { url, login } = await call('/google', { back: location.origin + location.pathname, secret: s }); sessionStorage.setItem('margin.login', JSON.stringify({ login, secret: s })); location.assign(url); await new Promise(() => {});
  });
  SAY.busy = 'Pause the lecture first. Google opens in this tab.';
  /** Back from Google: the address carries a code, and this tab the secret that belongs to it. */
  async function back() {
    const m = /^#in=([\w-]+)\.([\w-]*)$/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search);
    let s = null; try { s = JSON.parse(sessionStorage.getItem('margin.login')); sessionStorage.removeItem('margin.login'); } catch { /* it wasn't this tab */ }
    show(); if (s?.login !== m[1] || !m[2]) { error = m[2] ? say('down') : 'You weren’t signed in. Try again, or use your email address.'; return draw(); }
    await attempt(async () => entered(await call('/enter', { login: m[1], code: m[2], secret: s.secret })));
  }
  const out = () => attempt(async () => {
    if (listening()) throw oops('live'); let left = true; try { await sync.run(); left = sync.waiting() > 0; } catch { /* not saved */ }
    if (left) throw oops('unsaved');
    await call('/out', {}).catch((e) => { if (e.code === 'offline') throw e; }); sync.clear(); if (store.get('aiat')) await ai.forget(); for (const k of ['member', 'owner', 'aiat']) store.set(k, null); me = null; note = 'Signed out. Your lectures are in your account.'; news(true);
  });
  Object.assign(SAY, { live: 'Stop the lecture first.', unsaved: 'Not everything is saved yet. Connect to the internet, then sign out.' });
  const erase = () => attempt(async () => { await call('/me', undefined, 'DELETE'); store.set('synced', null); for (const k of ['member', 'owner', 'aiat']) store.set(k, null); me = null; note = 'Your account is deleted. What was on this device is still here.'; });

  /* ---------- drawing ---------- */
  const status = () => ({ saving: 'Saving…', offline: 'Not saved yet. Margin keeps trying', full: 'Your account is full' })[state] ?? 'Saved';
  function draw() {
    const b = $('you'); b.querySelector('span').textContent = me ? me.email : 'Sign in'; b.querySelector('small').textContent = me && state !== 'idle' ? { saving: 'Saving', offline: 'Waiting', full: 'Full' }[state] : ''; b.classList.toggle('unset', !me); if (!$('member').open) return;
    $('min').hidden = Boolean(me); $('mis').hidden = !me; $('mgoogle').hidden = $('mor').hidden = !google || step !== 'start'; $('mstart').hidden = step !== 'start'; $('menter').hidden = step !== 'code';
    $('member-h').textContent = me ? 'Your account' : step === 'code' ? 'Check your email' : 'Your lectures, on every device';
    $('mlead').textContent = step === 'code' ? `We sent a code to ${email}. It comes from auth@mail.myneon.app, so look in your spam folder too.` : 'Sign in to save your lectures, notes and answers in your account. The first time, this makes the account.';
    for (const id of ['mgoogle', 'mnext', 'mdone', 'magain', 'mout', 'mdelete', 'memail', 'mcode']) $(id).disabled = busy; for (const id of ['mnext', 'mdone']) $(id).classList.toggle('wait', busy);
    $('mclose').textContent = me ? 'Done' : 'Not now'; $('mclose').className = me ? 'go' : 'mini'; $('mmsg').textContent = error; $('mnote').textContent = note; $('mnote').hidden = !note;
    if (me) { const n = shelf.list().length, kept = ai.portable()?.length ?? 0; $('mwho').textContent = me.email; $('mstate').textContent = `${status()}${state === 'idle' ? `: ${n} ${n === 1 ? 'lecture' : 'lectures'}` : ''}`; $('mai').textContent = kept ? `${kept === 1 ? 'Your API key is' : `Your ${kept} API keys are`} connected on every device where you sign in.` : 'API keys you add stay connected on every device where you sign in. A login with ChatGPT or Grok stays on its computer.'; }
  }
  function show() { note = ''; error = ''; step = 'start'; if (!$('member').open) $('member').showModal(); draw(); if (!me) call('/ways').then((w) => { google = w.google; draw(); }, () => {}); if (!me && matchMedia('(hover:hover)').matches) $('memail').focus(); else now(); }
  $('you').addEventListener('click', show); $('mgoogle').addEventListener('click', byGoogle); $('magain').addEventListener('click', send); $('mother').addEventListener('click', () => { step = 'start'; error = ''; draw(); $('memail').focus(); });
  $('member').addEventListener('close', () => { if (busy) app?.cancel(); });
  $('member').firstElementChild.addEventListener('submit', (e) => { if (e.submitter?.id === 'mclose') return; e.preventDefault(); if (busy || me) return; if (step === 'code') return enter(); email = $('memail').value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { error = say('email'); return draw(); } send().then(() => { if (step === 'code') $('mcode').focus(); }); });
  $('mcode').addEventListener('input', () => { const v = $('mcode').value.replace(/\D/g, '').slice(0, 6); $('mcode').value = v; if (v.length === 6) enter(); });
  $('mout').addEventListener('click', out);
  const sure = (b, ask, go) => { if (b.classList.contains('sure')) { b.classList.remove('sure'); return go(); } b.classList.add('sure'); note = ask; draw(); setTimeout(() => { b.classList.remove('sure'); if (note === ask) { note = ''; draw(); } }, 5000); };
  $('mdelete').addEventListener('click', () => sure($('mdelete'), 'Press again to delete your account and everything saved in it. This can’t be undone.', erase));
  $('you').hidden = false; draw(); back(); if (me) save();
  return { soon, now, share, gone: (kind, id) => { sync.gone(kind, id); soon(); }, get on() { return Boolean(me); } };
}
