// Telling voices apart. Out of sound come numbers that describe a voice, and voices that sound alike become one speaker.
// Runs in a worker of its own (voice-worker.js). No DOM and no network, so it can be tested alone. Nothing of a voice is ever saved.

export const RATE = 16000, WINDOW = 10 * RATE;   // the first model looks at ten seconds at a time
const SHIFT = 270, CENTRE = 495;                 // samples from one of its judgements to the next, and to the middle of the first
const WHO = [0, 1, 2, 4, 3, 5, 6];               // its seven answers: nobody, one of three voices, or two of them at once. One bit for each voice

/* ---------- sound as the voice model wants it: 80 bands, a hundred times a second ---------- */
const SIZE = 400, HOP = 160, N = 512, BANDS = 80;
const hann = Float64Array.from({ length: SIZE }, (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (SIZE - 1))) ** 0.85), mel = (f) => 1127 * Math.log(1 + f / 700);
const bank = (() => {
  const low = mel(20), step = (mel(RATE / 2) - low) / (BANDS + 1), out = [];
  for (let b = 0; b < BANDS; b++) { const l = low + b * step, w = []; let from = -1; for (let k = 0; k < N / 2; k++) { const m = mel((k * RATE) / N), v = Math.min((m - l) / step, (l + 2 * step - m) / step); if (v > 0) { if (from < 0) from = k; w.push(v); } } out.push({ from, w: Float64Array.from(w) }); }
  return out;
})();
const cos = Float64Array.from({ length: N / 2 }, (_, i) => Math.cos((2 * Math.PI * i) / N)), sin = Float64Array.from({ length: N / 2 }, (_, i) => -Math.sin((2 * Math.PI * i) / N));
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) { const h = len >> 1, s = N / len; for (let i = 0; i < N; i += len) for (let k = 0; k < h; k++) { const c = cos[k * s], d = sin[k * s], a = i + k, b = a + h, x = re[b] * c - im[b] * d, y = re[b] * d + im[b] * c; re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y; } }
}
const re = new Float64Array(N), im = new Float64Array(N);
/** The bands of one short piece that begins at sample `at`. */
function bands(x, at, out, to) {
  let mean = 0; for (let i = 0; i < SIZE; i++) mean += x[at + i]; mean /= SIZE; re.fill(0); im.fill(0);
  for (let i = 0; i < SIZE; i++) re[i] = (x[at + i] - mean - 0.97 * (x[at + Math.max(0, i - 1)] - mean)) * hann[i];
  fft(re, im);
  for (let b = 0; b < BANDS; b++) { const { from, w } = bank[b]; let e = 0; for (let k = 0; k < w.length; k++) e += w[k] * (re[from + k] ** 2 + im[from + k] ** 2); out[to + b] = Math.log(Math.max(e, 1e-10)); }
}

/* ---------- one stretch of ten seconds ---------- */
const LEAST = 0.8, MOST = 6;   // seconds of one voice alone that are needed, and that are enough
/** Who speaks when, as bits, from the first model's answer. */
export function activity(scores, shape = [1, scores.length / 7, 7]) {
  const n = shape[1], out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { let best = 0; for (let k = 1; k < 7; k++) if (scores[i * 7 + k] > scores[i * 7 + best]) best = k; out[i] = WHO[best]; }
  return out;
}
/** What the voice model is given for one of the three voices: only the moments in which it speaks alone. Null when that is too little. */
export function alone(x, act, k) {
  const at = []; for (let s = 0; s + SIZE <= x.length; s += HOP) if (act[Math.min(act.length - 1, Math.max(0, Math.round((s + SIZE / 2 - CENTRE) / SHIFT)))] === 1 << k) at.push(s);
  if (at.length < LEAST * 100) return null;
  const n = Math.min(at.length, MOST * 100), skip = at.length - n, out = new Float32Array(n * BANDS); for (let i = 0; i < n; i++) bands(x, at[skip + i], out, i * BANDS);
  for (let b = 0; b < BANDS; b++) { let m = 0; for (let i = 0; i < n; i++) m += out[i * BANDS + b]; m /= n; for (let i = 0; i < n; i++) out[i * BANDS + b] -= m; }
  return { data: out, dims: [1, n, BANDS], seconds: n / 100 };
}
export const unit = (v) => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, (x) => x / s); };
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

/* ---------- which voices are the same person ---------- */
// Tried on recordings of real meetings with one microphone in the room. `few`: seconds of speech somebody needs to count as a speaker of their own, less while the meeting is young.
export const TUNE = { same: 0.6, few: 14, min: 4, share: 0.08, join: 0.2 }, CELL = 0.25;
/**
 * Puts voices together, the most alike first, until no two groups are alike enough. Two voices that were told apart within
 * the same ten seconds never become one. `nodes`: [{ win, v, w }], v of length 1 and w in seconds. Gives a group number for each.
 */
