// Speech recognition inside the page. It runs in a worker, so it carries on at full speed while another app is in front,
// and the sound never leaves the device. In: 16 kHz, 16-bit sound. Out: words, as soon as they are recognised.
importScripts('engine/runtime.js', 'engine/asr.js');

const WAIT = 45;      // words without a full stop before a passage is settled anyway
const UNSURE = -1.5;  // average log-probability under which a word is marked unclear
const STEP = 20480;   // samples: the 1.28 seconds that the recogniser reads at a time
const EXTRA = navigator.hardwareConcurrency >= 8 ? 3 : 1;   // passes that run ahead of the first
const PAUSE = 0.15;    // seconds of quiet after which the last words are fetched at once
const LONG = 0.5;      // seconds of quiet that no speaker leaves in the middle of a phrase
let voice = null;     // how loud the room and the speaker are, and how long it has been quiet
let rec, stream, ahead = [], turn = 0, tail = null, heard = 0, newest, cost = 0, settled = 0, shown = '', held = [], ending = false;
let base = 0, voices = null;   // when the present stream began, in seconds of sound, and a line to the worker that tells voices apart

async function load() {
  const parts = await (await get('engine/parts.json')).json(), model = parts.filter((p) => p.name !== 'runtime'), total = model.reduce((n, p) => n + p.size, 0), files = {}, at = new Map();
  await openShelf(`margin-engine-${parts.reduce((n, p) => n + p.size, 0)}`);
  let done = 0, last = 0;
  for (const p of model) { at.set(p, files[p.name] ?? 0); files[p.name] = (files[p.name] ?? 0) + p.size; }
  for (const k in files) files[k] = new Uint8Array(files[k]);
  const fill = async (p) => {
    const reader = (await get(p.url ?? `engine/${p.file}`, true)).body.getReader(), start = at.get(p); let n = -p.skip;
    for (;;) {
      const { value, done: end } = await reader.read(); if (end) break;
      const v = n < 0 ? value.subarray(-n) : value; files[p.name].set(v, start + Math.max(0, n)); n += value.length; done += v.length;
      if (done / total - last > 0.01) { last = done / total; postMessage({ type: 'loading', part: Math.min(1, last) }); }
    }
    if (n !== p.size) throw new Error('incomplete');
    // From somebody else's server: it has to be exactly the file we know.
    if (p.sha) { const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', files[p.name]))].map((b) => b.toString(16).padStart(2, '0')).join(''); if (sum !== p.sha) { shelf?.delete(p.url); throw new Error('not the right file'); } }
  };
  // Everything at once: the program is compiled while the model is still on its way.
  const m = {}, program = parts.find((p) => p.name === 'runtime'), ready = get(`engine/${program.file}`, true).then((r) => WebAssembly.compileStreaming(new Response(program.packed ? r.body.pipeThrough(new DecompressionStream('gzip')) : r.body, { headers: { 'Content-Type': 'application/wasm' } }))).then((wasmModule) => Module(Object.assign(m, { wasmModule, print() {}, printErr() {} })));
  await Promise.all([ready, ...model.map(fill)]);
  const names = { encoder: 'encoder.onnx', decoder: 'decoder.onnx', joiner: 'joiner.onnx', tokens: 'tokens.txt' };
  for (const [k, n] of Object.entries(names)) m.FS.writeFile(`/${n}`, files[k], { canOwn: true });
  rec = createOnlineRecognizer(m, {
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { transducer: { encoder: '/encoder.onnx', decoder: '/decoder.onnx', joiner: '/joiner.onnx' }, tokens: '/tokens.txt', numThreads: 1, provider: 'cpu', debug: 0 },
    decodingMethod: 'greedy_search', enableEndpoint: 1, rule1MinTrailingSilence: 2.4, rule2MinTrailingSilence: 1, rule3MinUtteranceLength: 300,
  });
  for (const n of Object.values(names)) m.FS.unlink(`/${n}`);
  open();
}
/**
 * The recogniser reads in steps of 1.28 seconds. More passes, evenly out of time with the first,
 * show the newest words earlier. Only the first one settles anything.
 */
function open() {
  stream = rec.createStream(); base = heard; settled = 0; shown = ''; newest = null; tail = null; voice = { floor: 1, peak: 0, quiet: 0, spoke: 0 };
  ahead = Array.from({ length: EXTRA }, (_, i) => { const s = rec.createStream(); s.acceptWaveform(16000, new Float32Array(STEP * (i + 1) / (EXTRA + 1))); return s; });
}
// The recogniser is kept in the browser after the first visit, so it opens from there the next time, also without a connection.
let shelf = null;
async function openShelf(name) { if (location.hostname === 'appassets.androidplatform.net') return; /* the Android app has it inside */ try { shelf = await caches.open(name); for (const k of await caches.keys()) if (k.startsWith('margin-engine-') && k !== name) caches.delete(k); } catch { shelf = null; /* not allowed here: the browser's ordinary cache still helps */ } }
async function get(url, keep) {
  const kept = keep && shelf && await shelf.match(url).catch(() => null); if (kept) return kept;
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { cache: i ? 'reload' : 'force-cache' }); if (r.ok) { if (keep && shelf) shelf.put(url, r.clone()).catch(() => {}); return r; } throw new Error(`status ${r.status}`); }
    catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 600 * 2 ** i)); }
  }
}

