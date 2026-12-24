// The connected AI: which service, with which key or login, and how much of it has been used. Draws the "Your AI" dialog.
// On claude.ai there is nothing to connect. On the website the key stays in this browser. In the Mac and Windows app the app keeps it (window.marginApp).
import { PROVIDERS, connect, failure } from './providers.js';
import { brainOf } from './brain.js';
import { TASKS, Usage, add, dayOf, money, tokens } from './usage.js';

const NAMES = Object.keys(PROVIDERS), app = globalThis.marginApp ?? null;
const PAGE = 'https://claude.ai/artifact/XYY9rxZcW5BVwSdK8amgfY';   // Margin on claude.ai, where a Claude subscription can be used

/** `lecture`: hears about usage too. `changed`: another AI answers from now on. */
export function account({ $, el, store, toast, lecture, changed }) {
  const usage = new Usage(store); let fixed = null, state = { active: null, on: {} }, picking = false, way = 'login', busy = null, error = '', joined = null, offer = null;   // joined: the service that has just been connected. offer: the app for this computer, on the website.
  // The key: kept for next time, or only until the tab is closed.
  const session = { get() { try { return JSON.parse(sessionStorage.getItem('margin.keys')) ?? {}; } catch { return {}; } }, set(v) { try { sessionStorage.setItem('margin.keys', JSON.stringify(v)); } catch { /* it lasts until the page is reloaded */ } } };
  let keys = {};
  function used(u) { usage.add(u); lecture().spent(u); drawButton(); if ($('account').open) drawUsage(); }

  /** Turns what is stored into what is connected. Another service never takes over by itself: that would send the lecture somewhere the person didn't pick. */
  async function load() {
    if (app) state = await app.status();
    else { keys = { ...store.get('keys', {}), ...session.get() }; const on = Object.fromEntries(NAMES.filter((id) => keys[id]).map((id) => [id, { by: 'key' }])), want = store.get('ai'); state = { on, active: on[want] ? want : null }; }
    use();
  }
  const link = (id, how = state.on[id]) => (app ? { provider: id, base: `./relay/${id}`, plan: how?.by === 'plan' } : { provider: id, key: keys[id] });
  const brain = () => (fixed ? fixed.brain : state.active ? brainOf(connect(link(state.active), used)) : null);
  function use() { changed(brain()); draw(); }

  /** A real question, because a key can be valid and still not be allowed to ask anything. A limit that is reached for now is no reason to refuse. */
  async function tryOut(l) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 40000), end = () => stop.abort(); busy.signal.addEventListener('abort', end);
    try { await connect(l, (u) => usage.add(u)).test(stop.signal); }
    catch (e) { if (busy.signal.aborted) throw e; if (stop.signal.aborted) throw failure('down', PROVIDERS[l.provider].name); if (!e.wait) throw e; return e.message; } finally { clearTimeout(late); }
    return '';
  }
  async function join(key) {
    const id = NAMES.find((n) => PROVIDERS[n].looks.test(key)), p = PROVIDERS[id]; error = '';
    if (!id) { error = key ? 'That doesn’t look like a key from OpenAI, Claude, Grok or Gemini. Copy the whole key and paste it again.' : 'Paste a key first.'; return draw(); }
    const mine = (busy = new AbortController()), before = state.active; draw();
    try {
      let note;
      if (app) {
        const r = await app.connect(id, key); if (r.error) throw failure(r.error, p.name); state = r;
        try { note = await tryOut(link(id)); } catch (e) { state = await app.disconnect(id); if (before && state.on[before]) state = await app.choose(before); throw e; }
      } else {
        note = await tryOut({ provider: id, key });
        keys[id] = key; const keep = $('keepkey').checked, saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; (keep ? saved : short)[id] = key;
        store.set('keys', saved); session.set(short); state.on[id] = { by: 'key' };
      }
      await choose(id); done(id, note);
    } catch (e) { if (mine.signal.aborted) return; error = e.code === 'key' ? `${p.name} didn’t accept this key. Check that it’s complete and still active.` : e.code === 'offline' ? `Can’t reach ${p.name}. Check your connection and try again.` : e.code === 'down' ? `${p.name} didn’t answer. Try again in a moment.` : e.message; }
    busy = null; use();
  }
  const done = (id, note = '') => { picking = false; error = ''; $('aikey').value = ''; joined = { id, note }; };
  /** The person's browser opens, they agree there, and the app hears back. */
  async function signIn(id) {
    const mine = (busy = new AbortController()), plan = named(id, 'plan'); mine.id = id; error = ''; draw();
    const r = await app.signIn(id).catch(() => ({ error: 'down' })); if (mine.signal.aborted) return;
    if (r.error) { busy = null; error = { cancelled: '', denied: `${plan} didn’t give Margin permission to use your plan. Agree to it on its page, or use an API key.`, install: ['Grok’s login comes with xAI’s free program Grok Build. ', out('https://x.ai/cli', 'Install it'), ', then press Grok here again.'], timeout: 'Nothing came back from the browser. Try again.', keep: failure('keep').message }[r.error] ?? 'The sign-in didn’t work. Try again, or use an API key.'; return draw(); }
    state = r; let note = ''; try { note = await tryOut(link(id)); } catch (e) { if (mine.signal.aborted) return use(); state = await app.disconnect(id); busy = null; error = e.message; return use(); }
    busy = null; done(id, note); use();
  }
  async function choose(id) { if (app) state = await app.choose(id); else { state.active = id; store.set('ai', id); } }
  async function leave(id) {
    let left = ''; joined = null;
    if (app) { state = await app.disconnect(id); if (state.kept) left = ' To finish, also remove Margin in ChatGPT under Settings.'; }
    else { delete keys[id]; const saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; store.set('keys', saved); session.set(short); delete state.on[id]; if (state.active === id) { state.active = null; store.set('ai', null); } }
    toast(`${PROVIDERS[id].name} is disconnected.${left}`); use();
  }

  /* ---------- drawing ---------- */
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
  const named = (id, by = state.on[id]?.by) => (id === 'openai' && by === 'plan' ? 'ChatGPT' : PROVIDERS[id].name);
  const paid = (id) => !fixed && state.on[id]?.by !== 'plan';
  const active = () => (fixed ? 'claude' : state.active);
  function drawButton() {
    const id = active(), b = $('youai'); b.classList.toggle('unset', !id); b.querySelector('span').textContent = id ? named(id) : 'Connect your AI';
    const n = id ? usage.sum(id, dayOf()) : null; b.querySelector('small').textContent = n?.n ? `${tokens(n.in + n.out)} today` : '';
  }
  function draw() { drawButton(); if (!$('account').open) return; drawWho(); drawForm(); drawUsage(); }
  function drawWho() {
    const id = active(), how = state.on[id], fresh = joined && joined.id === id; $('joined').hidden = !fresh;
    if (fresh && $('joined').dataset.id !== id) { $('joined').dataset.id = id; $('joined').querySelector('p').textContent = joined.note || `${named(id)} answered a test question. Notes, answers and corrections now run on your account.`; $('joined').querySelector('small').textContent = named(id); }
    if (!fresh) delete $('joined').dataset.id; $('who').hidden = fresh;
    $('who').replaceChildren(...(id ? [el('div', { cls: 'on' }, el('div', {}, el('b', { textContent: named(id) }), el('small', { textContent: fixed ? 'Runs on your own Claude account' : how.by === 'plan' ? `Runs on your ${named(id)} plan${how.who ? `, ${how.who}` : ''}` : `Runs on your own ${PROVIDERS[id].name} API key` })),
      ...(fixed ? [] : [el('button', { type: 'button', cls: 'mini', textContent: picking ? 'Keep this one' : 'Change', on: () => { picking = !picking; way = 'login'; error = ''; joined = null; draw(); } }), el('button', { type: 'button', cls: 'mini', textContent: 'Disconnect', on: () => leave(id) })]))]
      : [el('p', { textContent: 'The transcript works without an account. AI notes, answers and corrections need your own ChatGPT, Claude, Grok or Gemini account.' })]));
  }
  /** Two ways in: a login, or a key. Whose key it is shows in the key itself, so nobody has to say. */
  function drawForm() {
    const open = !fixed && (picking || !state.active); $('pickai').hidden = !open; if (!open) return;
    $('bylogin').setAttribute('aria-pressed', way === 'login'); $('bykey').setAttribute('aria-pressed', way === 'key'); $('services').hidden = way !== 'login'; $('aiform').hidden = way !== 'key'; $('aimsg').replaceChildren(...[].concat(error));
    const row = (name, note, go, props = {}) => { const link = typeof go === 'string', b = el(link ? 'a' : 'button', { ...(link ? { href: go, target: '_blank', rel: 'noreferrer' } : { type: 'button', on: go }), ...props }, el('b', { textContent: name }), el('small', { textContent: note })); return b; };
    // Without a special agreement, no company lets a website use a person's plan. ChatGPT and Grok allow it to a program on the computer, Margin's app; Claude only on claude.ai. So here every button says where it leads.
    const get = () => (offer?.system ? el('button', { type: 'button', cls: 'go', disabled: offer.state === 'busy', textContent: offer.label, on: () => offer.start() }) : null);
    const card = (name, note, act) => el('div', { cls: 'far' }, el('div', {}, el('b', { textContent: name }), el('small', {}, ...note)), act);
    const plan = (id, name, note, more = '') => (app ? row(name, busy?.id === id ? 'Waiting for your browser…' : note, () => signIn(id), { disabled: Boolean(busy) }) : card(name, [offer?.system ? 'Log in with your plan in Margin’s app.' : 'Log in with your plan in Margin’s app, on a Mac or Windows computer.', ...more], get()));
    $('needsapp').hidden = Boolean(app) || way !== 'login';
    $('services').replaceChildren(plan('openai', 'ChatGPT', 'Uses your ChatGPT plan'), plan('grok', 'Grok', 'Uses your SuperGrok or X Premium plan', [' Also needs xAI’s free ', out('https://x.ai/cli', 'Grok Build'), '.']),
      ...(offer?.state === 'done' ? [el('p', { cls: 'first' }, offer.system === 'win' ? 'Open the downloaded file. If Windows warns you, choose More info, then Run anyway. Then connect your AI in the app.' : 'Open the downloaded file and drag Margin to Applications. If your Mac refuses to open it, allow it under System Settings, Privacy & Security. Then connect your AI in the app. ',
        ...(offer.system === 'mac' ? [el('button', { type: 'button', cls: 'mini', textContent: offer.kind === 'arm' ? 'I have an older Mac with an Intel chip' : 'I have a Mac with an Apple chip', on: () => offer.start(offer.kind === 'arm' ? 'x86' : 'arm') })] : []))] : []),
      ...(app ? [row('Claude', 'Claude plans only work inside Claude. This opens Margin there.', PAGE), row('Gemini', 'Connects with an API key. Google has free ones.', () => pick('key'))]
        : [card('Claude', ['Claude plans only work inside Claude. Margin runs there too, with its own list of lectures.'], el('a', { cls: 'go', href: PAGE, target: '_blank', rel: 'noreferrer', textContent: 'Open in Claude' })), card('Gemini', ['Connects right here with an API key. Google has free ones.'], el('button', { type: 'button', cls: 'go', textContent: 'Enter key', on: () => pick('key') }))]));
    $('bylogin').textContent = app ? 'Log in' : 'Your account';
    $('aikey').disabled = $('joinai').disabled = Boolean(busy); $('joinai').firstElementChild.nextElementSibling.textContent = busy ? 'Checking' : 'Connect'; $('joinai').classList.toggle('wait', Boolean(busy)); $('keep').hidden = Boolean(app);
    $('aihelp').replaceChildren('Get a key from ', out(PROVIDERS.claude.keys, 'Claude'), ', ', out(PROVIDERS.openai.keys, 'OpenAI'), ', ', out(PROVIDERS.grok.keys, 'Grok'), ' or ', out(PROVIDERS.gemini.keys, 'Gemini'), '. Google has free Gemini keys with a daily limit, and may use what’s sent with them to improve its products. For the others, a key is billed separately from a ChatGPT, Claude or Grok plan.' + (app ? ' To use your plan, log in instead.' : ''));
    $('others').replaceChildren(...NAMES.filter((id) => state.on[id] && id !== state.active).map((id) => el('button', { type: 'button', cls: 'mini', disabled: Boolean(busy), textContent: `Use ${named(id)}, already connected`, on: async () => { await choose(id); picking = false; error = ''; use(); } })));
  }
  function pick(w) { if (busy) return; way = w; error = ''; $('aikey').value = ''; draw(); if (w === 'key') $('aikey').focus(); }
  function drawUsage() {
    const id = active(); const show = id && !joined && !(picking && !fixed); $('spent').hidden = !show; $('clearuse').hidden = !show || !usage.sum(id).n; if (!show) return;
    const day = dayOf(), l = lecture(), sums = [['This lecture', l.segments.length ? l.used ?? { in: 0, out: 0, usd: 0 } : null], ['Today', usage.sum(id, day)], ['This month', usage.sum(id, day.slice(0, 7))], ['In all', usage.sum(id)]].filter(([, s]) => s), all = usage.sum(id), pays = paid(id);
    $('sums').replaceChildren(...sums.map(([name, s]) => el('div', {}, el('small', { textContent: name }), el('b', { textContent: tokens(s.in + s.out) }), el('span', { textContent: 'tokens' }))));
    const month = usage.sum(id, day.slice(0, 7)), rows = Object.entries(TASKS).map(([k, name]) => [name, month.tasks[k]]).filter(([, s]) => s).sort((a, b) => b[1].in + b[1].out - a[1].in - a[1].out), most = rows[0] ? rows[0][1].in + rows[0][1].out : 1;
    $('tasks').replaceChildren(...rows.map(([name, s]) => { const bar = el('i'); bar.style.setProperty('--w', `${Math.max(1, (s.in + s.out) / most * 100)}%`); return el('div', { title: `${tokens(s.in)} read, ${tokens(s.out)} written, ${s.n} ${s.n === 1 ? 'request' : 'requests'}` }, el('span', { textContent: name }), bar, el('b', { textContent: tokens(s.in + s.out) })); }));
    $('tasksbox').hidden = !rows.length;
    $('usefine').replaceChildren(...(!all.n ? ['Nothing used yet.'] : fixed ? ['Estimated from the length of the texts. ', out('https://claude.ai/settings/usage', 'See what’s left of your plan'), '.'] : id === 'grok' && !pays ? ['As Grok counts them. They count towards your Grok plan.'] : pays ? [`As ${PROVIDERS[id].name} counts them. This month that is ${money(usage.sum(id, day.slice(0, 7)).usd)} at list prices${id === 'gemini' ? ', or nothing with a free key' : ''}.`] : ['As OpenAI counts them. ', out('https://chatgpt.com/settings/usage', 'See what’s left of your plan'), '.']));
  }
  const show = () => { joined = null; picking = false; way = 'login'; error = ''; if (!state.active && !fixed) picking = true; $('account').showModal(); draw(); };
  $('youai').addEventListener('click', show);
  $('account').addEventListener('close', () => { joined = null; $('aikey').value = ''; if (busy) { busy.abort(); busy = null; app?.cancel(); } });
  $('account').firstElementChild.addEventListener('submit', (e) => { if (e.submitter?.id !== 'joinai') return; e.preventDefault(); if (!busy && way === 'key') join($('aikey').value.trim()); });
  // Enter in the key field connects, instead of pressing the dialog's Done.
  $('aikey').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('joinai').click(); } });
  $('bylogin').addEventListener('click', () => pick('login')); $('bykey').addEventListener('click', () => pick('key'));
  $('clearuse').addEventListener('click', () => { const old = usage.days(); usage.clear(); draw(); toast('Usage cleared', { name: 'Undo', go: () => { store.set('usage', old); draw(); } }); });
  drawButton();
  return { load, show, used, app: Boolean(app), offer(o) { offer = o; draw(); }, /** claude.ai: the viewer's own Claude, or nothing. */ fix(ai) { fixed = { brain: ai ? brainOf(ai) : null }; if (ai) use(); else { fixed = null; changed(null); } }, get name() { const id = active(); return id ? named(id) : 'The AI'; } };
}
