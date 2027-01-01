// 타래 읽기에서 고른 글 모으기(복사, 이미지로 공유)
import { $$ } from '../core/dom.js';

/** 책 본문(flow)에서 고른 부분을 글마다 {id, paras: [[{t, b, i, s}]]}로. 고른 글자가 없으면 null */
export function pickQuote(flow, range) {
  const out = [];
  $$('.rd-post', flow).forEach(sec => {
    if (!range.intersectsNode(sec)) return;
    const paras = [];
    $$('.rd-p', sec).forEach(p => {
      if (!range.intersectsNode(p)) return;
      const runs = [];
      const w = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!range.intersectsNode(n)) continue;
        const from = n === range.startContainer ? range.startOffset : 0, to = n === range.endContainer ? range.endOffset : n.data.length;
        const t = n.data.slice(from, to);
        if (t) runs.push({ t, b: !!n.parentElement.closest('strong'), i: !!n.parentElement.closest('em'), s: !!n.parentElement.closest('s') });
      }
      paras.push(runs);
    });
    // 앞뒤의 빈 줄은 버리고, 사이의 빈 줄은 문단 간격으로 남김
    const has = r => r.some(x => x.t.trim());
    while (paras.length && !has(paras[0])) paras.shift();
    while (paras.length && !has(paras[paras.length - 1])) paras.pop();
    if (paras.length) out.push({ id: Number(sec.dataset.k.slice(1)), paras: paras.map(r => (has(r) ? r : [])) });
  });
  return out.length ? out : null;
}
export function pickedText(q) { return q.map(p => p.paras.map(r => r.map(x => x.t).join('')).join('\n').trim()).join('\n\n'); }
