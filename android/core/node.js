// The few parts of Node that app/ uses, on top of what Core.java offers. So the phone runs the same code as the computer app.
const N = globalThis.Native, text = new TextDecoder(), bytes = new TextEncoder();
const to64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s); };
const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export class Buffer extends Uint8Array {
  static from(x, how) { const b = typeof x === 'string' ? (how?.startsWith('base64') ? from64(x) : bytes.encode(x)) : new Uint8Array(x); return new Buffer(b.buffer, b.byteOffset, b.length); }
  toString(how) {
    if (how === 'hex') return [...this].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (how === 'base64') return to64(this); if (how === 'base64url') return to64(this).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return text.decode(this);
  }
}
globalThis.Buffer = Buffer;
Number.prototype.unref = function () {};   // Node's timers are objects that have this; a browser's are numbers

/* node:crypto */
export const randomBytes = (n) => Buffer.from(crypto.getRandomValues(new Uint8Array(n))), randomUUID = () => crypto.randomUUID();
export const createHash = () => { let all = Buffer.from(''); return { update(x) { all = Buffer.from([...all, ...Buffer.from(x)]); return this; }, digest(how) { const b = Buffer.from(N.sha256(to64(all)), 'base64'); return how ? b.toString(how) : b; } }; };
export const createPublicKey = ({ key }) => key;
export const verify = (how, data, key, signature) => how === 'RSA-SHA256' && N.verify(to64(from64(key.n)), to64(from64(key.e)), to64(data), to64(signature));
export function timingSafeEqual(a, b) { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; }

/* node:fs, in Margin's own folder */
export const existsSync = (f) => N.exists(f), readFile = async (f) => Buffer.from(N.read(f), 'base64');
export async function writeFile(f, data) { if (!N.write(f, to64(Buffer.from(data)))) throw new Error('write'); }
export async function rename(from, to) { if (!N.rename(from, to)) throw new Error('rename'); }
/** Encrypted with a key that the phone keeps. */
export const lock = { async encrypt(t) { const s = N.seal(to64(bytes.encode(t))); if (!s) throw new Error('seal'); return Buffer.from(s, 'base64'); }, async decrypt(b) { const s = N.unseal(to64(b)); if (!s) throw new Error('unseal'); return text.decode(from64(s)); } };

/* node:http, for the door the login comes back through */
const doors = new Map(); let count = 0;
export function createServer(hear) {
  const id = ++count, open = new Set(), on = {}; let port = 0;
  doors.set(id, (guest, method, url, host) => { open.add(guest); let status = 200, head = {}; hear({ method, url, headers: { host } }, { writeHead(s, h = {}) { status = s; head = h; }, end(body = '') { if (open.delete(guest)) N.reply(guest, status, JSON.stringify(head), body); } }); });
  return {
    once(what, f) { on[what] = f; }, off(what) { delete on[what]; }, address: () => ({ port }),
    listen(want, where, ready) { port = N.listen(id, want); queueMicrotask(() => (port ? ready() : on.error?.(new Error('taken')))); },
    close() { N.shut(id); }, closeAllConnections() { doors.delete(id); for (const g of open) N.drop(g); open.clear(); },
  };
}
globalThis.door = (id, guest, ...a) => { const f = doors.get(id); if (f) f(guest, ...a); else N.drop(guest); };

/* fetch, without the rules that hold a web page back */
const calls = new Map(); let asked = 0;
globalThis.net = (id, what, ...a) => { calls.get(id)?.[what](...a); if (what === 'end' || what === 'fail') calls.delete(id); };
export function get(url, { method = 'GET', headers = {}, body, signal, redirect } = {}) {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new DOMException('stopped', 'AbortError'));
    const id = ++asked; let out = null;
    const end = (e) => { if (out) try { out.error(e); } catch { /* it had ended */ } else no(e); }, stop = () => { if (!calls.delete(id)) return; N.stop(id); end(new DOMException('stopped', 'AbortError')); };
    signal?.addEventListener('abort', stop, { once: true }); const done = () => signal?.removeEventListener('abort', stop);
    calls.set(id, {
      head(status, h) { const b = [204, 205, 304].includes(status) ? null : new ReadableStream({ start(c) { out = c; }, cancel: stop }); ok(new Response(b, { status, headers: { 'Content-Type': h['Content-Type'] ?? h['content-type'] ?? '' } })); },
      data(b) { out?.enqueue(from64(b)); }, end() { done(); try { out?.close(); } catch { /* given up already */ } }, fail() { done(); end(new TypeError('offline')); },
    });
    N.http(id, JSON.stringify({ url: String(url), method, headers, body: body ?? null, redirect }));
  });
}
