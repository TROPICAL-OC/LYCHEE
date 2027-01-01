// 글에 붙은 이미지 표시
import { offImage } from '../app/offline.js';
import { API_BASE, CF } from '../core/config.js';
import { $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { smallImg } from './avatar.js';
import { openLightbox } from './lightbox.js';

export function mediaOn() { return !!(S.media && S.media.max); }
export function mediaMax() { return (S.media && S.media.max) || 4; }
/** 'r2:…'는 이 사이트 서버의 /media/ 주소로. 올리기 전 미리 보기는 preview */
export function mediaSrc(m) {
  if (!m) return '';
  if (m.preview) return m.preview;
  const u = String(m.u || '');
  return u.indexOf('r2:') === 0 ? API_BASE + '/media/' + u.slice(3) : u;
}
/**
 * 타래·타임라인용 작은 이미지: 드라이브 사진은 너비를 정해 받습니다(원본은 긴 쪽 2048px까지라 화면보다 훨씬 큼).
 * 크게 보기·내보내기는 원본(data-full). 작은 이미지를 받지 못하면 원본으로 바꿉니다(아래 error 처리)
 */
const THUMB_W = 1200;
export function thumbSrc(m) {
  const src = mediaSrc(m);
  return m && !m.preview && !(m.w && m.w <= THUMB_W) ? smallImg(src, 'w' + THUMB_W) : src;
}
/** 작은 이미지를 받지 못하면 원본으로 다시 받습니다(시작할 때 한 번) */
export function watchImageErrors() {
  document.addEventListener('error', e => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.dataset.full && img.getAttribute('src') !== img.dataset.full) {
      img.src = img.dataset.full;
      e.stopImmediatePropagation(); // 원본까지 받지 못했을 때만 아래(bindGlobal)에서 지웁니다
    }
    else if (img && img.tagName === 'IMG' && CF) offImage(img);
  }, true);
}
/** 내보내기·링크용: 언제나 https 주소 */
export function mediaUrl(m) {
  const u = String((m && m.u) || '');
  return u.indexOf('r2:') === 0 ? API_BASE + '/media/' + u.slice(3) : u;
}
export function mediaHTML(p, hidden) {
  const list = (p.media || []).slice(0, 4);
  if (!list.length) return '';
  const n = list.length;
  const ar = n === 1 && list[0].w && list[0].h ? ` style="--ar:${Math.max(0.6, Math.min(2.2, list[0].w / list[0].h)).toFixed(3)}"` : '';
  return `<div class="post-media n${n}"${ar}${hidden ? ' hidden' : ''}>` + list.map((m, i) =>
    `<button type="button" class="pm-item" data-act="media" data-i="${i}" aria-label="${n > 1 ? `이미지 ${i + 1}/${n}` : '이미지'} 크게 보기${m.a ? ': ' + esc(m.a.slice(0, 80)) : ''}">` +
    `<img src="${esc(thumbSrc(m))}" data-full="${esc(mediaSrc(m))}" alt="${esc(m.a || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"${m.w && m.h ? ` width="${m.w}" height="${m.h}"` : ''}>` +
    (m.a ? '<span class="pm-alt" aria-hidden="true">ALT</span>' : '') + '</button>').join('') + '</div>';
}

/** 이미지 크게 보기: 누른 글의 이미지들을 화면 가득히, ←/→로 넘기고 Esc로 닫습니다 */
export function openMedia(btn) {
  const box = btn.closest('.post-media');
  if (!box) return;
  const items = $$('.pm-item img', box).map(img => ({ src: img.dataset.full || img.currentSrc || img.src, alt: img.alt || '' }));
  openLightbox(items, Number(btn.dataset.i) || 0);
}
/** 글 번호로 그 글의 이미지를 크게 보기(플러그인 화면 등에서) */
export function openPostMedia(pid, i) {
  const p = S.posts.get(pid);
  const items = ((p && p.media) || []).slice(0, 4).map(m => ({ src: mediaSrc(m), alt: m.a || '' }));
  openLightbox(items, i);
}
