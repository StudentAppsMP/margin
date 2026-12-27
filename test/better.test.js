// Catching up, finishing by itself, correcting by hand, searching, and what the chat gets to read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lecture, Pacer, courseNotes } from '../public/lecture.js';
import { buildInput, checkInsight, cleanRequest } from '../public/insights.js';
import { buildChat, cleanChat, fitting, notesFor } from '../public/chat.js';
import { around, fold, look, terms } from '../public/search.js';
import { cut } from '../public/cut.js';

const long = (n) => { const l = new Lecture(); for (let i = 0; i < n; i++) l.addFinal({ text: `${Array.from({ length: 24 }, (_, k) => `word${i}x${k}`).join(' ')}.` }, i * 10); return l; };
const reader = (l, o = {}) => { const read = []; return { read, p: new Pacer({ onState() {}, ask: async (req) => { const r = cleanRequest(req); read.push(...r.segments.filter((s) => s.isNew).map((s) => s.id)); return checkInsight({ topic: { text: 'T', seg: r.segments[0].id } }, r); }, ...o }) }; };

test('an hour without an AI is explained from its beginning, each passage once', async () => {
  const l = long(200), { p, read } = reader(l); await p.run(l, { force: true, all: true });
  assert.equal(l.unsent(), 0); assert.deepEqual(read, l.segments.map((s) => s.id)); assert.ok(p.runs >= 6 && p.runs < 12);
});
test('while the lecture goes on it catches up in steps, and then keeps its usual pace', async () => {
  let now = 1e6; const l = long(100), { p } = reader(l, { now: () => now }); await p.tick(l); assert.equal(p.runs, 1);
  now += 16000; await p.tick(l); assert.equal(p.runs, 2, 'far behind: sooner than usual');
  while (l.unsent() > 700) { now += 16000; await p.tick(l); } const n = p.runs; now += 16000; await p.tick(l); assert.equal(p.runs, n); now += 60000; await p.tick(l); assert.equal(p.runs, n + 1); assert.equal(l.unsent(), 0);
});
test('the last notes are tried again when the AI was busy at the end, but not for ever', async () => {
  let now = 1e6, fail = 2; const l = long(3), ask = async (req) => { if (fail-- > 0) throw Object.assign(new Error('x'), { wait: 5000 }); return checkInsight({}, cleanRequest(req)); }, p = new Pacer({ onState() {}, ask, now: () => now });
  await p.run(l, { force: true, all: true }); await p.finish(l); assert.equal(p.fails, 1, 'it waits first');
  now += 6000; await p.finish(l); now += 6000; await p.finish(l); assert.equal(l.unsent(), 0);
  l.addFinal({ text: 'and now a few more words that need notes' }, 99); fail = 99; await p.run(l, { force: true, all: true }); for (let i = 0; i < 20; i++) { now += 6000; await p.finish(l); } assert.equal(p.fails, 6);
});
test('a word corrected by hand is right everywhere, stays right, and can be taken back', () => {
  const l = new Lecture(); l.addFinal({ text: 'The Wallrus auction finds prices.' }, 1); l.addGap(5, 6); l.addFinal({ text: 'In a wallrus, nobody trades early.' }, 12);
  assert.equal(l.correct('s1', 1, 2, 'Walras'), 2); assert.equal(l.segments[0].text, 'The Walras auction finds prices.'); assert.equal(l.segments[2].text, 'In a Walras, nobody trades early.');
  l.addFinal({ text: 'So wallrus was right.' }, 14); assert.match(l.segments[2].text, /So Walras was/); assert.equal(l.fix('s1', 'Walras', 'walrus'), null, 'no program changes it');
  assert.ok(l.unfix('s1', 1)); assert.match(l.segments[0].text, /Wallrus/);
});
test('an ordinary word is corrected only where the student did it, and capitals teach nothing', () => {
  const l = new Lecture(); l.ordinary = () => true; l.addFinal({ text: 'They sell the good and sell it again.' }, 1);
  assert.equal(l.correct('s1', 1, 2, 'cell'), 1); assert.equal(l.segments[0].text, 'They cell the good and sell it again.');
  assert.equal(l.correct('s1', 3, 4, 'Good'), 1); assert.equal(l.learned.good, undefined); assert.equal(l.correct('s1', 0, 1, 'They'), 0); assert.equal(l.correct('s9', 0, 1, 'x'), 0);
});
test('deleting read words keeps the mark of what was read for sense in its place', () => { const l = new Lecture(); l.addFinal({ text: 'one two three four five six' }, 1); l.segments[0].proof = 4; cut(l, [{ id: 's1', from: 0, to: 2 }]); assert.equal(l.segments[0].proof, 2); });

const saved = () => ({ id: 'a', started: Date.UTC(2026, 9, 1), course: 'c', auto: 'Demand', summary: 'About demand.', segments: [{ id: 's1', t: 5, text: 'La società e il perché dei prezzi', count: 7 }], topics: [{ topic: { text: 'Giffen goods', seg: 's1' }, explanation: { text: 'Demand rises with the price.', seg: 's1' }, points: [{ text: 'Potatoes in Ireland are the usual example.', seg: 's1' }] }], now: null, terms: [], replies: [{ question: 'Is bread a Giffen good?', heard: '', text: 'Rarely.', why: '', seg: 's1' }], chat: [{ you: true, text: 'What about caviar?' }] });
test('the search finds words without accents, in notes, answers and the chat, and says where', () => {
  const l = saved(); assert.equal(look(l, terms('PERCHE prezzi')).hit.what, 'said'); assert.deepEqual([look(l, terms('potatoes')).hit.what, look(l, terms('bread')).hit.what, look(l, terms('caviar')).hit.what], ['note', 'answer', 'chat']);
  assert.equal(look(l, terms('potatoes quasar')), null); assert.ok(look(l, terms('potatoes micro'), 'Microeconomics')); assert.equal(look(l, terms('micro'), 'Microeconomics').hit, null);
  const t = 'Çà et là, İstanbul è così'; assert.equal(fold(t).length, t.length); assert.match(around(look(l, terms('perche')).hit), /perché/);
});
test('the chat reads the notes of every topic, and what earlier lectures of the course explained', () => {
  const now = new Lecture({ course: 'c', started: Date.UTC(2026, 9, 8), summary: 'S.', topics: saved().topics, now: { topic: { text: 'Taxes', seg: 's1' }, explanation: { text: 'A tax moves the curve.', seg: 's1' }, points: [] } });
  const notes = notesFor(now, 'why potatoes?'); assert.match(notes, /Potatoes in Ireland/); assert.match(notes, /A tax moves the curve/);
  const many = new Lecture({ topics: [{ topic: { text: 'Old' }, points: Array.from({ length: 200 }, (_, i) => ({ text: i === 3 ? 'The Slutsky equation splits the effect.' : `Filler sentence number ${i} about nothing much.` })) }] }); const some = notesFor(many, 'explain Slutsky'); assert.ok(some.length <= 4700); assert.match(some, /Slutsky/);
  const earlier = fitting(courseNotes([saved(), { ...saved(), id: 'b', course: 'other' }], now), 'what were giffen goods', 1800); assert.match(earlier, /^2026-10-01 Demand: Giffen goods: Demand rises/m); assert.equal(earlier.match(/Demand rises/g).length, 1);
  assert.match(buildChat(cleanChat({ said: [{ you: true, text: 'x' }], notes, earlier }))[0].content, /<earlier_lectures>/);
});
