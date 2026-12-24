// Downloads Margin's app for this computer. The files lie in parts on the project's `downloads` branch, because GitHub takes no file over 100 MB; here they become one file again.
const AT = 'https://raw.githubusercontent.com/eednnwjennkdjwr/margin/downloads/';
/** Which system this is: 'win', 'mac', or null for phones and everything else. */
export const systemOf = (n) => (/iPhone|iPad|Android|Mobile/.test(n.userAgent) || (/Mac/.test(n.userAgent) && n.maxTouchPoints > 1) ? null : /Windows/.test(n.userAgent) ? 'win' : /Mac/.test(n.userAgent) ? 'mac' : null);
/** Which file fits. Macs since 2020 have Apple's own chip, so that is the guess when the browser doesn't say. */
export async function kindOf(n) {
  if (systemOf(n) === 'win') return 'win';
  const chip = await n.userAgentData?.getHighEntropyValues?.(['architecture']).then((v) => v.architecture).catch(() => ''); return chip === 'x86' ? 'x86' : 'arm';
}
/** Fetches a file whole: { name, blob }. `step` hears how much of it is here, from 0 to 1. */
export async function fetchApp(kind, step = () => {}, get = fetch) {
  const load = async (path) => { const r = await get(AT + path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r; };
  const file = (await (await load('files.json')).json())[kind]; let have = 0;
  const parts = await Promise.all(file.parts.map(async (path) => { const got = []; for await (const piece of pieces((await load(path)).body)) { got.push(piece); have += piece.length; step(Math.min(1, have / file.size)); } return new Blob(got); }));
  const blob = new Blob(parts, { type: 'application/octet-stream' }); if (blob.size !== file.size) throw new Error('The file is not complete');
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), hex = [...sum].map((b) => b.toString(16).padStart(2, '0')).join(''); if (hex !== file.sha256) throw new Error('The file is damaged');
  return { name: file.name, blob };
}
async function* pieces(body) { const r = body.getReader(); for (;;) { const { done, value } = await r.read(); if (done) return; yield value; } }
/** The download as the page shows it. `changed` hears of every step; `save` hands the file to the person. */
export class AppDownload {
  state = 'idle'; share = 0;   // state: idle, busy, done or failed
  constructor({ changed, save, nav = navigator, get }) { Object.assign(this, { changed, save, nav, get, system: systemOf(nav) }); }
  get label() { return this.state === 'busy' ? `${Math.floor(this.share * 100)}%` : this.state === 'failed' ? 'Try again' : 'Download app'; }
  async start(kind) {
    if (this.state === 'busy') return; this.state = 'busy'; this.share = 0; this.changed();
    try { this.kind = kind ?? await kindOf(this.nav); this.save(await fetchApp(this.kind, (s) => { const before = this.label; this.share = s; if (this.label !== before) this.changed(); }, this.get)); this.state = 'done'; } catch { this.state = 'failed'; }
    this.changed();
  }
}
