// The terms of service. Nobody uses Margin before agreeing to them, and a new version asks again.
export const VERSION = '2026-12-26';
/** Opens the terms if this person hasn't agreed to this version yet. `read()` shows them again later. `after`: the front page comes first, and they open when it is left. */
export function terms({ $, store, after = Promise.resolve() }) {
  const box = $('agree'), agreed = () => yes || store.get('terms')?.version === VERSION; let loaded = null, yes = false;
  /** The text is that of the page terms.html, so there is only one version of it. */
  const load = () => (loaded ??= fetch('terms.html').then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
    const text = new DOMParser().parseFromString(t, 'text/html').getElementById('terms'); text.querySelector('h1').remove(); text.removeAttribute('id'); $('terms').replaceChildren(document.adoptNode(text)); return true;
  }).catch(() => { loaded = null; $('terms').textContent = 'The terms couldn’t be loaded. Check your connection.'; return false; }));
  const press = () => { $('agreego').disabled = !agreed() && !$('agreed').checked; };
  async function open() {
    const again = agreed(); $('agreelead').hidden = $('agreebox').hidden = again; $('agreed').checked = false; $('agreego').textContent = again ? 'Done' : 'Agree and continue'; $('agreego').disabled = true;
    box.showModal(); $('terms').scrollTop = 0; $('agree-h').focus({ preventScroll: true }); const here = await load(); $('agreeretry').hidden = here; $('agreed').disabled = !here && !again; press();
  }
  $('agreeretry').addEventListener('click', async () => { const here = await load(); $('agreeretry').hidden = here; $('agreed').disabled = !here; press(); });
  $('agreed').addEventListener('change', press);
  box.addEventListener('cancel', (e) => { if (!agreed()) e.preventDefault(); });
  box.addEventListener('close', () => { if (!agreed()) box.showModal(); });   // a browser closes a dialog when Esc is pressed twice
  box.firstElementChild.addEventListener('submit', (e) => { if (agreed()) return; if (!$('agreed').checked) return e.preventDefault(); yes = true; store.set('terms', { version: VERSION, at: new Date().toISOString() }); });
  after.then(() => { if (!agreed()) open(); }); return { read: open };
}
