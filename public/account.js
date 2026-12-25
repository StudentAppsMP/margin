// The connected AI: which service, with which key or login, and how much of it has been used. Draws the "Your AI" dialog.
// On claude.ai there is nothing to connect. On the website the key stays in this browser. In the Mac and Windows app the app keeps it (window.marginApp).
import { NO_KEY, PROVIDERS, address, connect, failure, suit } from './providers.js';
import { brainOf } from './brain.js';
import { dress } from './pick.js';
import { TASKS, Usage, add, dayOf, money, tokens } from './usage.js';

/** What a Margin account may be told about an AI: which one, and how to ask it. */
const ABOUT = (id, key, { site, name, models, own } = {}) => ({ id, ...(key && { key }), site, name, models, own });
const NAMES = Object.keys(PROVIDERS), app = globalThis.marginApp ?? null;
const PAGE = 'https://claude.ai/artifact/XYY9rxZcW5BVwSdK8amgfY';   // Margin on claude.ai, where a Claude subscription can be used

/** `lecture`: hears about usage too. `changed`: another AI answers from now on. */
export function account({ $, el, store, toast, lecture, changed }) {
  const usage = new Usage(store); let fixed = null, state = { active: null, on: {} }, picking = false, way = 'login', busy = null, error = '', joined = null, offer = null, cloud = null;   // joined: the service that has just been connected. offer: the app for this computer, on the website.
  // The key: kept for next time, or only until the tab is closed.
  const session = { get() { try { return JSON.parse(sessionStorage.getItem('margin.keys')) ?? {}; } catch { return {}; } }, set(v) { try { sessionStorage.setItem('margin.keys', JSON.stringify(v)); } catch { /* it lasts until the page is reloaded */ } } };
  let keys = {}, from = '';   // from: the service the key is from, once it is known
  /** What else is known of the common services: { id: { site, name, models, all, own } }. `all`: the models to choose from. `own`: the one the person chose. */
  const more = (id) => store.get('services', {})[id] ?? {}, learn = (id, facts) => { const all = store.get('services', {}); if (facts) all[id] = { ...all[id], ...facts }; else delete all[id]; store.set('services', all); };
  function used(u) { usage.add(u); lecture().spent(u); drawButton(); if ($('account').open) drawUsage(); }

  /** Turns what is stored into what is connected. Another service never takes over by itself: that would send the lecture somewhere the person didn't pick. */
  async function load() {
    if (app) state = await app.status();
    else { keys = { ...store.get('keys', {}), ...session.get() }; const on = Object.fromEntries(NAMES.filter((id) => keys[id]).map((id) => [id, { by: 'key' }])), want = store.get('ai'); state = { on, active: on[want] ? want : null }; }
    use();
  }
  const extra = (id, m = more(id)) => (PROVIDERS[id].common ? { name: m.name, site: m.site, models: m.own ? { quick: m.own, good: m.own, best: m.own } : m.models } : {});
  const link = (id, how = state.on[id]) => ({ ...extra(id), provider: id, ...(app ? { base: `./relay/${id}`, plan: how?.by === 'plan' } : { key: keys[id] }) });
  const brain = () => (fixed ? fixed.brain : state.active ? brainOf(connect(link(state.active), used)) : null);
  function use() { changed(brain()); draw(); }

  /** A real question, because a key can be valid and still not be allowed to ask anything. A limit that is reached for now is no reason to refuse. */
  async function tryOut(l) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 40000), end = () => stop.abort(); busy.signal.addEventListener('abort', end);
    try { await connect(l, (u) => usage.add(u)).test(stop.signal); }
    catch (e) { if (busy.signal.aborted) throw e; if (stop.signal.aborted) throw failure('down', l.name ?? PROVIDERS[l.provider].name); if (!e.wait) throw e; return e.message; } finally { clearTimeout(late); }
    return '';
  }
  /** The common services say themselves which models they have. One that doesn't needs the person to name a model. */
  async function look(l, own) {
    let all = []; try { all = await connect(l).models(busy.signal); } catch (e) { if (!own || e.code === 'key') throw e; }
    const models = suit(l.provider, all) ?? (own ? { quick: own, good: own, best: own } : null); if (!models) throw Object.assign(new Error('This service doesn’t say which models it has. Type the name of one.'), { code: 'name' });
    return { site: l.site, name: l.name, models, all: [...new Set([...(own ? [own] : []), ...all])].slice(0, 800), own };
  }
  async function join(key) {
    const id = from, p = PROVIDERS[id], site = p?.site ?? address($('aisite').value), own = id === 'custom' ? $('aimodel').value.trim() || null : null; error = '';
    if (!id) { error = key ? 'Choose the service this key is from.' : 'Paste a key first.'; return draw(); }
    if (!site) { error = 'Type the address of the service. It begins with https:// and is in the service’s documentation, often as “base URL”.'; return draw(); }
    if (id === 'custom') key ||= NO_KEY; else if (!key) { error = 'Paste a key first.'; return draw(); }
    if (!/^[!-~]+$/.test(key)) { error = 'That doesn’t look like a key. Copy the whole key and paste it again.'; return draw(); }
    const mine = (busy = new AbortController()), before = state.active, name = p.site ? p.name : new URL(site).hostname.replace(/^(api|www)\./, ''); draw();
    try {
      let note, facts = p.common ? { site, name } : null;
      if (app) {
        const r = await app.connect(id, key, site); if (r.error) throw failure(r.error, name); state = r;
        try { if (facts) learn(id, await look({ ...link(id), site, name }, own)); note = await tryOut(link(id)); } catch (e) { learn(id); state = await app.disconnect(id); if (before && state.on[before]) state = await app.choose(before); throw e; }
      } else {
        if (facts) facts = await look({ provider: id, key, ...facts }, own);
        note = await tryOut({ provider: id, key, ...(facts ? extra(id, facts) : {}) }); if (facts) learn(id, facts);
        keys[id] = key; const keep = $('keepkey').checked, saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; (keep ? saved : short)[id] = key;
        store.set('keys', saved); session.set(short); state.on[id] = { by: 'key' };
      }
      await choose(id); done(id, note); cloud?.share();
    } catch (e) {
      if (mine.signal.aborted) return;
      error = e.code === 'key' ? `${name} didn’t accept this key. Check that it’s complete and still active, and that the service is right.` : e.code === 'offline' ? (app || PROVIDERS[id].site ? `Can’t reach ${name}. Check your connection and try again.` : `Can’t reach ${name}. Check the address. Some services also refuse requests from websites; those work in Margin’s app.`) : e.code === 'down' ? `${name} didn’t answer. Try again in a moment.` : e.message;
    }
    busy = null; use();
  }
  const done = (id, note = '') => { picking = false; error = ''; $('aikey').value = $('aisite').value = $('aimodel').value = ''; from = ''; joined = { id, note }; };
  /** The person's browser opens, they agree there, and the app hears back. */
  async function signIn(id) {
    const mine = (busy = new AbortController()), plan = named(id, 'plan'); mine.id = id; error = ''; draw();
    const r = await app.signIn(id).catch(() => ({ error: 'down' })); if (mine.signal.aborted) return;
    if (r.error) { busy = null; error = { cancelled: '', denied: `${plan} didn’t give Margin permission to use your plan. Agree to it on its page, or use an API key.`, install: ['Grok’s login comes with xAI’s free program Grok Build. ', out('https://x.ai/cli', 'Install it'), ', then press Grok here again.'], timeout: 'Nothing came back from the browser within five minutes. Press the login again, and stay on the page until it says you’re logged in.', offline: `Margin can’t reach ${plan}’s login. Check your connection, and whether a firewall or VPN blocks Margin.`, browser: 'Your browser didn’t open. Set a default browser in your system’s settings, then try again.', keep: failure('keep').message }[r.error] ?? `${plan} didn’t complete the login${r.said && r.said !== 'down' ? ` (reason: ${r.said})` : ''}. Try once more; Margin starts afresh. If it fails again, use an API key.`; return draw(); }
    state = r; let note = ''; try { note = await tryOut(link(id)); } catch (e) {
      if (mine.signal.aborted) return use();
      // The login itself worked. Only when the plan can't be used at all is it given up again.
      if (e.permanent) { state = await app.disconnect(id); busy = null; error = `You’re logged in to ${plan}, but it can’t be used here. ${e.message}`; return use(); }
      note = `You’re logged in, but the first answer didn’t come: ${e.message}`;
    }
    busy = null; done(id, note); use();
  }
  async function choose(id) { if (app) state = await app.choose(id); else { state.active = id; store.set('ai', id); } }
  async function leave(id) {
    let left = ''; joined = null; const shared = portable()?.id === id;
    if (app) { state = await app.disconnect(id); if (state.kept) left = ' To finish, also remove Margin in ChatGPT under Settings.'; }
    else { delete keys[id]; const saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; store.set('keys', saved); session.set(short); delete state.on[id]; if (state.active === id) { state.active = null; store.set('ai', null); } }
    toast(`${named(id)} is disconnected.${left}`); learn(id); use(); if (shared) cloud?.share(true);
  }

  /** The active AI, if it can go with the person's Margin account: a key can, unless it should be forgotten. A login belongs to its computer. */
  function portable() { const id = state.active; if (fixed || !id || state.on[id]?.by !== 'key' || (!app && !store.get('keys', {})[id])) return null; return ABOUT(id, app ? null : keys[id], more(id)); }
  /** The Margin account has another AI now, or none (null). A login on this computer, and a key that is just being entered, stay. */
  function adopt(facts) {
    if (fixed || busy) return; const plan = state.active && state.on[state.active]?.by === 'plan';
    if (!facts) { const p = portable(); if (!p) return; if (app) app.disconnect(p.id).then((s) => { state = s; learn(p.id); use(); }); else { const saved = store.get('keys', {}); delete saved[p.id]; delete keys[p.id]; store.set('keys', saved); delete state.on[p.id]; state.active = null; store.set('ai', null); learn(p.id); use(); } return; }
    const id = facts.id; if (!PROVIDERS[id]) return; if (PROVIDERS[id].common) learn(id, { site: facts.site, name: facts.name, models: facts.models, own: facts.own ?? null, all: Object.values(facts.models ?? {}).filter((m, n, a) => a.indexOf(m) === n) });
    if (app) { const was = state.active; state = facts.state; if (plan) app.choose(was).then((s) => { state = s; use(); }); }
    else { keys[id] = facts.key; store.set('keys', { ...store.get('keys', {}), [id]: facts.key }); state.on[id] = { by: 'key' }; state.active = id; store.set('ai', id); }
    picking = false; use();
    // The full list of models isn't kept in the account, so it is asked for again.
    if (PROVIDERS[id].common) connect(link(id)).models(AbortSignal.timeout(20000)).then((all) => { learn(id, { all: [...new Set([...(facts.own ? [facts.own] : []), ...all])].slice(0, 800) }); draw(); }, () => {});
  }

  /* ---------- drawing ---------- */
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
  const named = (id, by = state.on[id]?.by) => (id === 'openai' && by === 'plan' ? 'ChatGPT' : more(id).name ?? PROVIDERS[id].name);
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
    $('who').replaceChildren(...(id ? [el('div', { cls: 'on' }, el('div', {}, el('b', { textContent: named(id) }), el('small', { textContent: fixed ? 'Runs on your own Claude account' : how.by === 'plan' ? `Runs on your ${named(id)} plan${how.who ? `, ${how.who}` : ''}` : `Runs on your own ${named(id)} API key` })),
      ...(fixed ? [] : [el('button', { type: 'button', cls: 'mini', textContent: picking ? 'Keep this one' : 'Change', on: () => { picking = !picking; way = 'login'; error = ''; joined = null; draw(); } }), el('button', { type: 'button', cls: 'mini', textContent: 'Disconnect', on: () => leave(id) })]))]
      : [el('p', { textContent: 'The transcript works without an account. AI notes, answers and corrections need an AI account of yours, or an API key from any AI service.' })]));
    const m = id && !fixed && PROVIDERS[id].common ? more(id) : {}, rest = [...(m.all ?? [])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); $('modelrow').hidden = !m.models || fresh || picking;
    if (m.models) { $('modelpick').replaceChildren(el('option', { value: '', textContent: `Automatic: ${m.models.quick}` }), ...rest.map((n) => el('option', { value: n, textContent: n }))); $('modelpick').value = m.own ?? ''; }
  }
  /** Two ways in: a login, or a key. Many keys show whose they are. For the others the person says it; Margin never tries a key at several services. */
  function drawForm() {
    const open = !fixed && (picking || !state.active); $('pickai').hidden = !open; if (!open) return;
    $('bylogin').setAttribute('aria-pressed', way === 'login'); $('bykey').setAttribute('aria-pressed', way === 'key'); $('services').hidden = way !== 'login'; $('aiform').hidden = way !== 'key'; $('aimsg').replaceChildren(...[].concat(error)); if (error) $('aimsg').scrollIntoView({ block: 'nearest' });
    // Without a special agreement, no company lets a website use a person's plan. ChatGPT and Grok allow it to a program on the computer, Margin's app; Claude only on claude.ai. So here every button says where it leads.
    const get = () => (offer?.system ? el('button', { type: 'button', cls: 'go', disabled: offer.state === 'busy', textContent: offer.label, on: () => offer.start() }) : null);
    const card = (name, note, act) => el('div', { cls: 'far' }, el('div', {}, el('b', { textContent: name }), el('small', {}, ...note)), act);
    const button = (text, on, props = {}) => el('button', { type: 'button', cls: 'go', textContent: text, on, ...props }), key = (id) => () => { pick('key'); from = id; draw(); };
    const plan = (id, name, note = []) => card(name, [app ? 'Log in with your plan.' : offer?.system ? 'Log in with your plan in Margin’s app.' : 'Log in with your plan in Margin’s app, on a Mac or Windows computer.', ...note], app ? button(busy?.id === id ? 'Waiting…' : 'Log in', () => signIn(id), { disabled: Boolean(busy) }) : get());
    $('needsapp').hidden = Boolean(app) || way !== 'login';
    $('services').replaceChildren(plan('openai', 'ChatGPT'), plan('grok', 'Grok', [' Also needs xAI’s free ', out('https://x.ai/cli', 'Grok Build'), '.']),
      ...(offer?.state === 'done' ? [el('p', { cls: 'first' }, offer.system === 'win' ? 'Open the downloaded file. If Windows warns you, choose More info, then Run anyway. Then connect your AI in the app.' : 'Open the downloaded file and drag Margin to Applications. If your Mac refuses to open it, allow it under System Settings, Privacy & Security. Then connect your AI in the app. ',
        ...(offer.system === 'mac' ? [el('button', { type: 'button', cls: 'mini', textContent: offer.kind === 'arm' ? 'I have an older Mac with an Intel chip' : 'I have a Mac with an Apple chip', on: () => offer.start(offer.kind === 'arm' ? 'x86' : 'arm') })] : []))] : []),
      card('Claude', ['Claude plans only work inside Claude, where Margin runs too, with its own list of lectures. Or use an API key here.'], el('div', { cls: 'two' }, el('a', { cls: 'go', href: PAGE, target: '_blank', rel: 'noreferrer', textContent: 'Open in Claude' }), button('Enter key', key('claude')))),
      card('Gemini', ['Connects with an API key. Google has free ones.'], button('Enter key', key('gemini'))), card('Groq', ['The fast service at groq.com, not xAI’s Grok. Connects with an API key; there are free ones.'], button('Enter key', key('groq'))), card('Any other AI', ['Mistral, DeepSeek, OpenRouter and more, with an API key.'], button('Enter key', key(''))));
    $('bylogin').textContent = app ? 'Log in' : 'Your account';
    $('aikey').disabled = $('joinai').disabled = Boolean(busy); $('joinai').firstElementChild.nextElementSibling.textContent = busy ? 'Checking' : 'Connect'; $('joinai').classList.toggle('wait', Boolean(busy)); $('keep').hidden = Boolean(app); $('keep').lastElementChild.textContent = cloud?.on ? 'Keep it connected in my Margin account' : 'Remember the key in this browser';
    $('aifrom').value = from; $('aifrom').disabled = Boolean(busy); $('own').hidden = from !== 'custom'; $('aikey').placeholder = from === 'custom' ? 'Paste your key, if it needs one' : 'Paste your key';
    const p = PROVIDERS[from], plans = { claude: 'Claude', openai: 'ChatGPT', grok: 'Grok' }[from];
    $('aihelp').replaceChildren(...(!p ? ['A key from any AI service works. Margin recognises many of them; otherwise choose the service.'] : from === 'custom' ? ['For every service that speaks the OpenAI format (“chat completions”). The address and the names of its models are in its documentation.'] : ['Get a key from ', out(p.keys, p.name), '.', ...(from === 'gemini' ? [' Google has free keys with a daily limit, and may use what’s sent with them to improve its products.'] : from === 'groq' ? [' Free keys have a small daily limit, which a long lecture can use up. Captions carry on either way.'] : plans ? [` It is billed separately from a ${plans} plan.`] : [])]));
    $('others').replaceChildren(...NAMES.filter((id) => state.on[id] && id !== state.active).map((id) => el('button', { type: 'button', cls: 'mini', disabled: Boolean(busy), textContent: `Use ${named(id)}, already connected`, on: async () => { await choose(id); picking = false; error = ''; use(); cloud?.share(); } })));
  }
  function pick(w) { if (busy) return; way = w; error = ''; from = ''; $('aikey').value = ''; draw(); if (w === 'key') $('aikey').focus(); }
  function drawUsage() {
    const id = active(); const show = id && !joined && !(picking && !fixed); $('spent').hidden = !show; $('clearuse').hidden = !show || !usage.sum(id).n; if (!show) return;
    const day = dayOf(), l = lecture(), sums = [['This lecture', l.segments.length ? l.used ?? { in: 0, out: 0, usd: 0 } : null], ['Today', usage.sum(id, day)], ['This month', usage.sum(id, day.slice(0, 7))], ['In all', usage.sum(id)]].filter(([, s]) => s), all = usage.sum(id), pays = paid(id);
    $('sums').replaceChildren(...sums.map(([name, s]) => el('div', {}, el('small', { textContent: name }), el('b', { textContent: tokens(s.in + s.out) }), el('span', { textContent: 'tokens' }))));
    const month = usage.sum(id, day.slice(0, 7)), rows = Object.entries(TASKS).map(([k, name]) => [name, month.tasks[k]]).filter(([, s]) => s).sort((a, b) => b[1].in + b[1].out - a[1].in - a[1].out), most = rows[0] ? rows[0][1].in + rows[0][1].out : 1;
    $('tasks').replaceChildren(...rows.map(([name, s]) => { const bar = el('i'); bar.style.setProperty('--w', `${Math.max(1, (s.in + s.out) / most * 100)}%`); return el('div', { title: `${tokens(s.in)} read, ${tokens(s.out)} written, ${s.n} ${s.n === 1 ? 'request' : 'requests'}` }, el('span', { textContent: name }), bar, el('b', { textContent: tokens(s.in + s.out) })); }));
    $('tasksbox').hidden = !rows.length;
    $('usefine').replaceChildren(...(!all.n ? ['Nothing used yet.'] : fixed ? ['Estimated from the length of the texts. ', out('https://claude.ai/settings/usage', 'See what’s left of your plan'), '.'] : id === 'grok' && !pays ? ['As Grok counts them. They count towards your Grok plan.'] : PROVIDERS[id].common ? [`As ${named(id)} counts them.${id === 'openrouter' ? ` This month that is ${money(usage.sum(id, day.slice(0, 7)).usd)}.` : ''}`] : pays ? [`As ${PROVIDERS[id].name} counts them. This month that is ${money(usage.sum(id, day.slice(0, 7)).usd)} at list prices${id === 'gemini' ? ', or nothing with a free key' : ''}.`] : ['As OpenAI counts them. ', out('https://chatgpt.com/settings/usage', 'See what’s left of your plan'), '.']));
  }
  const show = () => { joined = null; picking = false; way = 'login'; error = ''; if (!state.active && !fixed) picking = true; $('account').showModal(); draw(); };
  $('youai').addEventListener('click', show);
  $('account').addEventListener('close', () => { joined = null; $('aikey').value = ''; if (busy) { busy.abort(); busy = null; app?.cancel(); } });
  $('account').firstElementChild.addEventListener('submit', (e) => { if (e.submitter?.id !== 'joinai') return; e.preventDefault(); if (!busy && way === 'key') join($('aikey').value.trim()); });
  // Enter in the key field connects, instead of pressing the dialog's Done.
  for (const f of ['aikey', 'aisite', 'aimodel']) $(f).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('joinai').click(); } });
  $('aifrom').replaceChildren(el('option', { value: '', textContent: 'Choose' }), ...NAMES.map((id) => el('option', { value: id, textContent: PROVIDERS[id].name }))); dress($('aifrom')); dress($('modelpick'));
  $('aifrom').addEventListener('change', () => { from = $('aifrom').value; error = ''; draw(); if (from === 'custom') $('aisite').focus(); });
  $('aikey').addEventListener('input', () => { const key = $('aikey').value.trim(), id = NAMES.find((n) => PROVIDERS[n].looks?.test(key)); if (id && id !== from) { from = id; error = ''; draw(); } });
  $('modelpick').addEventListener('change', () => { const id = active(), own = $('modelpick').value || null; learn(id, { own }); use(); cloud?.share(); toast(own ? `${own} answers from now on` : 'Margin chooses the model'); });
  $('bylogin').addEventListener('click', () => pick('login')); $('bykey').addEventListener('click', () => pick('key'));
  $('clearuse').addEventListener('click', () => { const old = usage.days(); usage.clear(); draw(); toast('Usage cleared', { name: 'Undo', go: () => { store.set('usage', old); draw(); } }); });
  drawButton();
  return { load, show, used, adopt, portable, carried: () => { const p = portable(); return p ? named(p.id) : ''; }, set cloud(c) { cloud = c; draw(); }, app: Boolean(app), offer(o) { offer = o; draw(); }, /** claude.ai: the viewer's own Claude, or nothing. */ fix(ai) { fixed = { brain: ai ? brainOf(ai) : null }; if (ai) use(); else { fixed = null; changed(null); } }, get name() { const id = active(); return id ? named(id) : 'The AI'; } };
}
