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

  // What is left. No service tells another app the balance, so the person enters it once and it counts down from there. Kept apart from the counter, so clearing that changes nothing here.
  /** { had, left, at } in dollars, or null when nothing was entered. */
  credit(provider) { return this.store.get('credit', {})[provider] ?? null; }
  setCredit(provider, had, at = Date.now()) { const all = this.store.get('credit', {}); if (had === null) delete all[provider]; else all[provider] = { had, left: had, at }; this.store.set('credit', all); }
  /** Takes what an answer cost off the balance. True when this makes it run low. */
  spend(provider, usd) {
    const all = this.store.get('credit', {}), c = all[provider]; if (!c || !(usd > 0)) return false;
    const before = low(c); c.left = Math.max(0, c.left - usd); this.store.set('credit', all); return !before && low(c);
  }
}
/** A tenth of the balance or less is left. */
export const low = (c) => c.left <= c.had / 10;
/** An amount as people type it: 5, 4.50, 4,50 or $4.50. Null when it isn't one. */
export const amount = (text) => { const t = text.replace(/[\s$€]/g, '').replace(',', '.'); return /^\d{1,6}(\.\d{1,2})?$/.test(t) ? Number(t) : null; };
export const tokens = (n) => (n < 1000 ? String(n) : n < 99950 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : n < 1e6 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`);
export const money = (n) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);
