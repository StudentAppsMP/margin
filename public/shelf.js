// The recorded lectures. They live in the browser's database, which has room for years of them. What is being written goes to localStorage first,
// because that is done at once, even while the page is closing; as soon as the database has it, that copy goes.
const KEY = 'margin.l.';
const asked = (r) => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const within = (p, ms) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('slow')), ms); })]);

/** `full`: called when neither place has room. `elsewhere`: another tab changed something. */
export class Shelf {
  constructor({ full = () => {}, elsewhere = () => {} } = {}) { Object.assign(this, { full, elsewhere }); this.all = []; this.db = null; }
  async open() {
    const kept = this.loose();
    try {
      const o = indexedDB.open('margin', 1); o.onupgradeneeded = () => o.result.createObjectStore('lectures', { keyPath: 'id' }); this.db = await within(asked(o), 2500); this.db.onversionchange = () => this.db.close();
      this.all = await within(asked(this.db.transaction('lectures').objectStore('lectures').getAll()), 5000);
    } catch { this.db = null; }   // no database here: localStorage has to do
    for (const l of kept) { const i = this.all.findIndex((x) => x.id === l.id); if (i < 0) this.all.push(l); else this.all[i] = l; if (this.db) this.keep(l); }
    this.sort();
    try { this.line = new BroadcastChannel('margin'); this.line.onmessage = async ({ data: { id, gone } }) => { this.all = this.all.filter((l) => l.id !== id); if (!gone) { const l = this.db && await asked(this.db.transaction('lectures').objectStore('lectures').get(id)).catch(() => null); if (l) { this.all = this.all.filter((x) => x.id !== id); this.all.push(l); this.sort(); } } this.elsewhere(id); }; } catch { /* other tabs see it when they are opened again */ }
    return this;
  }
  /** What is still in localStorage: from an earlier version, or from a page that was closed in the middle of writing. Scripted lectures of an early version are left out. */
  loose() {
    const out = [];
    try { for (const k of Object.keys(localStorage)) if (k.startsWith(KEY) || k === 'margin.lectures') { let v; try { v = JSON.parse(localStorage.getItem(k)); } catch { continue; } for (const l of [v].flat()) if (l?.id && !l.demo) out.push(l); } } catch { /* storage is off */ }
    return out;
  }
  sort() { this.all.sort((a, b) => b.started - a.started); }
  list() { return this.all; }
  put(l) {
    const i = this.all.findIndex((x) => x.id === l.id); if (i < 0) { this.all.unshift(l); this.sort(); } else this.all[i] = l;
    let safe = true; const text = JSON.stringify(l); try { localStorage.setItem(KEY + l.id, text); } catch { safe = false; try { localStorage.removeItem(KEY + l.id); } catch { /* storage is off */ } }
    if (this.db) this.keep(l, text, safe); else if (!safe) this.full();
  }
  keep(l, text = JSON.stringify(l), safe = true) {
    try {
      const t = this.db.transaction('lectures', 'readwrite'); t.objectStore('lectures').put(l);
      t.oncomplete = () => { try { if (localStorage.getItem(KEY + l.id) === text) localStorage.removeItem(KEY + l.id); localStorage.removeItem('margin.lectures'); } catch { /* storage is off */ } this.line?.postMessage({ id: l.id }); };
      t.onabort = () => { if (!safe) this.full(); };
    } catch { if (!safe) this.full(); }
  }
  drop(id) {
    this.all = this.all.filter((l) => l.id !== id); try { localStorage.removeItem(KEY + id); } catch { /* storage is off */ }
    try { const t = this.db?.transaction('lectures', 'readwrite'); t?.objectStore('lectures').delete(id); } catch { /* it was never there */ } this.line?.postMessage({ id, gone: true });
  }
}
