const focusKey = el => [el.tagName, el.name ?? "", JSON.stringify({ ...el.dataset })].join("|");

export function swapHTML(content, html, scroller) {
  const active = document.activeElement;
  const mark = active && active !== content && content.contains(active) ? { tag: active.tagName, key: focusKey(active) } : null;
  const top = content.querySelector(scroller)?.scrollTop ?? 0;
  content.innerHTML = html;
  const body = content.querySelector(scroller);
  if ( body ) body.scrollTop = top;
  if ( mark ) [...content.querySelectorAll(mark.tag)].find(el => focusKey(el) === mark.key)?.focus({ preventScroll: true });
}
