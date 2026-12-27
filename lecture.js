// The lecture itself: transcript, questions, terms. No DOM, no network, so it can be tested alone.
import { add } from './usage.js';
import { alike, norm } from './insights.js';
import { plausible } from './quick.js';
import { pieces } from './maths.js';
import { LISTS, owner, record } from './meeting.js';
import { CELL, speakers } from './voices.js';
import { figureMarkdown, withFigures } from './figure.js';

export const clock = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
export const countWords = (t) => (t.match(/\S+/g) || []).length;

/** The student's own title wins, then the one Claude keeps for the whole lecture. */
export const nameOf = (l) => l.title || l.auto || l.now?.topic?.text || (l.kind === 'meeting' ? 'Untitled meeting' : 'Untitled lecture');

const UNSURE = 0.45;          // a word the recogniser gives less than this is marked unclear
const SOFT = 18, HARD = 45;   // words: end a segment at a sentence after SOFT, anywhere after HARD
const MOUTHFUL = 700;         // words of new speech in one request. More would be squeezed into too few notes
const GAP = 4;                // seconds of quiet that start a new segment
export const LINGER = 60;     // seconds a question stays once the professor has moved on

export class Lecture {
  constructor(saved) {
    Object.assign(this, { id: `l${Date.now()}`, title: '', auto: '', description: '', started: Date.now(), seconds: 0, segments: [], summary: '', now: null, topics: [], terms: [], questions: [], answered: [], asked: [], missed: [], retired: [], covered: [], replies: [], learned: {}, sure: {}, kept: [], chat: [], used: null, course: '', seq: 0, qseq: 0, aseq: 0 }, saved);
    // When each word was said only counts for the sound it was heard in, and that is over.
    if (this.meeting) { for (const [k] of LISTS) this[k] ??= []; this.voices ??= {}; for (const s of this.segments) delete s.at; }
    this.partial = null; this.words = null; this.fresh = {}; this.replies = this.replies.filter((r) => r.text); for (const r of this.replies) delete r.pending;
  }

  /** `kind` is 'meeting', or nothing for a lecture. */
  get meeting() { return this.kind === 'meeting'; }

  /** A live guess. It replaces the previous guess and never enters the transcript. */
  setPartial(text, at) {
    text = text.trim();
    this.partial = text ? { text: this.amend(text, at), at: this.partial?.at ?? at } : null;
  }

