// How much of the connected AI has been used: counted for each day and each kind of work, in this browser only.
export const TASKS = { notes: 'Notes and questions', answer: 'Instant answers', chat: 'Ask Margin', proof: 'Transcript check', repair: 'Misheard words', moved: 'Following questions' };
const none = () => ({ n: 0, in: 0, cached: 0, out: 0, usd: 0, about: false, plan: false });
export function add(sum, u) { sum.n += u.n ?? 1; sum.in += u.in; sum.cached += u.cached ?? 0; sum.out += u.out; sum.usd += u.usd ?? 0; sum.about ||= Boolean(u.about); sum.plan ||= Boolean(u.plan); return sum; }
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
/** Text without a count from the service: about four characters are one token. */
export const guess = (text) => Math.ceil(text.length / 4);

/** Kept as { day: { provider: { task: sum } } }. `store` has get and set. */
export class Usage {
  constructor(store) { this.store = store; }
  days() { const d = this.store.get('usage', {}); return d && typeof d === 'object' ? d : {}; }
  add(u, t = Date.now()) {
    const all = this.days(), day = dayOf(t), at = ((all[day] ??= {})[u.provider] ??= {}); at[u.task] = add(at[u.task] ?? none(), u);
    // A year is plenty, and keeps the record small.
    for (const old of Object.keys(all).sort().slice(0, -366)) delete all[old];
    this.store.set('usage', all);
  }
  /** What `provider` took on the days that begin with `from`: '2026-12-24' for a day, '2026-12' for a month, '' for all. */
  sum(provider, from = '') {
    const total = none(), tasks = {};
    for (const [day, by] of Object.entries(this.days())) if (day.startsWith(from)) for (const [task, s] of Object.entries(by[provider] ?? {})) { add(total, s); tasks[task] = add(tasks[task] ?? none(), s); }
    return { ...total, tasks };
  }
  clear() { this.store.set('usage', {}); }
}
export const tokens = (n) => (n < 1000 ? String(n) : n < 99950 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : n < 1e6 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`);
export const money = (n) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);