export function group(nodes, same = TUNE.same) {
  const n = nodes.length, sum = nodes.map((x) => Float32Array.from(x.v, (y) => y * x.w)), len = nodes.map((x) => x.w), wins = nodes.map((x) => new Set([x.win].flat())), of = nodes.map((_, i) => i), live = new Set(of);
  const S = Array.from({ length: n }, () => new Float32Array(n)), apart = (a, b) => { const [s, l] = wins[a].size < wins[b].size ? [wins[a], wins[b]] : [wins[b], wins[a]]; for (const x of s) if (l.has(x)) return true; return false; };
  const near = new Int32Array(n).fill(-1), like = (a, b) => (apart(a, b) ? -1 : dot(sum[a], sum[b]) / (len[a] * len[b]));
  const seek = (a) => { let b = -1; for (const j of live) if (j !== a && (b < 0 || S[a][j] > S[a][b])) b = j; near[a] = b; };
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) S[i][j] = S[j][i] = like(i, j);
  for (const i of live) seek(i);
  while (live.size > 1) {
    let a = -1; for (const i of live) if (a < 0 || S[i][near[i]] > S[a][near[a]]) a = i; const b = near[a]; if (S[a][b] < same) break;
    for (let k = 0; k < sum[a].length; k++) sum[a][k] += sum[b][k]; len[a] = Math.sqrt(dot(sum[a], sum[a])); for (const w of wins[b]) wins[a].add(w); live.delete(b); for (let i = 0; i < n; i++) if (of[i] === b) of[i] = a;
    for (const j of live) if (j !== a) S[a][j] = S[j][a] = like(a, j);
    seek(a); for (const j of live) if (j !== a) { if (near[j] === a || near[j] === b) seek(j); else if (S[j][a] > S[j][near[j]]) near[j] = a; }
  }
  return of;
}

