// The AI services a person can connect, each with their own login or key: Claude, OpenAI and Grok. Gemini is ready too, but not offered: take away its `off` to bring it back.
// The page talks to the service directly. In the Mac and Windows app the request goes through the app, which adds the key, so the page never sees it.

const PER = 1e6;
/** OpenAI's way of asking, which xAI uses as well. `effort`: how long to think. */
const responses = ({ model, system, messages, max, plan }, effort) => ({ path: '/v1/responses', body: { model, store: false, stream: true, instructions: system, input: messages.map((m) => ({ role: m.role, content: m.content })), reasoning: { effort }, ...(plan ? {} : { max_output_tokens: max }) } });
function readResponses(e, out) {
  if (e.type === 'response.output_text.delta') out.text += e.delta;
  if (e.type === 'response.refusal.delta') out.end = 'declined';
  const r = e.response, u = r?.usage; if (u) { out.in = u.input_tokens ?? 0; out.cached = u.input_tokens_details?.cached_tokens ?? 0; out.out = u.output_tokens ?? 0; }
  if (e.type === 'response.completed') out.end ??= 'ok';
  if (e.type === 'response.incomplete') out.end = r?.incomplete_details?.reason === 'content_filter' ? 'declined' : 'cut';
  if (e.type === 'response.failed' || e.type === 'error') { const why = r?.error ?? e.error ?? e; out.error = code(why.code) ?? 'down'; out.said = why.message; }
}
/** `models`: quick for what has to be there at once, good for judgement and the chat, best for the notes. Prices are dollars for a million tokens: read, read from cache, written.
 * `patience`: how long to wait for the first word before a lighter model takes over. `pace`: how often the notes are renewed, where that differs. */
