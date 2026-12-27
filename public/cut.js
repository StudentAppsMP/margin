// Deleting parts of a transcript, together with what the notes took from them. No DOM, no network.
import { norm } from './insights.js';
import { wordsOf } from './figure.js';

/** Everything beside the transcript that can repeat what was said. */
const NOTES = ['title', 'auto', 'description', 'summary', 'now', 'topics', 'terms', 'questions', 'answered', 'asked', 'missed', 'retired', 'covered', 'learned', 'sure', 'replies', 'chat', 'actions', 'decisions', 'open', 'voices'];
const PLAIN = new Set('about above after again also although always another because been before being below between both came come could does doing done down each even every from gets give goes going gone have having here into itself just keep kind know last less like little look made make many maybe mean more most much must need never next okay only other over part people quite really right said same says should show since some something still such sure take tell than that their them then there these they thing things think this those though through time today under until very want well went were what when where which while will with without word words would your yours'.split(' '));
const words = (t) => norm(t).split(' ').filter(Boolean);
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

/** Takes words [from, to) out of a passage. A passage with nothing left stays as an empty place, so ids and times keep their meaning. */
function take(s, from, to) {
  const all = s.text.split(/\s+/), out = all.slice(from, to), n = out.length, move = (p) => (p >= to ? p - n : p);
  s.text = [...all.slice(0, from), ...all.slice(to)].join(' '); s.count -= n; s.closed = true;
  s.low = s.low.filter((p) => p < from || p >= to).map(move);
  if (s.fixes) s.fixes = s.fixes.filter((f) => f.i + f.n <= from || f.i >= to).map((f) => ({ ...f, i: move(f.i) }));
  if (s.at) s.at.splice(from, n); if (s.who) { s.who = s.who.map(([p, id]) => [p >= to ? p - n : Math.min(p, from), id]).filter(([p], k, a) => p < s.count && p !== a[k + 1]?.[0]); if (!s.who.length) delete s.who; }
  for (const k of ['sent', 'proof']) if (s[k] > from) s[k] = Math.max(from, s[k] - n);
  if (!s.count) { s.cut = true; s.text = ''; s.low = []; delete s.at; delete s.who; delete s.fixes; delete s.unclear; delete s.gap; }
  return out;
}

/**
 * Deletes parts of the transcript. `parts`: [{ id, from, to }], in word positions; without from and to, the whole passage.
 * Notes, questions, answers and chat that rest on the deleted words go too, unless `keepNotes`. Returns a function that undoes it, or null.
 */
export function cut(l, parts, { keepNotes = false } = {}) {
  const old = [], gone = new Map(), before = l.segments.map((s) => ` ${norm(s.text)} `).join('');
  const notes = clone(Object.fromEntries(NOTES.map((k) => [k, l[k]]))), spoken = [];
  for (const { id, from = 0, to = Infinity } of parts) {
    const s = l.segments.find((x) => x.id === id); if (!s || s.cut || (s.count && from >= Math.min(to, s.count))) continue;
    old.push([s, clone(s)]);
    const out = s.gap ? (take(s, 0, 0), []) : take(s, from, Math.min(to, s.count)); gone.set(id, out); spoken.push(out);
  }
  if (!old.length) return null;
  if (keepNotes) unquote(l); else forget(l, gone, spoken, before);
  const now = { replies: l.replies.length, chat: l.chat.length };
  return () => {
    for (const [s, was] of old) { for (const k of Object.keys(s)) delete s[k]; Object.assign(s, was, { closed: true }); }
    // What was added since the deletion stays.
    for (const k of ['replies', 'chat']) notes[k].push(...l[k].slice(now[k]));
    Object.assign(l, notes);
  };
}

/** The notes stay, without the professor's literal words. */
function unquote(l) {
  for (const q of [...l.questions, ...l.answered, ...l.asked, ...l.missed]) q.quote = '';
  for (const r of l.replies) if (r.question) r.heard = r.question;
}

