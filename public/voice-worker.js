// Tells the voices of a meeting apart, on this device. In: 16 kHz sound. Out: who speaks when, from the beginning, decided anew as more is heard.
// It works beside the recogniser and never holds it up. What it knows of the voices is gone when the meeting is closed.
import * as ort from './engine/voices.js';
import { RATE, Voices } from './voices.js';

let shelf = null;
async function get(url, keep) {
  const kept = keep && shelf && await shelf.match(url).catch(() => null); if (kept) return kept;
  for (let i = 0; ; i++) {
    try { const r = await fetch(url, { cache: i ? 'reload' : 'force-cache' }); if (!r.ok) throw new Error(`status ${r.status}`); if (keep && shelf) shelf.put(url, r.clone()).catch(() => {}); return r; }
    catch (e) { if (i === 3) throw e; await new Promise((ok) => setTimeout(ok, 600 * 2 ** i)); }
  }
}
async function load(known) {
  const parts = await (await get('engine/voices.json')).json(), name = `margin-voices-${parts.reduce((n, p) => n + p.size, 0)}`;
  // The Android app has everything inside.
  if (location.hostname !== 'appassets.androidplatform.net') try { shelf = await caches.open(name); for (const k of await caches.keys()) if (k.startsWith('margin-voices-') && k !== name) caches.delete(k); } catch { shelf = null; }
  const files = {};
  await Promise.all(parts.map(async (p, i) => {
    const r = await get(p.url ?? `engine/${p.file}`, true), data = new Uint8Array(await (p.packed ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))) : r).arrayBuffer()).subarray(p.skip);
    if (p.sha) { const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map((b) => b.toString(16).padStart(2, '0')).join(''); if (sum !== p.sha) { shelf?.delete(p.url); throw new Error('not the right file'); } }
    (files[p.name] ??= [])[i] = data;
  }));
  const whole = (n) => { const all = files[n].filter(Boolean), out = new Uint8Array(all.reduce((k, a) => k + a.length, 0)); let at = 0; for (const a of all) { out.set(a, at); at += a.length; } return out; };
  Object.assign(ort.env.wasm, { numThreads: 1, proxy: false, wasmBinary: whole('runtime').buffer }); ort.env.logLevel = 'error';
  const turns = await ort.InferenceSession.create(whole('turns')), print = await ort.InferenceSession.create(whole('print'));
  const ask = async (s, data, dims) => { const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', data, dims) }); return r[s.outputNames[0]].data; };
  return new Voices({ known, look: (x) => ask(turns, x, [1, 1, x.length]), print: ({ data, dims }) => ask(print, data, dims) });
}

let voices = null, queue = [], working = false, ending = false, turns = 0, fresh = true, from = 0;
/** Sound that came while the models were still loading, or while a stretch was being looked at, waits here. */
async function work() {
  if (!voices || working) return; working = true;
  try {
    while (queue.length || (ending && fresh)) {
      while (queue.length && !voices.due) { voices.add(queue.shift()); fresh = true; }
      if (!voices.due && !(ending && !queue.length && fresh)) break;
      const t = performance.now(), last = ending && !queue.length, w = await voices.turn(), took = performance.now() - t; if (last) fresh = false;
      // A slower device looks less often. Ten seconds are looked at each time, so nothing is left out.
      voices.step = Math.min(8, Math.max(4, Math.ceil(took / 400)));
      if (last || voices.nodes.length < 150 || ++turns % 4 === 0) voices.settle(); else voices.guess(w);
      { const line = voices.timeline(); postMessage({ type: 'line', from, count: voices.count, line }, [line.buffer]); }
    }
  } catch (e) { queue = []; voices = null; postMessage({ type: 'failed', message: String(e?.message ?? e) }); }
  working = false; if (ending && !queue.length) { ending = false; postMessage({ type: 'done' }); }
}
/** Sound comes in short pieces, straight from the recogniser. The first message says at which second of the recogniser's clock it begins. */
function listen({ data }) { if (data.pcm) data = Float32Array.from(new Int16Array(data.pcm), (x) => x / 32768); if (!(data instanceof Float32Array)) { from = data.from; return; } queue.push(data); fresh = true; if (voices) work(); }
onmessage = ({ data, ports }) => {
  if (data === 'port') ports[0].onmessage = listen;
  else if (data === 'finish') { ending = true; work(); }
  else load(data.known).then((v) => { voices = v; postMessage({ type: 'ready' }); work(); }, (e) => postMessage({ type: 'failed', message: String(e?.message ?? e) }));
};
