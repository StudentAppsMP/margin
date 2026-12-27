// Where words come from. Every source has start() and stop(), and reports through `on`:
//   partial(text, paused)  final({text, words, reason})  state('connecting'|'live'|'reconnecting'|'idle')
//   level(0..1)    gap(seconds)  behind(seconds)  fail({title, body, retry})
// start() must run directly inside the student's click: browsers only open the microphone then.

export const PROBLEMS = {
  denied: { title: 'The microphone is blocked', body: globalThis.marginApp?.phone ? 'Open your phone’s settings, then Apps, Margin, Permissions, and allow the microphone. Then press Start again.' : 'Allow the microphone for this page in your browser’s address bar, then press Start again.' },
  refused: { title: 'Listening isn’t allowed yet', body: 'Allow dictation for this page in its Permissions menu, and the microphone in your browser’s address bar. Then press Start again.' },
  asked: { title: 'Allow the microphone, then press Start again', body: 'The page may reload when you allow it. If nothing asks you, press Start anyway and Margin will use another way of listening.' },
  notloaded: { title: 'The captions couldn’t load', body: 'Check your connection and reload the page, or choose another way under Captions. Your transcript is safe.' },
  nomic: { title: 'No microphone found', body: 'Plug one in or turn it on in your system settings, then press Start again.' },
  busy: { title: 'The microphone didn’t open', body: 'Another app may be using it. Close that app, then press Start again.' },
  insecure: { title: 'This address can’t use the microphone', body: 'Browsers only allow it on https pages or on localhost. Open Margin at its https address.' },
  unplugged: { title: 'The microphone was disconnected', body: 'Reconnect it, then press Resume. Your transcript is safe.' },
  offline: { title: 'Can’t reach the speech service', body: 'Check your connection, then press Resume. Your transcript is safe.' },
  notserved: { title: 'Speech recognition isn’t available here', body: 'Open this page in Chrome or Edge on a laptop, in a normal browser tab.' },
  language: { title: 'That language isn’t available', body: 'Choose another lecture language next to the title, then press Start.' },
  hidden: { title: 'Listening stopped while you were away', body: 'Press Resume to carry on. To keep listening behind other apps, choose “On this device” under Captions.' },
  limit: { title: 'An hour is up', body: 'Listening runs for up to 60 minutes at a time. Press Resume to carry on in the same transcript.' },
  crowded: { title: 'Speech recognition is busy', body: 'Close other tabs that are using dictation, wait a few seconds, then press Resume.' },
};
/** Runs f the next time the page is in front. Returns a way to call it off. */
const whenBack = (f) => { const go = () => { if (!document.hidden) { off(); f(); } }, off = () => document.removeEventListener('visibilitychange', go); document.addEventListener('visibilitychange', go); return off; };
const problem = (k) => Object.assign(new Error(k), PROBLEMS[k] ?? PROBLEMS.offline);

