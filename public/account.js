// The connected AI: which service, with which key or login, and how much of it has been used. Draws the "Your AI" dialog.
// On claude.ai there is nothing to connect. On the website the key stays in this browser. In the Mac and Windows app the app keeps it (window.marginApp).
import { PROVIDERS, connect, failure } from './providers.js';
import { brainOf } from './brain.js';
import { TASKS, Usage, add, amount, dayOf, low, money, tokens } from './usage.js';

const NAMES = Object.keys(PROVIDERS), app = globalThis.marginApp ?? null;
const PAGE = 'https://claude.ai/artifact/XYY9rxZcW5BVwSdK8amgfY';   // Margin on claude.ai, where a Claude subscription can be used

/** `tell`: the lecture on screen has to hear about usage too. `changed`: another AI answers from now on. */
export function account({ $, el, store, toast, lecture, changed }) {
  const usage = new Usage(store); let fixed = null, state = { active: null, on: {} }, picking = false, choice = null, busy = null, error = '', entering = false;
  // The key: kept for next time, or only until the tab is closed.
  const session = { get() { try { return JSON.parse(sessionStorage.getItem('margin.keys')) ?? {}; } catch { return {}; } }, set(v) { try { sessionStorage.setItem('margin.keys', JSON.stringify(v)); } catch { /* it lasts until the page is reloaded */ } } };
  let keys = {};
  function used(u) { usage.add(u); if (usage.spend(u.provider, u.usd)) toast(`Your ${PROVIDERS[u.provider].name} credit is running low: ${money(usage.credit(u.provider).left)} left`); lecture().spent(u); drawButton(); if ($('account').open) drawUsage(); }

  /** Turns what is stored into what is connected. Another service never takes over by itself: that would send the lecture somewhere the person didn't pick. */
  async function load() {
    if (app) state = await app.status();
    else { keys = { ...store.get('keys', {}), ...session.get() }; const on = Object.fromEntries(NAMES.filter((id) => keys[id]).map((id) => [id, { by: 'key' }])), want = store.get('ai'); state = { on, active: on[want] ? want : null }; }
    use();
  }
  const link = (id, how = state.on[id]) => (app ? { provider: id, base: `./relay/${id}`, plan: how?.by === 'plan' } : { provider: id, key: keys[id] });
  const brain = () => (fixed ? fixed.brain : state.active ? brainOf(connect(link(state.active), used)) : null);
  function use() { changed(brain()); draw(); }

  async function join(id, key) {
    const p = PROVIDERS[id]; error = '';
    if (!p.looks.test(key)) { error = NAMES.some((n) => n !== id && n !== 'gemini' && PROVIDERS[n].looks.test(key)) ? `That key belongs to another service. ${p.name} keys look like ${p.sample}.` : `That doesn’t look like ${id === 'openai' ? 'an' : 'a'} ${p.name} key. Copy the whole key and paste it again.`; return draw(); }
    busy = new AbortController(); draw();
    try {
      // Asking for the list of models costs nothing and shows whether the key works.
      if (app) { const r = await app.connect(id, key); if (r.error) throw failure(r.error, p.name); state = r; }
      else {
        await connect({ provider: id, key }, null).models(busy.signal);
        keys[id] = key; const keep = $('keepkey').checked, saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; (keep ? saved : short)[id] = key;
        store.set('keys', saved); session.set(short); state.on[id] = { by: 'key' };
      }
      await choose(id); picking = false; choice = null; toast(`${p.name} is connected`);
    } catch (e) { error = e.code === 'key' ? `${p.name} didn’t accept this key. Check that it’s complete and still active.` : e.code === 'offline' ? `Can’t reach ${p.name}. Check your connection and try again.` : e.message; }
    busy = null; use();
  }
  /** The person's browser opens, they agree there, and the app hears back. */
  async function signIn() {
    error = ''; busy = new AbortController(); draw();
    const r = await app.signIn().catch(() => ({ error: 'down' })); busy = null;
    if (r.error) { error = { cancelled: '', denied: 'ChatGPT didn’t give Margin permission to use your plan. Agree to it on ChatGPT’s page, or use an API key.', timeout: 'Nothing came back from the browser. Try again.', keep: failure('keep').message }[r.error] ?? 'The sign-in didn’t work. Try again, or use an API key.'; return draw(); }
    state = r; picking = false; choice = null; toast('ChatGPT is connected'); use();
  }
  async function choose(id) { if (app) state = await app.choose(id); else { state.active = id; store.set('ai', id); } }
  async function leave(id) {
    let left = ''; usage.setCredit(id, null); entering = false;
    if (app) { state = await app.disconnect(id); if (state.kept) left = ' To finish, also remove Margin in ChatGPT under Settings.'; }
    else { delete keys[id]; const saved = store.get('keys', {}), short = session.get(); delete saved[id]; delete short[id]; store.set('keys', saved); session.set(short); delete state.on[id]; if (state.active === id) { state.active = null; store.set('ai', null); } }
    toast(`${PROVIDERS[id].name} is disconnected.${left}`); use();
  }

  /* ---------- drawing ---------- */
  const out = (href, text) => el('a', { href, target: '_blank', rel: 'noreferrer', textContent: text });
  const named = (id) => (id === 'openai' && state.on[id]?.by === 'plan' ? 'ChatGPT' : PROVIDERS[id].name);
  /** Credit only counts where every answer is paid for: not for a plan. */
  const paid = (id) => !fixed && state.on[id]?.by !== 'plan', balance = (id) => (paid(id) ? usage.credit(id) : null);
  const active = () => (fixed ? 'claude' : state.active);
  function drawButton() {
    const id = active(), b = $('youai'); b.classList.toggle('unset', !id); b.querySelector('span').textContent = id ? named(id) : 'Connect your AI';
    const n = id ? usage.sum(id, dayOf()) : null; b.querySelector('small').textContent = id && balance(id) ? `${money(balance(id).left)} left` : n?.n ? `${tokens(n.in + n.out)} today` : '';
  }
  function draw() { drawButton(); if (!$('account').open) return; drawWho(); drawForm(); drawUsage(); }
  function drawWho() {
    const id = active(), how = state.on[id];
    $('who').replaceChildren(...(id ? [el('div', { cls: 'on' }, el('div', {}, el('b', { textContent: named(id) }), el('small', { textContent: fixed ? 'Runs on your own Claude account' : how.by === 'plan' ? `Runs on your ChatGPT plan${how.who ? `, ${how.who}` : ''}` : `Runs on your own ${PROVIDERS[id].name} API key` })),
      ...(fixed ? [] : [el('button', { type: 'button', cls: 'mini', textContent: picking ? 'Keep this one' : 'Change', on: () => { picking = !picking; choice = null; error = ''; draw(); } }), el('button', { type: 'button', cls: 'mini', textContent: 'Disconnect', on: () => leave(id) })]))]
      : [el('p', { textContent: 'Notes, answers and corrections come from an AI account of your own. Captions work without one.' })]));
  }
  function drawForm() {
    const open = !fixed && (picking || !state.active); $('pickai').hidden = !open; if (!open) return;
    $('services').replaceChildren(...NAMES.map((id) => {
      const b = el('button', { type: 'button', disabled: Boolean(busy), on: async () => { error = ''; if (state.on[id] && id !== state.active) { await choose(id); picking = false; return use(); } choice = id; $('aikey').value = ''; draw(); (id === 'openai' && app ? $('signin') : $('aikey')).focus(); } }, el('b', { textContent: id === 'openai' && app ? 'ChatGPT' : PROVIDERS[id].name }), el('small', { textContent: state.on[id] ? (id === state.active ? 'In use' : 'Connected, press to use') : PROVIDERS[id].maker }));
      b.setAttribute('aria-pressed', choice === id); return b;
    }));
    $('aiform').hidden = !choice; if (!choice) return;
    const p = PROVIDERS[choice], plan = choice === 'openai' && app; $('signin').hidden = !plan; $('orkey').hidden = !plan;
    $('signin').disabled = $('aikey').disabled = Boolean(busy); $('signin').textContent = busy && plan ? 'Waiting for your browser…' : 'Continue with ChatGPT';
    $('aikey').placeholder = p.sample; $('aikey').ariaLabel = `${p.name} API key`; $('keep').hidden = Boolean(app);
    $('joinai').firstElementChild.textContent = busy ? 'Checking' : 'Connect'; $('joinai').classList.toggle('wait', Boolean(busy)); $('joinai').disabled = Boolean(busy);
    $('aihelp').replaceChildren(...{
      claude: ['Create a key in the ', out(p.keys, 'Claude Console'), ' and add credit there. Anthropic doesn’t let other apps use a Claude subscription. If you have one, open ', out(PAGE, 'Margin on claude.ai'), ' instead, where it runs on your plan.'],
      openai: app ? ['Using your ChatGPT plan counts towards its limits, which you can set for each app in ChatGPT. A key from the ', out(p.keys, 'OpenAI platform'), ' is paid by use.'] : ['Create a key on the ', out(p.keys, 'OpenAI platform'), ' and add credit there. In the Mac and Windows app you can sign in with ChatGPT instead.'],
      gemini: ['Create a key in ', out(p.keys, 'Google AI Studio'), '. Google has a free tier, and may use what is sent with a free key to improve its products. Google doesn’t offer other apps a sign-in with a Gemini subscription.'],
    }[choice]);
    $('aimsg').textContent = error;
  }
  function drawUsage() {
    const id = active(); const show = id && !(picking && !fixed); $('spent').hidden = !show; $('clearuse').hidden = !show || !usage.sum(id).n; if (!show) return;
    const day = dayOf(), l = lecture(), sums = [['This lecture', l.segments.length ? l.used ?? { in: 0, out: 0, usd: 0 } : null], ['Today', usage.sum(id, day)], ['This month', usage.sum(id, day.slice(0, 7))], ['In all', usage.sum(id)]].filter(([, s]) => s), all = usage.sum(id), pays = paid(id); drawLeft(id);
    $('sums').replaceChildren(...sums.map(([name, s]) => el('div', {}, el('small', { textContent: name }), el('b', { textContent: tokens(s.in + s.out) }), el('span', { textContent: pays ? money(s.usd) : 'tokens' }))));
    const month = usage.sum(id, day.slice(0, 7)), rows = Object.entries(TASKS).map(([k, name]) => [name, month.tasks[k]]).filter(([, s]) => s).sort((a, b) => b[1].in + b[1].out - a[1].in - a[1].out), most = rows[0] ? rows[0][1].in + rows[0][1].out : 1;
    $('tasks').replaceChildren(...rows.map(([name, s]) => { const bar = el('i'); bar.style.setProperty('--w', `${Math.max(1, (s.in + s.out) / most * 100)}%`); return el('div', { title: `${tokens(s.in)} read, ${tokens(s.out)} written, ${s.n} ${s.n === 1 ? 'request' : 'requests'}` }, el('span', { textContent: name }), bar, el('b', { textContent: tokens(s.in + s.out) })); }));
    $('tasksbox').hidden = !rows.length;
    $('usefine').textContent = !all.n ? 'Nothing used yet.' : fixed ? 'Tokens, estimated from the length of the texts, because Claude doesn’t report them here. They count towards your Claude plan.' : pays ? `Tokens as ${PROVIDERS[id].name} counts them, and what they cost at its list prices.${id === 'gemini' ? ' A key on the free tier costs nothing.' : ''} Only this ${app ? 'app' : 'browser'} is counted.` : 'Tokens as OpenAI counts them. They count towards your ChatGPT plan.';
  }
  /** What is left: the balance the person entered, counted down. Plans show theirs only on their own page. */
  function drawLeft(id) {
    const box = $('credit'), p = PROVIDERS[id], c = balance(id); if (box.contains(document.activeElement) && entering && box.dataset.id === id) return;   // not while they are typing
    box.dataset.id = id;
    if (!paid(id)) return box.replaceChildren(el('p', {}, ...(fixed ? ['Claude shows what’s left of your plan only ', out('https://claude.ai/settings/usage', 'on its usage page'), '.'] : ['ChatGPT shows what’s left of your plan only ', out('https://chatgpt.com/settings/usage', 'on its usage page'), '. You can limit Margin’s share there too.'])));
    if (c && !entering) {
      const bar = el('i', { cls: low(c) ? 'low' : '' }); bar.style.setProperty('--w', `${c.had ? c.left / c.had * 100 : 0}%`);
      return box.replaceChildren(el('div', { cls: 'on' }, el('div', {}, el('b', { textContent: c.left ? money(c.left) : '$0.00' }), el('small', { textContent: `of ${money(c.had)} on ${new Date(c.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` })), el('button', { type: 'button', cls: 'mini', textContent: 'Update', on: () => { entering = true; drawLeft(id); box.querySelector('input').focus(); } })), bar,
        el('p', { cls: 'fine' }, 'Counted down from the balance you entered, at list prices. Use of the same account elsewhere isn’t included. ', out(p.balance, 'See the exact balance'), '.'));
    }
    const field = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', maxLength: 12, placeholder: '$5.00', ariaLabel: `${p.name} credit in dollars` }), msg = el('p', { cls: 'wrong', role: 'alert' });
    const save = () => {
      const text = field.value.trim(), n = amount(text); if (text && n === null) { msg.textContent = 'Enter an amount in dollars, such as 5 or 4.50.'; return field.focus(); }
      if (!text && !c) return field.focus();
      entering = false; usage.setCredit(id, text ? n : null); draw();   // an empty field takes the balance away again
    };
    field.addEventListener('focus', () => { entering = true; }); field.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    box.replaceChildren(el('p', {}, `${p.name} doesn’t tell other apps how much credit is left. Enter your balance and Margin counts down from it. `, out(p.balance, 'Look it up'), id === 'gemini' ? '. The free tier has no balance, only daily limits, which AI Studio shows.' : '.'),
      el('div', { cls: 'key' }, field, el('button', { type: 'button', cls: 'go', textContent: 'Save', on: save })), msg);
  }
  const show = () => { entering = false; picking = false; choice = null; error = ''; if (!state.active && !fixed) picking = true; $('account').showModal(); draw(); };
  $('youai').addEventListener('click', show);
  $('account').addEventListener('close', () => { $('aikey').value = ''; if (busy) { busy.abort(); busy = null; app?.cancel(); } });
  $('account').firstElementChild.addEventListener('submit', (e) => { if (e.submitter?.id !== 'joinai') return; e.preventDefault(); if (!busy && choice) join(choice, $('aikey').value.trim()); });
  // Enter in the key field connects, instead of pressing the dialog's Done.
  $('aikey').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('joinai').click(); } });
  $('signin').addEventListener('click', signIn);
  $('clearuse').addEventListener('click', () => { const old = usage.days(); usage.clear(); draw(); toast('Usage cleared', { name: 'Undo', go: () => { store.set('usage', old); draw(); } }); });
  drawButton();
  return { load, show, used, app: Boolean(app), /** claude.ai: the viewer's own Claude, or nothing. */ fix(ai) { fixed = { brain: ai ? brainOf(ai) : null }; if (ai) use(); else { fixed = null; changed(null); } }, get name() { const id = active(); return id ? named(id) : 'The AI'; } };
}
