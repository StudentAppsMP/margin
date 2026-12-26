// Runs in the page before everything else, only in the Android app: gives it what preload.cjs gives it on a computer (window.marginApp),
// and does what a web view leaves out: requests to the core, the screen staying on, downloads and the back button.
(() => {
  const P = window.MarginPhone, open = new Map(); let count = 0;
  const from64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  window.marginHears = (json) => { const m = JSON.parse(json); open.get(m.id)?.(m); };
  const ask = (what) => (...a) => new Promise((ok, no) => { const id = ++count; open.set(id, (m) => { open.delete(id); if (m.fail) no(new Error(what)); else ok(m.is); }); P.send(JSON.stringify({ id, what, with: a })); });
  window.marginApp = Object.freeze({ phone: 'android', ...Object.fromEntries(['status', 'connect', 'signIn', 'cancel', 'choose', 'signOut', 'remove', 'order', 'adopt', 'share', 'google'].map((n) => [n, ask(n)])) });

  const plain = window.fetch.bind(window);
  window.fetch = (to, o = {}) => {
    const url = new URL(to instanceof Request ? to.url : to, location.href); if (url.origin !== location.origin || !url.pathname.startsWith('/relay/')) return plain(to, o);
    return new Promise((ok, no) => {
      const id = ++count, { signal } = o, gone = () => new DOMException('The request was stopped', 'AbortError'); let out = null; if (signal?.aborted) return no(signal.reason ?? gone());
      const end = () => { open.delete(id); signal?.removeEventListener('abort', stop); }, fail = (e) => { end(); if (out) try { out.error(e); } catch { /* it had ended */ } else no(e); }, stop = () => { P.send(JSON.stringify({ stop: id })); fail(signal?.reason ?? gone()); };
      open.set(id, (m) => {
        if (m.fail) fail(new TypeError('Failed to fetch')); else if (m.head) ok(new Response([204, 304].includes(m.head) ? null : new ReadableStream({ start(c) { out = c; }, cancel() { P.send(JSON.stringify({ stop: id })); end(); } }), { status: m.head, headers: { 'Content-Type': m.type } }));
        else if (m.data) out?.enqueue(from64(m.data)); else if (m.end) { end(); try { out?.close(); } catch { /* given up already */ } }
      });
      signal?.addEventListener('abort', stop, { once: true });
      P.send(JSON.stringify({ id, path: url.pathname + url.search, method: o.method ?? 'GET', headers: Object.fromEntries(new Headers(o.headers)), body: o.body ?? null }));
    });
  };

  // Margin asks for the screen to stay on exactly while a lecture runs. Android gets to know it here.
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { async request() { P.awake(true); return { async release() { P.awake(false); } }; } } });

  const files = new Map(), make = URL.createObjectURL.bind(URL), drop = URL.revokeObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = (b) => { const u = make(b); if (b instanceof Blob) files.set(u, b); return u; }; URL.revokeObjectURL = (u) => { files.delete(u); drop(u); };
  HTMLAnchorElement.prototype.click = function () {
    const b = this.download && files.get(this.href); if (!b) return click.call(this);
    const r = new FileReader(), name = this.download; r.onload = () => P.save(name, (b.type || 'application/octet-stream').split(';')[0], r.result.slice(r.result.indexOf(',') + 1)); r.readAsDataURL(b);
  };

  /** Android's back button does what Esc does. False when there was nothing to go back from: then the app goes behind the others and goes on. */
  window.marginBack = () => {
    const top = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (top) { if (top.dispatchEvent(new Event('cancel', { cancelable: true }))) top.close(); return true; }
    const was = document.body.outerHTML; document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); return document.body.outerHTML !== was;
  };
  const tint = () => { const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g); if (c?.length === 3) P.colour(...c.map(Math.round)); };
  addEventListener('load', () => { tint(); new MutationObserver(() => requestAnimationFrame(tint)).observe(document.documentElement, { attributes: true }); });
})();
