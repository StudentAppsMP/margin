// Which look is on. Loaded before the page is drawn, so the right one is there from the first frame. The pictures are in scenes.js.
(() => {
  const SEASONS = [['christmas', 'Christmas'], ['newyear', 'New Year'], ['winter', 'Winter'], ['valentine', 'Valentine'], ['spring', 'Spring'], ['summer', 'Summer'], ['autumn', 'Autumn'], ['halloween', 'Halloween']];
  const CLASSICS = [['dusk', 'Dusk'], ['morning', 'Morning'], ['forest', 'Forest'], ['library', 'Library'], ['blossom', 'Blossom'], ['coast', 'Coast'], ['graphite', 'Graphite'], ['paper', 'Paper']];
  /** The look that belongs to a day of the year. */
  const season = (d = new Date()) => { const n = (d.getMonth() + 1) * 100 + d.getDate(); return n >= 1227 || n <= 106 ? 'newyear' : n >= 1201 ? 'christmas' : n >= 210 && n <= 214 ? 'valentine' : n < 301 ? 'winter' : n < 601 ? 'spring' : n < 901 ? 'summer' : n >= 1018 && n <= 1031 ? 'halloween' : 'autumn'; };
  const known = (id) => [...SEASONS, ...CLASSICS].some(([k]) => k === id), put = (id) => { document.documentElement.dataset.look = id; };
  let saved; try { saved = JSON.parse(localStorage.getItem('margin.season')); } catch { /* nothing saved */ }
  const show = () => put(known(saved) ? saved : season());
  show();
  // The front page of the website comes first for people who have never agreed to the terms, or when it is asked for. The app and claude.ai have none.
  try { if (!window.marginApp && !window.claude && !/claude/.test(location.hostname) && (location.hash === '#about' || !localStorage.getItem('margin.terms'))) document.documentElement.setAttribute('data-welcome', ''); } catch { /* storage is off: straight to Margin */ }
  window.Looks = { SEASONS, CLASSICS, season, get current() { return document.documentElement.dataset.look; }, get auto() { return !known(saved); },
    /** A look by name, or nothing to follow the calendar. */
    set(id) { saved = id ?? null; try { localStorage.setItem('margin.season', JSON.stringify(saved)); } catch { /* it still applies until the page closes */ } show(); } };
})();
