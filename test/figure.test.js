import test from 'node:test';
import assert from 'node:assert/strict';
import { bareTex, cleanFigure, draw, figureMarkdown, formula, numbersIn, plan, withFigures } from '../public/figure.js';
import { checkInsight, cleanRequest, readJson, readNotes } from '../public/insights.js';
import { readChat } from '../public/chat.js';
import { Lecture } from '../public/lecture.js';
import { cut } from '../public/cut.js';
import { brainOf } from '../public/brain.js';

const bundle = (y = '16/x', more = {}) => ({ kind: 'graph', title: 'The best bundle', x: ['Good X', 0, 10], y: ['Good Y', 0, 10], curves: [{ name: 'U_1', y: '9/x' }, { name: 'U_2', y }, { name: 'U_3', y: '25/x' }, { name: 'Budget line', y: '8-x' }], marks: [{ name: 'Best choice', on: ['U_2', 'Budget line'], touch: true, axis: ['X*', 'Y*'] }], note: 'They touch.', ...more });
const near = (a, b, d = 0.06) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`);

test('a formula in x is read, and nothing else is', () => {
  for (const [s, x, y] of [['16/x', 4, 4], ['8 - x', 3, 5], ['2x^2+1', 3, 19], ['-x^2', 3, -9], ['y = 3(x+1)', 1, 6], ['sqrt(x)*2', 9, 6], ['x^0.5', 16, 4], ['2^-x', 1, 0.5], ['exp(0)', 1, 1], ['10 − 2·x', 2, 6], ['e^x', 0, 1], ['x**2', 3, 9], [5, 1, 5]]) near(formula(s)(x), y, 1e-9);
  for (const s of ['alert(1)', 'x.constructor', 'constructor(x)', 'x;x', '(x', 'x+', '', 'y', null, {}, 'toString(x)', '1/x)', 'x'.repeat(200)]) assert.equal(formula(s), null, String(s));
});
test('curves that should touch do so, and their family keeps its order', () => {
  const exact = plan(cleanFigure(bundle())); near(exact.marks[0].x, 4); near(exact.marks[0].y, 4);
  const off = plan(cleanFigure(bundle('20/x', { numbers: true }))), [u1, u2, u3, line] = off.curves; near(off.marks[0].x, 4); near(u2.f(4), line.f(4), 0.02); assert.equal(off.numbers, false); assert.equal(cleanFigure(bundle('20/x', { numbers: true })).numbers, false);
  for (const x of [1, 3, 5, 7]) { assert.ok(u2.f(x) >= line.f(x) - 0.01); assert.ok(u1.f(x) < u2.f(x) && u2.f(x) < u3.f(x)); }
  assert.equal(cleanFigure(bundle('90/x')), null, 'too far off to be what was meant');
});
test('crossings are worked out, several from left to right', () => {
  const g = cleanFigure({ kind: 'graph', title: 'Market', x: ['Q', 0, 10], y: ['P', 0, 10], curves: [{ name: 'Demand', y: '9-x' }, { name: 'Supply', y: '1+x' }], marks: [{ name: 'E', on: ['demand', 'supply'] }], areas: [{ name: 'Consumer surplus', between: ['Demand', 'axis'], from: 0, to: 'E' }] }), p = plan(g);
  near(p.marks[0].x, 4, 1e-6); near(p.marks[0].y, 5, 1e-6); near(p.areas[0].top.at(-1)[0], 4, 1e-6);
  const two = plan(cleanFigure({ kind: 'graph', title: 'Two', x: ['x', 0, 10], y: ['y', 0, 10], curves: [{ name: 'a', y: '(x-5)^2' }, { name: 'b', y: '4' }], marks: [{ name: 'A', on: ['a', 'b'] }, { name: 'B', on: ['a', 'b'] }] })); near(two.marks[0].x, 3, 1e-6); near(two.marks[1].x, 7, 1e-6);
  const wall = plan(cleanFigure({ kind: 'graph', title: 'Wall', x: ['x', 0, 10], y: ['y', 0, 10], curves: [{ name: 'S', x: 6 }, { name: 'D', y: '9-x' }], marks: [{ name: 'E', on: ['S', 'D'] }] })); near(wall.marks[0].y, 3, 1e-6);
});
test('what cannot be drawn is left out', () => {
  for (const f of [null, 'x', {}, { kind: 'graph', title: 'T' }, bundle('foo(x)'), { ...bundle(), title: '' }, { kind: 'bars', title: 'T', bars: [['a', 1]] }, { kind: 'pie', title: 'T' }, { kind: 'table', title: 'T', head: ['a'], rows: [['b']] }]) assert.equal(cleanFigure(f), null);
  const lost = cleanFigure({ kind: 'graph', title: 'T', x: ['Q'], y: ['P'], curves: [{ name: 'a', y: 'x' }], marks: [{ name: 'E', on: ['a', 'nowhere'] }], note: 'See E.' }); assert.deepEqual(lost.marks, []); assert.equal(lost.note, '');
  const tall = cleanFigure({ kind: 'graph', title: 'T', x: ['x', 0, 10], y: ['y', 0, 10], curves: [{ name: 'a', y: '100+50*x' }] }); assert.ok(plan(tall).y[1] > 500, 'the axis grows with the curve');
});
test('bars only show numbers that were said', () => {
  const b = { kind: 'bars', title: 'Share', unit: '%', bars: [['Italy', 42], ['Spain', 7.5]] };
  assert.ok(cleanFigure(b, 'Italy has forty-two percent and Spain 7.5 percent')); assert.equal(cleanFigure(b, 'Italy has forty percent'), null); assert.ok(cleanFigure(b));
  const n = numbersIn('one hundred and twenty, three thousand five hundred, 1,250 and 3,5 or twenty five'); for (const x of [120, 3500, 1250, 3.5, 25]) assert.ok(n.has(x), String(x));
});
test('numbers on the axes only when they come from the lecture', () => {
  const f = (y) => ({ kind: 'graph', title: 'F', numbers: true, x: ['x', -3, 3], y: ['y', -5, 5], curves: [{ name: 'f', y }] });
  assert.equal(cleanFigure(f('x^3-3x'), 'take x cubed minus three x').numbers, true); assert.equal(cleanFigure(f('x+2'), 'demand falls').numbers, false); assert.equal(cleanFigure(f('sin(x)'), 'the sine').numbers, true);
});
test('the picture is whole, and carries nothing dangerous', () => {
  const s = draw(cleanFigure(bundle('16/x', { title: '<script>', curves: [{ name: '<img onerror=x>"', y: '16/x' }, { name: 'U_2', y: '8-x' }], marks: [] }))); assert.ok(!/<img|NaN|Infinity|undefined/.test(s)); assert.match(s, /<tspan dy="4"/);
  const text = figureMarkdown(cleanFigure(bundle()), (t) => t); assert.match(text, /!\[The best bundle\]\(data:image\/svg\+xml;base64,/);
  assert.match(figureMarkdown(cleanFigure({ kind: 'table', title: 'T', head: ['a|b', 'c'], rows: [['1', '2']] }), (t) => t), /\| a\\\|b \| c \|\n\| --- \| --- \|\n\| 1 \| 2 \|/);
});
test('the chat shows a drawing once it is complete', () => {
  const block = `\`\`\`figure\n${JSON.stringify(bundle())}\n\`\`\``;
  assert.deepEqual(readChat(`Here.\n${block}\nIt touches.`).map((x) => (x.figure ? 'drawing' : x.parts[0].t)), ['Here.', 'drawing', 'It touches.']);
  assert.equal(withFigures(`Here.\n${block.slice(0, 90)}`).length, 1); assert.equal(withFigures('Here.\n```figure\n{"kind":"x"}\n```').length, 1);
});
const said = { segments: [{ id: 's1', time: '0:01', text: 'An indifference curve shows bundles with the same utility.', isNew: true }] };
test('the notes take formulas and a drawing, and keep what is already there', () => {
  const raw = readJson(`{"topic":{"text":"Indifference curves","seg":"s1"},"explanation":{"text":"E","seg":"s1"},"formulas":[{"tex":"$MRS = \\frac{MU_X}{MU_Y}$","means":"m","seg":"s1"},{"tex":"no","means":"","seg":"s9"}],"figure":${JSON.stringify(bundle())},"points":[{"text":"First point about bundles","seg":"s1"}]}`);
  const r = checkInsight(raw, cleanRequest(said)); assert.equal(r.formulas.length, 1); assert.equal(r.formulas[0].tex, 'MRS = \\frac{MU_X}{MU_Y}'); assert.equal(r.figure.seg, 's1');
  assert.equal(checkInsight(raw, cleanRequest({ ...said, drawn: ['The best bundle'] })).figure, null);
  const l = new Lecture(); l.addFinal({ text: said.segments[0].text }, 1); l.apply(r, []); l.apply({ ...r, explanation: null, points: [{ text: 'Another claim on slopes', seg: 's1' }], questions: [], answered: [], terms: [], covered: [], unclear: [] }, []);
  assert.equal(l.now.points.length, 2); assert.equal(l.now.figures.length, 1); assert.equal(l.now.formulas.length, 1); assert.equal(l.now.explanation.text, 'E');
  const { req } = l.request(); assert.match(req.notes, /First point/); assert.deepEqual(req.drawn, ['The best bundle']); assert.match(l.toMarkdown(), /\$\$MRS = \\frac/);
  l.addFinal({ text: 'Something else entirely is said here now.' }, 30); cut(l, [{ id: 's1' }]); assert.ok(!l.now?.figures?.length); assert.ok(!l.now?.formulas?.length);
});
test('backslashes that JSON swallowed come back', () => { assert.equal(bareTex('$\frac{a}{b}$'), '\\frac{a}{b}'); assert.equal(bareTex('$$\theta$$'), '\\theta'); assert.equal(bareTex('a $ b'), ''); });

