/* A menu in Margin's own look, in place of the browser's dropdown. The <select> stays in the page, unseen, and holds the value,
   so the rest of the code reads it, sets it and hears its `change` as usual. */
const make = (tag, props) => Object.assign(document.createElement(tag), props);
const native = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
const ICON = { down: 'M7 10l5 5 5-5', tick: 'm5 12.500 4.500 4.500L19 7.500', plus: 'M12 5v14M5 12h14' };
const svg = (name) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[name]); s.append(p); return s; };
let shut = null, place = null;   // for the menu that is open: closes it, and puts it beside its button

export function dress(select) {
  const text = make('span', {}), button = make('button', { type: 'button', className: 'picker' }), menu = make('div', { className: 'menu', id: `${select.id}-menu` });
  button.append(text, svg('down')); button.id = `${select.id}-button`; button.setAttribute('aria-haspopup', 'listbox'); button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-controls', menu.id);
  menu.setAttribute('role', 'listbox'); menu.setAttribute('popover', 'manual');
  select.hidden = true; select.tabIndex = -1; select.before(button); (select.closest('dialog') ?? document.body).append(menu);
  const name = select.closest('label')?.querySelector('.sr,b')?.textContent ?? ''; menu.setAttribute('aria-label', name);

  const show = () => { text.textContent = select.selectedOptions[0]?.textContent ?? ''; button.disabled = select.disabled; button.setAttribute('aria-label', `${name}: ${text.textContent}`); };
  Object.defineProperty(select, 'value', { configurable: true, get() { return native.get.call(this); }, set(v) { native.set.call(this, v); show(); } });
  new MutationObserver(show).observe(select, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['disabled'] }); show();

  const items = () => [...menu.children].filter((b) => !b.disabled);
  const close = (back) => { if (shut !== close) return; shut = place = null; button.setAttribute('aria-expanded', 'false'); menu.hidePopover(); if (back) button.focus({ preventScroll: true }); };
  const put = () => {
    const at = button.getBoundingClientRect(), edge = 10, below = innerHeight - at.bottom - edge - 6, above = at.top - edge - 6; menu.style.minWidth = `${Math.min(innerWidth - 2 * edge, Math.max(at.width, 210))}px`; menu.style.maxHeight = '';
    const up = below < Math.min(menu.offsetHeight, 220) && above > below; menu.style.maxHeight = `${Math.min(380, up ? above : below)}px`;
    menu.style.left = `${Math.max(edge, Math.min(select.closest('dialog') ? at.right - menu.offsetWidth : at.left, innerWidth - menu.offsetWidth - edge))}px`; menu.style.top = `${up ? at.top - 6 - menu.offsetHeight : at.bottom + 6}px`; menu.toggleAttribute('data-up', up);
  };
  const choose = (o) => { close(true); if (select.value === o.value) return; select.value = o.value; select.dispatchEvent(new Event('change', { bubbles: true })); };
  const open = (last) => {
    shut?.();
    menu.replaceChildren(...[...select.options].map((o) => {
      const on = o.selected, b = make('button', { type: 'button', disabled: o.disabled, tabIndex: -1 }), extra = o.value === '+'; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', on);
      b.append(make('span', { textContent: o.textContent })); if (on) b.append(svg('tick')); if (extra) { b.className = 'extra'; b.prepend(svg('plus')); } b.addEventListener('click', () => choose(o)); return b;
    }));
    shut = close; button.setAttribute('aria-expanded', 'true'); menu.showPopover();
    place = put; put();
    const list = items(), start = last ? list.at(-1) : list.find((b) => b.ariaSelected === 'true' || b.getAttribute('aria-selected') === 'true') ?? list[0]; start?.focus({ preventScroll: true }); start?.scrollIntoView({ block: 'nearest' });
  };
  button.addEventListener('click', (e) => { e.preventDefault(); if (shut === close) close(true); else open(); });
  button.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); open(e.key === 'ArrowUp'); } });
  menu.addEventListener('pointermove', (e) => { const b = e.target.closest('button'); if (b && !b.disabled && b !== document.activeElement) b.focus({ preventScroll: true }); });
  let typed = '', since = 0;
  menu.addEventListener('keydown', (e) => {
    const list = items(), i = list.indexOf(document.activeElement), go = (n) => { list[(n + list.length) % list.length]?.focus(); e.preventDefault(); };
    e.stopPropagation();
    if (e.key === 'ArrowDown') go(i + 1); else if (e.key === 'ArrowUp') go(i - 1); else if (e.key === 'Home') go(0); else if (e.key === 'End') go(list.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); close(true); } else if (e.key === 'Tab') close(true);
    else if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) { typed = e.timeStamp - since > 700 ? e.key : typed + e.key; since = e.timeStamp; const n = list.findIndex((b) => b.textContent.toLowerCase().startsWith(typed.toLowerCase())); if (n >= 0) go(n); }
  });
}
addEventListener('pointerdown', (e) => { if (shut && !e.target.closest?.('.menu,.picker')) shut(); }, true);
addEventListener('resize', () => place?.()); addEventListener('blur', () => shut?.());

/* The outline that marks the focused control helps someone who uses the keyboard. After a click it would only stay in the way. */
const root = document.documentElement;
addEventListener('pointerdown', () => root.setAttribute('data-pointer', ''), true);
addEventListener('keydown', (e) => { if (['Tab', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) root.removeAttribute('data-pointer'); }, true);
