// The connected AI: a login with a plan, or any number of API keys in their order, and how much of it has been used. Draws the "Your AI" dialog.
// On claude.ai there is nothing to connect. On the website the keys stay in this browser. In the apps the app keeps them (window.marginApp).
import { NO_KEY, PROVIDERS, address, connect, failure, inOrder, suit } from './providers.js';
import { brainOf } from './brain.js';
import { dress } from './pick.js';
import { TASKS, Usage, add, dayOf, money, tokens } from './usage.js';

const PLANS = { openai: 'ChatGPT', grok: 'Grok' }, NAMES = Object.keys(PROVIDERS), app = globalThis.marginApp ?? null;
const PAGE = 'https://claude.ai/artifact/XYY9rxZcW5BVwSdK8amgfY';   // Margin on claude.ai, where a Claude subscription can be used

/** `lecture`: hears about usage too. `changed`: another AI answers from now on. */
export function account({ $, el, icon, store, toast, lecture, changed }) {
  // state: { use, plans, keys }. use: what answers, a plan ('openai', 'grok') or 'keys'. keys: [{ ref, id, end }] in their order, on the website with the `key` itself.
  const usage = new Usage(store), rest = new Map(); let fixed = null, state = { use: null, plans: {}, keys: [] }, way = 'openai', busy = null, error = '', joined = null, offer = null, cloud = null, from = '', sure = '', naming = '', full = '', reply = '';
  // full: the plan whose limit is reached, as its service says. reply: its own words for that. joined: what has just been connected. offer: the app for this computer, on the website. from: the service the key is from, once it is known. rest: keys that are used up for now, see inOrder. sure: the key that goes at the next press. naming: the key whose name is being typed.
  /** What else is known of a key: { site, name, models, all, own }. `all`: the models to choose from. `own`: the one the person chose. */
  const more = (k) => { const all = store.get('services', {}); return all[k.ref] ?? all[k.id] ?? {}; }, learn = (ref, facts) => { const all = store.get('services', {}); if (facts) all[ref] = { ...all[ref], ...facts }; else delete all[ref]; store.set('services', all); };
  function used(u) { usage.add(u); lecture().spent(u); drawButton(); if ($('account').open) drawUsage(); }

  /* On the website: the keys, kept for next time, or only until the tab is closed. */
  const session = { get() { try { return JSON.parse(sessionStorage.getItem('margin.keylist')); } catch { return null; } }, set(v) { try { v ? sessionStorage.setItem('margin.keylist', JSON.stringify(v)) : sessionStorage.removeItem('margin.keylist'); } catch { /* they last until the page is reloaded */ } } };
  let remember = true; const NEW = () => `k${Math.random().toString(36).slice(2, 12)}`;
  const keep = (keys, use) => { state = { ...state, keys, use: keys.length ? use ?? state.use ?? 'keys' : null }; const list = keys.map(({ ref, id, key }) => ({ ref, id, key })); store.set('keylist', remember ? list : null); session.set(remember ? null : list); };
  /** Before version 2.3 there was one key for each service, and one service in use. */
  function older() { let short = {}; try { short = JSON.parse(sessionStorage.getItem('margin.keys')) ?? {}; } catch { /* none */ } const all = { ...store.get('keys', {}), ...short }, want = store.get('ai'); store.set('keys', null); store.set('ai', null); return want ? NAMES.filter((id) => all[id]).sort((a, b) => (b === want) - (a === want)).map((id) => ({ ref: NEW(), id, key: all[id] })) : []; }
  async function load() {
    if (app) state = await app.status();
    else { const short = session.get(); remember = !short; keep((short ?? store.get('keylist') ?? older()).map((k) => ({ ...k, end: k.key.slice(-4) })), 'keys'); }
    use(); whole();
  }
  const link = (k) => { const m = more(k); return { provider: k.id, ...(PROVIDERS[k.id].common ? { name: m.name, site: m.site, models: m.own ? { quick: m.own, good: m.own, best: m.own } : m.models } : {}), ...(app ? { base: `./relay/${k.ref}` } : { key: k.key }) }; };
  const plan = (id) => ({ provider: id, base: `./relay/${id}`, plan: true }), usable = () => state.keys.filter((k) => !PROVIDERS[k.id].common || more(k).models);
  let line = null;   // the keys in their order, while they are what answers
  function brain() {
    line = null; if (fixed) return fixed.brain; if (!state.use) return null; if (state.use !== 'keys') return brainOf(watched(state.use));
    const list = usable(); if (!list.length) return null; line = inOrder(list.map((k) => ({ ref: k.ref, service: more(k).site ?? k.id, patience: k.id === 'custom' ? 20000 : 8000, ai: connect(link(k), used) })), rest, turned); return brainOf(line);
  }
  /** What a service answered, word for word, so that it can be passed on when something is wrong there. */
  const words = (e) => [e.said && `“${String(e.said).slice(0, 240)}”`, [e.status, e.own].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  /** The plan's answers, and whether its limit is reached. */
  function watched(id) {
    const ai = connect(plan(id), used), tell = (now, e) => { if (e) reply = words(e); if (full !== now) { full = now; draw(); } };
    return { ...ai, async say(...a) { try { const text = await ai.say(...a); if (full === id) tell(''); return text; } catch (e) { if (e.code === 'limit') tell(id, e); throw e; } } };
  }
  const called = (ref) => { const k = state.keys.find((x) => x.ref === ref); return more(k).title || `API key ${place(ref)}`; };
  const place = (ref) => state.keys.findIndex((k) => k.ref === ref) + 1;
  function turned(was, is) { if (is && ['day', 'credit', 'limit', 'key'].includes(rest.get(was)?.code)) toast(`${called(was)} ${rest.get(was).until === Infinity ? 'doesn’t work any more' : 'is used up'}. ${called(is)} carries on`); draw(); }
  function use() { changed(brain()); draw(); }
  /** The list of a common service's models isn't kept in the Margin account, so it is asked for again. */
  async function whole() { for (const k of state.keys) { const m = more(k); if (PROVIDERS[k.id].common && !m.all?.length && (m.site ?? k.site ?? PROVIDERS[k.id].site)) { try { const l = link(k); l.site ??= k.site; learn(k.ref, { ...(await look(l, m.own, AbortSignal.timeout(20000))), ...(m.models && { models: m.models }) }); if (!m.models) use(); else draw(); } catch { /* the models it is known to have will do */ } } } }

  /** A real question, because a key can be valid and still not be allowed to ask anything. A limit that is reached for now is no reason to refuse. */
  async function tryOut(l) {
    const stop = new AbortController(), late = setTimeout(() => stop.abort(), 40000), end = () => stop.abort(); busy.signal.addEventListener('abort', end);
    try { await connect(l, (u) => usage.add(u)).test(stop.signal); }
    catch (e) { if (busy.signal.aborted) throw e; if (stop.signal.aborted) throw failure('down', l.name ?? PROVIDERS[l.provider].name); if (!e.wait) throw e; return e; } finally { clearTimeout(late); }
    return null;
  }
  /** The common services say themselves which models they have. One that doesn't needs the person to name a model. */
  async function look(l, own, signal = busy.signal) {
    let all = []; try { all = await connect(l).models(signal); } catch (e) { if (!own || e.code === 'key') throw e; }
    const models = suit(l.provider, all) ?? (own ? { quick: own, good: own, best: own } : null); if (!models) throw Object.assign(new Error('This service doesn’t say which models it has. Type the name of one.'), { code: 'name' });
    return { site: l.site, name: l.name ?? PROVIDERS[l.provider].name, models, all: [...new Set([...(own ? [own] : []), ...all])].slice(0, 800), own: own ?? null };
  }
  const whose = (key) => NAMES.find((n) => PROVIDERS[n].looks?.test(key));
  /** Adds one key at the end of the list, once it has answered. */
  async function addOne(id, key, typed, own) {
    const p = PROVIDERS[id], site = p.site ?? typed, name = p.site ? p.name : new URL(site).hostname.replace(/^(api|www)\./, ''), facts = p.common ? { site, name } : {}; let k = { ref: NEW(), id, key, end: key.slice(-4) }, note;
    try {
      if (app) {
        const r = await app.connect(id, key, site); if (r.error) throw r.error === 'twice' ? Object.assign(new Error('This key is already in your list.'), { code: 'twice' }) : failure(r.error, name); state = r.state; k = state.keys.find((x) => x.ref === r.ref);
        try { if (p.common) learn(k.ref, await look({ provider: id, base: `./relay/${k.ref}`, ...facts }, own)); note = await tryOut(link(k)); } catch (e) { learn(k.ref); const s = await app.remove(k.ref); if (!s.error) state = s; throw e; }
      } else {
        if (state.keys.some((x) => x.id === id && x.key === key)) throw Object.assign(new Error('This key is already in your list.'), { code: 'twice' });
        try { if (p.common) learn(k.ref, await look({ provider: id, key, ...facts }, own)); note = await tryOut(link(k)); } catch (e) { learn(k.ref); throw e; }
        keep([...state.keys, k]);
      }
    } catch (e) {
      if (busy?.signal.aborted ?? true) throw e;
      throw Object.assign(e, { said: e.code === 'key' ? `${name} didn’t accept this key. Check that it’s complete and still active, and that the service is right.` : e.code === 'offline' ? (app || p.site ? `Can’t reach ${name}. Check your connection and try again.` : `Can’t reach ${name}. Check the address. Some services also refuse requests from websites; those work in Margin’s app.`) : e.code === 'down' ? `${name} didn’t answer. Try again in a moment.` : e.message });
    }
    if (note) rest.set(k.ref, { code: note.code, until: Date.now() + note.wait }); return { name, note: note?.message ?? '' };
  }
  /** One key, or many at once, in the order they were pasted. */
  async function join(text) {
    const list = [...new Set(text.split(/[\s,;]+/).filter(Boolean))], own = from === 'custom' ? $('aimodel').value.trim() || null : null, site = from === 'custom' ? address($('aisite').value) : null, wrong = (m) => { error = m; draw(); };
    if (from === 'custom' && !list.length) list.push(NO_KEY); if (!list.length) return wrong('Paste a key first.');
    if (list.some((k) => !/^[!-~]{1,400}$/.test(k))) return wrong('That doesn’t look like a key. Copy the whole key and paste it again.');
    const ids = list.map((k) => (from === 'custom' ? 'custom' : (list.length > 1 && whose(k)) || from || whose(k))); if (ids.some((id) => !id)) return wrong(list.length > 1 ? 'Margin doesn’t recognise all of these keys. Choose the service they are from.' : 'Choose the service this key is from.');
    if (from === 'custom' && !site) return wrong('Type the address of the service. It begins with https:// and is in the service’s documentation, often as “base URL”.');
    const mine = (busy = new AbortController()), first = !state.use, bad = []; let good = 0, last = null; error = '';
    for (const [i, key] of list.entries()) {
      mine.step = list.length > 1 ? `Checking ${i + 1} of ${list.length}` : 'Checking'; draw();
      try { last = await addOne(ids[i], key, site, own); good++; } catch (e) { if (mine.signal.aborted) break; bad.push([key, e.said]); }
    }
    if (mine.signal.aborted) return use();
    busy = null; if (good) { if (first && app) await choose('keys'); from = ''; $('aikey').value = bad.map(([k]) => k).join(' '); $('aisite').value = $('aimodel').value = ''; if (first) joined = { name: good > 1 ? `${good} API keys` : last.name, note: good > 1 ? `Notes, answers and corrections now run on key 1. When it’s used up, the next one carries on.` : last.note }; else toast(good > 1 ? `${good} keys added` : `API key ${state.keys.length} added`); }
    error = !bad.length ? '' : list.length === 1 ? bad[0][1] : `${bad.length} of ${list.length} keys ${bad.length === 1 ? 'wasn’t' : 'weren’t'} added. ${bad.slice(0, 3).map(([k, why]) => `…${k.slice(-4)}: ${why}`).join(' ')}`;
    use(); if (good) cloud?.share();
  }
  async function take(change) { const s = await change; if (s.error) { toast(failure('keep').message); return false; } state = s; return true; }
  async function remove(k) {
    if (sure !== k.ref) { sure = k.ref; draw(); return setTimeout(() => { if (sure === k.ref) { sure = ''; draw(); } }, 4000); }
    sure = ''; if (app) { if (!(await take(app.remove(k.ref)))) return; } else keep(state.keys.filter((x) => x.ref !== k.ref)); rest.delete(k.ref); learn(k.ref); joined = null; use(); cloud?.share();
  }
  /** A name of the person's own, such as "Uni account". Without one, the key goes by its service. */
  function rename(k, title) { naming = ''; const t = title.trim().slice(0, 40); if (t !== (more(k).title ?? '')) { learn(k.ref, { ...more(k), title: t || null }); cloud?.share(); } draw(); }
  async function up(k) { const list = [...state.keys], i = list.indexOf(k); if (i < 1) return; [list[i - 1], list[i]] = [list[i], list[i - 1]]; if (app) { if (!(await take(app.order(list.map((x) => x.ref))))) return; } else keep(list); use(); cloud?.share(); }

  /** The person's browser opens, they agree there, and the app hears back. */
  async function signIn(id) {
    const mine = (busy = new AbortController()), name = PLANS[id]; mine.id = id; error = ''; joined = null; draw();
    const r = await app.signIn(id).catch(() => ({ error: 'down' })); if (mine.signal.aborted) return;
    if (r.error) { busy = null; error = { cancelled: '', denied: `${name} didn’t give Margin permission to use your plan. Agree to it on its page, or use an API key.`, install: ['Grok’s login comes with xAI’s free program Grok Build. ', out('https://x.ai/cli', 'Install it'), ', then log in here again.'], timeout: 'Nothing came back from the browser within five minutes. Press the login again, and stay on the page until it says you’re logged in.', offline: `Margin can’t reach ${name}’s login. Check your connection, and whether a firewall or VPN blocks Margin.`, browser: 'Your browser didn’t open. Set a default browser in your system’s settings, then try again.', keep: failure('keep').message }[r.error] ?? `${name} didn’t complete the login${r.said && r.said !== 'down' ? ` (reason: ${r.said})` : ''}. Try once more; Margin starts afresh. If it fails again, use an API key.`; return draw(); }
    state = r; full = ''; let note = ''; try { const e = await tryOut(plan(id)); if (e?.code === 'limit') { full = id; reply = words(e); busy = null; return use(); } note = e?.message ?? ''; } catch (e) {
      if (mine.signal.aborted) return use();
      // The login itself worked. Only when the plan can't be used at all is it given up again.
      if (e.permanent) { state = await app.signOut(id); busy = null; error = `You’re logged in to ${name}, but it can’t be used here. ${e.message}`; return use(); }
      note = `You’re logged in, but the first answer didn’t come: ${e.message}`;
    }
    busy = null; joined = { name, note }; use();
  }
  async function choose(what) { if (app) await take(app.choose(what)); else keep(state.keys, what); }
  /** Asks again after the person has changed something at the service. */
  async function again(id) {
    const mine = (busy = new AbortController()); mine.id = id; error = ''; draw(); let e; try { e = await tryOut(plan(id)); } catch (x) { e = x; } if (mine.signal.aborted) return;
    busy = null; full = e?.code === 'limit' ? id : ''; if (full) reply = words(e); if (!e) joined = { name: PLANS[id], note: '' }; else error = full ? `${id === 'openai' ? 'OpenAI' : 'Grok'} still says the limit is reached.` : e.message; use();
  }
  async function leave(id) { joined = null; full = error = ''; state = await app.signOut(id); toast(`${PLANS[id]} is disconnected.${state.kept ? ' To finish, also remove Margin in ChatGPT under Settings.' : ''}`); use(); }

  /** What goes into the person's Margin account: all keys in their order, on the website with the keys themselves. Null when they should stay in this tab. */
  function portable() { if (fixed || (!app && !remember)) return null; return state.keys.map((k) => { const { site, title, name, models, own } = more(k); return { ...(app ? { ref: k.ref } : { key: k.key }), id: k.id, site, title, name, models, own }; }); }
  /** The keys of the Margin account become the keys here. `merge`: keys that are only here stay as well. Says whether there were any. A login stays as it is. */
  function adopt({ list, state: next, facts, more: extra }, merge) {
    if (fixed) return false;
    if (app) { state = next; for (const { ref, ...f } of facts) { const k = state.keys.find((x) => x.ref === ref); learn(ref, { ...more(k), title: f.title ?? null }); if (f.models) learn(ref, { ...f, own: f.own ?? null, site: state.keys.find((k) => k.ref === ref)?.site ?? PROVIDERS[state.keys.find((k) => k.ref === ref)?.id]?.site }); } }
    else {
      const mine = state.keys, same = (a, b) => a.id === b.id && a.key === b.key, got = list.filter((k) => PROVIDERS[k?.id] && typeof k.key === 'string').map((k) => { const old = mine.find((m) => same(m, k)), ref = old?.ref ?? NEW(); learn(ref, { ...more({ ref, id: k.id }), title: typeof k.title === 'string' ? k.title.slice(0, 40) : null }); if (k.models) learn(ref, { site: k.site, name: k.name, models: k.models, own: k.own ?? null }); return { ref, id: k.id, key: k.key, end: k.key.slice(-4) }; }), left = merge ? mine.filter((m) => !got.some((k) => same(m, k))) : [];
      extra = left.length > 0; remember = true; keep([...got, ...left]);
    }
    use(); whole(); return extra;
  }
  /** Signed out of the Margin account: its keys leave this device. */
  async function forget() { if (app) { for (const k of state.keys) await take(app.remove(k.ref)); } else keep([]); use(); }

  /* ---------- drawing ---------- */
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
  const spare = () => (line?.turn && state.keys.find((k) => k.ref === line.turn)) || usable()[0], label = (k) => more(k).name ?? PROVIDERS[k.id].name;
  const name = () => (fixed ? 'Claude' : state.use === 'keys' ? (spare() ? label(spare()) : 'The AI') : PLANS[state.use] ?? 'The AI'), on = () => Boolean(fixed || state.use);
  /** The services whose use counts: the plan's, or those of all keys. */
  const counted = () => (fixed ? ['claude'] : state.use === 'keys' ? [...new Set(state.keys.map((k) => k.id))] : state.use ? [state.use] : []);
  const sum = (when = '') => counted().map((id) => usage.sum(id, when)).reduce((a, b) => { add(a, b); for (const [t, s] of Object.entries(b.tasks)) a.tasks[t] = a.tasks[t] ? add({ ...a.tasks[t] }, s) : s; return a; }, { n: 0, in: 0, cached: 0, out: 0, usd: 0, tasks: {} });
  function drawButton() {
    const b = $('youai'); b.classList.toggle('unset', !on()); b.querySelector('span').textContent = on() ? name() : 'Connect your AI';
    const n = on() ? sum(dayOf()) : null; b.querySelector('small').textContent = n?.n ? `${tokens(n.in + n.out)} today` : '';
  }
  function draw() { drawButton(); if (!$('account').open) return; drawWho(); drawWays(); drawKeys(); drawUsage(); }
  function drawWho() {
    $('joined').hidden = !joined; if (joined && $('joined').dataset.name !== joined.name) { $('joined').dataset.name = joined.name; $('joined').querySelector('p').textContent = joined.note || `${joined.name} answered a test question. Notes, answers and corrections now run on your account.`; $('joined').querySelector('small').textContent = joined.name; }
    if (!joined) delete $('joined').dataset.name;
    $('who').replaceChildren(...(fixed ? [el('div', { cls: 'on' }, el('div', {}, el('b', { textContent: 'Claude' }), el('small', { textContent: 'Runs on your own Claude account' })))] : on() ? [] : [el('p', { textContent: 'The transcript works without an account. Notes, answers and corrections need one of these.' })]));
  }
  /** Three ways: OpenAI, Claude, API keys. */
  function drawWays() {
    $('pickai').hidden = Boolean(fixed); if (fixed) return;
    for (const b of $('ways').children) { b.setAttribute('aria-pressed', b.dataset.way === way); b.classList.toggle('used', b.dataset.way === 'keys' ? state.use === 'keys' : b.dataset.way === state.use); }
    $('aimsg').replaceChildren(...[].concat(error)); if (error) $('aimsg').scrollIntoView({ block: 'nearest' });
    $('services').hidden = way === 'keys'; $('aiform').hidden = way !== 'keys';
    // Without a special agreement, no company lets a website use a person's plan. ChatGPT and Grok allow it to a program on the computer, Margin's app; Claude only on claude.ai. So here every button says where it leads.
    const button = (text, go, props = {}) => el('button', { type: 'button', cls: 'go', disabled: Boolean(busy), textContent: text, on: go, ...props }), quiet = (text, go) => button(text, go, { cls: 'mini' });
    const card = (title, note, ...acts) => el('div', { cls: 'far' }, el('div', {}, el('b', { textContent: title }), el('small', {}, ...[].concat(note))), el('div', { cls: 'acts' }, ...acts.filter(Boolean)));
    const tall = (c) => { c.classList.add('tall'); return c; };   // the buttons go below a longer text
    const login = (id, title, wants = []) => { const p = state.plans[id]; return p && full === id ? tall(card(title, id === 'openai' ? ['Logged in, but OpenAI says a usage limit is reached. Look at Margin under App limits in ', out('https://chatgpt.com/settings/usage', 'ChatGPT’s usage settings'), '. If there is plenty left, press Disconnect and log in again: Margin then gets a fresh connection.', reply && el('span', { cls: 'reply', textContent: `OpenAI’s answer: ${reply}` })].filter(Boolean) : 'Logged in, but the limit of your Grok plan is reached. Margin keeps checking.', button(busy?.id === id ? 'Checking…' : 'Check again', () => again(id)), quiet('Disconnect', () => leave(id)))) : p ? card(title, [state.use === id ? 'In use' : 'Logged in', p.who ? `, ${p.who}` : ''], state.use !== id && button('Use', async () => { await choose(id); joined = null; use(); }), quiet('Disconnect', () => leave(id)))
      : app ? card(title, ['Log in with your plan.', ...wants], button(busy?.id === id ? 'Waiting…' : 'Log in', () => signIn(id))) : card(title, [`Log in with your plan in Margin’s app${offer?.system === 'ios' ? ' for Android, Windows or Mac. On an iPhone it isn’t possible, but an API key works here' : offer?.system ? '' : ', on Android, Windows or a Mac'}.`], offer?.system && offer.system !== 'ios' && button(offer.label, () => offer.start(), { disabled: offer.state === 'busy' })); };
    const key = (id, title, note) => card(title, note, button('Add key', () => { pick('keys'); from = id; draw(); }));
    const opened = offer?.state === 'done' ? [el('p', { cls: 'first' }, offer.system === 'win' ? 'Open the downloaded file. If Windows warns you, choose More info, then Run anyway. Then log in there.' : 'Open the downloaded file and drag Margin to Applications. If your Mac refuses to open it, allow it under System Settings, Privacy & Security. Then log in there. ',
      ...(offer.system === 'mac' ? [el('button', { type: 'button', cls: 'mini', textContent: offer.kind === 'arm' ? 'I have an older Mac with an Intel chip' : 'I have a Mac with an Apple chip', on: () => offer.start(offer.kind === 'arm' ? 'x86' : 'arm') })] : []))] : [];
    $('services').replaceChildren(...(way === 'openai' ? [login('openai', 'ChatGPT'), ...opened, key('openai', 'OpenAI API key', 'Billed separately from a ChatGPT plan.')]
      : [card('Claude plan', 'Works only inside Claude, where Margin runs too, with its own list of lectures.', el('a', { cls: 'go', href: PAGE, target: '_blank', rel: 'noreferrer', textContent: 'Open in Claude' })), key('claude', 'Claude API key', 'Billed separately from a Claude plan.')]));
    $('grok').hidden = !app || Boolean(app.phone); if (app && !app.phone) $('grok').replaceChildren(login('grok', 'Grok plan', [' Also needs xAI’s free ', out('https://x.ai/cli', 'Grok Build'), '.']));
  }
  /** The keys, numbered in the order they are used, and the field for more. Many keys show whose they are. For the others the person says it; Margin never tries a key at several services. */
  function drawKeys() {
    $('modelrow').hidden = true; if (fixed || way !== 'keys') return;
    const now = state.use === 'keys' && usable().length ? spare().ref : '', time = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const says = (k) => { const r = rest.get(k.ref); return r?.until > Date.now() ? (r.until === Infinity ? 'Doesn’t work any more' : `${r.code === 'busy' ? 'Busy' : 'Used up'}, next try at ${time(r.until)}`) : k.ref === now ? 'In use' : ''; };
    const field = (k) => { let over = false; const end = (keep) => { if (over) return; over = true; f.remove(); rename(k, keep ? f.value : more(k).title ?? ''); }, f = el('input', { type: 'text', value: more(k).title ?? '', placeholder: label(k), maxLength: 40, autocomplete: 'off', ariaLabel: 'Name of this key', onblur: () => end(true) });
      f.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); $('mykeys').querySelectorAll('.name')[place(k.ref) - 1]?.focus(); } }); return f; };
    const tool = (what, label, go, props = {}) => el('button', { type: 'button', cls: 'icon', ariaLabel: label, title: label, disabled: Boolean(busy), on: go, ...props }, icon(what));
    $('mykeys').hidden = !state.keys.length; if (!state.keys.some((k) => k.ref === naming)) naming = '';
    const typing = naming && $('mykeys').querySelector('input');   // what is being typed stays, whatever else changes
    if (!typing) $('mykeys').replaceChildren(...state.keys.map((k, i) => { const s = says(k); return el('li', { cls: k.ref === now ? 'now' : '' }, el('i', { textContent: i + 1 }), el('div', {}, naming === k.ref ? field(k) : el('button', { type: 'button', cls: 'name', title: 'Rename', ariaLabel: `Rename key ${i + 1}, ${more(k).title || label(k)}`, on: () => { naming = k.ref; draw(); const f = $('mykeys').querySelector('input'); f.focus(); f.select(); } }, el('b', { textContent: more(k).title || label(k) }), icon('pen')), el('small', { textContent: [more(k).title ? label(k) : '', k.end && k.end !== NO_KEY ? `…${k.end}` : '', s].filter(Boolean).join('  ') })),
      state.keys.length > 1 ? tool('up', `Use key ${i + 1} earlier`, () => up(k), { disabled: Boolean(busy) || !i }) : null,
      sure === k.ref ? el('button', { type: 'button', cls: 'mini sure', textContent: 'Remove?', on: () => remove(k) }) : tool('trash', `Remove key ${i + 1}`, () => remove(k))); }));
    $('usekeys').hidden = !state.keys.length || state.use === 'keys';
    $('aikey').disabled = $('joinai').disabled = Boolean(busy); $('joinai').lastElementChild.textContent = busy?.step ?? 'Add'; $('joinai').classList.toggle('wait', Boolean(busy?.step));
    $('keep').hidden = Boolean(app); $('keep').lastElementChild.textContent = cloud?.on ? 'Keep my keys in my Margin account' : 'Remember my keys in this browser'; $('keepkey').checked = remember;
    $('aifrom').value = from; $('aifrom').disabled = Boolean(busy); $('fromrow').hidden = !from && !$('aikey').value; $('own').hidden = from !== 'custom'; $('aikey').placeholder = from === 'custom' ? 'Paste your key, if it needs one' : state.keys.length ? 'Paste more keys' : 'Paste a key, or several';
    const p = PROVIDERS[from], google = from === 'gemini' || state.keys.filter((k) => k.id === 'gemini').length > 1;
    $('aihelp').replaceChildren(...(from === 'custom' ? ['For every service that speaks the OpenAI format (“chat completions”). The address and the names of its models are in its documentation.'] : [...(p ? ['Get a key from ', out(p.keys, p.name), '. '] : ['Keys from any AI service work. Margin uses key 1 first, and the next one when it’s used up. ']),
      ...(google ? ['Google counts limits per project, so keys from one project run out together, and its terms forbid getting around the limits. It may use what’s sent with free keys.'] : from === 'groq' ? ['Free keys have a small daily limit.'] : [])]));
    const k = state.keys.find((x) => x.ref === now), m = k && PROVIDERS[k.id].common ? more(k) : {}; $('modelrow').hidden = !m.models || Boolean(joined); if (!m.models) return;
    $('modelrow').querySelector('b').textContent = `Model of key ${place(now)}`; $('modelpick').replaceChildren(el('option', { value: '', textContent: `Automatic: ${m.models.quick}` }), ...[...(m.all ?? [])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map((n) => el('option', { value: n, textContent: n }))); $('modelpick').value = m.own ?? '';
  }
  function pick(w) { if (busy) return; way = w; error = ''; from = ''; joined = null; sure = ''; $('aikey').value = ''; draw(); if (w === 'keys' && matchMedia('(hover:hover)').matches) $('aikey').focus(); }
  function drawUsage() {
    const ids = counted(), all = sum(), show = ids.length && !joined; $('spent').hidden = !show || !all.n; $('clearuse').hidden = !show || !all.n; if (!show || !all.n) return;
    const day = dayOf(), l = lecture(), month = sum(day.slice(0, 7)), sums = [['This lecture', l.segments.length ? l.used ?? { in: 0, out: 0 } : null], ['Today', sum(day)], ['This month', month], ['In all', all]].filter(([, s]) => s);
    $('sums').replaceChildren(...sums.map(([name, s]) => el('div', {}, el('small', { textContent: name }), el('b', { textContent: tokens(s.in + s.out) }), el('span', { textContent: 'tokens' }))));
    const rows = Object.entries(TASKS).map(([k, name]) => [name, month.tasks[k]]).filter(([, s]) => s).sort((a, b) => b[1].in + b[1].out - a[1].in - a[1].out), most = rows[0] ? rows[0][1].in + rows[0][1].out : 1;
    $('tasks').replaceChildren(...rows.map(([name, s]) => { const bar = el('i'); bar.style.setProperty('--w', `${Math.max(1, (s.in + s.out) / most * 100)}%`); return el('div', { title: `${tokens(s.in)} read, ${tokens(s.out)} written, ${s.n} ${s.n === 1 ? 'request' : 'requests'}` }, el('span', { textContent: name }), bar, el('b', { textContent: tokens(s.in + s.out) })); }));
    $('tasksbox').hidden = !rows.length;
    const priced = ids.some((id) => !PROVIDERS[id].common || id === 'openrouter'), whole = ids.every((id) => !PROVIDERS[id].common || id === 'openrouter');
    $('usefine').replaceChildren(...(fixed ? ['Estimated from the length of the texts. ', out('https://claude.ai/settings/usage', 'See what’s left of your plan'), '.'] : state.use === 'openai' ? ['As OpenAI counts them. ', out('https://chatgpt.com/settings/usage', 'See what’s left of your plan'), '.'] : state.use === 'grok' ? ['As Grok counts them. They count towards your Grok plan.']
      : [`As ${ids.length === 1 ? label(state.keys[0]) : 'the services'} count${ids.length === 1 ? 's' : ''} them.${priced ? ` This month that is ${money(month.usd)} at list prices${whole ? '' : ', without the services whose prices Margin doesn’t know'}${ids.includes('gemini') ? '. Free Gemini keys cost nothing' : ''}.` : ''}`]));
  }
  const show = () => { joined = null; error = ''; sure = ''; from = ''; way = state.use === 'openai' || (!state.use && !state.keys.length) ? 'openai' : 'keys'; $('account').showModal(); draw(); };
  $('youai').addEventListener('click', show);
  $('account').addEventListener('close', () => { joined = null; naming = ''; $('aikey').value = ''; if (busy) { busy.abort(); busy = null; app?.cancel(); } });
  $('account').firstElementChild.addEventListener('submit', (e) => { if (e.submitter?.id !== 'joinai') return; e.preventDefault(); if (!busy && way === 'keys') join($('aikey').value.trim()); });
  // Enter in the key field adds the key, instead of pressing the dialog's Done.
  for (const f of ['aikey', 'aisite', 'aimodel']) $(f).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('joinai').click(); } });
  $('aifrom').replaceChildren(el('option', { value: '', textContent: 'Choose' }), ...NAMES.map((id) => el('option', { value: id, textContent: PROVIDERS[id].name }))); dress($('aifrom')); dress($('modelpick'));
  $('aifrom').addEventListener('change', () => { from = $('aifrom').value; error = ''; draw(); if (from === 'custom') $('aisite').focus(); });
  // Several keys come one to a line. A field like this one would run them together, so they are kept apart by spaces.
  $('aikey').addEventListener('paste', (e) => { const text = e.clipboardData?.getData('text') ?? '', list = text.split(/[\s,;]+/).filter(Boolean); if (list.length < 2) return; e.preventDefault(); $('aikey').value = [$('aikey').value.trim(), ...list].filter(Boolean).join(' '); $('aikey').dispatchEvent(new Event('input')); });
  $('aikey').addEventListener('input', () => { const id = whose($('aikey').value.trim().split(/\s+/)[0]); if (id && id !== from) { from = id; error = ''; } draw(); });
  $('modelpick').addEventListener('change', () => { const k = spare(), own = $('modelpick').value || null; for (const x of state.keys) if (x.id === k.id && more(x).site === more(k).site) learn(x.ref, { ...more(x), own }); use(); cloud?.share(); toast(own ? `${own} answers from now on` : 'Margin chooses the model'); });
  for (const b of $('ways').children) b.addEventListener('click', () => pick(b.dataset.way));
  $('usekeys').addEventListener('click', async () => { await choose('keys'); use(); });
  $('keepkey').addEventListener('change', () => { remember = $('keepkey').checked; keep(state.keys); draw(); cloud?.share(!remember); });
  $('clearuse').addEventListener('click', () => { const old = usage.days(); usage.clear(); draw(); toast('Usage cleared', { name: 'Undo', go: () => { store.set('usage', old); draw(); } }); });
  drawButton();
  return { load, show, used, adopt, forget, portable, set cloud(c) { cloud = c; draw(); }, app: Boolean(app), offer(o) { offer = o; draw(); }, /** claude.ai: the viewer's own Claude, or nothing. */ fix(ai) { fixed = { brain: ai ? brainOf(ai) : null }; if (ai) use(); else { fixed = null; changed(null); } }, get name() { return name(); } };
}