/** Follows a meeting. `look(x)` gives the first model's scores for ten seconds of sound, `print(input)` the numbers that describe one voice. Both may take their time. */
export class Voices {
  /** `known`: how many speakers this meeting had before, so that new ones get numbers of their own. */
  constructor({ look, print, step = 4, known = 0 }) { Object.assign(this, { look, print, step }); this.sound = new Float32Array(WINDOW); this.have = 0; this.done = 0; this.windows = []; this.nodes = []; this.count = known; this.big = []; }
  /** Takes in new sound, 16,000 samples a second. */
  add(x) { if (x.length >= WINDOW) { this.sound.set(x.subarray(x.length - WINDOW)); } else { this.sound.copyWithin(0, x.length); this.sound.set(x, WINDOW - x.length); } this.have += x.length; }
  get due() { return this.have - this.done >= this.step * RATE; }
  /** Looks at the last ten seconds. */
  async turn() {
    const x = this.sound.slice(), from = (this.have - WINDOW) / RATE, id = this.windows.length; this.done = this.have;
    const act = activity(await this.look(x)), w = { from, act, who: [null, null, null] };
    for (let k = 0; k < 3; k++) { const input = alone(x, act, k); if (input) { const node = { win: id, v: unit(await this.print(input)), w: input.seconds, id: 0 }; w.who[k] = node; this.nodes.push(node); } }
    this.windows.push(w); return w;
  }
  /** Decides anew who is who, with everything heard so far. A speaker keeps the number they had. */
  settle() {
    if (!this.nodes.length) return; const few = Math.min(TUNE.few, Math.max(TUNE.min, TUNE.share * this.nodes.reduce((n, x) => n + x.w, 0))); if (this.nodes.length > 600) this.thin();
    const of = group(this.nodes), all = new Map(); this.nodes.forEach((n, i) => { const g = all.get(of[i]) ?? { nodes: [], w: 0 }; g.nodes.push(n); g.w += n.w; all.set(of[i], g); });
    let groups = [...all.values()]; for (const g of groups) { const s = new Float32Array(g.nodes[0].v.length); for (const n of g.nodes) for (let i = 0; i < s.length; i++) s[i] += n.v[i] * n.w; g.v = unit(s); }
    // Somebody heard only for a moment: probably one of the others, said differently. Otherwise it stays open who it was.
    const big = groups.filter((g) => g.w >= few); if (big.length) for (const g of groups.filter((g) => g.w < few)) { const best = big.reduce((a, b) => (dot(a.v, g.v) >= dot(b.v, g.v) ? a : b)); if (dot(best.v, g.v) >= TUNE.join) best.nodes.push(...g.nodes); else for (const n of g.nodes) n.id = 0; }
    const pairs = []; for (const g of big) { const was = new Map(); for (const n of g.nodes) if (n.id) was.set(n.id, (was.get(n.id) ?? 0) + n.w); for (const [id, w] of was) pairs.push({ g, id, w }); g.id = 0; }
    const taken = new Set(); for (const { g, id } of pairs.sort((a, b) => b.w - a.w)) if (!g.id && !taken.has(id)) { g.id = id; taken.add(id); }
    for (const g of big) { g.id ||= ++this.count; for (const n of g.nodes) n.id = g.id; } this.big = big;
  }
  /** Between two rounds, a new voice goes to the speaker it sounds most like. */
  guess(w) { for (const n of w.who) if (n && !n.id && this.big.length) { const best = this.big.reduce((a, b) => (dot(a.v, n.v) >= dot(b.v, n.v) ? a : b)); if (dot(best.v, n.v) >= TUNE.same && !w.who.some((o) => o !== n && o?.id === best.id)) n.id = best.id; } }
  /** A long meeting: neighbours of one speaker become one, so that the work stays small. */
  thin() { const last = new Map(), keep = []; for (const n of this.nodes) { const o = n.id && last.get(n.id); if (o && !o.full) { const s = o.v.map((x, i) => x * o.w + n.v[i] * n.w); o.v = unit(s); o.w += n.w; o.win = [o.win, n.win].flat(); o.full = o.w > 30; for (const w of [n.win].flat()) { const x = this.windows[w].who; x[x.indexOf(n)] = o; } } else { keep.push(n); if (n.id) last.set(n.id, n); } } this.nodes = keep; }
  /** Who speaks when, from the beginning: the number of a speaker, or 0, for every quarter of a second. */
  timeline() {
    const long = Math.ceil(this.have / RATE / CELL), ids = this.count + 1, votes = new Uint16Array(long * ids), out = new Uint8Array(long);
    for (const w of this.windows) for (let f = 0; f < w.act.length; f++) if (w.act[f]) { const c = Math.floor((w.from + (f * SHIFT + CENTRE) / RATE) / CELL); if (c >= 0 && c < long) for (let k = 0; k < 3; k++) { const id = w.act[f] & (1 << k) && w.who[k]?.id; if (id) votes[c * ids + id]++; } }
    for (let c = 0; c < long; c++) { let best = 0; for (let id = 1; id < ids; id++) if (votes[c * ids + id] > votes[c * ids + best]) best = id; out[c] = best; }
    return out;
  }
}
/** The speaker of each word. `at`: when each word began, in seconds. A word or two between those of somebody else belong to them: voices don't change that fast, and the edges are not that sharp. */
export function speakers(line, at, text = []) {
  const n = at.length, of = at.map((t, i) => { const end = Math.min(at[i + 1] ?? t + 0.6, t + 1), sum = new Map(); for (let c = Math.max(0, Math.floor(t / CELL)); c <= Math.floor(end / CELL); c++) if (line[c]) sum.set(line[c], (sum.get(line[c]) ?? 0) + 1); let best = 0; for (const [id, k] of sum) if (!best || k > sum.get(best)) best = id; return best; });
  const runs = () => { const r = []; for (let i = 0; i < n; i++) if (!r.length || r.at(-1)[1] !== of[i]) r.push([i, of[i]]); return r; };
  const paint = (a, b, id) => { for (let i = a; i < b; i++) of[i] = id; };
  for (let r = runs(), k = 0; k < r.length; k++) { const a = r[k][0], b = r[k + 1]?.[0] ?? n, before = r[k - 1]?.[1], after = r[k + 1]?.[1]; if (r[k][1] === 0 ? before || after : b - a < 3 && before && after && at[b - 1] - at[a] < 0.8) { paint(a, b, before || after); r = runs(); k = Math.max(-1, k - 2); } }
  // A sentence that ends next to the change is where it really was.
  const r = runs(); for (let k = 1; k < r.length; k++) { const i = r[k][0]; if (/[.?!…]["”')]?$/.test(text[i - 1] ?? '')) continue; for (const d of [1, -1, 2, -2]) if (/[.?!…]["”')]?$/.test(text[i + d - 1] ?? '') && i + d > r[k - 1][0] && i + d < (r[k + 1]?.[0] ?? n)) { if (d > 0) paint(i, i + d, r[k - 1][1]); else paint(i + d, i, r[k][1]); break; } }
  return runs();
}
