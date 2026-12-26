// The front page of the website: what Margin is, shown before the terms on a first visit, and again from the settings. Its text is in index.html.
// look.js has already decided whether it shows, so that the right page is there from the first frame.
const root = document.documentElement;
/** `skip`: there is no front page here, as in the app and on claude.ai. `left()`: the person has gone on to Margin. */
export function front({ $, el, store, skip, left }) {
  const page = $('welcome'), app = $('getapp'); let done; const closed = new Promise((ok) => { done = ok; });
  const me = {
    can: !skip, closed, get on() { return root.hasAttribute('data-welcome'); },
    show() { root.setAttribute('data-welcome', ''); page.scrollTop = 0; for (const b of page.querySelectorAll('.enter-margin')) b.textContent = store.get('terms') ? 'Back to Margin' : 'Open Margin'; page.focus({ preventScroll: true }); },
    close() { if (!me.on) return; root.removeAttribute('data-welcome'); if (location.hash === '#about') history.replaceState(null, '', location.pathname + location.search); done(); left(); $('title').focus({ preventScroll: true }); $('title').blur(); },
  };
  if (skip) root.removeAttribute('data-welcome');
  if (!me.on) done(); else if (store.get('terms')) me.show();
  for (const b of page.querySelectorAll('.enter-margin')) b.addEventListener('click', me.close);
  // The app is offered by the button in the sidebar. This one says the same and passes the press on.
  const offers = [...page.querySelectorAll('.app-offer')], copy = () => { for (const b of offers) { b.hidden = app.hidden; b.replaceChildren(app.querySelector('span').textContent, el('small', { textContent: app.querySelector('small')?.textContent ?? '' })); } };
  for (const b of offers) b.addEventListener('click', () => app.click()); new MutationObserver(copy).observe(app, { attributes: true, childList: true, subtree: true, characterData: true }); copy();
  return me;
}
