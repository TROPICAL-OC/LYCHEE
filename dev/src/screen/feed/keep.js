// @ts-check
// 긴 목록을 다시 그릴 때, 모양이 그대로인 칸은 화면에 있던 것을 그대로 두고 바뀐 칸만 새로 만듭니다.
// 목록을 통째로 바꾸면 브라우저가 모든 글의 자리를 다시 계산해서, 긴 타래에서는 답글 하나에도 화면이 멈춥니다.
/** @type {WeakMap<Element, { els: Map<string, Element[]>, touched: Set<Node>, watch: MutationObserver }>} */
const kept = new WeakMap();

/** 그린 뒤에 안쪽이 바뀐 칸(마음·북마크 단추, 플러그인이 고친 곳 등)은 그대로 쓰지 않습니다. 1분마다 바뀌는 시각은 빼고 */
function markTouched(list, touched, records) {
  for (const r of records) {
    if (r.target === list || r.target.nodeName === 'TIME') continue;
    let n = r.target;
    while (n && n.parentNode !== list) n = n.parentNode;
    if (n) touched.add(n);
  }
}

/**
 * list의 내용을 items로 바꿉니다
 * @param {Element} list
 * @param {string[]} items 칸마다 HTML. 한 칸은 요소 하나
 */
export function fillList(list, items) {
  let st = kept.get(list);
  if (!st) {
    const touched = new Set();
    const watch = new MutationObserver(rs => markTouched(list, touched, rs));
    watch.observe(list, { childList: true, characterData: true, subtree: true });
    kept.set(list, st = { els: new Map(), touched, watch });
  }
  const { els, touched, watch } = st;
  markTouched(list, touched, watch.takeRecords());
  /** @type {(Element | null)[]} */
  const out = items.map(html => {
    const same = els.get(html);
    let el;
    while (same && (el = same.shift())) if (el.parentNode === list && !touched.has(el)) return el;
    return null;
  });
  const box = document.createElement('template');
  box.innerHTML = items.filter((_, i) => !out[i]).join('');
  const made = Array.from(box.content.children);
  els.clear();
  touched.clear();
  if (made.length !== out.filter(x => !x).length) { list.innerHTML = items.join(''); watch.takeRecords(); return; } // 한 칸이 요소 하나가 아니면 예전처럼 통째로
  const keep = new Set(out);
  Array.from(list.childNodes).forEach(n => { if (!keep.has(/** @type {any} */ (n))) n.remove(); });
  let at = list.firstChild, m = 0;
  out.forEach((old, i) => {
    const el = old || made[m++];
    if (el === at) at = at.nextSibling; else list.insertBefore(el, at);
    const same = els.get(items[i]);
    if (same) same.push(el); else els.set(items[i], [el]);
  });
  watch.takeRecords();
}
