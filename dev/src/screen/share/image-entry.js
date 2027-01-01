// 글에서 [이미지로 공유]를 여는 두 곳: 공유 창의 칸, 본문에서 글자를 고르면 뜨는 단추
// 플러그인은 share.imageAction으로 이미지 화면에 단추를 더합니다(SNS 미리보기로 등)
import { S } from '../core/state.js';
import { isMine } from '../core/users.js';
import { livePlugins } from '../plugins/runtime.js';
import { splitCw } from '../post/text.js';
import { openShareImage } from './image-editor.js';

/** 켜진 플러그인들이 이미지 화면에 더하는 단추 */
function pluginActions(post, mine) {
  const out = [];
  livePlugins().forEach(pl => {
    const sh = pl.hooks.share;
    if (!sh || typeof sh.imageAction !== 'function') return;
    try {
      const a = sh.imageAction({ post, mine });
      if (a && a.label && typeof a.run === 'function') out.push(Object.assign({}, a, { key: pl.id }));
    } catch (e) { console.error('플러그인 공유 창 오류: ' + pl.id, e); }
  });
  return out;
}
/** text: 처음 고를 글자(없으면 앞 문장들) */
function openPostImage(post, text) {
  openShareImage([{ post, text: text || '' }], { actions: pluginActions(post, isMine(post)) });
}

// ── 공유 창의 칸 ──
/** 글자가 없는 글(사진만)에는 칸이 없습니다 */
export function imageSectionHTML(post) {
  if (!String(splitCw(post).body || '').trim()) return '';
  return `<section class="share-opt">
        <h4>이미지로 공유 <small>고른 부분을 카드 이미지로</small></h4>
        <div class="share-image">
          <p class="hint-line">배경·글꼴·크기·비율을 정해 저장하거나 다른 앱으로 보냅니다. 글에서 바로 드래그해 고르면 [고른 부분 이미지로 공유] 단추가 뜹니다.</p>
          <button type="button" class="btn" data-share-image>이미지 만들기</button>
        </div>
      </section>`;
}
export function bindImageSection(card, id) {
  const b = card.querySelector('[data-share-image]');
  if (b) b.addEventListener('click', () => { const p = S.posts.get(id); if (p) openPostImage(p); });
}

// ── 본문에서 글자를 고르면 뜨는 단추 ──
let fab = null, timer = 0;
function hideFab() { if (fab) fab.hidden = true; }
/** 한 글의 본문 안에서 고른 글자: { post, text, rect } */
function picked() {
  const sel = document.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const text = String(sel);
  if (!text.trim()) return null;
  const elOf = n => (n && n.nodeType === 1 ? n : n && n.parentElement);
  const a = elOf(sel.anchorNode), f = elOf(sel.focusNode);
  const box = a && a.closest('.post-text');
  if (!box || !f || f.closest('.post-text') !== box || box.closest('#modal, .compact')) return null;
  const art = box.closest('.post[data-id]');
  const post = art ? S.posts.get(Number(art.dataset.id)) : null;
  if (!post || !(Number(post.id) > 0) || post.pending) return null;
  return { post, text, rect: sel.getRangeAt(0).getBoundingClientRect() };
}
function makeFab() {
  fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'share-fab';
  fab.textContent = '고른 부분 이미지로 공유';
  // 누르는 순간 고른 것이 풀리지 않게
  fab.addEventListener('pointerdown', e => e.preventDefault());
  fab.addEventListener('mousedown', e => e.preventDefault());
  fab.addEventListener('click', () => {
    const cur = picked();
    hideFab();
    if (!cur) return;
    document.getSelection().removeAllRanges();
    openPostImage(cur.post, cur.text);
  });
  document.body.appendChild(fab);
}
function placeFab() {
  const cur = picked();
  if (!cur) { hideFab(); return; }
  if (!fab) makeFab();
  fab.hidden = false;
  const w = fab.offsetWidth, h = fab.offsetHeight, r = cur.rect;
  let top = r.bottom + 10;
  if (top + h > innerHeight - 70) top = Math.max(8, r.top - h - 10); // 아래가 모자라면 위로(휴대폰 아래 메뉴 피함)
  const left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  fab.style.top = Math.round(top) + 'px';
  fab.style.left = Math.round(left) + 'px';
}
export function watchTextPick() {
  document.addEventListener('selectionchange', () => { clearTimeout(timer); timer = setTimeout(placeFab, 180); });
  window.addEventListener('scroll', () => { if (fab && !fab.hidden) placeFab(); }, { passive: true, capture: true });
}
