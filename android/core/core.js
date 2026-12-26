// The part of the app that you don't see: what app/main.js is on a computer. It keeps the keys and logins, and answers what the page asks.
import { Buffer, get, lock } from './node.js';
import { Accounts } from '../app/accounts.js';
import { ChatGPT } from '../app/chatgpt.js';
import { Member } from '../app/member.js';

const browse = async (url) => { if (!Native.browse(url)) throw new Error('browser'); };
const accounts = await new Accounts({ file: 'accounts', get, lock }).open();
accounts.chatgpt = new ChatGPT({ box: accounts.box, browse, get });
const member = new Member({ box: accounts.member, accounts, browse, get });

/** While the person is in the browser, Android mustn't put Margin to sleep. */
async function away(f) { Native.login(true); try { return await f(); } finally { Native.login(false); Native.front(); } }
const CAN = {
  status: () => accounts.status(), connect: (id, key, at) => accounts.connect(id, key, at), choose: (id) => accounts.choose(id), signOut: (id) => accounts.signOut(id), remove: (ref) => accounts.remove(ref), order: (refs) => accounts.order(refs),
  signIn: () => away(() => accounts.signIn('openai')), cancel: () => { accounts.chatgpt.cancel(); member.cancel(); },
  adopt: (join) => member.adopt(join), share: (facts) => member.share(facts), google: () => away(() => member.google()),
};
const say = (d) => Native.toPage(JSON.stringify(d)), running = new Map();
async function relay({ id, path, method, headers, body }) {
  const stop = new AbortController(); running.set(id, stop);
  try {
    const url = new URL(path, 'https://page.invalid'), to = /^\/relay\/(\w+)(\/.*)$/.exec(url.pathname), request = new Request(url, { method, headers, body: body ?? undefined, signal: stop.signal });
    const r = !to ? new Response(null, { status: 404 }) : to[1] === 'margin' ? await member.relay(to[2], request) : await accounts.relay(to[1], to[2], url.search, request);
    say({ id, head: r.status, type: r.headers.get('content-type') ?? '' });
    if (r.body) for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; say({ id, data: Buffer.from(value).toString('base64') }); }
    say({ id, end: true });
  } catch { say({ id, fail: true }); } finally { running.delete(id); }
}
globalThis.pageAsks = async (json) => {
  const m = JSON.parse(json); if (m.stop) return running.get(m.stop)?.abort(); if (m.path) return relay(m);
  if (!Object.hasOwn(CAN, m.what)) return say({ id: m.id, fail: true });
  try { say({ id: m.id, is: (await CAN[m.what](...m.with)) ?? null }); } catch { say({ id: m.id, fail: true }); }
};
waiting.forEach(pageAsks);
