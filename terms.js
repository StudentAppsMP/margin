// The special words of a subject: finds them when they were heard as something else, within a millisecond and without Claude.
// No DOM, no network: `Terms` is given the words by whoever loads them.
import { norm } from './insights.js';

const plain = (t) => t.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/ł/g, 'l').replace(/ø/g, 'o').replace(/æ/g, 'e').replace(/ı/g, 'i');
/** Roughly how a text sounds, one letter for each sound. */
export function sound(t) {
  return plain(t).replace(/[^a-z]+/g, '').replace(/tsch|tch|sch|sh|tion|sion/g, (m) => (m.endsWith('ion') ? 'Sn' : 'S')).replace(/ch/g, 'C').replace(/ph/g, 'f').replace(/th/g, 't').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/ck|cq|qu|q/g, 'k').replace(/dg|j/g, 'J').replace(/x/g, 'ks').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/gh/g, 'g').replace(/y/g, 'i').replace(/(.)\1+/g, '$1').replace(/(?<=.{3})e$/, '');
}
const VOWEL = 'aeiou', KIN = ['bp', 'dt', 'gkC', 'vfw', 'zsSCJ', 'mn', 'lr', 'wu', 'Ji', 'gJ'];
const near = Object.create(null); for (const g of KIN) for (const a of g) for (const b of g) near[a + b] = 0.35;
for (const a of VOWEL) for (const b of VOWEL) near[a + b] = 0.3;
const gap = (c) => (VOWEL.includes(c) ? 0.4 : c === 'h' ? 0.15 : 0.85);
/** How far apart two sounds are. Stops early, with Infinity, once it is more than `most`. */
export function apart(a, b, most = Infinity) {
  let row = [0]; for (let j = 0; j < b.length; j++) row.push(row[j] + gap(b[j]));
  for (let i = 0; i < a.length; i++) {
    const next = [row[0] + gap(a[i])]; let low = next[0];
    for (let j = 0; j < b.length; j++) { const v = Math.min(row[j] + (a[i] === b[j] ? 0 : near[a[i] + b[j]] ?? 1), row[j + 1] + gap(a[i]), next[j] + gap(b[j])); next.push(v); if (v < low) low = v; }
    if (low > most) return Infinity; row = next;
  }
  return row.at(-1);
}

/** A list of ordinary English words, packed into bits: it says "surely not" or "almost surely". */
export class Common {
  constructor(base64) { this.bits = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)); }
  static spots(w, size) { let a = 2166136261, b = 5381; for (let i = 0; i < w.length; i++) { const c = w.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; } a ^= a >>> 15; b = (b ^ (b >>> 13)) | 1; return Array.from({ length: 6 }, (_, k) => ((a + Math.imul(k, b)) >>> 0) % size); }
  has(w) { const n = this.bits.length * 8; return Common.spots(w, n).every((s) => this.bits[s >> 3] & (1 << (s & 7))); }
}

const FIT = 0.15, LOOSE = 0.34, MOST = 7;   // how far a word may be from the real one: to be put right at once, and to be worth a hint to Claude; words in one term
const SMALL = new Set('a an and are as at be but by for from had has have he her him his i if in is it its of me my not on or our she so that the their them then there they this to us was we were what when which who will with you'.split(' '));
/** "multicultural" is a word of its own, and not a mishearing of "multiculturalism". */
const kindred = (a, b) => a !== b && a.length > 5 && b.length > 5 && (a.startsWith(b.slice(0, -2)) || b.startsWith(a.slice(0, -1)));
const edge = (w) => [/^[^\p{L}\p{N}]*/u.exec(w)[0], /[^\p{L}\p{N}]*$/u.exec(w)[0]];