export const PROVIDERS = {
  claude: {
    name: 'Claude', maker: 'Anthropic', site: 'https://api.anthropic.com', keys: 'https://platform.claude.com/settings/keys', sample: 'sk-ant-…', looks: /^sk-ant-\S{20,}$/,
    models: { quick: 'claude-haiku-5-5', good: 'claude-sonnet-5-6', best: 'claude-opus-5-6' },
    prices: { 'claude-haiku-5-5': [0.1, 0.01, 0.5], 'claude-sonnet-5-6': [2, 0.1, 10], 'claude-opus-5-6': [4, 0.2, 20] },
    list: '/v1/models?limit=100', ids: (r) => r.data?.map((m) => m.id),
    head: (key) => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }),
    ask: ({ model, tier, system, messages, max }) => ({
      path: '/v1/messages',
      // If a safety check declines a harmless lecture, another Claude model answers instead. The fastest model has no such stand-in.
      head: tier === 'quick' ? {} : { 'anthropic-beta': 'server-side-fallback-2026-07-01' },
      body: { model, max_tokens: max, stream: true, system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], messages: messages.map((m) => ({ role: m.role, content: m.content })), output_config: { effort: tier === 'best' ? 'medium' : 'low' }, ...(tier === 'quick' ? { thinking: { type: 'disabled' } } : { fallbacks: 'default' }) },
    }),
    read(e, out) {
      if (e.type === 'content_block_delta' && e.delta?.type === 'text_delta') out.text += e.delta.text;
      if (e.type === 'message_start') { const u = e.message?.usage ?? {}; out.cached = u.cache_read_input_tokens ?? 0; out.written = u.cache_creation_input_tokens ?? 0; out.in = (u.input_tokens ?? 0) + out.written + out.cached; }
      if (e.type === 'message_delta') { out.out = e.usage?.output_tokens ?? out.out; const s = e.delta?.stop_reason; if (s) out.end = s === 'end_turn' ? 'ok' : s === 'refusal' ? 'declined' : 'cut'; }
      if (e.type === 'error') { out.error = e.error?.type === 'overloaded_error' ? 'busy' : 'down'; out.said = e.error?.message; }
    },
  },
  openai: {
    name: 'OpenAI', maker: 'GPT models', site: 'https://api.openai.com', keys: 'https://platform.openai.com/api-keys', sample: 'sk-…', looks: /^sk-(?!ant-)\S{20,}$/,
    models: { quick: 'gpt-6-luna', good: 'gpt-6.1-terra', best: 'gpt-6.2-sol' }, patience: 12000,
    prices: { 'gpt-6-luna': [0.1, 0.01, 0.5], 'gpt-6.1-terra': [1, 0.05, 5], 'gpt-6.2-sol': [2, 0.1, 10] },
    list: '/v1/models', ids: (r) => (r.data ?? r.models)?.filter((m) => !m.visibility || m.visibility === 'list').map((m) => m.slug ?? m.id),
    head: (key) => ({ Authorization: `Bearer ${key}` }),
    // Only the lighter models can answer without thinking first.
    ask: (q) => responses(q, q.tier === 'quick' && /luna|terra/.test(q.model) ? 'none' : 'low'),
    read: readResponses,
  },
  gemini: {
    off: true, name: 'Gemini', maker: 'Google', site: 'https://generativelanguage.googleapis.com', keys: 'https://aistudio.google.com/apikey', sample: 'AI Studio key', looks: /^(AIza|AQ\.)[\w.-]{20,}$/,
    models: { quick: 'gemini-3.5-flash-lite', good: 'gemini-3.5-flash-lite', best: 'gemini-3.8-flash' }, patience: 7000, pace: { words: 60, gap: 25000 },
    // The price of 3.8 Flash doubles with the new year.
    get prices() { const n = Date.now() < Date.UTC(2027, 0, 1) ? 1 : 2; return { 'gemini-3.5-flash-lite': [0.3, 0.03, 2.5], 'gemini-3.8-flash': [0.75 * n, 0.075 * n, 3.75 * n] }; },
    list: '/v1beta/models?pageSize=200', ids: (r) => r.models?.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace('models/', '')),
    head: (key) => ({ 'x-goog-api-key': key }),
    ask: ({ model, tier, system, messages, max, json }) => ({
      path: `/v1beta/models/${model}:streamGenerateContent?alt=sse`,
      body: { store: false, systemInstruction: { parts: [{ text: system }] }, contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: max, ...(json ? { responseMimeType: 'application/json' } : {}), thinkingConfig: { thinkingLevel: tier === 'quick' && model.includes('lite') ? 'MINIMAL' : 'LOW' } } },
    }),
    read(e, out) {
      const c = e.candidates?.[0], u = e.usageMetadata; for (const p of c?.content?.parts ?? []) if (p.text && !p.thought) out.text += p.text;
      if (u) { out.in = u.promptTokenCount ?? 0; out.cached = u.cachedContentTokenCount ?? 0; out.out = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0); }
      if (e.promptFeedback?.blockReason) out.end = 'declined'; else if (c?.finishReason) out.end = c.finishReason === 'STOP' ? 'ok' : c.finishReason === 'MAX_TOKENS' ? 'cut' : 'declined';
      if (e.error) { out.error = diagnose(e.error.code, e); out.said = e.error.message; }
    },
  },
  grok: {
    name: 'Grok', maker: 'xAI', site: 'https://api.grok.com', keys: 'https://console.x.ai', sample: 'xai-…', looks: /^xai-\S{20,}$/,
    models: { quick: 'grok-4.3', good: 'grok-4.3', best: 'grok-4.7' }, patience: 12000,
    prices: { 'grok-4.3': [1.25, 0.2, 2.5], 'grok-4.7': [2, 0.5, 6] },
    list: '/v1/models', ids: (r) => r.data?.map((m) => m.id),
    head: (key) => ({ Authorization: `Bearer ${key}` }),
    ask: (q) => responses(q, q.tier === 'quick' && q.model.includes('4.3') ? 'none' : 'low'),
    read: readResponses,
  },
};
const LIMIT = { quick: 1500, good: 5000, best: 16000 };   // the longest answer, thinking included

