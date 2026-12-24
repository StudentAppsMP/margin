// Fills the whole screen, so nothing of the site or the browser stays above the page.
const root = document.documentElement;
export const Full = {
  can: Boolean(document.fullscreenEnabled && root.requestFullscreen), auto: false, stepped: false,
  get on() { return document.fullscreenElement === root; },
  enter() { return this.can && !this.on ? root.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}) : Promise.resolve(); },
  /** Steps out for something that is drawn outside the page. The next press goes back in. */
  async stepOut() { if (this.on) { this.stepped = true; await document.exitFullscreen().catch(() => {}); } },
  toggle() { if (this.on) { this.auto = false; return document.exitFullscreen().catch(() => {}); } this.auto = true; return this.enter(); },
};
document.addEventListener('fullscreenchange', () => { if (Full.on) Full.stepped = false; else if (!Full.stepped) Full.auto = false; });   // left with Esc: stay out
// Browsers only allow it from a press, so the first press on the page does it. A press on a menu or a field would lose its focus.
document.addEventListener('click', (e) => { if (Full.auto && !e.target.closest('select,input,textarea,#install,#full')) Full.enter(); });

/** Waits for something the site may first ask about. Its question sits behind a full screen page, so an unanswered wait steps out. `known` says it was allowed before. */
export function mayAsk(work, known, allowed) {
  if (known) return { work, moved() {} };
  let t = setTimeout(() => Full.stepOut(), 2500); const moved = () => { clearTimeout(t); };
  Promise.resolve(work).then(() => { moved(); allowed(); }, moved); return { work, moved };
}
