// Formulas: finding them in a text, reading them out of spoken words, and setting them. Only the last part needs a page.

/** What Claude is told about writing them. */
export const FORMULAS = 'Write every formula, equation and lone variable in LaTeX between single dollar signs, such as $U = X^{\\alpha} Y^{1-\\alpha}$, also when the professor said it in words. Never use a dollar sign for anything else: write money as "5 dollars".';

const SPAN = /\$\$([^$]+?)\$\$|\\\[([^]+?)\\\]|\\\(([^]+?)\\\)|(?<![\\\w$])\$(?=[^\s$])([^$\n]{0,600}?[^\s$\\])\$(?![\d$])/g;
const RAISED = String.raw`\^(?:\{[^{}\s]{1,20}\}|\([^()\s]{1,20}\)|-?[A-Za-z0-9α-ω]{1,6})`, LOWERED = String.raw`_(?:\{[^{}\s]{1,20}\}|[A-Za-z0-9]{1,3})(?![A-Za-z0-9_])`;
/** x^2, x_1 or CO_2, written without any dollar signs. */
const BARE = new RegExp(String.raw`(?<![\w\\/.@^{])(?:[A-Za-zα-ω](?:${LOWERED})?(?:${RAISED})|[A-Za-z]{2,3}(?:${RAISED})|[A-Za-zα-ω](?:${LOWERED})|[A-Z][A-Za-z]?[A-Za-z]?_\d(?![\w])|\d+(?:${RAISED}))`, 'g');
const wordy = (s) => /[A-Za-z]{3,} [A-Za-z]{2,} [A-Za-z]{2,}/.test(s.replace(/\\(?:text|mathrm|operatorname)\{[^}]*\}|\\[A-Za-z]+/g, ''));   // "$5 for a coffee and $" is no formula
const bare = (t) => { const out = []; let at = 0; for (const m of t.matchAll(BARE)) { if (m.index > at) out.push({ t: t.slice(at, m.index) }); out.push({ m: m[0].replace(/([\^_])\(([^()]*)\)/g, '$1{$2}').replace(/([\^_])(-?[A-Za-z0-9α-ω]+)/g, '$1{$2}').replace(/^[A-Za-z]{2,}(?=_)/, (b) => `\\mathrm{${b}}`) }); at = m.index + m[0].length; } if (at < t.length) out.push({ t: t.slice(at) }); return out; };

/** A text in pieces: {t} is plain, {m} is LaTeX, {m, block} stands on a line of its own. A formula that is still being written is held back. */
export function pieces(text) {
  const out = []; let at = 0;
  for (const m of text.matchAll(SPAN)) {
    const tex = (m[1] ?? m[2] ?? m[3] ?? m[4]).trim(); if (!tex || (m[4] != null && wordy(tex))) continue;
    if (m.index > at) out.push(...bare(text.slice(at, m.index))); out.push(m[1] != null || m[2] != null ? { m: tex, block: true } : { m: tex }); at = m.index + m[0].length;
  }
  const rest = text.slice(at), open = /(?:(?<![\w$])\$\$?(?=[^\s$\d]|\d[^$]*[\\^_=])|\\[([])[^$]*$/.exec(rest);
  if (rest) out.push(...bare(open && !wordy(open[0]) ? rest.slice(0, open.index) : rest));
  return out;
}
/** For places where only plain letters fit. */
export const plain = (text) => pieces(text).map((p) => p.t ?? p.m.replace(/\\(?:text|mathrm)\{([^}]*)\}/g, '$1').replace(/\\([a-z]+)/gi, '$1').replace(/[{}]/g, '')).join('');

// JSON reads \frac as a form feed and "rac", and stops at \alpha. A single backslash in front of a command is what was meant.
const TEXTUAL = /^(?:n(?:u|eq?|abla|ot(?:in)?|eg|i|leq|geq|mid)|t(?:heta|imes|au|ext\w*|o|an|ilde|op|riangle\w*|frac)|b(?:eta|ar|inom|ig\w*|oldsymbol|ullet|ot|egin)|f(?:rac|orall|lat)|r(?:ho|ight\w*|angle|ceil|floor)|u(?:nderline|parrow|psilon|nderbrace|nderset|nder))(?![a-z])/;
export function mendJson(raw) {
  let out = '', maths = false;
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]; if (c === '$') maths = !maths; else if (c === '"') maths = false;
    if (c !== '\\') { out += c; continue; }
    const next = raw[i + 1] ?? '', rest = raw.slice(i + 1, i + 24);
    if (next === '\\' || next === '"' || next === '/') { out += c + next; i++; }
    else if (!next) out += c;
    else if (/[bfnrt]/.test(next)) out += maths && TEXTUAL.test(rest) ? '\\\\' : c;
    else out += next === 'u' && /^u[0-9a-f]{0,4}/i.exec(rest)[0].length >= Math.min(5, rest.length) ? c : '\\\\';
  }
  return out;
}