/* ---------- what can go wrong, in words ---------- */
const WORDS = {
  key: (n) => [`${n} refused the key. Connect it again under Your AI.`, { permanent: true }],
  credit: (n) => [n === 'OpenAI' ? 'OpenAI accepts this key but won’t answer, because the account behind it has no API credit. A ChatGPT subscription doesn’t include any. In the Mac and Windows app you can log in with ChatGPT instead.' : `${n} accepts this key but won’t answer, because the account behind it has no credit.`, { permanent: true }],
  scope: (n) => [`This ${n} key isn’t allowed to ask the models. Create one with all permissions and connect it under Your AI.`, { permanent: true }],
  day: (n) => [`Today’s free requests at ${n} are used up. More come every day; captions carry on.`, { wait: 900000 }],
  odd: (n, said) => [`${n} turned the request down${said ? `: “${said.length > 180 ? `${said.slice(0, 180)}…` : said}”` : '.'}`, {}],
  limit: (n) => [n === 'Grok' ? 'You’ve reached the limit of your Grok plan. Captions carry on.' : 'You’ve reached a limit of your ChatGPT plan. Look under Usage in ChatGPT’s settings. Captions carry on.', { permanent: true }],
  login: (n) => [`You’re not logged in to ${n} any more. Connect it again under Your AI.`, { permanent: true }],
  plan: (n) => [`Your ${n === 'OpenAI' ? 'ChatGPT' : n} plan can’t be used in other apps. Connect an API key instead, under Your AI.`, { permanent: true }],
  model: (n) => [`Your ${n} account can’t use the models Margin needs.`, { permanent: true }],
  region: (n) => [`${n} isn’t available for your account or country.`, { permanent: true }],
  busy: (n) => [`${n} is busy, or your account’s limit per minute is reached. Trying again in a minute; captions carry on.`, { wait: 60000 }],
  declined: (n) => [`${n} skipped this passage. It will pick up with the next one.`, {}],
  keep: () => ['This computer has no safe place to keep the key, so it wasn’t saved.', { permanent: true }],
  offline: (n) => [`Can’t reach ${n}. Check your connection; captions carry on.`, {}],
  down: (n) => [`${n} didn’t answer. Trying again shortly; captions carry on.`, {}],
  cut: (n) => [`${n}’s answer was cut off. Trying again shortly.`, {}],
};
export const failure = (kind, name, said) => { const [m, extra] = (WORDS[kind] ?? WORDS.down)(name, said); return Object.assign(new Error(m), { code: kind, ...extra }); };
/** What a service's own error code means here. */
const code = (c) => ({ insufficient_quota: 'credit', credit_balance_too_low: 'credit', subscription_sharing_usage_limit_exceeded: 'limit', subscription_sharing_usage_unavailable: 'busy', subscription_sharing_user_not_eligible: 'plan', subscription_sharing_user_unavailable: 'busy', subscription_sharing_v2_user_not_eligible: 'plan', invalid_api_key: 'key', signed_out: 'login', plan_limit: 'limit', plan_refused: 'plan', odd: 'odd', offline: 'offline', model_not_found: 'model', missing_scope: 'scope', rate_limit_exceeded: 'busy', unsupported_country_region_territory: 'region' })[c];
export function diagnose(status, body = {}) {
  const e = typeof body.error === 'string' ? { message: body.error } : body.error ?? {}, said = `${e.message ?? ''} ${JSON.stringify(e.details ?? '')}`, known = code(e.code) ?? code(e.type); if (known) return known;
  if (status === 402 || /(no|any|all available|purchase) credits|credit balance/i.test(said) || (/billing/i.test(said) && status !== 429)) return 'credit';
  if (/API_KEY_INVALID|api key not valid|api key expired|incorrect api key/i.test(said)) return 'key';
  if (/missing scopes|insufficient permissions/i.test(said)) return 'scope';
  if (/location is not supported|country/i.test(said)) return 'region';
  if (status === 429 && /PerDay/i.test(said)) return 'day';
  return status === 401 || status === 403 ? 'key' : status === 404 ? 'model' : status === 429 || status === 503 || status === 529 ? 'busy' : status === 400 || status === 422 ? 'odd' : 'down';
}

/* ---------- asking ---------- */
/** Reads the events of an answer as they arrive. */
export async function events(stream, each) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader(); let rest = '';
  const line = (l) => { if (!l.startsWith('data:')) return; const d = l.slice(5).trim(); if (!d || d === '[DONE]') return; let e; try { e = JSON.parse(d); } catch { return; } each(e); };
  try { for (;;) { const { value, done } = await reader.read(); if (done) break; const lines = (rest + value).split(/\r?\n/); rest = lines.pop(); lines.forEach(line); } line(rest); } finally { reader.cancel().catch(() => {}); }
}
/** What an answer cost at the service's list price, in dollars. Putting something in the cache costs a quarter more than reading it. Null when the price isn't known. */
export function cost(id, model, { in: read, cached, written = 0, out }) { const p = PROVIDERS[id]?.prices[model]; return p ? ((read - cached + written / 4) * p[0] + cached * p[1] + out * p[2]) / PER : null; }

/**
 * A connected service. `link`: { provider, key } on the website; { provider, base, plan } in the app, where the app itself adds the login.
 * say({ task, tier, system, messages }, signal, onText) gives the text. used(...) hears what each answer took.
 */
