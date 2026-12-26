// The AI services a person can connect, each with their own login or key: Claude, OpenAI, Gemini, Grok, and every other service that speaks the common "chat completions" language.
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
  if (e.type === 'response.failed' || e.type === 'error') { const why = r?.error ?? e.error ?? e; out.error = code(why.code) ?? 'down'; out.said = why.message; out.own = why.code; }
}
/** The language most other services speak. `think`: their own way of keeping the thinking short. */
const chat = (name, site, keys, looks, wish, think = () => ({})) => ({
  name, site, keys, looks, wish, common: true, patience: 15000, prices: {},
  list: '/models', ids: (r) => (Array.isArray(r) ? r : r.data ?? r.models ?? []).map((m) => m.id ?? m.name).filter((m) => m && !/embed|whisper|tts|speech|audio|transcri|voxtral|image|imagen|flux|diffusion|video|guard|moderation|rerank|ocr|orpheus|lyria/i.test(m)),
  head: (key) => (key && key !== NO_KEY ? { Authorization: `Bearer ${key}` } : {}),
  ask: ({ model, tier, system, messages, max }) => ({ path: '/chat/completions', body: { model, stream: true, stream_options: { include_usage: true }, max_tokens: max, messages: [{ role: 'system', content: system }, ...messages.map((m) => ({ role: m.role, content: m.content }))], ...think(tier, model) } }),
  read(e, out) {
    const c = e.choices?.[0], u = e.usage ?? e.x_groq?.usage, said = c?.delta?.content;
    // Some models write their thoughts into the answer. Those are not for the reader.
    if (said) { out.raw = (out.raw ?? '') + (Array.isArray(said) ? said.map((p) => (p.type === 'text' ? p.text : '')).join('') : said); out.text = out.raw.replace(/^\s*<think>[\s\S]*?(<\/think>\s*|$)/, ''); }
    if (u) { out.in = u.prompt_tokens ?? 0; out.cached = u.prompt_tokens_details?.cached_tokens ?? u.prompt_cache_hit_tokens ?? 0; out.out = u.completion_tokens ?? 0; if (typeof u.cost === 'number') out.usd = u.cost; }
    if (c?.finish_reason) out.end = { length: 'cut', content_filter: 'declined', error: 'down' }[c.finish_reason] ?? 'ok';
    const why = e.error ?? c?.error; if (why) { out.error = diagnose(Number(why.code) || 0, { error: why }); out.said = why.message; }
  },
});
/** Stands for "this service needs no key", which programs on the person's own computer don't. */
export const NO_KEY = 'none';
const low = () => ({ reasoning_effort: 'low' }), oss = (_, model) => (/gpt-oss/.test(model) ? low() : {});
/** `models`: quick for what has to be there at once, good for judgement and the chat, best for the notes. Prices are dollars for a million tokens: read, read from cache, written.
 * `patience`: how long to wait for the first word before a lighter model takes over. */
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
    name: 'OpenAI', maker: 'GPT models', site: 'https://api.openai.com', keys: 'https://platform.openai.com/api-keys', sample: 'sk-…', looks: /^sk-(proj|svcacct|admin|None)-\S{20,}$|^sk-\w*T3BlbkFJ\w+$/,
    models: { quick: 'gpt-6-luna', good: 'gpt-6.1-terra', best: 'gpt-6.2-sol' }, patience: 12000,
    prices: { 'gpt-6-luna': [0.1, 0.01, 0.5], 'gpt-6.1-terra': [1, 0.05, 5], 'gpt-6.2-sol': [2, 0.1, 10] },
    list: '/v1/models', ids: (r) => (r.data ?? r.models)?.filter((m) => !m.visibility || m.visibility === 'list').map((m) => m.slug ?? m.id),
    head: (key) => ({ Authorization: `Bearer ${key}` }),
    // Only the lighter models can answer without thinking first.
    ask: (q) => responses(q, q.tier === 'quick' && /luna|terra/.test(q.model) ? 'none' : 'low'),
    read: readResponses,
  },
  gemini: {
    name: 'Gemini', maker: 'Google', site: 'https://generativelanguage.googleapis.com', keys: 'https://aistudio.google.com/apikey', sample: 'AI Studio key', looks: /^(AIza|AQ\.)[\w.-]{20,}$/,
    models: { quick: 'gemini-3.5-flash-lite', good: 'gemini-3.5-flash-lite', best: 'gemini-3.8-flash' }, patience: 7000,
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
  // Which models these have changes often, so Margin picks from their own list: the first wish that matches, in its newest version.
  openrouter: chat('OpenRouter', 'https://openrouter.ai/api/v1', 'https://openrouter.ai/settings/keys', /^sk-or-\S{20,}$/, { quick: [/^google\/gemini-[\d.]+-flash-lite$/, /^openrouter\/auto$/], best: [/^google\/gemini-[\d.]+-flash$/, /^openrouter\/auto$/] }, () => ({ reasoning: { effort: 'low' } })),
  mistral: chat('Mistral', 'https://api.mistral.ai/v1', 'https://console.mistral.ai/api-keys', null, { quick: [/^mistral-[\w-]*flash/, /^mistral-small/], best: [/^mistral-large/, /^mistral-medium/] }),
  deepseek: chat('DeepSeek', 'https://api.deepseek.com', 'https://platform.deepseek.com/api_keys', null, { quick: [/^deepseek-flash$/, /flash|chat/] }, (tier) => (tier === 'best' ? low() : { thinking: { type: 'disabled' } })),
  // Without paying, Groq takes 8,000 tokens a minute, and counts the longest answer we allow as if it were written. So Margin allows less.
  groq: { ...chat('Groq', 'https://api.groq.com/openai/v1', 'https://console.groq.com/keys', /^gsk_\S{20,}$/, { quick: [/gpt-oss-20b$/, /instant/], best: [/gpt-oss-120b$/, /versatile/] }, oss), most: { quick: 2000, good: 2000, best: 3500 } },
  together: chat('Together AI', 'https://api.together.ai/v1', 'https://api.together.ai/settings/api-keys', /^tgp_v1_\S{20,}$/, { quick: [/GLM-[\d.]+-Flash$/i, /MiniMax-[\w.]+-Flash$/i, /gpt-oss-120b$/, /turbo/i] }, oss),
  cerebras: chat('Cerebras', 'https://api.cerebras.ai/v1', 'https://cloud.cerebras.ai', /^csk-\S{20,}$/, { quick: [/gpt-oss-120b$/, /glm/i] }, oss),
  fireworks: chat('Fireworks', 'https://api.fireworks.ai/inference/v1', 'https://app.fireworks.ai/settings/users/api-keys', /^fw_\S{16,}$/, { quick: [/gpt-oss-120b$/, /glm[\w-]*flash$/, /deepseek[\w-]*flash$/] }, oss),
  custom: chat('Another service', null, null, null, { quick: [/flash|mini|lite|small|instant|turbo/i] }),
};
/** Picks a common service's models from its list. */
export function suit(id, all) {
  const { quick, best = quick } = PROVIDERS[id].wish, plain = all.filter((m) => !/preview|:free|:batch|beta|exp\b/.test(m));
  const find = (wishes) => { for (const w of wishes) { const hit = plain.filter((m) => w.test(m)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]; if (hit) return hit; } return null; };
  const b = find(best) ?? find(quick) ?? plain[0] ?? all[0], q = find(quick) ?? b; return b ? { quick: q, good: b, best: b } : null;
}
/** The address of another service as the person typed it, made whole. Null if it can't be one. Without encryption only this computer will do. */
export function address(text) {
  const t = text.trim(); if (!t) return null; const local = /^(https?:\/\/)?(localhost|127\.0\.0\.1)(:|\/|$)/i.test(t);
  let u; try { u = new URL(/^https?:\/\//i.test(t) ? t : `${local ? 'http' : 'https'}://${t}`); } catch { return null; }
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || (!local && !u.hostname.includes('.'))) return null;
  const path = u.pathname.replace(/\/+$/, '').replace(/\/(chat\/completions|models)$/, ''); return u.origin + (path || '/v1');
}
const LIMIT = { quick: 4000, good: 5000, best: 16000 };   // the longest answer, thinking included

/* ---------- what can go wrong, in words ---------- */
const WORDS = {
  key: (n) => [`${n} refused the key. Connect it again under Your AI.`, { permanent: true }],
  credit: (n) => [n === 'OpenAI' ? 'OpenAI accepts this key but won’t answer, because the account behind it has no API credit. A ChatGPT subscription doesn’t include any. In the Mac and Windows app you can log in with ChatGPT instead.' : `${n} accepts this key but won’t answer, because the account behind it has no credit.`, { permanent: true }],
  scope: (n) => [`This ${n} key isn’t allowed to ask the models. Create one with all permissions and connect it under Your AI.`, { permanent: true }],
  day: (n) => [`Today’s free requests at ${n} are used up. More come every day; captions carry on.`, { wait: 900000 }],
  odd: (n, said) => [`${n} turned the request down${said ? `: “${said.length > 180 ? `${said.slice(0, 180)}…` : said}”` : '.'}`, {}],
  limit: (n) => [n === 'Grok' ? 'You’ve reached the limit of your Grok plan. Margin keeps checking; captions carry on.' : 'OpenAI says a usage limit is reached. Margin has its own weekly limit in ChatGPT, even when your plan has plenty left. Raise it there under Settings, Usage, App limits. Captions carry on.', { wait: 300000 }],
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
export const failure = (kind, name, said) => { const [m, extra] = (WORDS[kind] ?? WORDS.down)(name, said); return Object.assign(new Error(m), { code: kind, said: said ?? '', ...extra }); };
/** What a service's own error code means here. */
const code = (c) => ({ insufficient_quota: 'credit', credit_balance_too_low: 'credit', subscription_sharing_usage_limit_exceeded: 'limit', subscription_sharing_usage_unavailable: 'busy', subscription_sharing_user_not_eligible: 'plan', subscription_sharing_user_unavailable: 'busy', subscription_sharing_route_not_supported: 'plan', chatpass_v2_scope_not_authorized: 'plan', chatpass_v2_invalid_authorization_context: 'plan', subscription_sharing_invalid_user: 'login', subscription_sharing_v2_user_not_eligible: 'plan', invalid_api_key: 'key', signed_out: 'login', plan_limit: 'limit', plan_refused: 'plan', odd: 'odd', offline: 'offline', model_not_found: 'model', missing_scope: 'scope', rate_limit_exceeded: 'busy', unsupported_country_region_territory: 'region' })[c];
export function diagnose(status, body = {}) {
  const e = typeof body.error === 'string' ? { message: body.error } : body.error ?? { message: [body.message, body.detail].find((m) => typeof m === 'string') }, said = `${e.message ?? ''} ${JSON.stringify(e.details ?? '')}`, known = code(e.code) ?? code(e.type);
  if ((status === 429 || status === 413) && /PerDay|per day/i.test(said)) return 'day'; if (known) return known;
  // A ChatGPT plan has other models than the API, and which ones depends on the plan.
  if (/model\b.{0,80}\b(?:is )?not (?:supported|available)/i.test(said) || (e.code === 'subscription_sharing_unsupported_capability' && e.param === 'model')) return 'model';
  if (status === 402 || /(no|any|all available|purchase) credits|credit balance/i.test(said) || (/billing/i.test(said) && status !== 429)) return 'credit';
  if (/API_KEY_INVALID|api key not valid|api key expired|incorrect api key/i.test(said)) return 'key';
  if (/missing scopes|insufficient permissions/i.test(said)) return 'scope';
  if (/location is not supported|country/i.test(said)) return 'region';
  return status === 401 || status === 403 ? 'key' : status === 404 ? 'model' : status === 413 || status === 429 || status === 503 || status === 529 ? 'busy' : status === 400 || status === 422 ? 'odd' : 'down';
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
 * A connected service. `link`: { provider, key } on the website; { provider, base, plan } in the app, where the app itself adds the login. The common services also need `models`, and one of the person's own `site` and `name`.
 * say({ task, tier, system, messages }, signal, onText) gives the text. used(...) hears what each answer took.
 */
export function connect(link, used, get = fetch, now = Date.now) {
  const id = link.provider, p = PROVIDERS[id], name = link.name ?? p.name, M = link.models ?? p.models, base = link.base ?? link.site ?? p.site, own = link.key ? p.head(link.key) : {};
  const instead = {}, plainly = new Set(), resting = {};   // models that stand in for others, models that don't take our settings, models whose limit is reached and until when
  const send = async (path, init) => { try { return await get(base + path, init); } catch (e) { if (init.signal?.aborted) throw e; throw failure('offline', name); } };
  /** A plan has neither a key nor credit, so those words would send the person to the wrong place. */
  const meant = (c, status) => (!link.plan ? c : c === 'credit' ? 'limit' : c === 'key' ? (status === 403 ? 'plan' : 'login') : c);
  const refused = async (r) => { const b = await r.json().catch(() => ({})), body = Array.isArray(b) ? b[0] : b; return Object.assign(failure(meant(diagnose(r.status, body), r.status), name, [body?.error?.message, body?.error, body?.message, body?.detail].find((m) => typeof m === 'string') ?? ''), { status: r.status, own: body?.error?.code ?? body?.error?.type ?? '' }); };
  async function models(signal) { const r = await send(p.list, { headers: own, signal }); if (!r.ok) throw await refused(r); return p.ids(await r.json()) ?? []; }
  /** The account can't use a model: take the one of its models that comes closest. */
  async function another(model, signal, tried) {
    const all = (await models(signal)).filter((m) => !tried.has(m) && !/codex|review/.test(m)), family = /haiku|sonnet|opus|luna|terra|sol|flash-lite|flash|grok/.exec(model)?.[0], others = Object.values(M).filter((m) => m !== model);
    return all.find((m) => m !== model && family && m.includes(family) && !/imag|tts|live|audio|preview|code/.test(m) && (family !== 'flash' || !m.includes('lite'))) ?? others.find((m) => all.includes(m)) ?? (link.plan ? all.find((m) => /luna|mini|nano/.test(m)) ?? all.find((m) => /terra/.test(m)) ?? all[0] : null) ?? null;
  }
  const use = (m) => instead[m] ?? m, ready = (m) => !(resting[m] > now());
  /** The model for this kind of work, or a lighter one while its limit is reached. */
  const pick = (tier) => { const from = ['best', 'good', 'quick'].slice(['best', 'good', 'quick'].indexOf(tier)).map((t) => use(M[t])); return from.find(ready) ?? from.at(-1); };

  async function once(model, { task, tier, system, messages, most = Infinity }, signal, onText) {
    const { path, head = {}, body } = p.ask({ model, tier, system, messages, max: Math.min(most, (p.most ?? LIMIT)[tier]), plan: link.plan, json: task === 'notes' });
    if (plainly.has(model)) { if (p.common) for (const k of ['max_tokens', 'stream_options', 'reasoning_effort']) delete body[k]; delete body.reasoning; delete body.output_config; delete body.thinking; if (body.generationConfig) body.generationConfig = { maxOutputTokens: LIMIT.best }; if (body.max_output_tokens) body.max_output_tokens = LIMIT.best; }
    const r = await send(path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...own, ...head }, body: JSON.stringify(body), signal }); if (!r.ok) throw await refused(r);
    const out = { text: '', in: 0, cached: 0, out: 0, end: null, error: null, said: '' }; let shown = 0;
    try { await events(r.body, (e) => { p.read(e, out); if (out.text.length > shown) { shown = out.text.length; onText?.(out.text); } }); }
    catch (e) { if (signal?.aborted) throw e; out.error ??= 'offline'; }
    finally { if (out.in || out.out) used?.({ provider: id, plan: Boolean(link.plan), task, model, in: out.in, cached: out.cached, out: out.out, usd: link.plan ? 0 : out.usd ?? cost(id, model, out) }); }
    if (out.error || out.end !== 'ok') throw Object.assign(failure(meant(out.error) ?? out.end ?? 'down', name, out.said), { own: out.own ?? '' });
    return out.text;
  }
  async function say(what, signal, onText) {
    const swapped = new Set();
    for (;;) {
      const model = pick(what.tier), lighter = ['quick', 'good', 'best'].some((t) => use(M[t]) !== model && ready(use(M[t]))) && what.tier !== 'quick';
      // Notes that come late are worth less than plainer ones that come now.
      const late = new AbortController(), stop = () => late.abort(); signal?.addEventListener('abort', stop); if (signal?.aborted) stop(); let slow = false; const timer = p.patience && lighter ? setTimeout(() => { slow = true; stop(); }, p.patience) : 0;
      try { return await once(model, what, late.signal, (t) => { clearTimeout(timer); onText?.(t); }); }
      catch (e) {
        if (slow && !signal?.aborted) { resting[model] = now() + 600000; if (pick(what.tier) !== model) continue; delete resting[model]; throw failure('down', name); }
        if (signal?.aborted || !e.code) throw e;
        if ((e.code === 'odd' || (e.code === 'cut' && p.common)) && !plainly.has(model)) { plainly.add(model); continue; }
        if (e.code === 'model' && !swapped.has(model)) {
          swapped.add(model); const next = await another(model, signal, swapped); if (!next) throw e;
          for (const m of Object.values(M)) if (use(m) === model) instead[m] = next; continue;
        }
        if (e.code === 'busy' || e.code === 'day') {
          // Without paying, Google gives the better Gemini model about 20 requests a day and the light one a few hundred. So the light one takes over.
          resting[model] = now() + (e.code === 'day' ? 3600000 : 90000); if (pick(what.tier) !== model) continue;
          delete resting[model];
        }
        throw e;
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
    }
  }
  /** Whether it really answers. A key can be valid and still not be allowed to ask anything. */
  const test = (signal) => say({ task: 'chat', tier: 'quick', system: 'You check a connection. Reply with one word.', messages: [{ role: 'user', content: 'Reply with the word: ready' }] }, signal);
  return { id, name: name, say, models, test };
}

/* ---------- several keys, one after the other ---------- */
const HOUR = 3600000, REST = { busy: 90000, day: HOUR, credit: HOUR, limit: HOUR }, NOW = 30000, TRIES = 3;
/**
 * Asks with the first key, and moves on to the next at once when that one can't answer. `list`: [{ ref, service, patience, ai }] in their order.
 * `patience`: how long to wait for the first word while there is another key. `rest` remembers which keys are resting, and until when: { until, code, times }.
 * A key is used again as soon as its rest is over. moved() is told when another key's turn has come.
 */
export function inOrder(list, rest, moved = () => {}, now = Date.now) {
  if (list.length === 1) return list[0].ai;
  const free = (k) => !(rest.get(k.ref)?.until > now()), turn = () => list.find(free) ?? list[0];
  const tire = (k, code, time) => { const times = (rest.get(k.ref)?.times ?? 0) + 1; rest.set(k.ref, { code, times, until: now() + time }); };
  /** One key's answer. If nothing comes for too long and another key could take over, this one is dropped. */
  async function ask(k, more, what, signal, onText) {
    const late = new AbortController(), stop = () => late.abort(); let slow = false; signal?.addEventListener('abort', stop); if (signal?.aborted) stop();
    const timer = more ? setTimeout(() => { slow = true; stop(); }, k.patience ?? 8000) : 0;
    try { return await k.ai.say(what, late.signal, (t) => { clearTimeout(timer); onText?.(t); }); }
    catch (e) { throw slow && !signal?.aborted ? failure('down', k.ai.name) : e; }
    finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  }
  return {
    get name() { return turn().ai.name; }, get turn() { return turn().ref; },
    async say(what, signal, onText) {
      const start = turn().ref, fails = {}, silent = []; let last = null;
      const open = (k) => free(k) && !(fails[k.service] >= TRIES);
      for (const [i, k] of list.entries()) {
        if (!open(k)) continue;
        try {
          const text = await ask(k, list.slice(i + 1).some(open), what, signal, onText); rest.delete(k.ref);
          // Keys that gave no answer while this one did are left alone for a moment, so that the next request doesn't wait for them again.
          for (const s of silent) if (free(s)) tire(s, 'down', NOW * 2 ** Math.min(rest.get(s.ref)?.times ?? 0, 5));
          if (turn().ref !== start) moved(start, turn().ref); return text;
        } catch (e) {
          if (signal?.aborted || !e.code || e.code === 'declined') throw e; last = e;
          if (['offline', 'down'].includes(e.code)) { fails[k.service] = (fails[k.service] ?? 0) + 1; silent.push(k); }
          else if (['odd', 'cut'].includes(e.code)) fails[k.service] = TRIES;   // not the key's fault, so another key of the same service wouldn't help
          else tire(k, e.code, REST[e.code] ? Math.min(HOUR, REST[e.code] * 2 ** (rest.get(k.ref)?.times ?? 0)) : Infinity);
        }
      }
      const until = Math.min(...list.map((k) => (free(k) ? 0 : rest.get(k.ref).until))); moved(start, null);
      if (!until) throw last;
      if (until === Infinity) throw Object.assign(new Error('None of your API keys works any more. Look under Your AI.'), { code: 'key', permanent: true });
      throw Object.assign(new Error(`All your API keys are used up for now. Margin tries again at ${new Date(until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}; captions carry on.`), { code: 'busy', wait: until - now() });
    },
  };
}