/** Joins the recogniser's pieces into words, each with how sure it was. */
function words({ tokens, ys_probs: p, timestamps: at, start_time: from = 0 }) {
  const out = []; tokens.forEach((t, i) => { if (/^[\s▁]/.test(t) || !out.length) out.push({ w: '', p: 0, n: 0, t: base + from + (at?.[i] ?? 0) }); const o = out.at(-1); o.w += t.replace(/[\s▁]/g, ''); if (/[\p{L}\p{N}]/u.test(t)) { o.p += p[i] ?? 0; o.n++; } });
  return out.filter((o) => o.w).map((o) => ({ w: o.w, c: o.n && o.p / o.n < UNSURE ? 0.2 : 1, t: o.t }));
}
const bare = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** What the most recent pass has heard beyond the first: found by the last two whole words they share. */
function preview(list) {
  const a = newest ? extend(list, words(rec.getResult(newest))) : list; if (!tail || heard > tail.until) return a;
  const b = extend(list, tail.words); return b.length > a.length ? b : a;
}
function extend(list, more) {
  const n = list.length, m = more.length;
  if (n < 3) return m > n && list.slice(0, -1).every((x, i) => bare(x.w) === bare(more[i].w)) ? more : list;
  const a = bare(list[n - 3].w), b = bare(list[n - 2].w);
  for (let i = m - 1; i > 0 && i > m - 14; i--) if (bare(more[i].w) === b && bare(more[i - 1].w) === a) return m - i > 1 ? [...list.slice(0, n - 1), ...more.slice(i + 1)] : list;
  return list;
}
/** Its words are never taken back, so a sentence is settled as soon as the next one has begun. */
function report(all, pause = false) {
  const list = words(rec.getResult(stream)); let end = settled;
  if (all) end = list.length;
  else { for (let i = settled; i < list.length - 1; i++) if (/[.?!]["”')]?$/.test(list[i].w)) end = i + 1; if (list.length - end > WAIT) end = list.length - 1; }
  if (end > settled) { const l = list.slice(settled, end); postMessage({ type: 'final', text: l.map((x) => x.w).join(' '), words: l }); settled = end; }
  const rest = all ? '' : preview(list).slice(settled).map((x) => x.w).join(' '); if (rest !== shown || all || pause) postMessage({ type: 'partial', text: (shown = rest), pause });
}
/** 'short' once when the speaker has just stopped, and 'long' once when they stay quiet. Measured against the loudness of this room and this voice. */
function paused(f) {
  let e = 0; for (const x of f) e += x * x; e = Math.sqrt(e / f.length); const d = f.length / 16000, v = voice;
  v.peak = Math.max(e, v.peak * (1 - 0.06 * d)); v.floor = e < v.floor ? v.floor + (e - v.floor) * 0.5 : v.floor * (1 + 0.1 * d);
  if (e > Math.min(v.peak * 0.3, Math.max(v.floor * 2.2, v.peak * 0.08))) { v.quiet = 0; v.spoke += d; return false; }
  const was = v.quiet; v.quiet += d; if (was < PAUSE && v.quiet >= PAUSE && v.spoke > 0.3) { v.spoke = 0; v.waits = true; return 'short'; }
  if (v.waits && v.quiet >= LONG) { v.waits = false; return 'long'; } return false;
}
/** The newest words wait inside the recogniser for more sound. At a pause, one of the extra passes gets silence instead, so they come out now. */
function fetchTail() {
  const a = ahead[turn++ % ahead.length]; if (!a) return;
  a.acceptWaveform(16000, new Float32Array(STEP)); read(a); tail = { words: words(rec.getResult(a)), until: heard + 1.6 }; newest = a;
}
const read = (s) => { let any = false; while (rec.isReady(s)) { rec.decode(s); any = true; } return any; };
function hear(pcm) {
  if (!rec) return held.push(pcm);
  const f = new Float32Array(pcm.length); for (let i = 0; i < f.length; i++) f[i] = pcm[i] / 32768;
  voices?.postMessage(f.slice()); const t = performance.now(), pause = paused(f); heard += f.length / 16000; stream.acceptWaveform(16000, f);
  const main = read(stream); let extra = false; if (main) newest = null;
  for (const a of ahead) { a.acceptWaveform(16000, f); if (read(a)) { newest = a; extra = true; } }
  if (pause === 'short') fetchTail();
  // On a slower device fewer passes are enough: falling behind would be worse than a slightly later word.
  cost += ((performance.now() - t) / (f.length / 16) - cost) * 0.02; if (ahead.length && cost > 0.5) { const a = ahead.pop(); if (newest === a) newest = null; a.free(); cost = 0.25; }
  if (main && rec.isEndpoint(stream)) { report(true); rec.reset(stream); ahead.forEach((a) => rec.reset(a)); newest = null; tail = null; settled = 0; shown = ''; } else if (main || extra || pause) report(false, pause);
}
/** The last words are still inside the recogniser: a little silence pushes them out. */
function finish() { if (!rec) { ending = true; return; } hear(new Int16Array(32000)); report(true); stream.free(); ahead.forEach((a) => a.free()); open(); ending = false; postMessage({ type: 'done' }); }

// The sound comes straight from the audio thread, so nothing depends on the page being in front.
const listen = ({ data }) => { if (data.pcm) hear(new Int16Array(data.pcm)); };
onmessage = ({ data, ports }) => { if (data === 'finish') finish(); else if (data === 'voices') { voices = ports[0] ?? null; voices?.postMessage({ from: heard }); } else if (data === 'port') { ports[0].onmessage = listen; } else listen({ data }); };
load().then(() => { postMessage({ type: 'ready' }); const h = held; held = []; h.forEach(hear); if (ending) finish(); }, (e) => postMessage({ type: 'failed', message: String(e?.message ?? e) }));