export function connect(link, used, get = fetch, now = Date.now) {
  const id = link.provider, p = PROVIDERS[id], base = link.base ?? p.site, own = link.key ? p.head(link.key) : {};
  const instead = {}, plainly = new Set(), resting = {}; let free = false;   // models that stand in for others, models that don't take our settings, models whose limit is reached and until when
  const send = async (path, init) => { try { return await get(base + path, init); } catch (e) { if (init.signal?.aborted) throw e; throw failure('offline', p.name); } };
  const refused = async (r) => { const b = await r.json().catch(() => ({})), body = Array.isArray(b) ? b[0] : b; return Object.assign(failure(diagnose(r.status, body), p.name, body?.error?.message ?? (typeof body?.error === 'string' ? body.error : '')), { status: r.status }); };
  async function models(signal) { const r = await send(p.list, { headers: own, signal }); if (!r.ok) throw await refused(r); return p.ids(await r.json()) ?? []; }
  /** The account can't use a model: take the one of its models that comes closest. */
  async function another(model, signal) {
    const all = await models(signal), family = /haiku|sonnet|opus|luna|terra|sol|flash-lite|flash|grok/.exec(model)?.[0], others = Object.values(p.models).filter((m) => m !== model);
    return all.find((m) => m !== model && family && m.includes(family) && !/imag|tts|live|audio|preview|code/.test(m) && (family !== 'flash' || !m.includes('lite'))) ?? others.find((m) => all.includes(m)) ?? (link.plan ? all[0] : null) ?? null;
  }
  const use = (m) => instead[m] ?? m, ready = (m) => !(resting[m] > now());
  /** The model for this kind of work, or a lighter one while its limit is reached. */
  const pick = (tier) => { const from = ['best', 'good', 'quick'].slice(['best', 'good', 'quick'].indexOf(tier)).map((t) => use(p.models[t])); return from.find(ready) ?? from.at(-1); };

  async function once(model, { task, tier, system, messages }, signal, onText) {
    const { path, head = {}, body } = p.ask({ model, tier, system, messages, max: LIMIT[tier], plan: link.plan, json: task === 'notes' });
    if (plainly.has(model)) { delete body.reasoning; delete body.output_config; delete body.thinking; if (body.generationConfig) body.generationConfig = { maxOutputTokens: LIMIT.best }; if (body.max_output_tokens) body.max_output_tokens = LIMIT.best; }
    const r = await send(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...own, ...head }, body: JSON.stringify(body), signal }); if (!r.ok) throw await refused(r);
    const out = { text: '', in: 0, cached: 0, out: 0, end: null, error: null, said: '' }; let shown = 0;
    try { await events(r.body, (e) => { p.read(e, out); if (out.text.length > shown) { shown = out.text.length; onText?.(out.text); } }); }
    catch (e) { if (signal?.aborted) throw e; out.error ??= 'offline'; }
    finally { if (out.in || out.out) used?.({ provider: id, plan: Boolean(link.plan), task, model, in: out.in, cached: out.cached, out: out.out, usd: link.plan ? 0 : cost(id, model, out) }); }
    if (out.error || out.end !== 'ok') throw failure(out.error ?? out.end ?? 'down', p.name, out.said);
    return out.text;
  }
  async function say(what, signal, onText) {
    const swapped = new Set();
    for (;;) {
      const model = pick(what.tier), lighter = ['quick', 'good', 'best'].some((t) => use(p.models[t]) !== model && ready(use(p.models[t]))) && what.tier !== 'quick';
      // Notes that come late are worth less than plainer ones that come now.
      const late = new AbortController(), stop = () => late.abort(); signal?.addEventListener('abort', stop); if (signal?.aborted) stop(); let slow = false; const timer = p.patience && lighter ? setTimeout(() => { slow = true; stop(); }, p.patience) : 0;
      try { return await once(model, what, late.signal, (t) => { clearTimeout(timer); onText?.(t); }); }
      catch (e) {
        if (slow && !signal?.aborted) { resting[model] = now() + 600000; if (pick(what.tier) !== model) continue; delete resting[model]; throw failure('down', p.name); }
        if (signal?.aborted || !e.code) throw e;
        if (e.code === 'odd' && !plainly.has(model)) { plainly.add(model); continue; }
        if (e.code === 'model' && !swapped.has(model)) {
          swapped.add(model); const next = await another(model, signal); if (!next || swapped.has(next)) throw e;
          for (const m of Object.values(p.models)) if (use(m) === model) instead[m] = next; continue;
        }
        if (e.code === 'busy' || e.code === 'day') {
          // Without paying, Google gives the better Gemini model about 20 requests a day and the light one a few hundred. So the light one takes over, and Margin asks less often.
          if (id === 'gemini' && e.status === 429) free = true;
          resting[model] = now() + (e.code === 'day' ? 3600000 : 90000); if (pick(what.tier) !== model) continue;
          delete resting[model];
        }
        throw e;
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    }
  }
  /** Whether it really answers, for the quick work and for the notes. A key can be valid and still not be allowed to ask anything. */
  const test = (signal) => Promise.all(['quick', 'best'].map((tier) => say({ task: 'chat', tier, system: 'You check a connection. Reply with one word.', messages: [{ role: 'user', content: 'Reply with the word: ready' }] }, signal)));
  return { id, name: p.name, pace: p.pace, say, models, test, get sparing() { return free; } };
}
