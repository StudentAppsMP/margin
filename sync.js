// Keeps this device and a person's Margin account the same. Everything is kept on the device first, so it also works without a connection.
// What was already saved is remembered as a short print of its text, so only what changed is sent.
const print = (t) => { let a = 5381, b = 52711; for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a = (a * 33) ^ c; b = (b * 33) ^ c; } return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${t.length.toString(36)}`; };
/** What came from the account, if it is what it says it is. */
const read = (kind, id, body) => { let v; try { v = JSON.parse(body); } catch { return undefined; } return kind === 'setting' ? v : v?.id === id && (kind === 'course' ? typeof v.name === 'string' : Array.isArray(v.segments)) ? v : undefined; };
const LOT = 2.5e6, SETTINGS = ['program', 'subject'];

/** `call(path, body)` asks the account's server. `shelf`: the lectures. `courses`: { get(), set(list) }. `open(id)`: whether this lecture is being recorded, so that nothing from elsewhere may replace it. */
export class Sync {
  constructor({ store, shelf, courses, call, open = () => false }) { Object.assign(this, { store, shelf, courses, call, open }); this.texts = new WeakMap(); this.busy = null; this.again = false; }
  /** { rev: up to which change this device knows the account, known: { "lecture:id": print } } */
  get state() { return this.store.get('synced', { rev: 0, known: {}, gone: [] }); }
  set state(s) { this.store.set('synced', s); }
  text(l) { let t = this.texts.get(l); if (!t) { const body = JSON.stringify(l); this.texts.set(l, (t = { body, print: print(body) })); } return t; }
  /** Everything that belongs to the account, as it is here now. */
  here() {
    const m = new Map(), put = (kind, id, v) => { const body = JSON.stringify(v); m.set(`${kind}:${id}`, { body, print: print(body) }); };
    for (const c of this.courses.get()) put('course', c.id, c); for (const k of SETTINGS) { const v = this.store.get(k); if (v != null) put('setting', k, v); }
    for (const l of this.shelf.list()) m.set(`lecture:${l.id}`, this.text(l)); return m;
  }
  /** Something was deleted here. Without this, a thing that is missing is fetched again, so that a browser clearing its storage never empties the account. */
  gone(kind, id) { if (!this.store.get('member')) return; const s = this.state; s.gone.push(`${kind}:${id}`); this.state = s; }
  waiting() { const s = this.state; return s.gone.length + [...this.here()].filter(([k, v]) => s.known[k] !== v.print).length; }

  /** Runs once at a time. Something that changes meanwhile gets a turn of its own. Gives whether something new arrived. */
  run() { if (this.busy) { this.again = true; return this.busy; } return (this.busy = this.turns().finally(() => { this.busy = null; })); }
  async turns() { let news = false; do { this.again = false; news = (await this.turn()) || news; } while (this.again); return news; }
  async turn() {
    let news = false, s = this.state;
    if (!s.rev && !Object.keys(s.known).length) { news = await this.meet(); s = this.state; }
    for (let n = 0; n < 200; n++) {
      const here = this.here(), missing = Object.keys(s.known).filter((k) => !here.has(k) && !s.gone.includes(k)); if (missing.length) { for (const k of missing) delete s.known[k]; s.rev = 0; this.state = s; }
      const sent = new Map(), items = []; let size = 0, more = false;
      for (const k of s.gone) if (!here.has(k)) { sent.set(k, null); items.push(this.item(k, null)); }
      for (const [k, v] of here) { if (s.known[k] === v.print) continue; if (items.length >= 400 || (size && size + v.body.length > LOT)) { more = true; break; } size += v.body.length; sent.set(k, v.print); items.push(this.item(k, v.body)); }
      const r = await this.call('/sync', { since: s.rev, items }); s = this.state;
      if (r.full) throw Object.assign(new Error('full'), { code: 'full' });
      for (const [k, p] of sent) { if (p) s.known[k] = p; else delete s.known[k]; } s.gone = s.gone.filter((k) => !sent.has(k));
      news = this.take(r.items, s, sent) || news; s.rev = r.rev; this.state = s; this.ai = r.ai; if (!r.more && !more) break;
    }
    return news;
  }
  item(k, body, changed = Date.now()) { const i = k.indexOf(':'); return { kind: k.slice(0, i), id: k.slice(i + 1), body, changed }; }
  /** The first time: look at what the account has before sending anything. Courses with the same name become one, and the account's settings count. */
  async meet() {
    const s = this.state; let news = false, more = true;
    while (more) {
      const r = await this.call('/sync', { since: s.rev, items: [] });
      for (const i of r.items) { if (i.kind !== 'course' || !i.body) continue; const c = read('course', i.id, i.body); if (!c) continue; const mine = this.courses.get(), twin = mine.find((x) => x.id !== c.id && x.name.trim().toLowerCase() === c.name.trim().toLowerCase()); if (!twin) continue;
        this.courses.set(mine.filter((x) => x !== twin)); for (const l of this.shelf.list().filter((x) => x.course === twin.id)) this.shelf.put({ ...l, course: c.id }); this.moved?.(twin.id, c.id); }
      news = this.take(r.items, s, null) || news; s.rev = r.rev; more = r.more; this.ai = r.ai;
    }
    this.state = s; return news;
  }
  /** Puts what came from the account in its place. What was changed here in the meantime stays, and is sent next. */
  take(items, s, sent) {
    let news = false; if (!items.length) return news; const here = this.here();
    for (const { kind, id, body } of items) {
      const k = `${kind}:${id}`, mine = here.get(k); const v = body === null ? null : read(kind, id, body); if (v === undefined) continue;
      if (mine && body === mine.body) { s.known[k] = mine.print; continue; }
      if (s.gone.includes(k) && body !== null) continue;
      if (kind === 'lecture' && this.open(id)) { if (body !== null) { delete s.known[k]; this.again = true; } continue; }
      if (mine && sent && mine.print !== (sent.get(k) ?? s.known[k])) { this.again = true; continue; }
      if (body === null) { delete s.known[k]; if (!mine) continue; } else s.known[k] = print(body);
      news = true;
      if (kind === 'lecture') { if (v) { this.shelf.put(v); s.known[k] = this.text(v).print; } else this.shelf.drop(id); }
      else if (kind === 'setting') { if (SETTINGS.includes(id)) this.store.set(id, v); }
      else { const list = this.courses.get().filter((c) => c.id !== id); if (v) list.push(v); this.courses.set(list.sort((a, b) => a.id.localeCompare(b.id))); }
    }
    return news;
  }
  /** Somebody else signs in, or the person signs out: takes away what the account has, and keeps what it hasn't. */
  clear() {
    const s = this.state, here = this.here(), safe = (k) => s.known[k] && here.get(k)?.print === s.known[k];
    for (const l of [...this.shelf.list()]) if (safe(`lecture:${l.id}`)) this.shelf.drop(l.id);
    this.courses.set(this.courses.get().filter((c) => !safe(`course:${c.id}`))); for (const k of SETTINGS) if (safe(`setting:${k}`)) this.store.set(k, null);
    this.state = { rev: 0, known: {}, gone: [] };
  }
}
