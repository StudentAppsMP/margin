// Tries the Android app on a phone or an emulator that is connected: node test/android.js dist/Margin-test.apk speech.wav. Leaves pictures in dist/shots.
// Needs an app built with `npm run android -- --test`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [apk, wav] = process.argv.slice(2), APP = 'app.margin.companion', adb = (...a) => execFileSync('adb', a, { maxBuffer: 1e8 }), sh = (...a) => adb('shell', ...a).toString().trim(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('dist/shots', { recursive: true }); let shots = 0; const shot = (name) => writeFileSync(`dist/shots/${++shots}-${name}.png`, adb('exec-out', 'screencap', '-p'));
const until = async (what, f, s = 60) => { for (let i = 0; i < s * 2; i++) { const v = await f(); if (v) return v; await wait(500); } shot('stuck'); throw new Error(`Waited in vain: ${what}`); };
const ok = (what) => console.log(`ok  ${what}`), front = () => sh('dumpsys', 'activity', 'activities').match(/(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:].*/)?.[0] ?? '';

/** Runs code inside one of the app's two views. */
async function look(host) {
  const pid = sh('pidof', APP); adb('forward', 'tcp:9333', `localabstract:webview_devtools_remote_${pid}`);
  const t = await until(host, async () => (await (await fetch('http://127.0.0.1:9333/json')).json().catch(() => [])).find((x) => x.url.includes(host))), ws = new WebSocket(`ws://127.0.0.1:9333/devtools/page/${t.id}`), open = new Map(); let n = 0;
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; }); ws.onmessage = ({ data }) => { const m = JSON.parse(data); open.get(m.id)?.(m); };
  const send = (method, params) => new Promise((r) => { open.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })); });
  return async (code) => { const { result, error } = await send('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (error || result.exceptionDetails) throw new Error(error?.message ?? result.exceptionDetails.exception?.description ?? result.exceptionDetails.text); return result.result.value; };
}
const start = async () => { sh('am', 'start', '-W', '-n', `${APP}/.Main`); await until('the app', () => { try { return sh('pidof', APP); } catch { return ''; } }); await wait(2000); return [await look('appassets.androidplatform.net'), await look('core.margin.invalid')]; };

try { adb('uninstall', APP); } catch { /* it wasn't there */ }
sh('am set-debug-app --persistent com.android.chrome'); sh(`echo '_ --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line`); sh('am force-stop com.android.chrome');   // no welcome screens in the browser
sh('settings put global hide_error_dialogs 1'); adb('install', '-r', apk); let [page, core] = await start();
await until('the terms', () => page(`return document.getElementById('agree').open && !document.getElementById('agreed').disabled`)); await wait(1500); shot('terms');
assert.equal(await page('return marginBack()'), true); assert.equal(await page(`return document.getElementById('agree').open`), true); ok('back can’t skip the terms');
await page(`document.getElementById('agreed').click(); document.getElementById('agreego').click()`); await wait(2500); shot('home'); ok('the page opens');
assert.deepEqual(await page('return marginApp.status()'), { plans: {}, keys: [], use: null }); assert.equal(await page('return marginApp.phone'), 'android'); ok('the core answers');
assert.equal(await page(`return fetch('https://example.com').then(() => 'open', () => 'shut')`), 'shut'); assert.equal(await page('return typeof Native'), 'undefined'); ok('the page can’t go anywhere by itself');

/* keys: a wrong one is refused by the real service, a right one is kept over a restart */
assert.deepEqual(await page(`return marginApp.connect('openai', 'sk-this-is-not-a-key')`), { error: 'key' }); ok('a real service was reached, and refused a wrong key');
await core(`const { Accounts } = await import('/app/accounts.js'), { get, lock } = await import('/core/node.js'); const a = await new Accounts({ file: 'try', get, lock }).open(); a.data.list = [{ ref: 'k1', id: 'groq', key: 'secret-key-1234' }]; a.data.use = 'keys'; await a.write()`);
assert.equal(await core(`return new TextDecoder().decode(Uint8Array.from(atob(Native.read('try')), (c) => c.charCodeAt(0))).includes('secret')`), false);
sh('am', 'force-stop', APP); [page, core] = await start(); await wait(1000);
assert.equal(await core(`const { Accounts } = await import('/app/accounts.js'), { get, lock } = await import('/core/node.js'); return (await new Accounts({ file: 'try', get, lock }).open()).data.list[0].key`), 'secret-key-1234'); ok('keys are encrypted, and there again after a restart');
assert.equal(await page(`const r = await fetch('./relay/openai/v1/models'); return r.status`), 401); assert.equal(await page(`return (await fetch('./relay/margin/ways')).status`), 200); ok('requests go through the core, to the Margin account too');
assert.equal(await page(`const c = new AbortController(), p = fetch('./relay/margin/ways', { signal: c.signal }); c.abort(); return p.then(() => '', (e) => e.name)`), 'AbortError');

/* the whole ChatGPT login against a stand-in: the browser's return is played by adb, the identity is really signed */
await core(`
  const { ChatGPT } = await import('/app/chatgpt.js'), { get } = await import('/core/node.js'), issuer = 'https://stand.in', b64 = (x) => btoa(typeof x === 'string' ? x : String.fromCharCode(...new Uint8Array(x))).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']), jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'a' }; let box = {}, q;
  const json = (d) => new Response(JSON.stringify(d)), sign = async (claims) => { const t = b64(JSON.stringify({ alg: 'RS256', kid: 'a' })) + '.' + b64(JSON.stringify(claims)); return t + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(t))); };
  const stand = async (url, o) => { if (url.endsWith('openid-configuration')) return json({ issuer, authorization_endpoint: issuer + '/a', token_endpoint: issuer + '/t', jwks_uri: issuer + '/k' }); if (url.endsWith('/k')) return json({ keys: [jwk] }); const f = new URLSearchParams(o.body); return json({ access_token: 'yes ' + f.get('code'), refresh_token: 'r', expires_in: 3600, id_token: await sign({ iss: issuer, aud: 'client_1', sub: 'me', email: 'me@stand.in', nonce: q.get('nonce'), exp: Date.now() / 1000 + 600 }) }); };
  const c = new ChatGPT({ box: { get: () => box, set: async (v) => { box = v; } }, issuer, get: stand, browse: async (url) => { q = new URL(url).searchParams; globalThis.tried = { back: q.get('redirect_uri'), state: q.get('state') }; } });
  globalThis.ended = c.signIn().then(() => box, (e) => ({ failed: e.code ?? e.message })); await new Promise((r) => setTimeout(r, 1000))`);
const tried = await core('return tried'), port = new URL(tried.back).port, call = (path) => sh(`printf 'GET ${path} HTTP/1.1\\r\\nHost: 127.0.0.1:${port}\\r\\n\\r\\n' | nc -w 5 127.0.0.1 ${port}`);
assert.equal(port, '1455'); assert.match(call('/auth/callback?state=wrong&code=x'), /^HTTP\/1.1 400/); assert.match(call(`/auth/callback?state=${tried.state}&code=abc&client_id=client_1`), /logged in/);
const box = await core('return ended'); assert.equal(box.email, 'me@stand.in'); assert.equal(box.access, 'yes abc'); ok('the ChatGPT login works from start to end with a stand-in');

/* the real login page opens in the browser, and Margin stays awake behind it */
await page(`document.getElementById('menu').click(); document.getElementById('youai').click()`); await wait(800); shot('your-ai');
await page(`[...document.querySelectorAll('#services button')].find((b) => b.textContent === 'Log in').click()`); await until('the browser', () => !front().includes(APP)); await wait(12000); shot('chatgpt-login'); console.log(`    in front: ${front()}`);
assert.match(sh('dumpsys', 'activity', 'services', APP), /isForeground=true/); assert.ok(sh('dumpsys', 'activity', 'activities').includes('auth.openai.com')); ok('OpenAI’s login opens in the browser');
await page('await marginApp.cancel()'); await until('Margin in front again', () => front().includes(APP)); await wait(1000); shot('back-again'); await wait(4000); shot('back-a-little-later'); ok('Margin comes back to the front afterwards');
await page(`document.querySelectorAll('dialog[open]').forEach((d) => d.close())`);

/* a lecture: real speech goes in where the microphone would be, and Margin goes behind another app */
sh('pm', 'grant', APP, 'android.permission.RECORD_AUDIO'); try { sh('pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS'); } catch { /* older Android */ }
assert.equal(await page(`const s = await navigator.mediaDevices.getUserMedia({ audio: true }); const t = s.getTracks()[0].readyState; s.getTracks()[0].stop(); return t`), 'live'); ok('the microphone opens');
await until('the recogniser', () => page(`return / ready$/.test(' ' + document.querySelector('#engine p span').textContent.trim())`), 180);
const sound = readFileSync(wav).toString('base64');
await page(`globalThis.sound = ''`); for (let i = 0; i < sound.length; i += 500000) await page(`sound += '${sound.slice(i, i + 500000)}'`);
await page(`const c = new AudioContext(), b = await c.decodeAudioData(Uint8Array.from(atob(sound), (x) => x.charCodeAt(0)).buffer), real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (o) => { globalThis.mic = await real(o); const out = c.createMediaStreamDestination(), s = c.createBufferSource(); s.buffer = b; s.loop = true; s.connect(out); s.start(); return out.stream; }; document.getElementById('start').click()`);
const said = () => page(`return document.getElementById('transcript').innerText`);
await until('words', async () => /[a-z]{4}/i.test(await said()), 60); await wait(8000); shot('lecture'); console.log(`    heard: ${(await said()).replace(/\s+/g, ' ').slice(0, 200)}`); ok('it writes down what is said');
const before = (await said()).length; sh('input', 'keyevent', 'KEYCODE_HOME'); await until('another app in front', () => !front().includes(APP)); sh('cmd', 'statusbar', 'expand-notifications'); await wait(3000); shot('behind-other-apps'); sh('cmd', 'statusbar', 'collapse'); sh('input', 'keyevent', 'KEYCODE_SLEEP'); await wait(45000);
assert.match(sh('dumpsys', 'activity', 'services', APP), /isForeground=true/); console.log(`    recordings: ${sh('dumpsys audio | grep -iE "rec (start|update|stop)|silenced" | tail -8')}`);
const track = await page(`return [mic.getTracks()[0].readyState, mic.getTracks()[0].muted, document.hidden]`); assert.deepEqual(track, ['live', false, true]);
const after = await said(); assert.ok(after.length > before + 100, `${before} then ${after.length}`); assert.doesNotMatch(after, /missed/i); ok(`it kept listening with the screen off (${before} letters, then ${after.length})`);
sh('input', 'keyevent', 'KEYCODE_WAKEUP'); sh('wm', 'dismiss-keyguard'); await start(); await wait(2500); shot('back-in-the-lecture');
await page(`const b = [...document.querySelectorAll('#dock button')].find((b) => /stop|finish|end/i.test(b.textContent + b.ariaLabel) && !b.hidden); b?.click()`); await wait(6000); shot('stopped');
await until('the rest after a lecture', () => !/isForeground=true/.test(sh('dumpsys', 'activity', 'services', APP)), 20); ok('it rests once the lecture is over');
await page(`const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['# Notes'], { type: 'text/markdown' })); a.download = 'Try.md'; a.click(); URL.revokeObjectURL(a.href)`); await until('the file', () => /\.md/.test(sh('ls', '/sdcard/Download/')), 10); assert.equal(sh('cat', '/sdcard/Download/Try.md'), '# Notes'); ok('notes land in Downloads');
sh('input', 'keyevent', 'KEYCODE_BACK'); await wait(1500); shot('back-button');
console.log('All of it works.'); process.exit(0);
