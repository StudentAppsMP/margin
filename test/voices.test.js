import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL, RATE, Voices, group, speakers, unit } from '../public/voices.js';
import { Lecture } from '../public/lecture.js';
import { MEETING_CHAT, MINUTES, buildMinutes, checkMinutes, cleanMeeting } from '../public/meeting.js';
import { cut } from '../public/cut.js';

const voice = (k, wobble = 0) => unit(Float32Array.from({ length: 24 }, (_, i) => (i === k ? 1 : 0.1 * Math.sin(i * 7 + wobble))));
const words = (text, at, gap = 0.4) => text.split(' ').map((w, i) => ({ w, c: 1, t: at + i * gap }));
const cells = (...parts) => Uint8Array.from(parts.flatMap(([id, seconds]) => Array(seconds / CELL).fill(id)));
const say = (l, text, at) => l.addFinal({ text, words: words(text, at) }, at);
const meeting = () => { const l = new Lecture({ kind: 'meeting' }); say(l, 'I will send the budget by Tuesday. Great, thanks, and I call the printer.', 1); return l; };
const LINE = cells([0, 1], [1, 2.75], [2, 6]);

test('the same voice becomes one speaker, and two in one window never do', () => {
  const nodes = [0, 1, 0, 1, 0].map((k, i) => ({ v: voice(k, i), w: 4, win: i })), of = group(nodes);
  assert.equal(of[0], of[2]); assert.equal(of[2], of[4]); assert.equal(of[1], of[3]); assert.notEqual(of[0], of[1]);
  const same = group([{ v: voice(3), w: 4, win: 7 }, { v: voice(3), w: 4, win: 7 }]); assert.notEqual(same[0], same[1]);
});
test('a speaker keeps the number, and a meeting that goes on later gives new numbers', async () => {
  const v = new Voices({ known: 3 }); v.nodes = [0, 1].map((k, i) => ({ v: voice(k), w: 8, win: i, id: 0 })); v.settle(); assert.deepEqual(v.nodes.map((n) => n.id).sort(), [4, 5]);
  const was = v.nodes.map((n) => n.id); v.nodes.push({ v: voice(1, 2), w: 8, win: 2, id: 0 }, { v: voice(2), w: 8, win: 3, id: 0 }); v.settle(); assert.deepEqual(v.nodes.map((n) => n.id), [...was, was[1], 6]);
});
test('sound is looked at every few seconds, and silence has no speaker', async () => {
  let looks = 0; const v = new Voices({ look: async (x) => { looks++; return new Float32Array(589 * 7).map((_, i) => (i % 7 ? -9 : 0)); }, print: async () => assert.fail('nobody spoke') });
  for (let i = 0; i < 9 * 20; i++) { v.add(new Float32Array(RATE / 20)); if (v.due) await v.turn(); } v.settle(); assert.equal(looks, 2); assert.ok(v.timeline().every((x) => x === 0)); assert.equal(v.timeline().length, 36);
});
test('each word gets its speaker, single strays do not count, and a change stands at the end of a sentence', () => {
  const at = Array.from({ length: 10 }, (_, i) => i * 0.4);
  assert.deepEqual(speakers(cells([1, 2], [2, 3]), at), [[0, 1], [5, 2]]);
  assert.deepEqual(speakers(cells([1, 1.5], [2, 0.25], [1, 3]), at), [[0, 1]]);
  assert.deepEqual(speakers(cells([1, 2], [2, 3]), at, 'one two three four five six. seven eight nine ten'.split(' ')), [[0, 1], [6, 2]]);
  assert.deepEqual(speakers(cells([0, 5]), at), [[0, 0]]);
});
test('the transcript says who spoke, for the AI and in the download, and no time of a word is saved', () => {
  const l = meeting(); assert.deepEqual(l.tell(LINE), ['s1']); assert.deepEqual(l.tell(LINE), []);
  assert.equal(l.said(l.segments[0]), 'Speaker 1: I will send the budget by Tuesday. Speaker 2: Great, thanks, and I call the printer.');
  assert.match(buildMinutes(cleanMeeting(l.request().req)), /Speaker 1: I will send the budget by Tuesday\. Speaker 2: Great/); assert.match(l.toMarkdown(), /\*\*Speaker 2:\*\* Great/);
  const kept = JSON.stringify(l); assert.doesNotMatch(kept, /"at":\[/); const back = new Lecture(JSON.parse(kept)); assert.deepEqual(back.people().map((p) => p.name), ['Speaker 1', 'Speaker 2']);
});
test('words that were just said wait for their speaker, and nothing changes any more once the sound is over', () => {
  const l = meeting(); l.tell(LINE.slice(0, 12)); assert.deepEqual(l.segments[0].who, [[0, 1], [5, 0]]); assert.match(l.said(l.segments[0]), /Somebody: /);
  l.addFinal({ text: 'Fine with me.', words: words('Fine with me.', 7.2) }, 4); assert.equal(l.segments.length, 1); assert.equal(l.segments[0].at.length, l.segments[0].count); l.tell(cells([0, 1], [1, 2.75], [2, 3.25], [1, 3])); assert.equal(l.segments[0].who.at(-1)[1], 1);
  l.still(); const was = JSON.stringify(l.segments[0].who); assert.deepEqual(l.tell(cells([3, 12])), []); assert.equal(JSON.stringify(l.segments[0].who), was);
});
test('a name goes everywhere the number was, two with one name are one person, and no other number is touched', () => {
  const l = meeting(); l.tell(LINE); Object.assign(l, { summary: 'Speaker 1 sends it. Speaker 12 waits.', actions: [{ id: 'm1', text: 'Send the budget', who: 'Speaker 1', seg: 's1' }] });
  l.name(1, ' Anna '); assert.equal(l.summary, 'Anna sends it. Speaker 12 waits.'); assert.equal(l.actions[0].who, 'Anna'); assert.match(l.said(l.segments[0]), /^Anna: /);
  l.name(2, 'Anna'); assert.equal(l.people().length, 1); assert.equal(l.person(2), 1); l.name(2, 'Ann$&'); assert.equal(l.summary, 'Ann$& sends it. Speaker 12 waits.');
  l.name(1, ''); assert.deepEqual(l.people().map((p) => p.name), ['Speaker 1', 'Speaker 2']);
});
test('corrections and deletions keep every word with its speaker', () => {
  const l = meeting(); l.tell(LINE); l.correct('s1', 4, 5, 'whole spring budget'); assert.equal(l.segments[0].at.length, l.segments[0].count); assert.match(l.said(l.segments[0]), /^Speaker 1: I will send the whole spring budget by Tuesday\. Speaker 2: Great/);
  const undo = cut(l, [{ id: 's1', from: 0, to: 9 }]); assert.equal(l.said(l.segments[0]), 'Speaker 2: Great, thanks, and I call the printer.'); assert.equal(l.segments[0].at.length, l.segments[0].count);
  undo(); assert.match(l.said(l.segments[0]), /^Speaker 1: I will/); cut(l, [{ id: 's1' }]); assert.equal(l.people().length, 0);
});
test('the AI suggests a name only if it was said, and never over one the person gave', () => {
  const l = meeting(); say(l, 'My name is Marco, by the way.', 8); l.tell(cells([0, 1], [1, 2.75], [2, 9])); const ask = (names) => { const { req, sent } = l.request(), clean = cleanMeeting(req); const x = checkMinutes({ names }, clean); l.apply(x, sent); return clean; };
  const req = ask([{ speaker: 'Speaker 2', name: 'Marco' }, { speaker: 'Speaker 1', name: 'Peter' }]); assert.deepEqual(req.nameless, ['Speaker 1', 'Speaker 2']);
  assert.deepEqual(l.people().map((p) => [p.name, p.guess]), [['Speaker 1', false], ['Marco', true]]);
  l.name(2, 'Mark'); say(l, 'So Marco it is.', 12); ask([{ speaker: 'Mark', name: 'Marco' }]); assert.equal(l.called(2), 'Mark');
});
test('the prompts explain the marks', () => { assert.match(MINUTES, /marks who speaks/); assert.match(MEETING_CHAT, /marks who speaks/); });
