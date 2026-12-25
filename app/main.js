// Margin as an app for Windows and Mac: the same page as the website, in a window of its own, with the keys kept by the system.
import { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, safeStorage, session, shell, systemPreferences } from 'electron';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headers } from '../scripts/headers.js';
import { Accounts } from './accounts.js';
import { ChatGPT } from './chatgpt.js';
import { Grok } from './grok.js';
import { Member } from './member.js';

const HOME = 'margin://app/', root = join(fileURLToPath(new URL('..', import.meta.url)), 'public'), mac = process.platform === 'darwin', HEADERS = headers(null);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm' };
app.setName('Margin'); app.setAppUserModelId('app.margin.companion');
protocol.registerSchemesAsPrivileged([{ scheme: 'margin', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
let win = null, accounts, member;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });

const ours = (url) => { try { return new URL(url).origin === new URL(HOME).origin || url.startsWith(HOME); } catch { return false; } };
async function serve(request) {
  const url = new URL(request.url), path = decodeURIComponent(url.pathname), to = /^\/relay\/(\w+)(\/.*)$/.exec(path);
  if (url.host !== 'app') return new Response(null, { status: 404 });
  if (to?.[1] === 'margin') return member.relay(to[2], request);
  if (to) return accounts.relay(to[1], to[2], url.search, request);
  const file = normalize(join(root, path === '/' ? 'index.html' : path)), type = TYPES[extname(file)];
  if (!file.startsWith(root + sep) || !type) return new Response(null, { status: 404 });
  try { return new Response(await readFile(file), { headers: { ...HEADERS, 'Content-Type': type } }); } catch { return new Response(null, { status: 404 }); }
}
/** The page may use the microphone, fill the screen, keep it on and copy. Nothing else. */
function permissions() {
  const may = ['media', 'fullscreen', 'screen-wake-lock', 'clipboard-sanitized-write'], s = session.defaultSession;
  s.setPermissionCheckHandler((_, what, from) => ours(from) && may.includes(what));
  s.setPermissionRequestHandler(async (wc, what, done, d) => {
    if (!ours(d.requestingUrl ?? wc.getURL()) || !may.includes(what) || d.mediaTypes?.includes('video')) return done(false);
    done(what === 'media' && mac ? await systemPreferences.askForMediaAccess('microphone') : true);
  });
}
function open() {
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 380, minHeight: 560, backgroundColor: '#0b2621', title: 'Margin', autoHideMenuBar: true, icon: mac ? undefined : join(root, 'icon-512.png'),
    // It keeps listening and writing while another app is in front.
    webPreferences: { preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false, spellcheck: false } });
  const web = win.webContents, out = (url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); };
  web.setWindowOpenHandler(({ url }) => { out(url); return { action: 'deny' }; });
  web.on('will-navigate', (e) => { if (!ours(e.url)) { e.preventDefault(); out(e.url); } });
  // Closing in the middle of a lecture: ask first. What has been said is saved either way.
  web.on('will-prevent-unload', (e) => { if (dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep listening', 'Close Margin'], defaultId: 0, cancelId: 0, title: 'Margin', message: 'Margin is still listening.', detail: 'If you close it now, the lecture is saved up to here and you can resume it later.' }) === 1) e.preventDefault(); });
  win.on('closed', () => { win = null; }); win.loadURL(HOME);
}
/** Comes back to the front after the browser. Windows refuses a plain focus() from behind and flashes the taskbar instead, so for a moment the window goes on top. */
function front() { if (!win) return; if (win.isMinimized()) win.restore(); win.setAlwaysOnTop(true); win.show(); win.focus(); win.setAlwaysOnTop(false); win.flashFrame(false); }
app.whenReady().then(async () => {
  accounts = new Accounts({ file: join(app.getPath('userData'), 'accounts'), get: (url, o) => net.fetch(url, { ...o, credentials: 'omit' }), lock: { encrypt: (t) => safeStorage.encryptStringAsync(t), decrypt: async (b) => (await safeStorage.decryptStringAsync(b)).result } });
  await accounts.open(); accounts.chatgpt = new ChatGPT({ box: accounts.box, browse: (url) => shell.openExternal(url), get: accounts.get });
  accounts.grok = new Grok({ dir: join(app.getPath('userData'), 'grok') });
  member = new Member({ box: accounts.member, accounts, browse: (url) => shell.openExternal(url), get: accounts.get });
  protocol.handle('margin', serve); permissions();
  const on = (name, f) => ipcMain.handle(`margin:${name}`, (e, ...a) => { if (!ours(e.senderFrame?.url ?? '')) throw new Error('Not allowed'); return f(...a); });
  on('status', () => accounts.status()); on('connect', (id, key, at) => accounts.connect(id, key, at)); on('choose', (id) => accounts.choose(id)); on('signOut', (id) => accounts.signOut(id)); on('remove', (ref) => accounts.remove(ref)); on('order', (refs) => accounts.order(refs));
  on('signIn', async (id) => { const r = await accounts.signIn(id === 'grok' ? 'grok' : 'openai'); front(); return r; }); on('cancel', () => { accounts.chatgpt.cancel(); accounts.grok.cancel(); member.cancel(); });
  on('adopt', (join) => member.adopt(join)); on('share', (facts) => member.share(facts)); on('google', async () => { const r = await member.google(); front(); return r; });
  Menu.setApplicationMenu(mac ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'reload' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }] }, { role: 'windowMenu' }]) : null);
  open(); app.on('activate', () => { if (!win) open(); });
});
app.on('window-all-closed', () => { if (!mac) app.quit(); });
