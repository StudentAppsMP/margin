// The AI services a person can connect, each with their own key or login: Claude, OpenAI and Gemini.
// The page talks to the service directly. In the Mac and Windows app the request goes through the app, which adds the key, so the page never sees it.

const PER = 1e6;
/** `models`: quick for what has to be there at once, good for judgement and the chat, best for the notes. Prices are dollars for a million tokens: read, read from cache, written. */
export const PROVIDERS = {
  claude: {
    name: 'Claude', maker: 'Anthropic', site: 'https://api.anthropic.com', keys: 'https://platform.claude.com/settings/keys', balance: 'https://platform.claude.com/settings/billing', sample: 'sk-ant-…', looks: /^sk-ant-\S{20,}$/,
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
      if (e.type === 'error') out.error = e.error?.type === 'overloaded_error' ? 'busy' : 'down';
    },
  },
  openai: {
    name: 'OpenAI', maker: 'GPT models', site: 'https://api.openai.com', keys: 'https://platform.openai.com/api-keys', balance: 'https://platform.openai.com/settings/organization/billing/overview', sample: 'sk-…', looks: /^sk-(?!ant-)\S{20,}$/,
    models: { quick: 'gpt-6-luna', good: 'gpt-6.1-terra', best: 'gpt-6.2-sol' },
    prices: { 'gpt-6-luna': [0.1, 0.01, 0.5], 'gpt-6.1-terra': [1, 0.05, 5], 'gpt-6.2-sol': [2, 0.1, 10] },
    list: '/v1/models', ids: (r) => (r.data ?? r.models)?.filter((m) => !m.visibility || m.visibility === 'list').map((m) => m.slug ?? m.id),
    head: (key) => ({ Authorization: `Bearer ${key}` }),
    ask: ({ model, tier, system, messages, max, plan }) => ({
      path: '/v1/responses',
      body: { model, store: false, stream: true, instructions: system, input: messages.map((m) => ({ role: m.role, content: m.content })), reasoning: { effort: tier === 'best' ? 'medium' : tier === 'good' ? 'low' : 'none' }, ...(plan ? {} : { max_output_tokens: max }) },
    }),
    read(e, out) {
      if (e.type === 'response.output_text.delta') out.text += e.delta;
      if (e.type === 'response.refusal.delta') out.end = 'declined';
      const r = e.response, u = r?.usage; if (u) { out.in = u.input_tokens ?? 0; out.cached = u.input_tokens_details?.cached_tokens ?? 0; out.out = u.output_tokens ?? 0; }
      if (e.type === 'response.completed') out.end ??= 'ok';
      if (e.type === 'response.incomplete') out.end = r?.incomplete_details?.reason === 'content_filter' ? 'declined' : 'cut';
      if (e.type === 'response.failed' || e.type === 'error') out.error = code((r?.error ?? e.error ?? e).code) ?? 'down';
    },
  },
  gemini: {
    name: 'Gemini', maker: 'Google', site: 'https://generativelanguage.googleapis.com', keys: 'https://aistudio.google.com/apikey', balance: 'https://aistudio.google.com/billing', sample: 'AI Studio key', looks: /^(AIza|AQ\.)[\w.-]{20,}$/,
    models: { quick: 'gemini-3.5-flash-lite', good: 'gemini-3.8-flash', best: 'gemini-3.8-flash' },
    // The price of 3.8 Flash doubles with the new year.
    get prices() { const n = Date.now() < Date.UTC(2027, 0, 1) ? 1 : 2; return { 'gemini-3.5-flash-lite': [0.3, 0.03, 2.5], 'gemini-3.8-flash': [0.75 * n, 0.075 * n, 3.75 * n] }; },
    list: '/v1beta/models?pageSize=200', ids: (r) => r.models?.filter((m) => m.supportedGenerationMethods?.includes('generateContent')).map((m) => m.name.replace('models/', '')),
    head: (key) => ({ 'x-goog-api-key': key }),
    ask: ({ model, tier, system, messages, max }) => ({
      path: `/v1beta/models/${model}:streamGenerateContent?alt=sse`,
      body: { store: false, systemInstruction: { parts: [{ text: system }] }, contents: messages.map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.content }] })), generationConfig: { maxOutputTokens: max, thinkingConfig: { thinkingLevel: tier === 'best' ? 'MEDIUM' : tier === 'good' ? 'LOW' : 'MINIMAL' } } },
    }),
    read(e, out) {
      const c = e.candidates?.[0], u = e.usageMetadata; for (const p of c?.content?.parts ?? []) if (p.text && !p.thought) out.text += p.text;
      if (u) { out.in = u.promptTokenCount ?? 0; out.cached = u.cachedContentTokenCount ?? 0; out.out = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0); }
      if (e.promptFeedback?.blockReason) out.end = 'declined'; else if (c?.finishReason) out.end = c.finishReason === 'STOP' ? 'ok' : c.finishReason === 'MAX_TOKENS' ? 'cut' : 'declined';
      if (e.error) out.error = e.error.code === 429 || e.error.code === 503 ? 'busy' : 'down';
    },
  },
};
const LIMIT = { quick: 1500, good: 5000, best: 16000 };   // the longest answer, thinking included

