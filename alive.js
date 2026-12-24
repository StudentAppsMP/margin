/* The start page in motion: weather that feels the pointer, things that swing when they are touched, a landscape with depth.
   It runs only while the start page is in view, so it takes nothing from a lecture, and not at all for people who ask for less motion. */
import { sprite } from './scenes.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)'), R = Math.random, between = (a, b) => a + R() * (b - a), clamp = (x, m) => Math.max(-m, Math.min(m, x));
/* n: how many. up: they rise. v: speed. sway: how far they wander. spin. feel: pushed away (+) or drawn in (-) by the pointer. size.
   way: free (float about), wind (blown to the right), still (stay put and twinkle). ground: only this part of the height. */
const AIR = {
  christmas: { n: 56, v: [22, 60], sway: 22, spin: .5, feel: 1, size: [.5, 1.15] }, winter: { n: 60, v: [18, 52], sway: 26, spin: .6, feel: 1, size: [.5, 1.2] },
  newyear: { n: 40, v: [30, 74], sway: 18, spin: 3.2, feel: 1, size: [.7, 1.2] }, valentine: { n: 30, up: true, v: [18, 44], sway: 26, spin: .3, feel: .8, size: [.6, 1.3] },
  spring: { n: 38, v: [24, 56], sway: 46, spin: 1.4, feel: 1.3, size: [.7, 1.2] }, blossom: { n: 38, v: [22, 52], sway: 50, spin: 1.3, feel: 1.3, size: [.7, 1.25] },
  summer: { n: 34, up: true, v: [18, 58], sway: 14, spin: 0, feel: .6, size: [.6, 1.9], pops: true }, autumn: { n: 34, v: [30, 66], sway: 54, spin: 1.6, feel: 1.6, size: [.7, 1.35] },
  halloween: { n: 34, up: true, v: [10, 40], sway: 34, spin: 0, feel: 1.8, size: [.6, 1.2] }, dusk: { n: 70, way: 'still', v: [0, 0], sway: 0, spin: 0, feel: .25, size: [.4, 1.2], ground: .62 },
  morning: { n: 20, way: 'wind', v: [14, 38], sway: 26, spin: .2, feel: 1.4, size: [.7, 1.3] }, forest: { n: 36, way: 'free', v: [8, 20], sway: 30, spin: 0, feel: -.8, size: [.5, 1.3], glows: true },
  library: { n: 44, way: 'free', v: [3, 10], sway: 14, spin: .2, feel: .9, size: [.4, 1.2], glows: true }, coast: { n: 9, way: 'wind', v: [24, 52], sway: 20, spin: 0, feel: 2.2, size: [.7, 1.3], ground: .5 },
  graphite: { n: 46, way: 'free', v: [6, 15], sway: 0, spin: 0, feel: .5, size: [.8, 1.2], joins: true }, paper: { n: 0, v: [0, 0], sway: 0, spin: 0, feel: 0, size: [.6, 1.2], ink: true },
};
const TINT = { newyear: ['#ffd76a', '#ff8fa8', '#8fc4ff', '#a8e6b8'] };