export class Terms {
  /** `english: false`: the ordinary words of the lecture aren't known, so only names are put right, and the rest is left to Claude. `list`: the terms. `heard`: { mishearing: term }. `maybe`: the same, for mishearings that are ordinary words. `common`: ordinary words. */
  constructor(list, heard, maybe, common, { english = true } = {}) {
    this.english = english; this.common = common; this.names = new Set(); this.own = new Set(); this.heard = new Map(); this.maybe = new Map(); this.full = new Map(); this.entries = []; const seen = new Set();
    const ordinary = (w) => w.length < 3 || common.has(w) || (w.endsWith('s') && common.has(w.slice(0, -1)));
    this.ordinary = (w) => ordinary(w) || this.own.has(w) || (w.endsWith('s') && this.own.has(w.slice(0, -1)));
    const add = (text) => { const k = norm(text); if (seen.has(k)) return; seen.add(k); this.full.set(k, text); const s = sound(text); if (s.length >= 4 && !/^[\p{Lu}\d&./+-]{2,6}$/u.test(text)) this.entries.push({ text, s, n: k.split(' ').length }); };
    for (const t of list) {
      const parts = t.split(/\s+/), rare = parts.map((p) => norm(p)).filter((p) => p && !ordinary(p.split(' ')[0])); for (const w of norm(t).split(' ')) if (w.length > 2) this.own.add(w);
      if (rare.length) add(t); else this.full.set(norm(t), t);
      // "Slutsky" is worth knowing without its "equation", and of a person the surname.
      const person = parts.length > 1 && parts.every((p) => /^(\p{Lu}|von$|de$|di$|van$)/u.test(p) && !/[-–]/.test(p)); if (person) this.names.add(t);
      if (parts.length > 1) for (const p of person ? parts.slice(-1) : parts) { const w = p.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''), k = norm(w); if (k.length > 4 && k.split(' ').some((x) => !ordinary(x))) add(w); }
    }
    const put = (map, from) => { for (const [k, t] of Object.entries(from)) if (!this.full.has(k)) map.set(k, t); };
    put(this.heard, heard); put(this.maybe, maybe); this.cache = new Map();
    this.byFirst = {}; for (const e of this.entries) (this.byFirst[this.kind(e.s[0])] ??= []).push(e);
  }
  kind(c) { return VOWEL.includes(c) || c === 'h' ? 'a' : 'bp'.includes(c) ? 'b' : 'dt'.includes(c) ? 'd' : 'gkCSszJ'.includes(c) ? 'k' : 'vfw'.includes(c) ? 'v' : c; }
  /** The term that sounds most like this, and how far it is: 0 is the same sound. */
  closest(text, most) {
    const id = `${most}|${text}`, had = this.cache.get(id); if (had !== undefined) return had;
    const s = sound(text); let best = null;
    if (s.length >= 4) for (const e of this.byFirst[this.kind(s[0])] ?? []) {
      const size = Math.max(4, (e.s.length + s.length) / 2), limit = Math.min(e.s.length < 6 ? most * 0.6 : most, best?.far ?? most) * size; if (Math.abs(e.s.length - s.length) * 0.4 > limit) continue;
      const far = apart(s, e.s, limit) / size; if (far <= most && (!best || far < best.far)) best = { term: e.text, far };
    }
    if (this.cache.size > 4000) this.cache.clear(); this.cache.set(id, best); return best;
  }
  /** The words from position `from` on that were meant to be a term: [{ i, n, now }]. `open`: the last word may be half a word. */
  find(words, from = 0, open = false) {
    const bare = words.map((w) => norm(w)), end = words.length - (open ? 1 : 0), out = [];
    for (let i = from; i < end; i++) {
      let hit = null;
      for (let n = Math.min(MOST, end - i); n; n--) {
        const span = bare.slice(i, i + n), text = span.join(' ').trim(); if (!span[0] || !span.at(-1) || words.slice(i, i + n - 1).some((w) => /[.?!;:]$/.test(w))) continue;
        if (this.full.has(text)) { hit = text.split(' ').some((w) => !this.ordinary(w) || !this.common.has(w)) && this.styled(words, i, n, this.full.get(text)); if (hit) break; hit = { i, n }; break; }
        const said = this.heard.get(text); if (said) { hit = { i, n, now: this.dress(words, i, n, said), far: 0 }; break; }
        if (n > 4 || (n === 1 && span[0].length < 5) || /n['’]t\P{L}*$/iu.test(words[i]) || SMALL.has(span[0]) || (n > 1 && SMALL.has(span.at(-1)))) continue;
        // Ordinary words are only touched when they sound exactly like a longer term, as "cob Douglas" and "back propagation" do.
        if (!this.english && (i === 0 || /[.?!]$/.test(words[i - 1]) || !words.slice(i, i + n).every((w) => /^\P{L}*\p{Lu}/u.test(w)))) continue;
        const rare = text.split(' ').some((w) => !this.ordinary(w)); if (!rare && n === 1) continue;
        const c = this.closest(text, rare ? FIT : 0.03); if (c && (rare || sound(text).length > 6) && !kindred(text, norm(c.term)) && (!hit || c.far < hit.far)) hit = { i, n, now: this.dress(words, i, n, c.term), far: c.far };
      }
      if (!hit) continue;
      if (hit.now) out.push({ i: hit.i, n: hit.n, now: hit.now }); i += hit.n - 1;
    }
    return out;
  }
  /** Heard rightly but written differently, such as "Cobb Douglas" or "xg boost": only joins and hyphens are changed, and only for rare words. */
  styled(words, i, n, term) {
    const was = words.slice(i, i + n).join(' '), [a, z] = [edge(words[i])[0], edge(words[i + n - 1])[1]], inner = was.slice(a.length, was.length - z.length);
    if (inner.toLowerCase() === term.toLowerCase()) {   // a name in small letters: "slutsky equation"
      const w = inner.split(' '), out = term.split(' ').map((t, j) => /^\p{Lu}/u.test(t) && w[j] === w[j].toLowerCase() && !this.common.has(norm(t)) ? t : w[j]).join(' '); return out === inner ? null : { i, n, now: a + out + z, far: 0 };
    }
    if (n < 2 || term.split(' ').length === n) return null;
    return { i, n, now: a + term + z, far: 0 };
  }
  dress(words, i, n, term) {
    const a = edge(words[i])[0], last = words[i + n - 1]; let z = edge(last)[1]; const own = /['’]s$/i.exec(last.slice(0, last.length - z.length)); if (own && !/['’]s$/.test(term)) z = own[0] + z;
    if (/^(the|a|an)$/i.test(norm(words[i])) && !/^(the|a|an)\b/i.test(term)) term = `${words[i]} ${term}`;
    const first = i === 0 || /[.?!]["”')]?$/.test(words[i - 1]); return a + (first && /^\p{Ll}/u.test(term) && /^\P{L}*\p{Lu}/u.test(words[i]) ? term[0].toUpperCase() + term.slice(1) : term) + z;
  }
  /** Terms that may be hidden in a text, the likeliest first. Claude decides about these. */
  hints(text, max = 24) {
    const words = norm(text).split(' ').slice(-90), got = new Map(), put = (t, far) => { if (!(got.get(t) <= far)) got.set(t, far); };
    for (let i = 0; i < words.length; i++) for (let n = 1; n <= 4 && i + n <= words.length; n++) {
      const t = words.slice(i, i + n).join(' '); if (this.full.has(t)) continue; const m = this.maybe.get(t) ?? this.heard.get(t); if (m) put(m, 0);
      if (t.length > 4 && (n > 1 || !this.ordinary(t))) { const c = this.closest(t, LOOSE); if (c) put(c.term, c.far + (t.split(' ').every((w) => this.ordinary(w)) ? 0.12 : 0)); }
    }
    return [...got].sort((a, b) => a[1] - b[1]).slice(0, max).map(([t]) => t);
  }
}