const SOUND = { audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } };
/** Opens the microphone and cuts the sound into short 16 kHz pieces. The recogniser takes them from there. */
export class MicSource {
  hasLevel = true;
  natural = false;   // the sound as it is. The browser's filter against noise bends voices, so that one is hard to tell from another
  get sound() { return { audio: { ...SOUND.audio, noiseSuppression: !this.natural } }; }
  constructor(on, language) { this.on = on; this.language = language; }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) throw problem('insecure');
    this.on.state('connecting'); this.live = true; this.begin();
    try { this.stream = await navigator.mediaDevices.getUserMedia(this.sound); }
    catch (e) { this.live = false; throw problem({ NotAllowedError: this.constructor.refused?.() ?? 'denied', SecurityError: 'denied', NotFoundError: 'nomic', OverconstrainedError: 'nomic' }[e.name] ?? 'busy'); }
    if (!this.live) return this.dropMic();
    this.watch();
    this.ctx = new AudioContext(); this.ctx.resume();
    try { await this.ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url)); } catch { this.abandonQuietly(); throw problem('offline'); }
    if (!this.live) return this.dropMic();
    this.node = new AudioWorkletNode(this.ctx, 'to16k', { numberOfOutputs: 0 });
    // Sound keeps arriving while the page is in the background. If the device cuts the microphone (phones do), say how much was missed.
    let last = 0;
    this.node.port.onmessage = ({ data }) => { if (last && data.t - last > 3) this.on.gap(data.t - last); last = data.t; this.on.level(data.peak); if (data.pcm) this.push(data.pcm); };
    this.wake = () => { if (!document.hidden) this.ctx?.resume(); }; document.addEventListener('visibilitychange', this.wake);
    this.connect();
    this.tap = this.ctx.createMediaStreamSource(this.stream); this.tap.connect(this.node);
  }
  watch() { this.stream.getTracks()[0].onended = () => { if (this.live) this.another(); }; }
  /** The microphone is gone, most often because a headset was unplugged. Another one takes over, usually the computer's own. The gap is noted by itself. */
  async another() {
    this.on.state('reconnecting'); this.on.level(0);
    for (const wait of [0, 500, 1500, 3000, 5000]) {
      if (wait) await new Promise((ok) => { setTimeout(ok, wait); }); if (!this.live) return;
      let next; try { next = await navigator.mediaDevices.getUserMedia(this.sound); } catch (e) { if (e.name === 'NotAllowedError') break; continue; }
      if (!this.live || !this.node) return next.getTracks().forEach((t) => t.stop());
      try { const tap = this.ctx.createMediaStreamSource(next); this.tap?.disconnect(); tap.connect(this.node); this.tap = tap; } catch { next.getTracks().forEach((t) => t.stop()); break; }
      this.stream = next; this.watch(); this.ctx.resume(); this.on.state('live'); return;
    }
    if (this.live) this.abandon('unplugged');
  }
  begin() {}
  dropMic() { document.removeEventListener('visibilitychange', this.wake); this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.node?.disconnect(); this.ctx?.close().catch(() => {}); this.stream = this.ctx = this.node = this.tap = null; this.on.level(0); }
  abandonQuietly() { this.live = false; this.dropMic(); }
  abandon(k) { this.abandonQuietly(); this.on.state('idle'); this.on.fail(problem(k)); }
}

/** English, recognised inside this page by a worker (listen.js). Works behind other apps, and the sound stays on the device. */
export class PageSource extends MicSource {
  privacy = 'The sound never leaves this device';
  static available = typeof WebAssembly === 'object' && typeof AudioWorkletNode === 'function';
  static status = 'off';   // off, a number from 0 to 1 while it loads, ready, failed
  /** Loads the recogniser once, ahead of time. onchange hears about progress. */
  static warm(onchange) {
    if (onchange) this.onchange = onchange;
    if (this.worker) return;
    this.status = 0; const w = (this.worker = new Worker(new URL('./listen.js', import.meta.url)));
    const say = (s) => { this.status = s; if (s === 'failed') { w.terminate(); this.worker = null; this.user?.abandon('notloaded'); } this.onchange?.(s); };
    w.onerror = (e) => { e.preventDefault(); say('failed'); };
    w.onmessage = ({ data: m }) => { if (m.type === 'loading') say(m.part); else if (m.type === 'ready') say('ready'); else if (m.type === 'failed') say('failed'); else this.user?.heard(m); };
  }
  connect() {
    PageSource.warm(); PageSource.user = this;
    // A direct line from the audio thread to the recogniser, past this page, which slows down when it isn't in front.
    const { port1, port2 } = new MessageChannel();
    PageSource.worker.postMessage('port', [port1]); this.node.port.postMessage(port2, [port2]);
    this.on.state('live');
  }
  heard(m) { if (m.type === 'partial') this.on.partial(m.text, m.pause); else if (m.type === 'final') this.on.final(m); else if (m.type === 'done') this.finished?.(); }
  async stop() {
    if (!this.live) return;
    this.live = false; this.dropMic();
    if (PageSource.worker) await new Promise((ok) => { this.finished = ok; PageSource.worker.postMessage('finish'); setTimeout(ok, PageSource.status === 'ready' ? 5000 : 60000); });
    this.finished = null; this.on.state('idle');
  }
  dispose() { if (PageSource.user === this) PageSource.user = null; }
}

