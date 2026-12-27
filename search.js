// Searching the saved lectures: in what was said, and in everything that was noted. No DOM, no network.
import { LISTS } from './meeting.js';
import { nameOf } from './lecture.js';
import { wordsOf } from './figure.js';

/** Small letters without accents, so that "perche" finds "perché". Every letter stays one letter, so places in the text keep their numbers. */
export const fold = (t) => String(t).replace(/[\u00c0-\u024f]/g, (c) => c.normalize('NFD')[0]).replace(/[’‘]/g, "'").toLowerCase();
export const terms = (typed) => fold(typed).split(/\s+/).filter(Boolean);

const kept = new WeakMap();   // a saved lecture is replaced, never changed, so its text is put together once
/** Everything a lecture holds, in pieces: { text, low, what, seg }. `seg` is the passage a piece belongs to. */
function piecesOf(l) {
  let all = kept.get(l); if (all) return all; all = [];
  const put = (what, text, seg) => { text = String(text ?? '').replace(/\s+/g, ' ').trim(); if (text) all.push({ what, text, seg, low: fold(text) }); };
  put('title', nameOf(l)); put('title', l.description); put('title', l.summary);
  for (const s of l.segments ?? []) if (s.count) put('said', s.text, s.id);
  for (const t of [...(l.topics ?? []), ...(l.now ? [l.now] : [])]) {
    put('note', t.topic?.text, t.topic?.seg); put('note', t.explanation?.text, t.explanation?.seg);
    for (const p of t.points ?? []) put('note', p.text, p.seg);
    for (const f of t.formulas ?? []) put('note', f.means, f.seg);
    for (const f of t.figures ?? []) put('note', wordsOf(f), f.seg);
  }
  for (const t of l.terms ?? []) put('note', `${t.term}: ${t.definition}${t.example ? ` ${t.example}` : ''}`, t.seg);
  for (const [k] of LISTS) for (const x of l[k] ?? []) put('note', [x.text, x.who, x.due].filter(Boolean).join(', '), x.seg);
  for (const r of l.replies ?? []) put('answer', `${r.question || r.heard} ${r.text ?? ''} ${r.why ?? ''}`, r.seg);
  for (const m of l.chat ?? []) put('chat', m.text);
  kept.set(l, all); return all;
}
/**
 * Looks for all of `words` (from terms()) in a lecture. Null when one is missing, or { hit }: the piece that holds most of them,
 * what was said before what was noted, as { what, seg, text, at }. `also`: other words that count as the lecture's own, such as its course.
 */
export function look(l, words, also = '') {
  const all = piecesOf(l), name = fold(also); if (!words.every((w) => name.includes(w) || all.some((p) => p.low.includes(w)))) return null;
  let hit = null, most = 0; for (const p of all) { if (p.what === 'title') continue; const n = words.filter((w) => p.low.includes(w)).length; if (n > most) { most = n; hit = p; } }
  return { hit: hit && { what: hit.what, seg: hit.seg, text: hit.text, at: Math.min(...words.map((w) => hit.low.indexOf(w)).filter((i) => i >= 0)) } };
}
/** The words around the place that was found. */
export function around({ text, at }, most = 150) { const from = at < 40 ? 0 : text.lastIndexOf(' ', at - 24) + 1; return `${from ? '…' : ''}${text.slice(from, from + most)}${from + most < text.length ? '…' : ''}`; }
