// Packs the word lists for the page: words/luiss.md, what was misheard for each term, and the ordinary English words. Run it after changing a list.
import { readFileSync, writeFileSync } from 'node:fs';
import { norm } from '../public/insights.js';

const read = (f) => readFileSync(new URL(`../words/${f}`, import.meta.url), 'utf8');
const programs = [], subjects = []; let part = '', group = null;
for (const line of read('luiss.md').split('\n').map((l) => l.trim())) {
  const h = /^(#+) (.+)$/.exec(line);
  if (h?.[1] === '#') part = /^Programs/.test(h[2]) ? 'programs' : 'subjects';
  else if (h?.[1] === '##') { const [name, id] = h[2].split(/ \[|\]/); subjects.push({ id, name, groups: [] }); }
  else if (h?.[1] === '###') subjects.at(-1).groups.push((group = { name: h[2], terms: [] }));
  else if (part === 'programs' && line.startsWith('- ')) { const [, name, short, list] = /^- (.+?) \((.+?)\): (.+)$/.exec(line); programs.push({ name, short, subjects: list.split(', ') }); }
  else if (line && group) group.terms.push(...line.split(';').map((t) => t.trim()).filter(Boolean));
}
const ids = new Set(subjects.map((s) => s.id)); for (const p of programs) for (const s of p.subjects) if (!ids.has(s)) throw new Error(`${p.name}: there is no subject "${s}"`);
const formsOf = (list) => new Set(list.flatMap((t) => [t, ...t.split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))]));   // a surname alone counts as well
const all = new Set(subjects.flatMap((s) => s.groups.flatMap((g) => g.terms))), heard = JSON.parse(read('heard.json')), forms = formsOf([...all]);
for (const kind of ['sure', 'maybe']) for (const [k, t] of Object.entries(heard[kind])) if (!forms.has(t) || norm(k) !== k) delete heard[kind][k];
// The mishearings are grouped by term, which is a third of the size.
const pack = (m) => { const by = Object.create(null);   // "constructor" is a term as well
   for (const [k, t] of Object.entries(m)) (by[t] ??= []).push(k); return Object.fromEntries(Object.entries(by).map(([t, l]) => [t, l.join('|')])); };
writeFileSync(new URL('../public/words.json', import.meta.url), JSON.stringify({ programs, subjects: subjects.map((s) => ({ ...s, groups: s.groups.map((g) => ({ name: g.name, terms: g.terms.join(';') })) })), sure: pack(heard.sure), maybe: pack(heard.maybe), common: read('common.txt').trim() }));
console.log(`${programs.length} programs, ${subjects.length} subjects, ${all.size} terms, ${Object.keys(heard.sure).length} mishearings`);
