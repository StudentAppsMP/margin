/* Puts new content in a box and leaves alone what is there already. Rebuilding everything on each new word would start every
   animation over, drop the focus and make the page flicker. */
const key = (n) => n.dataset?.key ?? '', kind = (n) => `${n.nodeName} ${n.classList?.[0] === 'new' ? '' : n.classList?.[0] ?? ''}`;
const alike = (a, b) => a.nodeType === b.nodeType && (a.nodeType === 3 || (key(a) || key(b) ? key(a) === key(b) : kind(a) === kind(b)));
export function settle(box, ...kids) {
  let old = box.firstChild;
  for (let n of kids) {
    if (n == null || n === false) continue; if (typeof n === 'string') { if (!n) continue; n = document.createTextNode(n); }
    let at = old; while (at && !alike(at, n)) at = at.nextSibling;
    if (!at) { box.insertBefore(n, old); continue; }
    if (at === old) old = old.nextSibling; else box.insertBefore(at, old);
    patch(at, n);
  }
  while (old) { const next = old.nextSibling; old.remove(); old = next; }
}
function patch(a, b) {
  if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; }
  if (a.namespaceURI !== 'http://www.w3.org/1999/xhtml' || a.classList.contains('maths')) { if (!a.isEqualNode(b)) a.replaceWith(b); return; }
  const fresh = a.classList.contains('new');   // it may still be appearing
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value && !(name === 'class' && fresh && `${value} new`.trim() === a.className)) a.setAttribute(name, value);
  if (fresh && !b.className) a.className = 'new';
  a.onclick = b.onclick; settle(a, ...b.childNodes);
}