  /** Would words that begin at this moment carry on the last passage, or open a new one? */
  joins(at) { const s = this.segments.at(-1); return Boolean(s && !s.closed && s.count < HARD && !(s.count >= SOFT && /[.?!…]["')\]]?$/.test(s.text)) && at - s.end <= GAP); }

  /** Settled wording. The guess it settles is discarded, so nothing is shown twice. */
  addFinal({ text, words = [], reason }, at) {
    const start = this.partial?.at ?? at;
    this.partial = null;
    text = text.trim();
    if (!text) return null;
    let s = this.segments.at(-1);
    const fresh = !this.joins(start);
    if (fresh) { s = { id: `s${++this.seq}`, t: start, end: at, text: '', count: 0, low: [], sent: 0 }; this.segments.push(s); }
    const base = s.count;
    s.text = s.text ? `${s.text} ${text}` : text;
    // Remember unsure words by position, so the right "the" is marked and not every "the".
    if (words.length && words.length === countWords(text)) words.forEach((w, i) => { if (w.c != null && w.c < UNSURE) s.low.push(base + i); });
    if (this.meeting) { if ((s.at || !base) && words.length === countWords(text) && words.every((w) => w.t != null)) s.at = [...(s.at ?? []), ...words.map((w) => Math.round(w.t * 100) / 100)]; else delete s.at; if (s.who) this.runs(s, [...s.who, [base, 0]]); }
    s.count = countWords(s.text);
    s.end = at;
    if (reason) { s.unclear = reason; s.closed = true; }
    this.recall(s, base, at);
    return s;
  }

  /**
   * Puts a wrongly heard word right. Returns where the text changed, or null if there was nothing to change.
   * The words as they were heard are kept with the passage, so a correction can always be taken back.
   */
  fix(id, wrong, right, from = 0) {
    const s = this.segments.find((x) => x.id === id), want = norm(wrong), key = `${id} ${want}`;
    if (!s?.count || this.kept.includes(key) || !plausible(wrong, right)) return null;
    const words = s.text.split(/\s+/), k = wrong.trim().split(/\s+/).length, spots = [];
    for (let i = 0; i + k <= words.length; i++) if (norm(words.slice(i, i + k).join(' ')) === want) spots.push(i);
    const i = spots.find((p) => p >= from && s.low.some((l) => l >= p && l < p + k)) ?? spots.find((p) => p >= from) ?? spots[0]; if (i == null) return null;
    const was = words.slice(i, i + k).join(' '), lead = /^["“'(]+/.exec(was)?.[0] ?? '', tail = /[.,;:?!)"”…]+$/.exec(was)?.[0] ?? '', now = `${lead}${right.trim().replace(/^["“(]+|[.,;:?!)"”…]+$/g, '')}${tail}`.split(/\s+/);
    const old = (s.fixes ?? []).find((f) => f.i < i + k && f.i + f.n > i);
    this.learn(want, right);
    return this.swap(s, i, k, now, old && old.i === i && old.n === k ? old.was : was);
  }
  /** Marks a phrase that makes no sense, so it shows as unsure. */
  doubt(id, phrase) {
    const s = this.segments.find((x) => x.id === id), want = norm(phrase), k = want.split(' ').length, all = s?.text.split(/\s+/) ?? [], i = want ? all.findIndex((_, p) => norm(all.slice(p, p + k).join(' ')) === want) : -1; if (i < 0) return false;
    s.low = [...new Set([...s.low, ...Array.from({ length: k }, (_, n) => i + n)])].sort((a, b) => a - b); return true;
  }
  /** Remembers a mishearing. `now`: it was found in the words being said at this moment, so it holds for them at once. */
  learn(wrong, right, now) {
    wrong = norm(wrong); if (this.learned[wrong] === right.trim()) { if (now == null) this.sure[wrong] = (this.sure[wrong] ?? 1) + 1; } else this.learned[wrong] = right.trim();
    if (now != null) this.fresh[wrong] = now;
  }
  /** A phrase, or a rare word put right twice, is wrong every time. An ordinary word may be right elsewhere: "sex" is not always "section". */
  always(wrong, at) { return wrong.includes(' ') || (this.sure[wrong] >= 2 && !this.ordinary?.(wrong)) || at - this.fresh[wrong] < 25; }
  /** The live guess with everything put right that is already known. */
  amend(text, at) {
    for (const [wrong, right] of Object.entries(this.learned)) {
      if (!this.always(wrong, at) || !norm(text).includes(wrong)) continue;
      const words = text.split(/\s+/), k = wrong.split(' ').length;
      for (let i = 0; i + k <= words.length; i++) if (norm(words.slice(i, i + k).join(' ')) === wrong) { const end = /[.,;:?!)"”…]+$/.exec(words[i + k - 1])?.[0] ?? ''; words.splice(i, k, ...`${right}${end}`.split(' ')); }
      text = words.join(' ');
    }
    return this.special(text);
  }
  /** The special words of the subject, put right without asking anybody. `words` is a function that gives the current list, or null. */
  special(text) {
    const known = this.words?.(); if (!known || !text) return text;
    const all = text.split(/\s+/); for (const f of known.find(all, 0, true).reverse()) if (!this.refused(all.slice(f.i, f.i + f.n))) all.splice(f.i, f.n, f.now); return all.join(' ');
  }
  /** The student has changed this back before. */
  refused(was) { const k = ` ${norm(was.join(' '))}`; return this.kept.some((x) => x.endsWith(k)); }
  spot(s, from = 0) {
    const known = this.words?.(), all = known && s.count ? s.text.split(/\s+/) : []; let n = 0;
    for (const f of (all.length ? known.find(all, Math.max(0, from)) : []).reverse()) {
      const was = all.slice(f.i, f.i + f.n); if (this.refused(was)) continue;
      const old = (s.fixes ?? []).find((x) => x.i < f.i + f.n && x.i + x.n > f.i); this.swap(s, f.i, f.n, f.now.split(' '), old ? (old.i === f.i && old.n === f.n ? old.was : null) : was.join(' ')); n++;
    }
    return n;
  }
  /** Puts back what was heard, and never changes it again. */
  unfix(id, i) {
    const s = this.segments.find((x) => x.id === id), f = s?.fixes?.find((x) => x.i === i); if (!f) return null;
    this.kept.push(`${id} ${norm(f.was)}`); delete this.learned[norm(f.was)]; delete this.sure[norm(f.was)]; delete this.fresh[norm(f.was)];
    return this.swap(s, f.i, f.n, f.was.split(/\s+/), null);
  }
  /** The student writes what was really said. It counts everywhere it was heard the same wrong way, and no program changes it again. Returns how many places changed. */
  correct(id, from, to, text) {
    const s = this.segments.find((x) => x.id === id), now = text.trim().split(/\s+/).filter(Boolean); if (!s?.count || !now.length || from >= to || to > s.count) return 0;
    const heard = s.text.split(/\s+/).slice(from, to).join(' '); if (heard === now.join(' ')) return 0;
    const right = now.join(' '), wrong = norm(heard), old = (s.fixes ?? []).find((f) => f.i < to && f.i + f.n > from), keep = (x) => { const key = `${x.id} ${norm(right)}`; if (!this.kept.includes(key)) this.kept.push(key); };
    this.kept = this.kept.filter((k) => !k.endsWith(` ${wrong}`));
    this.swap(s, from, to - from, now, old ? (old.i === from && old.n === to - from ? old.was : null) : heard); keep(s); let n = 1;
    // Only a changed capital or comma says nothing about other places, and a whole sentence is hardly ever said twice.
    if (!wrong || wrong === norm(right) || to - from > 5) return n;
    this.learned[wrong] = right.replace(/^["“(]+|[.,;:?!)"”…]+$/g, ''); this.sure[wrong] = 2; const k = wrong.split(' ').length;
    if (this.always(wrong, Infinity)) for (const x of this.segments) for (let p = 0, all = x.count ? x.text.split(/\s+/) : []; p + k <= all.length; p++) {
      if (norm(all.slice(p, p + k).join(' ')) !== wrong || (x.fixes ?? []).some((f) => f.i < p + k && f.i + f.n > p)) continue;
      const end = /[.,;:?!)"”…]+$/.exec(all[p + k - 1])?.[0] ?? ''; this.swap(x, p, k, `${this.learned[wrong]}${end}`.split(' '), all.slice(p, p + k).join(' ')); keep(x); all = x.text.split(/\s+/); p += now.length - 1; n++;
    }
    return n;
  }
  swap(s, i, k, now, was) {
    const words = s.text.split(/\s+/), at = words.slice(0, i).join(' ').length + (i ? 1 : 0), before = s.text.length, by = now.length - k;
    const move = (p) => (p >= i + k ? p + by : p), clear = (p, n = 1) => p >= i + k || p + n <= i;
    s.text = [...words.slice(0, i), ...now, ...words.slice(i + k)].join(' ');
    s.low = s.low.filter((p) => clear(p)).map(move);
    s.fixes = (s.fixes ?? []).filter((f) => clear(f.i, f.n)).map((f) => ({ ...f, i: move(f.i) })); if (was) s.fixes.push({ i, n: now.length, was });
    if (s.sent > i) s.sent = Math.max(0, s.sent + by); if (s.proof > i) s.proof = Math.max(0, s.proof + by); s.count += by;
    if (s.at) s.at.splice(i, k, ...now.map((_, n) => s.at[Math.min(i + k - 1, i + n)])); if (s.who) this.runs(s, s.who.map(([p, id]) => [p <= i ? p : p >= i + k ? p + by : i + now.length, id]));
    const what = { seg: s.id, at, by: s.text.length - before }; this.changed?.(what); return what;
  }
  /** What was put right once is put right at once the next time. */
  recall(s, from, at = 0) {
    for (const [wrong, right] of Object.entries(this.learned)) {
      const k = wrong.split(' ').length, words = s.text.split(/\s+/), i = words.findIndex((_, p) => p >= from && (this.always(wrong, at) || s.low.some((l) => l >= p && l < p + k)) && norm(words.slice(p, p + k).join(' ')) === wrong);
      if (i >= 0) this.fix(s.id, wrong, right, i);
    }
    this.spot(s, from - 3);
  }

  /* ---------- who is speaking, in a meeting ---------- */
  /** s.who: [[word, speaker], ...], where each speaker begins. Speaker 0 is not known yet. */
  runs(s, list) { const out = []; for (const [i, id] of list) { if (out.length && out.at(-1)[0] === i) out.pop(); if (out.at(-1)?.[1] !== id) out.push([i, id]); } if (out.some(([, id]) => id)) s.who = out; else delete s.who; }
  /** Takes in who spoke when, for every quarter of a second since `from`. Gives the ids of the passages that changed. */
  tell(line, from = 0) {
    const out = []; for (const s of this.segments) {
      if (!s.at?.length || s.at.length !== s.count) continue; const at = s.at.map((t) => t - from), n = at.filter((t) => t < line.length * CELL).length, was = JSON.stringify(s.who);
      this.runs(s, [...speakers(line, at.slice(0, n), s.text.split(/\s+/)), ...(n < s.count ? [[n, 0]] : [])]); if (JSON.stringify(s.who) !== was) out.push(s.id);
    } return out;
  }
  /** The parts of a passage by speaker: [{ id, i, text }]. */
  parts(s) { const w = s.text.split(/\s+/), r = s.who?.[0][0] === 0 ? s.who : [[0, 0], ...(s.who ?? [])]; return r.map(([i, id], k) => ({ id, i, text: w.slice(i, r[k + 1]?.[0]).join(' ') })).filter((p) => p.text); }
  called(id) { return this.voices?.[id]?.name || `Speaker ${id}`; }
  /** Two numbers with one name are one person. This is the first of them. */
  /** The words said from now on are heard on another clock, so the ones before keep the speaker they have. */
  still() { for (const s of this.segments) delete s.at; }
  person(id) { const n = this.called(id); return this.people().find((p) => p.name === n)?.id ?? id; }
  /** Everybody who has been heard: [{ id, name, guess, words }]. */
  people() { const m = new Map(); for (const s of this.segments) for (const p of s.who ? this.parts(s) : []) if (p.id) { const name = this.called(p.id), x = m.get(name) ?? { id: p.id, name, guess: Boolean(this.voices[p.id]?.guess), words: 0 }; x.words += countWords(p.text); x.id = Math.min(x.id, p.id); m.set(name, x); } return [...m.values()].sort((a, b) => a.id - b.id); }
  /** A passage with the names of who said what, as the AI reads it and the download has it. */
  said(s) { return s.who ? this.parts(s).map((p) => `${p.id ? this.called(p.id) : 'Somebody'}: ${p.text}`).join(' ') : s.text; }
  /** Gives a speaker a name, also in the minutes. An empty name takes it away. `guess`: the AI took it from what was said. */
  name(id, name, guess = false) {
    const old = this.called(id), ids = [...new Set(this.segments.flatMap((s) => (s.who ?? []).map((w) => w[1])))].filter((x) => x && this.called(x) === old); name = name.replace(/\s+/g, ' ').trim().slice(0, 40); if (!ids.includes(id)) ids.push(id);
    for (const x of ids) if (name && name !== `Speaker ${x}`) this.voices[x] = { name, ...(guess && { guess }) }; else delete this.voices[x];
    const now = this.called(id); if (now === old) return; const at = new RegExp(`(?<![\\p{L}\\p{N}])${old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), put = (o, k) => { if (o?.[k]) o[k] = o[k].replace(at, () => now); };
    put(this, 'summary'); put(this, 'description'); for (const t of [...this.topics, this.now]) { put(t?.explanation, 'text'); for (const p of t?.points ?? []) put(p, 'text'); } for (const [k] of LISTS) for (const x of this[k]) { put(x, 'text'); put(x, 'who'); }
  }

  /** A question asked aloud. It joins the lecture when it is put into `replies`, once it has been asked in full. */
  newReply(heard, at) { return { id: `a${++this.aseq}`, heard, question: '', text: '', why: '', by: 'quick', at, seg: this.segments.at(-1)?.id ?? '' }; }
  /** How many words have been said so far, the live guess included. */
  spoken() { return this.segments.reduce((n, s) => n + s.count, 0) + (this.partial ? countWords(this.partial.text) : 0); }
  /** The newest words, with the live guess: what the question detector and the fast model read. */
  tail(n = 260) { const t = [...this.segments.slice(-14).map((s) => s.text), this.partial?.text ?? ''].filter(Boolean).join(' ').split(/\s+/); return t.slice(-n).join(' '); }

  addGap(seconds, at) { const s = this.segments.at(-1); if (s) s.closed = true; this.segments.push({ id: `s${++this.seq}`, t: at, end: at, text: '', count: 0, low: [], sent: 0, gap: Math.round(seconds), closed: true }); }
  closeSegment() { const s = this.segments.at(-1); if (s) s.closed = true; }

  unsent() { return this.segments.reduce((n, s) => n + s.count - s.sent, 0); }

  /** What Claude reads: the new speech, a little of what came just before, and the running summary. */
  request(prior = { covered: [], answered: [] }) {
    const spoken = this.segments.filter((s) => s.count);
    let from = spoken.findIndex((s) => s.count > s.sent);
    if (from < 0) from = spoken.length;
    // After a long stretch without an AI there is more than fits. The oldest goes first, so that nothing is left out and nothing is sent twice.
    const pick = spoken.slice(Math.max(0, from - 2), from); let words = 0;
    for (const s of spoken.slice(from)) { if (words && (words + s.count - s.sent > MOUTHFUL || pick.length >= 60)) break; pick.push(s); words += s.count - s.sent; }
    const req = {
      notes: this.now ? [this.now.explanation?.text, ...(this.now.formulas ?? []).map((f) => `$${f.tex}$`), ...this.now.points.slice(-8).map((p) => `- ${p.text}`)].filter(Boolean).join('\n').slice(0, 1800) : '', drawn: this.topics.concat(this.now ?? []).flatMap((t) => (t.figures ?? []).map((f) => f.title)).slice(-8),
      subject: this.title, topic: this.now?.topic?.text ?? '', title: this.auto, summary: this.summary,
      segments: pick.map((s) => ({ id: s.id, time: clock(s.t), text: s.text, isNew: s.count > s.sent, unclear: s.low.map((i) => s.text.split(/\s+/)[i]).filter(Boolean) })),
      questions: this.questions.map(({ id, text }) => ({ id, text })),
      retired: [...pickRelevant(prior.answered, pick, 4), ...this.retired.slice(-6)],
      covered: pickRelevant(this.covered.map((c) => c.text), pick, 8),
      asked: this.openReply(),
      prior: [...(prior.summaries ?? []).slice(-1).map((t) => t.slice(0, 350)), ...pickRelevant(prior.covered, pick, 6)], terms: pickRelevant(this.terms.map((t) => t.term), pick, 25),
    };
    if (this.meeting) Object.assign(req, { kind: 'meeting', segments: req.segments.map((s, i) => ({ ...s, text: this.said(pick[i]) })), nameless: this.people().filter((p) => p.guess || p.name === `Speaker ${p.id}`).map((p) => p.name), retired: this.retired.slice(-20), prior: (prior.summaries ?? []).slice(-2) }, Object.fromEntries(LISTS.map(([k]) => [k, this[k].filter((x) => !x.done).slice(-40).map(({ id, text, who, due }) => ({ id, text, who, due }))])));
    return { req, sent: pick.map((s) => [s, s.count]) };
  }

  /** The latest question asked aloud, until a thorough look has confirmed its answer or the professor has given theirs. */
  openReply() { const r = this.replies.at(-1); return r && !r.pending && (r.by !== 'professor') && (r.looks ?? 0) < 3 ? { id: r.id, question: r.question || r.heard, answer: [r.text, r.why].filter(Boolean).join(' ') } : null; }
  settleReply(v) {
    const r = v && this.replies.find((x) => x.id === v.id); if (!r) return;
    r.looks = (r.looks ?? 0) + 1;
    if (v.verdict === 'none' && !r.text) this.replies = this.replies.filter((x) => x !== r);
    else if (v.verdict === 'good') r.by = 'checked';
    else if (v.text && v.verdict !== 'none') Object.assign(r, { text: v.text, why: v.why, by: v.verdict === 'professor' ? 'professor' : 'better' });
  }

  /** `now` is the lecture's own clock, so a pause stops the countdowns too. */
  apply(insight, sent, now = this.segments.at(-1)?.end ?? 0) {
    for (const [s, n] of sent) s.sent = Math.min(s.count, Math.max(s.sent, n));
    for (const f of insight.fixes ?? []) this.fix(f.seg, f.wrong, f.right);
    this.settleReply(insight.reply);
    this.summary = insight.summary; this.auto = insight.title || this.auto; this.description = insight.description || this.description;
    const at = (id) => this.segments.find((s) => s.id === id)?.t ?? 0;
    const { topic, points, explanation, moved } = insight, prev = this.now;
    if (moved && prev?.topic) this.topics.push(prev);
    if (topic || points.length || explanation || insight.figure || insight.formulas?.length) this.now = grow(moved ? null : this.meeting && points.length ? { ...prev, points: [] } : prev, insight);   // minutes write their points anew each time
    for (const a of insight.answered) {
      const q = this.questions.find((x) => x.id === a.id);
      if (q) { this.answered.unshift({ ...q, by: a.seg, at: at(a.seg) }); this.drop(q); }
    }
    const kept = new Set(insight.questions.map((q) => q.id).filter(Boolean)), closed = new Set(this.retired.map(norm));
    // Questions about a topic that is over, or that made way for better ones, stay a little longer and then go.
    for (const q of this.questions) if (!q.pinned && q.leaves == null && (moved || !kept.has(q.id))) q.leaves = now + LINGER;
    // Claude lists them best first. Keep that order, then what was kept by hand, then what is about to go.
    const best = insight.questions.map((q) => (q.id ? this.questions.find((x) => x.id === q.id && x.leaves == null) : closed.has(norm(q.text)) ? null : { ...q, id: `q${++this.qseq}` })).filter(Boolean);
    this.questions = [...best, ...this.questions.filter((q) => q.leaves == null && !best.includes(q)), ...this.questions.filter((q) => q.leaves != null)];
    for (const t of insight.terms) if (!this.terms.some((x) => norm(x.term) === norm(t.term))) this.terms.push({ ...t, topic: this.topics.length });
    for (const c of insight.covered) if (!this.covered.some((x) => alike(x.text, c.text))) this.covered.push(c);
    if (this.meeting) record(this, insight);
    for (const u of insight.unclear) { const s = this.segments.find((x) => x.id === u.seg); if (s) s.unclear ??= u.reason; }
  }

  drop(q) { this.retired.push(q.text); this.questions = this.questions.filter((x) => x !== q); }
  retire(id, asked = false) { const q = this.questions.find((x) => x.id === id); if (q) { this.drop(q); if (asked) this.asked.push(q); } return q; }
  /** Not this one: it stays in the notes and is never suggested again. */
  pass(id) { const q = this.retire(id); if (q) this.missed.push(q); }
  /** Stops a question's countdown for good. */
  pin(id) { const q = this.questions.find((x) => x.id === id); if (q) { q.pinned = true; delete q.leaves; } }
  /** Takes away the questions whose minute is over. They stay in the saved notes. */
  expire(now) { const over = this.questions.filter((q) => q.leaves != null && q.leaves <= now); for (const q of over) { this.drop(q); this.missed.push(q); } return over.length > 0; }

  /** Everything there is about this lecture. `level` is the depth of its top heading. */
  toMarkdown(level = 1) {
    const time = (id) => clock(this.segments.find((s) => s.id === id)?.t ?? 0), h = (n) => '#'.repeat(level + n), out = [`${h(0)} ${md(nameOf(this))}`, `${new Date(this.started).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}, ${clock(this.seconds)} long`];
    if (this.description) out.push(md(this.description));
    if (this.summary) out.push(`${h(1)} Summary`, md(this.summary));
    const list = (l, f) => l.map((x) => `- ${f(x)}`).join('\n'), concept = (t) => `**${md(t.term)}** (${time(t.seg)}): ${md(t.definition)}${t.example ? ` *Example: ${md(t.example)}*` : ''}`;
    if (this.meeting) for (const [k, name] of LISTS) if (this[k].length) out.push(`${h(1)} ${name}`, this[k].map((x) => `- ${k === 'actions' ? `[${x.done ? 'x' : ' '}] ` : ''}${md(x.text)}${owner(x) ? ` **${md(owner(x))}**` : ''} (${time(x.seg)})`).join('\n'));
    const topics = [...this.topics, ...(this.now ? [this.now] : [])], loose = this.terms.filter((t) => t.topic == null || !topics[t.topic]);
    if (topics.length) out.push(`${h(1)} ${this.meeting ? 'Minutes' : 'Notes'}`, 'Written by AI from the transcript. They can be wrong.');
    topics.forEach((t, i) => {
      const mine = this.terms.filter((x) => x.topic === i);
      out.push(`${h(2)} ${md(t.topic?.text ?? 'Notes')}${t.topic ? ` (${time(t.topic.seg)})` : ''}`);
      if (t.explanation) out.push(md(t.explanation.text));
      for (const f of t.formulas ?? []) out.push(`$$${f.tex}$$`, ...(f.means ? [`${md(f.means)} (${time(f.seg)})`] : []));
      for (const f of t.figures ?? []) out.push(figureMarkdown(f, md));
      if (mine.length) out.push('Core concepts:', list(mine, concept));
      if (t.points.length) out.push('Key points:', list(t.points, (p) => `${md(p.text)} (${time(p.seg)})`));
    });
    if (loose.length) out.push(`${h(1)} Core concepts`, list(loose, concept));
    if (this.covered.length) out.push(`${h(1)} What was covered`, list(this.covered, (c) => `${md(c.text)} (${time(c.seg)})`));
    const replies = this.replies.filter((r) => r.text);
    if (replies.length) out.push(`${h(1)} Questions the professor asked`, 'Answers written by AI during the lecture, unless marked. They can be wrong.', list(replies, (r) => `**${md(r.question || r.heard)}** (${clock(r.at)}) ${md(r.text)} ${md(r.why)}${r.by === 'professor' ? ' *The professor’s own answer.*' : ''}`));
    if (this.chat.length) out.push(`${h(1)} Your questions to Margin`, 'Answered by AI. The answers can be wrong.', ...this.chat.map((m) => (m.you ? `**${md(m.text)}**` : withFigures(m.text).map((part) => (part.figure ? figureMarkdown(part.figure, md) : part.text.split(/\n+/).map((x) => (/^\s*[-*•]\s/.test(x) ? `- ${md(x.replace(/^\s*[-*•]\s+/, '').replace(/\*\*/g, ''))}` : md(x.replace(/\*\*/g, '')))).join('\n\n'))).join('\n\n'))));
    const from = (q) => `${md(q.text)} ${md(q.why)} (from ${time(q.seg)}${q.quote ? `: "${md(q.quote)}"` : ''})`, sets = [['Still open', this.questions, from], ['Asked', this.asked, from], ['Answered by the professor', this.answered, (q) => `${from(q)}, answered at ${clock(q.at)}`], ['Not asked', this.missed, from]].filter((x) => x[1].length);
    if (sets.length) out.push(`${h(1)} Questions`, 'Suggested by AI.', ...sets.flatMap(([name, l, f]) => [`${h(2)} ${name}`, list(l, f)]));
    const fixed = this.segments.flatMap((s) => (s.fixes ?? []).map((f) => `"${md(f.was)}" to "${md(s.text.split(/\s+/).slice(f.i, f.i + f.n).join(' '))}" (${clock(s.t)})`));
    out.push(`${h(1)} Transcript`, this.meeting ? this.segments.some((s) => s.who) ? 'Recognised automatically, and so is who is speaking. Both can be wrong.' : 'Recognised automatically.' : "The professor's words, recognised automatically.", ...(fixed.length ? [`Put right: ${fixed.join('; ')}.`] : []), ...this.segments.filter((s) => !s.cut).map((s) => (s.gap ? `[${clock(s.t)}] (about ${s.gap} seconds of audio missed)` : `[${clock(s.t)}] ${s.who ? this.parts(s).map((p) => `${p.id ? `**${md(this.called(p.id))}:** ` : ''}${md(p.text)}`).join('\n\n') : md(s.text)}${s.unclear ? ` (unclear audio: ${md(s.unclear)})` : ''}`)));
    return out.join('\n\n');
  }

  /** Adds up what the AI took for this lecture. */
  spent(u) { this.used = add(this.used ?? { n: 0, in: 0, cached: 0, out: 0, usd: 0 }, u); }
  toJSON() { const { partial, words, ordinary, changed, fresh, ...rest } = this; if (this.meeting) rest.segments = this.segments.map(({ at, ...s }) => s); return rest; }
}

const MOST = { points: 24, formulas: 5, figures: 3 };   // what the notes of one topic hold
/** The notes of a topic with what is new. What is there stays in its place, so nothing already read disappears or moves. */
export function grow(prev, { topic, explanation, points = [], formulas = [], figure = null }) {
  const add = (old = [], fresh, known, most) => [...old, ...fresh.filter((x, i) => ![...old, ...fresh.slice(0, i)].some((y) => known(x, y)))].slice(0, most), tex = (f) => f.tex.replace(/\s|\\[,;! ]/g, '');
  return {
    topic: topic ?? prev?.topic ?? null, explanation: explanation ?? prev?.explanation ?? null,
    points: add(prev?.points, points, (a, b) => alike(a.text, b.text), MOST.points), formulas: add(prev?.formulas, formulas, (a, b) => tex(a) === tex(b), MOST.formulas),
    figures: add(prev?.figures, figure ? [figure] : [], (a, b) => alike(a.title, b.title), MOST.figures),
  };
}

/** Spoken text and AI answers go into the file as plain words, whatever symbols they contain. */
const mdWords = (t) => t.replace(/[\\`*_<>[\]]/g, '\\$&').replace(/^([#+-]|\d+\.)(?=\s)/, '\\$1');
/** Text as Markdown. Formulas keep their LaTeX, which Obsidian, Notion and others show as maths. */
const md = (t) => pieces(String(t ?? '').replace(/\s+/g, ' ').trim()).map((p) => (p.t != null ? mdWords(p.t) : p.block ? `$$${p.m}$$` : `$${p.m}$`)).join('');

/** One file with every lecture of a course, oldest first. */
export function courseMarkdown(name, lectures) {
  const all = [...lectures].sort((a, b) => a.started - b.started).map((l) => new Lecture(l)), total = all.reduce((n, l) => n + l.seconds, 0);
  return [`# ${md(name)}`, `${all.length} ${all.length === 1 ? 'lecture' : 'lectures'}, ${clock(total)} in total. Saved from Margin on ${new Date().toLocaleDateString()}.`, all.map((l, i) => `${i + 1}. ${md(nameOf(l))} (${new Date(l.started).toLocaleDateString()})`).join('\n'), ...all.map((l) => l.toMarkdown(2))].join('\n\n') + '\n';
}

/** The lines that share most words with what is being said now, kept in their original order. */
function pickRelevant(lines, segments, max) {
  if (lines.length <= max) return lines;
  const now = new Set(norm(segments.map((s) => s.text).join(' ')).split(' ').filter((w) => w.length > 3));
  return lines.map((t, i) => ({ t, i, n: norm(t).split(' ').filter((w) => now.has(w)).length }))
    .sort((a, b) => b.n - a.n || b.i - a.i).slice(0, max).sort((a, b) => a.i - b.i).map((x) => x.t);
}

/** What a course's earlier lectures hold for a question to Margin: everything that was explained in them, each line with its lecture. */
export function courseNotes(lectures, current) {
  return before(lectures, current).flatMap((l) => { const name = dated(l), topics = [...(l.topics ?? []), ...(l.now ? [l.now] : [])]; return [
    l.summary, ...topics.flatMap((t) => [t.explanation && `${t.topic?.text ?? ''}: ${t.explanation.text}`, ...(t.points ?? []).map((p) => p.text), ...(t.formulas ?? []).map((f) => `$${f.tex}$ ${f.means}`)]), ...(l.terms ?? []).map((t) => `${t.term}: ${t.definition}`),
    ...LISTS.flatMap(([k, title]) => (l[k] ?? []).map((x) => `${title}: ${x.text}${owner(x) ? ` (${owner(x)})` : ''}${x.done ? ', done' : ''}`)), ...(l.replies ?? []).filter((r) => r.text).map((r) => `Asked by the professor: ${r.question || r.heard} ${r.text}`),
  ].filter(Boolean).map((t) => `${name}: ${t}`); });
}
/** The course's lectures before this one, oldest first. */
const before = (lectures, current) => lectures.filter((l) => l.id !== current.id && current.course && l.course === current.course && (l.kind ?? '') === (current.kind ?? '') && l.started < current.started).sort((a, b) => a.started - b.started);
const dated = (l) => `${new Date(l.started).toISOString().slice(0, 10)}${l.title || l.auto ? ` ${l.title || l.auto}` : ''}`;
/** What the professor already explained or answered in this course's other lectures. */
export function courseMemory(lectures, current) {
  const past = before(lectures, current), name = dated;
  return {
    count: past.length,
    summaries: past.slice(-8).filter((l) => l.summary).map((l) => `${l.kind === 'meeting' ? 'Meeting' : 'Lecture'} ${name(l)}, summary: ${l.summary}`.slice(0, 700)),
    covered: past.flatMap((l) => (l.covered ?? []).map((c) => `${name(l)}: ${c.text}`)),
    answered: past.flatMap((l) => (l.answered ?? []).map((q) => q.text)),
    words: [...new Set(past.flatMap((l) => [...(l.terms ?? []).map((t) => t.term), ...Object.values(l.learned ?? {})]))].slice(-60),
  };
}

const LEFT = 6;   // fewer words than this aren't worth another request
/** Decides when to ask Claude: after enough new finished speech, one request at a time, never on a bare timer. */
export class Pacer {
  constructor({ ask, onState, prior, clock, now = () => Date.now(), firstWords = 45, words = 200, gap = 70000, soon = 15000 }) { Object.assign(this, { ask, onState, prior, clock, now, firstWords, words, gap, soon }); this.reset(); }
  reset() { this.ctl?.abort(); this.ctl = null; this.busy = false; this.last = -Infinity; this.holdUntil = 0; this.fails = 0; this.blocked = null; this.runs = 0; this.again = this.all = false; }
  due(lecture) {
    // The quick answer to a question asked aloud is checked along with the notes: a round of its own would cost as much as all of them.
    const need = lecture.now || lecture.questions.length ? this.words : this.firstWords;
    return !this.busy && !this.blocked && this.now() >= this.holdUntil && this.now() - this.last >= (lecture.unsent() > MOUTHFUL ? this.soon : this.gap) && lecture.unsent() >= need;   // far behind: catch up
  }
  /** Drops the notes being written, because what they are based on has changed. Returns whether there were any. */
  cancel() { const was = this.busy; this.ctl?.abort(); this.ctl = null; this.busy = this.again = false; if (was) this.onState('dropped'); return was; }
  tick(lecture) { if (this.due(lecture)) return this.run(lecture); }
  /** The lecture is paused or over. What is left is still explained, also when the first try failed. */
  finish(lecture) { if (this.all && !this.busy && !this.blocked && this.fails < 6 && this.now() >= this.holdUntil) { if (lecture.unsent() >= LEFT) return this.run(lecture); this.all = false; } }
  /** force: the student asked, or the lecture stopped with something left to explain. all: go on until everything has been explained. */
  async run(lecture, { force = false, all = false } = {}) {
    this.all ||= all;
    if (this.busy) { this.again ||= force; return; }
    if (force) { this.blocked = null; this.holdUntil = 0; }
    if (!lecture.unsent()) return;
    const ctl = (this.ctl = new AbortController());
    this.busy = true; this.last = this.now(); this.onState('thinking');
    const { req, sent } = lecture.request(this.prior?.(lecture));
    try {
      const insight = await this.ask(req, ctl.signal, (d) => { if (!ctl.signal.aborted) this.onState('draft', d); });
      if (ctl.signal.aborted) return;
      lecture.apply(insight, sent, this.clock?.()); this.fails = 0; this.runs++; this.busy = false; this.onState('ready', insight);
      if (this.all && lecture.unsent() >= LEFT) return this.run(lecture); this.all = false;
    } catch (e) {
      if (ctl.signal.aborted) return;
      this.busy = false; this.fails++;
      if (e.permanent) this.blocked = e;
      else this.holdUntil = this.now() + (e.wait ?? Math.min(300000, 20000 * 2 ** (this.fails - 1)));
      this.onState('failed', e);
    }
    if (this.again) { this.again = false; return this.run(lecture, { force: true }); }
  }
}