test('a drawing that is wrong goes back once with the reason, and the notes come either way', async () => {
  const tax = (area, touch) => ({ kind: 'graph', title: 'A tax', x: ['Quantity', '0', '10'], y: ['Price', 0, 10], curves: [{ name: 'Demand', y: '10-x' }, { name: 'Supply', y: 'x' }, { name: 'Supply with tax', y: 'x+2' }], marks: [{ name: 'New', on: ['Demand', 'Supply with tax'], ...(touch && { touch }) }, { name: 'Old', on: ['Demand', 'Supply'] }], areas: [area], note: 'See the triangle.' });
  const wrong = tax({ name: 'Deadweight loss', between: ['Demand', 'Supply with tax'], from: 2, to: 6 }, true), right = tax({ name: 'Deadweight loss', between: ['Demand', 'Supply'], from: 'New', to: 'Old' });
  const run = async (second) => { const asked = [], r = await brainOf({ name: 'AI', async say(q) { asked.push(q); if (asked.length === 1) return JSON.stringify({ explanation: { text: 'E', seg: 's1' }, figure: wrong }); if (second instanceof Error) throw second; return JSON.stringify(second); } }).notes(said); return { r, asked }; };
  const good = await run(right); assert.equal(good.asked.length, 2); assert.match(good.asked[1].messages[0].content, /must begin and end at marks/); assert.equal(good.r.figure.areas.length, 1); near(plan(good.r.figure).marks[0].x, 4);
  for (const bad of [new Error('busy'), { kind: 'none' }, wrong]) { const { r } = await run(bad); assert.equal(r.explanation.text, 'E'); assert.deepEqual(r.figure.areas, []); assert.equal(r.figure.note, ''); }
  const lost = []; cleanFigure(tax({ name: 'Deadweight loss', between: ['Demand', 'Supply with tax'], from: 0, to: 'New' }), undefined, (t) => lost.push(t)); assert.match(lost[0], /wrong place/);
  const guessed = plan(cleanFigure(tax({ name: 'Deadweight loss', between: ['Demand', 'Supply'], from: 1, to: 2 }))).areas[0].top; near(guessed[0][0], 4); near(guessed.at(-1)[0], 5);
  const letters = []; cleanFigure({ ...bundle('U/x') }, undefined, (t) => letters.push(t)); assert.match(letters[0], /"U\/x" is not a formula/);
  const none = []; assert.equal(cleanFigure({ kind: 'none' }, '', (t) => none.push(t)), null); assert.equal(none.length, 0);
});

test('a slip in the drawing or late in the notes does not cost all of them', () => {
  const start = '{"topic":{"text":"T","seg":"s1"},"explanation":{"text":"E","seg":"s1"},', points = '"points":[{"text":"P","seg":"s1"}]';
  assert.equal(readNotes(`${start}"figure":{"kind":"graph","y":[0,10},${points},"summary":"S"}`).summary, 'S');
  const late = readNotes(`${start}${points},"terms":[{"term":"a" "b"}],"summary":"S"}`); assert.equal(late.points[0].text, 'P'); assert.equal(late.explanation.text, 'E');
  assert.throws(() => readNotes('I can\u2019t do that.'));
});