/* ---------- maths said aloud ---------- */
const GREEK = new Set('alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi pi rho sigma tau phi chi psi omega'.split(' '));
const NUMBER = Object.fromEntries('zero one two three four five six seven eight nine ten'.split(' ').map((w, i) => [w, String(i)]));
const ORDINAL = { fourth: '4', fifth: '5', sixth: '6', seventh: '7', eighth: '8', ninth: '9', tenth: '10', nth: 'n' };
const OPS = [['is greater than or equal to', '\\geq'], ['is less than or equal to', '\\leq'], ['is greater than', '>'], ['is less than', '<'], ['is approximately', '\\approx'], ['is not equal to', '\\neq'], ['is equal to', '='], ['equal to', '='], ['equals', '='], ['multiplied by', '\\cdot'], ['divided by', '/'], ['over', '/'], ['plus', '+'], ['minus', '-'], ['times', '\\cdot']].map(([w, t]) => [w.split(' '), t]);
/**
 * Finds formulas in the words of a passage: "U is equal to X squared plus Y" is U = X^2 + Y.
 * Returns [{i, n, tex}]. Only what can hardly be anything else counts, so there has to be a variable and something done to it.
 */
export function heard(words) {
  const low = words.map((w) => w.toLowerCase().replace(/^["“(]+|[.,;:?!)"”…]+$/g, '')), stops = words.map((w) => /[.,;:?!…]$/.test(w)), found = [];
  const says = (i, list) => list.every((w, k) => low[i + k] === w && (k === list.length - 1 || !stops[i + k]));
  const name = (i) => {
    const w = low[i]; if (w == null) return null;
    if (GREEK.has(w)) return w === 'delta' && !stops[i] && /^[a-z]$/.test(low[i + 1] ?? '') ? { n: 2, tex: `\\Delta ${words[i + 1].replace(/\W/g, '')}`, sure: true } : { n: 1, tex: `\\${w}`, sure: true };
    if (/^[a-z]$/.test(w)) return { n: 1, tex: words[i].replace(/[^A-Za-z]/g, ''), sure: w !== 'a' && w !== 'i', letter: true };
    const num = NUMBER[w] ?? (/^\d+(?:\.\d+)?$/.test(w) ? w : null); if (num == null) return null;
    const x = !stops[i] && /^[b-hj-z]$/.test(low[i + 1] ?? '') ? words[i + 1].replace(/\W/g, '') : GREEK.has(low[i + 1]) && !stops[i] ? `\\${low[i + 1]}` : '';
    return x ? { n: 2, tex: `${num}${x}`, sure: true } : { n: 1, tex: num };
  };
  const operand = (i) => {
    for (const [w, f] of [[['the', 'square', 'root', 'of'], 'sqrt'], [['square', 'root', 'of'], 'sqrt'], [['the', 'natural', 'log', 'of'], 'ln'], [['natural', 'log', 'of'], 'ln'], [['the', 'log', 'of'], 'log'], [['log', 'of'], 'log']]) if (says(i, w) && !stops[i + w.length - 1]) { const o = operand(i + w.length); return o && (o.sure || f === 'sqrt') ? { ...o, n: o.n + w.length, tex: f === 'sqrt' ? `\\sqrt{${o.tex}}` : `\\${f}(${o.tex})`, done: true } : null; }
    const o = name(i); if (!o) return null;
    for (;;) {
      const at = i + o.n; if (stops[at - 1]) return o;
      if (low[at] === 'squared' || low[at] === 'cubed') { o.tex += low[at] === 'squared' ? '^{2}' : '^{3}'; o.n++; o.done = true; return o; }
      if (low[at] === 'sub' || low[at] === 'subscript') { const s = stops[at] ? null : name(at + 1); if (!s || o.low) return o; o.tex += `_{${s.tex}}`; o.n += 1 + s.n; o.low = o.done = true; continue; }
      const p = [['to', 'the', 'power', 'of'], ['to', 'the', 'power'], ['to', 'the']].find((w) => says(at, w) && !stops[at + w.length - 1]); if (!p) return o;
      let k = at + p.length, sign = ''; if (low[k] === 'minus') { sign = '-'; k++; }
      const e = ORDINAL[low[k]] ? { n: low[k + 1] === 'power' ? 2 : 1, tex: ORDINAL[low[k]] } : name(k); if (!e || (e.letter && !e.sure && p.length < 3)) return o;
      let tex = sign + e.tex, n = e.n; const m = !stops[k + n - 1] && ['minus', 'plus'].includes(low[k + n]) && /^\d/.test(e.tex) && !stops[k + n] ? name(k + n + 1) : null; if (m?.sure) { tex += (low[k + n] === 'minus' ? '-' : '+') + m.tex; n += 1 + m.n; }   // "to the one minus alpha"
      o.tex += `^{${tex}}`; o.n = k + n - i; o.done = true; return o;
    }
  };
  for (let i = 0; i < words.length; i++) {
    const first = operand(i); if (!first) continue;
    let n = first.n, sure = first.sure, done = first.done, last = first; const out = [first.tex];
    while (!stops[i + n - 1]) {
      const op = OPS.find(([w]) => says(i + n, w) && !stops[i + n + w.length - 1]), next = op && operand(i + n + op[0].length); if (!next) break;
      if (last === first && first.letter && !first.sure && !(next.sure && op[1] !== '/')) break;
      if (op[1] === '/') out.push(`\\frac{${out.pop()}}{${next.tex}}`); else out.push(op[1], next.tex);
      n += op[0].length + next.n; sure ||= next.sure; done = true; last = next;
    }
    if (sure && done) { const end = /[.,;:?!)"”…]+$/.exec(words[i + n - 1])?.[0] ?? ''; found.push({ i, n, tex: out.join(' '), end }); i += n - 1; }
  }
  return found;
}

/* ---------- setting them ---------- */
let temml = null, loading = null; const made = new Map();
export const ready = () => Boolean(temml);
export function load() {
  return loading ??= (async () => { const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('./maths/temml.css', import.meta.url); document.head.append(css); temml = (await import('./maths/temml.js')).default; })().catch(() => { loading = null; });
}
/** One formula as an element. LaTeX that can't be read is shown as it was written. */
export function set(tex, block = false) {
  block ||= tex.length > 90; const key = `${block}${tex}`; let e = made.get(key);
  if (!e) {
    e = document.createElement('span'); e.className = block ? 'maths block' : 'maths';
    try { if (!temml) throw 0; temml.render(tex, e, { displayMode: block, throwOnError: true, trust: false, maxExpand: 200, maxSize: [20, 20] }); } catch { e.textContent = tex.replace(/[{}]/g, ''); if (!temml) return e; }
    if (made.size > 400) made.clear(); made.set(key, e);
  }
  return e.cloneNode(true);
}
/** A text as nodes and strings, ready to be put on the page. */
export const setAll = (text) => pieces(text).map((p) => p.t ?? set(p.m, p.block));