function forget(l, gone, spoken, before) {
  const left = l.segments.filter((s) => s.count), text = left.map((s) => ` ${norm(s.text)} `).join(''), still = new Set(text.split(' '));
  // Words that were only said in the deleted part. Names and numbers among them are enough to give it away.
  const lost = new Set(), telling = new Set();
  for (const part of spoken) part.forEach((w, i) => { for (const n of words(w)) if (!still.has(n)) { if (/\d/.test(n) || (i && /^\p{Lu}/u.test(w) && !/[.?!…]$/.test(part[i - 1]) && n.length > 1)) telling.add(n); if (n.length > 3 && !PLAIN.has(n)) lost.add(n); } });
  const whole = (id) => l.segments.find((s) => s.id === id)?.cut && gone.has(id);
  /** Does this text repeat the deleted part? Next to the deleted words, one of them is enough. */
  const repeats = (t, near) => { const w = new Set(words(t)); let n = 0; for (const x of w) { if (telling.has(x)) return true; if (lost.has(x)) n++; } return n >= (near ? 1 : 2); };
  const bad = (x, t) => whole(x.seg) || repeats(t, gone.has(x.seg));
  const near = (id) => { const i = l.segments.findIndex((s) => s.id === id); return (l.segments.slice(i).find((s) => s.count) ?? left.at(-1))?.id ?? id; };
  const sentences = (t) => (t ?? '').split(/(?<=[.!?…])\s+/).filter((x) => !repeats(x)).join(' ');

  l.summary = sentences(l.summary); l.description = sentences(l.description); if (repeats(l.auto)) l.auto = '';
  for (const [k, v] of Object.entries(l.learned)) if (repeats(v, true) || repeats(k, true)) { delete l.learned[k]; delete l.sure[k]; }
  // A concept that is also mentioned elsewhere is kept, and points there.
  l.terms = l.terms.filter((t) => {
    if (repeats(`${t.term} ${t.definition} ${t.example ?? ''}`, gone.has(t.seg) && !whole(t.seg))) return false; if (!whole(t.seg)) return true;
    const s = left.find((x) => ` ${norm(x.text)} `.includes(` ${norm(t.term)} `)); if (s) t.seg = s.id; return Boolean(s);
  });
  l.covered = l.covered.filter((c) => !bad(c, c.text));
  for (const k of ['actions', 'decisions', 'open']) if (l[k]) l[k] = l[k].filter((x) => !bad(x, `${x.text} ${x.who ?? ''} ${x.due ?? ''}`));
  const trim = (n) => {
    n.points = n.points.filter((p) => !bad(p, p.text)); if (n.explanation && bad(n.explanation, n.explanation.text)) n.explanation = null;
    if (n.formulas) n.formulas = n.formulas.filter((f) => !bad(f, `${f.tex.replace(/\\[A-Za-z]+/g, ' ')} ${f.means}`)); if (n.figures) n.figures = n.figures.filter((f) => !bad(f, wordsOf(f)));
    if (n.topic) { if (repeats(n.topic.text, gone.has(n.topic.seg))) n.topic = null; else if (whole(n.topic.seg)) n.topic.seg = near(n.topic.seg); }
    return n.topic || n.points.length || n.explanation || n.formulas?.length || n.figures?.length;
  };
  const keep = [], place = l.topics.map((t, i) => { const topic = t.topic; if (!trim(t) && !l.terms.some((x) => x.topic === i)) return null; t.topic ??= { text: 'Notes', seg: near(topic?.seg) }; keep.push(t); return keep.length - 1; });
  const past = l.topics.length; l.topics = keep;
  for (const t of l.terms) if (t.topic != null) t.topic = t.topic >= past ? t.topic - past + keep.length : place[t.topic] ?? keep.length;
  if (l.now && !trim(l.now)) l.now = null;

  const quoted = (q) => { const x = norm(q.quote ?? ''); return !x || !before.includes(x) || text.includes(x); };
  for (const k of ['questions', 'answered', 'asked', 'missed']) l[k] = l[k].filter((q) => !whole(q.seg) && quoted(q) && !repeats(`${q.text} ${q.why ?? ''}`, gone.has(q.seg)));
  l.retired = l.retired.filter((t) => !repeats(t));
  l.replies = l.replies.filter((r) => { const x = norm(r.heard); return !(x && before.includes(x) && !text.includes(x)) && !repeats(`${r.heard} ${r.question} ${r.text} ${r.why}`, gone.has(r.seg)); });
  // A question to Margin and its answer go together.
  const drop = new Set(); l.chat.forEach((m, i) => { if (repeats(m.text)) { drop.add(i); const o = m.you ? i + 1 : i - 1; if (l.chat[o] && l.chat[o].you !== m.you) drop.add(o); } });
  l.chat = l.chat.filter((_, i) => !drop.has(i));
}
