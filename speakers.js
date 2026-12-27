// Follows who is speaking in a meeting, beside the recogniser. The voices are compared by a worker (voice-worker.js), and the sound stays on this device.
import { MicSource, PageSource } from './sources.js';

const LAG = 0.6;   // seconds until the browser's recogniser shows a word that was said

/** A second ear, for languages that the browser's speech service recognises: it hands out no sound, so the microphone is opened once more. */
class Ear extends MicSource {
  natural = true;
  constructor(line) { const none = () => {}; super({ state: none, gap: none, fail: none, level: () => { this.heard += this.stream ? 0.05 : 0; } }, ''); this.line = line; this.heard = 0; }
  connect() { const { port1, port2 } = new MessageChannel(); this.line(port1); this.node.port.postMessage(port2, [port2]); }
  rest() { this.abandonQuietly(); }
}
/** Some systems give the microphone to one listener only, so on phones and tablets the captions keep it for themselves. */
const roomForTwo = () => typeof AudioWorkletNode === 'function' && !/Android|iPhone|iPad|Mobile/.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));

export class Speakers {
  static available = typeof Worker === 'function' && typeof WebAssembly === 'object';
  /** Can speakers be told apart with this way of listening? Claude's dictation gives words and never sound. */
  static can(kind) { return this.available && (kind === 'page' || (kind === 'browser' && roomForTwo())); }
  /** `known`: how many speakers the meeting has so far. `line(cells, from)` hears who spoke when, again and again. `change()`: the state is another. */
  constructor({ kind, known, line, change }) {
    Object.assign(this, { kind, line, change, state: 'loading', marks: [] });
    const w = (this.worker = new Worker(new URL('./voice-worker.js', import.meta.url), { type: 'module' }));
    w.onerror = (e) => { e.preventDefault(); this.fail(); };
    w.onmessage = ({ data: m }) => {
      if (m.type === 'line') this.line(m.line, m.from); else if (m.type === 'done') this.finished?.(); else if (m.type === 'failed') this.fail();
      else if (m.type === 'ready') { this.state = 'ready'; this.change(); }
    };
    w.postMessage({ known });
  }
  fail() { if (this.state === 'closed') return; this.close(); this.state = 'failed'; this.finished?.(); this.change(); }
  /** The captions are being listened for, so the voices are too. */
  listen() {
    if (this.state === 'closed' || this.state === 'failed') return;
    if (this.kind === 'page') {
      // The recogniser passes its sound on, so words and voices share one clock.
      if (this.heard === PageSource.worker) return; this.heard = PageSource.worker; const { port1, port2 } = new MessageChannel();
      this.worker.postMessage('port', [port1]); this.heard.postMessage('voices', [port2]); return;
    }
    if (this.ear?.live) return; this.ear ??= new Ear((port) => this.worker.postMessage('port', [port]));
    this.ear.start().catch(() => { if (!this.ear.heard) this.fail(); });
  }
  /** The recogniser of the browser doesn't say when a word was said, so that is taken from when it appeared. */
  partial(text) { if (!this.ear) return; const n = text.trim() ? text.trim().split(/\s+/).length : 0; this.spread(n); }
  spread(n) { const now = Math.max(0, this.ear.heard - LAG), had = this.marks.length, last = this.marks.at(-1) ?? Math.max(0, now - 0.35 * n); for (let i = had; i < n; i++) this.marks.push(last + (Math.max(last, now) - last) * (i - had + 1) / (n - had)); }
  /** The settled words, with the time of each. */
  timed(f) {
    if (!this.ear) return f; const all = f.text.trim().split(/\s+/).filter(Boolean); this.spread(all.length); const at = this.marks.splice(0);
    return { ...f, words: all.map((w, i) => ({ ...(f.words?.length === all.length ? f.words[i] : { w }), t: at[i] })) };
  }
  /** Listening paused or ended: what was said last is still decided. Never holds anybody up for longer than `most`. */
  async rest(most) {
    this.ear?.rest(); this.marks = []; if (this.state === 'closed' || this.state === 'failed') return;
    await new Promise((ok) => { const t = setTimeout(ok, most); this.done = new Promise((yes) => { this.finished = () => { clearTimeout(t); this.finished = null; yes(); ok(); }; }); this.worker.postMessage('finish'); });
  }
  /** What is known about the voices is gone with this. */
  close() { this.state = 'closed'; this.ear?.rest(); if (this.heard && this.heard === PageSource.worker) this.heard.postMessage('voices'); this.heard = null; this.worker.terminate(); }
}
