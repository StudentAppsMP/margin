// What the student studies: the programs, their subjects, and the special words that come with them.
import { Terms, Common } from './terms.js';

let data = null, coming = null, common = null; const made = new Map();
/** The word lists are fetched when somebody has a program, or opens the picker. */
export const load = () => (coming ??= fetch(new URL('./words.json', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((d) => {
  for (const s of d.subjects) for (const g of s.groups) g.terms = g.terms.split(';');
  const open = (m) => Object.entries(m).flatMap(([t, l]) => l.split('|').map((k) => [k, t])); d.sure = open(d.sure); d.maybe = open(d.maybe); common = new Common(d.common); return (data = d);
}).catch((e) => { coming = null; throw e; }));
/** Is it a word people use every day? Null while the list hasn't come yet. */
export const ordinary = (w) => common?.has(w) ?? null;
export const programs = () => data?.programs ?? [];
export const program = (short) => programs().find((p) => p.short === short);
export const subject = (id) => data?.subjects.find((s) => s.id === id);
/** The subjects that count: the chosen one, or all of the program. */
export const chosen = (short, id) => { const p = program(short); return !p ? [] : id && p.subjects.includes(id) ? [subject(id)] : p.subjects.map(subject); };
export const termsOf = (list) => [...new Set(list.flatMap((s) => s.groups.flatMap((g) => g.terms)))];
/** The words for a choice, ready to be found in what is said. The other subjects of the program are left out: fewer words are quicker and are mixed up less. */
export function wordsFor(short, id, english) {
  const list = chosen(short, id); if (!list.length) return null;
  const key = `${short} ${id} ${english}`; if (made.has(key)) return made.get(key);
  const terms = termsOf(list), own = new Set(terms.flatMap((t) => [t, ...t.split(/\s+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''))])), mine = (l) => Object.fromEntries(l.filter(([, t]) => own.has(t))), t = new Terms(terms, english ? mine(data.sure) : {}, mine(data.maybe), common, { english });
  if (made.size > 3) made.clear(); made.set(key, t); return t;
}