/** On claude.ai: the platform holds the microphone and gives this page words, never sound. */
export class DictationSource {
  privacy = 'This page never receives the audio';
  constructor(on, language, api) {
    Object.assign(this, { on, language, api });
    this.off = [
      api.onPartial(({ text }) => on.partial(text)),
      api.onFinal(({ text }) => on.final({ text })),
      api.onState(({ state, reason }) => {
        if (state === 'starting') on.state('connecting');
        if (state === 'listening') { this.live = true; if (this.left) on.gap((performance.now() - this.left) / 1000); this.left = 0; on.state('live'); }
        if (state === 'idle' && this.live && reason === 'hidden') return this.waitForReturn();
        if (state === 'idle' && this.live) { this.live = false; on.state('idle'); if (reason !== 'stopped' && reason !== 'viewer_stopped') on.fail(problem(this.why(reason))); }
      }),
    ];
  }
  /** Dictation ends when the page is hidden. Carry on by itself as soon as the student is back. */
  waitForReturn() {
    this.left = performance.now(); this.on.state('reconnecting');
    this.back = whenBack(() => { this.back = null; this.start().catch((e) => { this.live = false; this.left = 0; this.on.state('idle'); this.on.fail(e.title ? problem('hidden') : e); }); });
  }
  why(r) { return { hidden: 'hidden', time_limit: 'limit', not_granted: 'refused', dismissed: 'refused', rate_limited: 'crowded', unavailable: this.language ? 'language' : 'notserved' }[r] ?? 'offline'; }
  start() { return this.api.start(this.language ? { language: this.language } : undefined).catch((e) => { this.on.state('idle'); if (e.code === 'stopped') return; throw problem(this.why(e.code)); }); }
  stop() { this.back?.(); if (this.back) { this.back = null; this.left = 0; this.live = false; this.on.state('idle'); return; } return this.api.stop(); }
  dispose() { this.back?.(); this.off.forEach((f) => f()); }
}

/** The browser's own recogniser: used when there is nothing better, and labelled as such. */
export class BrowserSource {
  privacy = 'Your browser’s speech service hears the audio';
  static get available() { return 'webkitSpeechRecognition' in globalThis || 'SpeechRecognition' in globalThis; }
  constructor(on, language) { this.on = on; this.language = language; }
  start() {
    const R = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
    this.live = true; this.on.state('connecting'); let fails = 0, ever = false, left = 0;
    return new Promise((ok, no) => {
      const begin = () => {
        const r = (this.r = new R()); let done = '', opened = false;
        r.continuous = !/Android/.test(navigator.userAgent); r.interimResults = true;
        r.lang = this.language || navigator.language || 'en-US';
        r.onstart = () => { opened = ever = true; if (left) { this.on.gap((performance.now() - left) / 1000); left = 0; } this.on.state('live'); ok(); };
        r.onresult = (e) => {
          fails = 0; let guess = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const { transcript, confidence } = e.results[i][0];
            if (!e.results[i].isFinal) { guess += transcript; continue; }
            // Android can send each result again with more added: keep only the new part.
            const text = !r.continuous && done && transcript.trim().startsWith(done) ? transcript.trim().slice(done.length) : transcript;
            done = transcript.trim();
            if (text.trim()) this.on.final({ text, words: confidence > 0 && confidence < 0.45 ? text.trim().split(/\s+/).map((w) => ({ w, c: confidence })) : [] });
          }
          this.guess = guess; this.on.partial(guess);
        };
        const fail = (k) => { this.live = false; this.on.state('idle'); const p = problem(k); if (opened) this.on.fail(p); no(p); };
        r.onerror = ({ error }) => {
          if (!this.live) return;
          // Some phones take the microphone away while another app is in front. Wait, then carry on.
          if (ever && document.hidden && error !== 'no-speech' && error !== 'network') { left ||= performance.now(); this.on.state('reconnecting'); return; }
          if (error === 'not-allowed' || error === 'service-not-allowed') fail(BrowserSource.refused?.() ?? 'denied');
          else if (error === 'audio-capture') fail('nomic');
          else if (error === 'language-not-supported') fail('language');
          else if (error === 'network' && ++fails > 4) fail('offline');
        };
        r.onend = () => {
          if (this.guess) { this.on.final({ text: this.guess }); this.guess = ''; }
          if (this.live && left) this.back = whenBack(() => { this.back = null; again(); });
          else if (this.live) { if (fails) { this.on.state('reconnecting'); this.timer = setTimeout(begin, fails * 700); } else again(); }
          else { this.on.state('idle'); this.ended?.(); }
        };
        r.start();
      };
      // At once, with no timer: in the background a timer can be held back for up to a minute.
      const again = () => { try { begin(); } catch { this.timer = setTimeout(begin, 300); } };
      begin();
    });
  }
  async stop() { if (!this.live) return; this.live = false; clearTimeout(this.timer); if (this.back) { this.back(); this.back = null; this.on.state('idle'); return; } await new Promise((ok) => { this.ended = ok; this.r.stop(); setTimeout(ok, 2500); }); this.on.state('idle'); }
}