export function wake({ scene, hero, view }) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'); canvas.id = 'air'; scene.after(canvas);
  let look = '', air = null, art = [], bits = [], sparks = [], rings = [], trail = [], hung = [], layers = [], corners = [], W = 0, H = 0, left = 0, top = 0, frame = 0, last = 0, time = 0, nextShow = 3;
  const at = { x: -999, y: -999, vx: 0, vy: 0, seen: 0 }, lean = { x: 0, y: 0 }; let wind = 0;

  const size = () => {
    const box = scene.getBoundingClientRect(), k = Math.min(devicePixelRatio || 1, 1.5); W = box.width; H = box.height; left = box.left; top = box.top; canvas.width = W * k; canvas.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
    hung = [...scene.querySelectorAll('.hang')].map((e) => { const b = e.getBoundingClientRect(); return { e, x: (b.left + b.right) / 2 - left, y: (b.top + b.bottom) / 2 - top, r: Math.max(26, b.height * .7), px: e.dataset.x, py: e.dataset.y, a: 0, v: 0 }; });
  };
  const bit = (anywhere) => {
    const v = between(...air.v), s = between(...air.size), b = { i: Math.floor(R() * art.length), s, v, x: R() * W, y: 0, vx: 0, vy: 0, p: R() * 7, q: between(.4, 1.1), a: R() * 7, w: (R() - .5) * 2 * air.spin, o: between(.45, .95) }, deep = H * (air.ground ?? 1);
    b.y = anywhere || air.way ? R() * deep : air.up ? H + 20 : -20; if (air.way === 'wind' && !anywhere) b.x = -30; return b;
  };
  const spark = (x, y, vx, vy, more) => sparks.push({ i: Math.floor(R() * art.length), x, y, vx, vy, a: R() * 7, w: (R() - .5) * 9, s: between(.6, 1.15), t: 0, life: between(.9, 1.6), pull: air.up ? -60 : air.glows || air.way === 'still' ? 10 : 260, ...more });
  const firework = (x, y) => { const c = TINT.newyear[Math.floor(R() * 4)], c2 = TINT.newyear[Math.floor(R() * 4)], n = 46; for (let k = 0; k < n; k++) { const a = k / n * 6.283, v = between(150, 235) * (k % 3 ? 1 : .55); spark(x, y, Math.cos(a) * v, Math.sin(a) * v, { dot: k % 3 ? c : c2, pull: 85, drag: 1.7, life: between(1, 1.7), s: between(1.4, 2.6) }); } };
  const falling = (x, y) => spark(x, y, between(420, 640), between(170, 260), { star: true, pull: 0, life: .9 });
  /** What a press on the page sets off. */
  function burst(x, y, big = 1) {
    if (!running() || !air) return;
    if (look === 'newyear') return firework(x, y); if (look === 'dusk') { falling(x, y); if (big < 1.5) return; }
    if (air.ink) { rings.push({ x, y, t: 0 }); for (let k = 0; k < 14 * big; k++) { const a = R() * 6.283, v = between(30, 190); spark(x, y, Math.cos(a) * v, Math.sin(a) * v, { dot: 'ink', drag: 5, pull: 0, s: between(1, 4), life: between(.7, 1.3) }); } return; }
    if (air.joins || air.pops) rings.push({ x, y, t: 0 });
    for (let k = 0; k < 18 * big; k++) { const a = R() * 6.283, v = between(60, 270); spark(x, y, Math.cos(a) * v, Math.sin(a) * v - (air.up || air.way ? 0 : 90)); }
  }
  const running = () => !calm.matches && !document.hidden && view() && Boolean(look);

  function step(now) {
    frame = 0; if (!running()) { g.clearRect(0, 0, W, H); return; }
    const dt = Math.min(.05, (now - last) / 1000 || .016); last = now; time += dt; g.clearRect(0, 0, W, H);
    wind += (clamp(at.vx * .1, 90) - wind) * Math.min(1, dt * 3); at.vx *= .9; at.vy *= .9; if (Math.abs(wind) < .05) wind = 0;
    const here = now - at.seen < 4000, tx = here ? clamp((at.x - W / 2) / W * 2, 1) : 0, ty = here ? clamp((at.y - H / 2) / H * 2, 1) : 0; lean.x += (tx - lean.x) * Math.min(1, dt * 4); lean.y += (ty - lean.y) * Math.min(1, dt * 4);

    for (const [k, c] of corners.entries()) c.style.transform = `translate(${(-lean.x * 7).toFixed(2)}px,${(-Math.abs(lean.y) * 3).toFixed(2)}px) rotate(${(Math.sin(time * .8 + k * 2) * 1.1 + wind * .045 + lean.x * .7).toFixed(3)}deg)`;
    for (const l of layers) l.e.style.transform = `translate3d(${(-lean.x * l.d * 9 + (l.sways ? Math.sin(time * (.32 + l.d * .05) + l.d) * (10 + l.d * 5) : 0)).toFixed(2)}px,${(-lean.y * l.d * 3 + (l.sways ? Math.sin(time * .7 + l.d * 2) * 2.5 : 0)).toFixed(2)}px,0)`;
    for (const h of hung) { if (!h.v && !h.a) continue; h.v += (-h.a * 46 - h.v * 1.5) * dt; h.a += h.v * dt; if (Math.abs(h.a) < .15 && Math.abs(h.v) < .6) h.a = h.v = 0; h.e.setAttribute('transform', `rotate(${h.a.toFixed(2)} ${h.px} ${h.py})`); }
    const pic = hero.firstElementChild; if (pic) pic.style.transform = `translate(${(lean.x * 7).toFixed(2)}px,${(Math.sin(time * 1.4) * 2.5 + lean.y * 4).toFixed(2)}px) rotate(${(lean.x * 2.6).toFixed(2)}deg)`;

    const ink = getInk();
    if (air.joins) joinUp(ink);
    for (const b of bits) {
      const dx = b.x - at.x, dy = b.y - at.y, d = Math.hypot(dx, dy) || 1;
      if (d < 150 && here && air.feel) { const f = (1 - d / 150) * 620 * air.feel * dt; b.vx += dx / d * f + at.vx * .012 * Math.abs(air.feel); b.vy += dy / d * f; if (air.pops && d < 22) { rings.push({ x: b.x, y: b.y, t: 0, s: b.s }); for (let k = 0; k < 5; k++) spark(b.x, b.y, (R() - .5) * 130, (R() - .5) * 130, { s: .4, life: .5, pull: 160 }); Object.assign(b, bit(false)); continue; } }
      const slow = Math.exp(-1.9 * dt); b.vx *= slow; b.vy *= slow; b.p += dt * b.q; b.a += b.w * dt * (1 + Math.min(4, Math.abs(b.vx) / 60));
      const turn = Math.sin(b.p), way = air.way;
      const vx = way === 'still' ? 0 : way === 'free' ? Math.cos(b.p * .7 + b.a * 9) * b.v : way === 'wind' ? b.v : turn * air.sway, vy = way === 'still' ? 0 : way === 'free' ? Math.sin(b.p * .9) * b.v : way === 'wind' ? turn * air.sway * .5 : air.up ? -b.v : b.v;
      b.x += (vx + b.vx + wind * (way === 'still' ? 0 : .7) * b.s) * dt; b.y += (vy + b.vy) * dt;
      const low = way ? H * (air.ground ?? 1) + 40 : H + 30;
      if (b.y > low || b.y < -40) { if (way === 'free') b.y = b.y < 0 ? low : -30; else Object.assign(b, bit(false)); } if (b.x < -40) b.x = W + 30; else if (b.x > W + 40) b.x = -30;
      draw(art[b.i], b.x, b.y, b.s, look === 'coast' ? turn * .16 : b.a, b.o * (air.glows || way === 'still' ? .45 + .55 * Math.abs(Math.sin(b.p * 1.3)) : 1), look === 'coast' || look === 'halloween' && b.i === 0 ? .55 + .45 * Math.abs(Math.sin(b.p * 6)) : 1);
    }
    nextShow -= dt; if (nextShow < 0) { nextShow = between(5, 11); if (look === 'newyear') firework(between(.12, .88) * W, between(.1, .42) * H); else if (look === 'dusk') falling(between(.05, .6) * W, between(.04, .25) * H); }
    if (air.ink) penLine(ink, now);
    sparks = sparks.filter((s) => (s.t += dt) < s.life);
    for (const s of sparks) {
      const k = Math.exp(-(s.drag ?? 1.1) * dt); s.vx *= k; s.vy = s.vy * k + s.pull * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.w * dt; const o = Math.min(1, (1 - s.t / s.life) * 1.8);
      if (s.star) { const l = g.createLinearGradient(s.x, s.y, s.x - s.vx * .24, s.y - s.vy * .24); l.addColorStop(0, `rgba(255,244,224,${o})`); l.addColorStop(1, 'rgba(255,244,224,0)'); g.strokeStyle = l; g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x - s.vx * .24, s.y - s.vy * .24); g.stroke(); }
      else if (s.dot) { g.globalAlpha = o; g.fillStyle = s.dot === 'ink' ? ink : s.dot; g.beginPath(); g.arc(s.x, s.y, s.s, 0, 7); g.fill(); g.globalAlpha = 1; } else draw(art[s.i], s.x, s.y, s.s, s.a, o);
    }
    rings = rings.filter((r) => (r.t += dt) < .6); for (const r of rings) { const k = r.t / .6, e = 1 - (1 - k) ** 3; g.globalAlpha = (1 - k) * .7; g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.arc(r.x, r.y, 8 + e * 52 * (r.s ?? 1.2), 0, 7); g.stroke(); } g.globalAlpha = 1;
    frame = requestAnimationFrame(step);
  }
  const getInk = () => step.ink ??= getComputedStyle(document.documentElement).getPropertyValue('--mark').trim();
  function draw(img, x, y, s, a, o, squash = 1) { if (!img?.complete) return; const c = Math.cos(a) * s, d = Math.sin(a) * s; g.save(); g.globalAlpha = o; g.transform(c, d, -d * squash, c * squash, x, y); g.drawImage(img, -14, -14, 28, 28); g.restore(); }
  function joinUp(ink) {
    g.strokeStyle = ink; g.lineWidth = 1; const all = [...bits, at];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const far = all[j] === at ? 210 : 125, d = Math.hypot(all[i].x - all[j].x, all[i].y - all[j].y); if (d < far) { g.globalAlpha = (1 - d / far) * (all[j] === at ? .6 : .26); g.beginPath(); g.moveTo(all[i].x, all[i].y); g.lineTo(all[j].x, all[j].y); g.stroke(); } } g.globalAlpha = 1;
  }
  /** On paper the pointer leaves a line of ink that dries up. */
  function penLine(ink, now) {
    trail = trail.filter((p) => now - p.t < 900); g.strokeStyle = ink; g.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) { const a = trail[i - 1], b = trail[i], old = (now - b.t) / 900; if (b.t - a.t > 160) continue; g.globalAlpha = (1 - old) * .5; g.lineWidth = Math.max(.6, 4.2 - Math.hypot(b.x - a.x, b.y - a.y) * .07) * (1 - old * .6); g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); } g.globalAlpha = 1;
  }

  const go = () => { if (!frame && running()) { last = performance.now(); frame = requestAnimationFrame(step); } };
  addEventListener('pointermove', (e) => {
    const x = e.clientX - left, y = e.clientY - top, now = performance.now(), dt = Math.max(8, now - at.seen); if (dt < 200) { at.vx += (x - at.x) / dt * 90; at.vy += (y - at.y) / dt * 90; at.vx = clamp(at.vx, 1400); }
    for (const h of hung) if (Math.abs(h.x - x) < h.r && Math.abs(h.y - y) < h.r) { h.v = clamp(h.v + clamp((x - at.x) * 9, 90), 190); if (!h.lit) { h.lit = true; h.e.classList.add('lit'); setTimeout(() => { h.lit = false; h.e.classList.remove('lit'); }, 900); } }
    at.x = x; at.y = y; at.seen = now; if (air?.ink) trail.push({ x, y, t: now }); go();
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (!running() || e.target.closest('button,input,textarea,select,a,label,dialog,.menu,#side,#bar,#list,#game')) return; const onHero = e.target.closest('#hero'); burst(e.clientX - left, e.clientY - top, onHero ? 1.8 : 1); if (onHero) { hero.classList.remove('hop'); void hero.offsetWidth; hero.classList.add('hop'); } });
  document.addEventListener('visibilitychange', go); calm.addEventListener('change', go); addEventListener('resize', () => { size(); go(); });
  new ResizeObserver(() => { size(); go(); }).observe(scene);

  return {
    burst, go,
    /** A new look was put on: its things take the place of the old ones. */
    dress(id) {
      look = id; air = AIR[id]; step.ink = null; sparks = []; rings = []; trail = []; nextShow = 1.5;
      art = air.ink ? [] : [0, 1, 2, 3, 4, 5].map((i) => { const m = new Image(); m.src = `data:image/svg+xml,${encodeURIComponent(sprite(id, i))}`; return m; });
      layers = [...scene.querySelectorAll('.layer')].map((e) => ({ e, d: Number(e.dataset.d), sways: e.hasAttribute('data-sways') })); corners = [...scene.querySelectorAll('.cl,.cr')]; size();
      bits = Array.from({ length: Math.round(air.n * Math.min(1, Math.max(.45, W / 1300))) }, () => bit(true)); go();
    },
  };
}
