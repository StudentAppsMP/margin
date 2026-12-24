// The game on the start page: the same rules as Chrome's dinosaur game, and it has to be possible to get through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LOOKS, Run, kitOf, touch } from '../public/run.js';

const kit = kitOf('paper');
test('every look has its own runner, hurdles and flyer', () => {
  assert.equal(LOOKS.length, 16);
  const seen = new Set(LOOKS.map((l) => kitOf(l).runner)); assert.equal(seen.size, 16);
  for (const l of LOOKS) { const k = kitOf(l); assert.ok(k.low.length && k.high.length && k.fly && k.far, l); }
});
test('a jump goes over the tallest hurdle, a short press makes a small one', () => {
  const height = (letGo) => { const r = new Run(900, kit); r.jump(); let top = 0; for (let i = 0; i < 80 && r.up; i++) { r.step(); if (i === letGo) r.release(); top = Math.max(top, r.y); } assert.equal(r.y, 0); return top; };
  assert.ok(height(99) > 70); assert.ok(height(1) < height(99) - 8); assert.ok(height(1) > 40);
});
test('it gets faster, the score grows, and hitting something ends it', () => {
  const r = new Run(900, kit); for (let i = 0; i < 4000 && !r.over; i++) r.step();
  assert.ok(r.over); assert.ok(r.speed > 6); assert.ok(r.score > 0); const s = r.score; r.step(); assert.equal(r.score, s);
  assert.ok(touch({ x: 0, y: 0, w: 10, h: 10 }, { x: 9, y: 9, w: 5, h: 5 })); assert.ok(!touch({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }));
});
test('someone with quick hands gets far in every look, also on a phone', () => {
  for (const l of LOOKS) for (const w of [343, 820]) {
    // Looks a little ahead: tries jumping, ducking and waiting, and takes what survives longest.
    const far = [1, 2, 3].map(() => {
      const r = new Run(w, kitOf(l));
      const copy = () => { const c = Object.assign(new Run(w, r.kit), r); c.things = r.things.map((o) => ({ ...o })); c.add = () => {}; return c; };
      const lives = (act, n = 60) => { const c = copy(); act(c); let i = 0; for (; i < n && !c.over; i++) c.step(); return i; };
      while (!r.over && r.t < 9000) {
        if (r.t % 2 === 0) { if (r.up) { if (!r.let && lives(() => {}) < 60 && lives((c) => c.release()) === 60) r.release(); else if (!r.drop && lives(() => {}) < 60 && lives((c) => c.duck(true)) === 60) r.duck(true); }
          else { const stay = lives((c) => c.duck(false)), low = lives((c) => c.duck(true)); if (r.low && stay === 60) r.duck(false); else if (stay < 40) { const leap = lives((c) => { c.duck(false); c.jump(); }), hop = lives((c) => { c.duck(false); c.jump(); c.release(); }); if (leap === 60 || hop === 60 || (stay < 4 && leap > stay)) { r.duck(false); r.jump(); if (leap < 60 && hop === 60) r.release(); } else if (stay < 12 && low > stay) r.duck(true); } } }
        r.step();
      }
      return r.score;
    });
    assert.ok(Math.max(...far) > 500, `${l} at ${w}: ${far}`);
  }
});