/* ---------- what can go wrong, in words ---------- */
const WORDS = {
  key: (n) => [`${n} refused the key. Connect it again under Your AI.`, { permanent: true }],
  credit: (n) => [`Your ${n} account has no credit left. Add some there, then connect again under Your AI.`, { permanent: true }],
  limit: () => ['You’ve reached a limit of your ChatGPT plan. Look under Usage in ChatGPT’s settings. Captions carry on.', { permanent: true }],
  plan: () => ['Your ChatGPT plan can’t be used in other apps. Connect an API key instead, under Your AI.', { permanent: true }],
  model: (n) => [`Your ${n} account can’t use the models Margin needs.`, { permanent: true }],
  region: (n) => [`${n} isn’t available for your account or country.`, { permanent: true }],
  busy: (n) => [`${n} is busy, or your account’s limit per minute is reached. Trying again in a minute; captions carry on.`, { wait: 60000 }],
  declined: (n) => [`${n} skipped this passage. It will pick up with the next one.`, {}],
  keep: () => ['This computer has no safe place to keep the key, so it wasn’t saved.', { permanent: true }],
  offline: (n) => [`Can’t reach ${n}. Check your connection; captions carry on.`, {}],
  down: (n) => [`${n} didn’t answer. Trying again shortly; captions carry on.`, {}],
  cut: (n) => [`${n}’s answer was cut off. Trying again shortly.`, {}],
};
export const failure = (kind, name) => { const [m, extra] = (WORDS[kind] ?? WORDS.down)(name); return Object.assign(new Error(m), { code: kind, ...extra }); };
/** What a service's own error code means here. */
const code = (c) => ({ insufficient_quota: 'credit', credit_balance_too_low: 'credit', subscription_sharing_usage_limit_exceeded: 'limit', subscription_sharing_usage_unavailable: 'busy', subscription_sharing_user_not_eligible: 'plan', subscription_sharing_user_unavailable: 'busy', subscription_sharing_v2_user_not_eligible: 'plan', invalid_api_key: 'key', signed_out: 'key', offline: 'offline', model_not_found: 'model', rate_limit_exceeded: 'busy', unsupported_country_region_territory: 'region' })[c];
export function diagnose(status, body = {}) {
  const e = body.error ?? {}, said = `${e.message ?? ''} ${JSON.stringify(e.details ?? '')}`, known = code(e.code) ?? code(e.type); if (known) return known;
  if (/credit balance|billing/i.test(said) && status !== 429) return 'credit';
  if (/API_KEY_INVALID|api key not valid|api key expired/i.test(said)) return 'key';
  if (/location is not supported|country/i.test(said)) return 'region';
  return status === 401 || status === 403 ? 'key' : status === 404 ? 'model' : status === 429 || status === 503 || status === 529 ? 'busy' : 'down';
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
export function connect(link, used, get = fetch) {
  const id = link.provider, p = PROVIDERS[id], base = link.base ?? p.site, own = link.key ? p.head(link.key) : {}, instead = {}; let bare = false;   // bare: a ChatGPT plan that doesn't take a setting for how long to think
  const send = async (path, init) => { try { return await get(base + path, init); } catch (e) { if (init.signal?.aborted) throw e; throw failure('offline', p.name); } };
  const refused = async (r) => diagnose(r.status, await r.json().catch(() => ({})));
  async function models(signal) { const r = await send(p.list, { headers: own, signal }); if (!r.ok) throw failure(await refused(r), p.name); return p.ids(await r.json()) ?? []; }
  /** The account can't use a model: take the one of its models that comes closest. */
  async function another(model, signal) {
    const all = await models(signal), family = /haiku|sonnet|opus|luna|terra|sol|flash-lite|flash/.exec(model)?.[0], others = Object.values(p.models).filter((m) => m !== model);
    return all.find((m) => family && m.includes(family) && !/image|tts|live|audio|preview/.test(m) && (family !== 'flash' || !m.includes('lite'))) ?? others.find((m) => all.includes(m)) ?? (link.plan ? all[0] : null) ?? null;
  }
  async function say({ task, tier, system, messages }, signal, onText, again = false) {
    const model = instead[p.models[tier]] ?? p.models[tier], { path, head = {}, body } = p.ask({ model, tier, system, messages, max: LIMIT[tier], plan: link.plan }); if (bare) delete body.reasoning;
    const r = await send(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...own, ...head }, body: JSON.stringify(body), signal });
    if (!r.ok) {
      const why = await refused(r); if (link.plan && !bare && [400, 422].includes(r.status) && why === 'down') { bare = true; return say({ task, tier, system, messages }, signal, onText, again); }
      if (why !== 'model' || again) throw failure(why, p.name);
      const next = await another(model, signal); if (!next) throw failure('model', p.name); instead[p.models[tier]] = next; return say({ task, tier, system, messages }, signal, onText, true);
    }
    const out = { text: '', in: 0, cached: 0, out: 0, end: null, error: null }; let shown = 0;
    try { await events(r.body, (e) => { p.read(e, out); if (out.text.length > shown) { shown = out.text.length; onText?.(out.text); } }); }
    catch (e) { if (signal?.aborted) throw e; out.error ??= 'offline'; }
    finally { if (out.in || out.out) used?.({ provider: id, plan: Boolean(link.plan), task, model, in: out.in, cached: out.cached, out: out.out, usd: link.plan ? 0 : cost(id, model, out) }); }
    if (out.error || out.end !== 'ok') throw failure(out.error ?? out.end ?? 'down', p.name);
    return out.text;
  }
  return { id, name: p.name, say, models };
}
