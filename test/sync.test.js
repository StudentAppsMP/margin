import test from 'node:test';
import assert from 'node:assert/strict';
import { Sync } from '../public/sync.js';

/** The same rules as margin.sync in cloud/schema.sql. */
function server() {
  const rows = new Map(); let rev = 0, clock = 0; const calls = [];
  return { rows, calls, down: false, lot: 1e9, async call(path, { since, items }) {
    if (this.down) throw Object.assign(new Error('offline'), { code: 'offline' }); calls.push(items.length);
    const first = rev; if (since > first) since = 0; clock = Date.now();
    for (const i of items) { const k = `${i.kind}:${i.id}`, old = rows.get(k), at = Math.min(i.changed, clock); if (old && ((old.body === null && i.kind === 'lecture') || (old.rev > since && old.changed >= at))) continue; rows.set(k, { ...i, changed: at, rev: ++rev }); }
    const fresh = [...rows.values()].filter((r) => r.rev > since && r.rev <= first).sort((a, b) => a.rev - b.rev), out = []; let size = 0; for (const r of fresh) { if (size >= this.lot) break; out.push(r); size += r.body?.length ?? 0; }
    const more = out.length < fresh.length; return { rev: more ? out.at(-1).rev : rev, more, items: out.map(({ kind, id, body }) => ({ kind, id, body })), ai: null, full: false };
  } };
}
function device(s) {
  const kept = { member: { email: 'a' } }, store = { get: (k, d) => (kept[k] === undefined || kept[k] === null ? d : structuredClone(kept[k])), set: (k, v) => { kept[k] = structuredClone(v); } };
  let all = [], courses = []; const shelf = { list: () => all, put(l) { all = [...all.filter((x) => x.id !== l.id), l]; }, drop(id) { all = all.filter((l) => l.id !== id); } };
  const d = { kept, store, shelf, live: null, courses: { get: () => courses, set: (c) => { courses = c; } } };
  d.sync = new Sync({ ...d, call: (...a) => s.call(...a), open: (id) => id === d.live }); d.ids = () => all.map((l) => l.id).sort(); d.at = (id) => all.find((l) => l.id === id); return d;
}
const lecture = (id, text = id, course = '') => ({ id, started: 1, course, segments: [{ text }] });

test('two devices end up with the same lectures, courses and settings', async () => {
  const s = server(), a = device(s), b = device(s); a.shelf.put(lecture('1')); b.shelf.put(lecture('2')); a.courses.set([{ id: 'c1', name: 'Micro' }]); a.store.set('program', 'EB');
  await a.sync.run(); await b.sync.run(); await a.sync.run();
  assert.deepEqual(a.ids(), ['1', '2']); assert.deepEqual(b.ids(), ['1', '2']); assert.deepEqual(b.courses.get(), [{ id: 'c1', name: 'Micro' }]); assert.equal(b.store.get('program'), 'EB'); assert.equal(a.sync.waiting(), 0);
  const n = s.calls.length; await a.sync.run(); await b.sync.run(); assert.deepEqual(s.calls.slice(n), [0, 0]);
});
test('courses with the same name become one, and their lectures move along', async () => {
  const s = server(), a = device(s), b = device(s); a.courses.set([{ id: 'c1', name: 'Micro' }]); b.courses.set([{ id: 'c2', name: ' micro' }]); b.shelf.put(lecture('2', 'x', 'c2'));
  await a.sync.run(); await b.sync.run(); await a.sync.run(); assert.equal(a.courses.get().length, 1); assert.equal(b.courses.get().length, 1); assert.equal(a.at('2').course, 'c1');
});
test('what was changed without a connection is sent later, and the newer text wins', async () => {
  const s = server(), a = device(s), b = device(s); a.shelf.put(lecture('1')); await a.sync.run(); await b.sync.run();
  s.down = true; b.shelf.put(lecture('1', 'newer')); await assert.rejects(b.sync.run()); assert.equal(b.sync.waiting(), 1); s.down = false; await b.sync.run(); await a.sync.run(); assert.equal(a.at('1').segments[0].text, 'newer');
});
test('a deleted lecture stays deleted, also on a device that changed it meanwhile', async () => {
  const s = server(), a = device(s), b = device(s); a.shelf.put(lecture('1')); await a.sync.run(); await b.sync.run();
  a.shelf.drop('1'); a.sync.gone('lecture', '1'); await a.sync.run(); b.shelf.put(lecture('1', 'late')); await b.sync.run(); await a.sync.run(); assert.deepEqual(a.ids(), []); assert.deepEqual(b.ids(), []);
});
test('a browser that lost its lectures gets them back instead of emptying the account', async () => {
  const s = server(), a = device(s); a.shelf.put(lecture('1')); a.shelf.put(lecture('2')); await a.sync.run(); a.shelf.drop('1'); a.shelf.drop('2'); await a.sync.run(); assert.deepEqual(a.ids(), ['1', '2']);
});
test('the lecture being recorded is never replaced from elsewhere', async () => {
  const s = server(), a = device(s), b = device(s); a.shelf.put(lecture('1')); await a.sync.run(); await b.sync.run(); b.shelf.put(lecture('1', 'other')); await b.sync.run();
  a.live = '1'; a.shelf.put(lecture('1', 'live')); await a.sync.run(); assert.equal(a.at('1').segments[0].text, 'live'); a.live = null; await b.sync.run(); assert.equal(b.at('1').segments[0].text, 'live');
});
test('large accounts arrive in several parts', async () => {
  const s = server(), a = device(s), b = device(s); for (let i = 0; i < 30; i++) a.shelf.put(lecture(`l${i}`, 'x'.repeat(500))); await a.sync.run(); s.lot = 2000; await b.sync.run(); assert.equal(b.ids().length, 30); assert.equal(b.sync.waiting(), 0);
});
test('signing out takes away what the account has and keeps the rest', async () => {
  const s = server(), a = device(s); a.shelf.put(lecture('1')); a.courses.set([{ id: 'c1', name: 'Micro' }]); await a.sync.run(); a.shelf.put(lecture('2')); a.sync.clear(); assert.deepEqual(a.ids(), ['2']); assert.deepEqual(a.courses.get(), []); assert.equal(s.rows.get('lecture:1').body.length > 5, true);
});
