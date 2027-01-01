// 이미지 크게 보기와 저장
import { platform } from '../app/install.js';
import { fetchMediaBytes } from '../backup/save.js';
import { API_BASE, CF } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { downloadBlob } from '../core/download.js';
import { safeName } from '../core/text.js';
import { fileStamp } from '../core/time.js';
import { toast } from '../core/ui.js';
import { dropLayer, pushLayer } from '../nav/history.js';
import { siteTitle } from '../theme/apply.js';

export function openLightbox(items, start, opts) {
  if (!items || !items.length) return;
  let i = Math.max(0, Math.min(items.length - 1, Number(start) || 0));
  const back = document.activeElement;
  const lb = document.createElement('div');
  lb.className = 'lightbox' + (opts && opts.cls ? ' ' + opts.cls : '');
  if (opts && opts.color) lb.style.setProperty('--c', opts.color);
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.setAttribute('aria-label', '이미지 보기');
  const many = items.length > 1;
  lb.innerHTML = `<button type="button" class="lb-save">저장</button><button type="button" class="lb-close" aria-label="닫기">✕</button>
    ${many ? '<button type="button" class="lb-nav lb-prev" aria-label="이전 이미지">‹</button><button type="button" class="lb-nav lb-next" aria-label="다음 이미지">›</button>' : ''}
    <figure class="lb-fig"><img alt="" referrerpolicy="no-referrer"><figcaption hidden></figcaption></figure>
    ${many ? '<p class="lb-count" aria-live="polite"></p>' : ''}`;
  const img = $('img', lb), cap = $('figcaption', lb), cnt = $('.lb-count', lb);
  const show = () => {
    zoom.reset();
    img.src = items[i].src;
    img.alt = items[i].alt;
    cap.textContent = items[i].alt;
    cap.hidden = !items[i].alt || !!items[i].noCap;
    if (cnt) cnt.textContent = `${i + 1} / ${items.length}`;
  };
  const step = d => { i = (i + d + items.length) % items.length; show(); };
  $('.lb-save', lb).addEventListener('click', e => saveLbImage(e.currentTarget, items[i], i));
  const close = () => {
    dropLayer(close);
    lb.remove();
    document.removeEventListener('keydown', onKey, true);
    document.body.style.overflow = $('#modal').hidden ? '' : 'hidden';
    if (back && back.focus) back.focus();
  };
  pushLayer(close); // 휴대폰의 뒤로 가기로 닫힘
  const onKey = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (many && e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (many && e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key === 'Tab') { // 창 안에서만 돌게
      const f = $$('button', lb);
      const k = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(k + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };
  lb.addEventListener('click', e => {
    if (e.target.closest('.lb-close')) return close();
    if (e.target.closest('.lb-prev')) return step(-1);
    if (e.target.closest('.lb-next')) return step(1);
    if (e.target === lb || e.target.classList.contains('lb-fig')) close(); // 바깥(어두운 곳)을 누르면 닫기
  });
  // 휴대폰: 옆으로 밀어 넘기기, 아래로 밀어 닫기, 두 손가락·두 번 눌러 확대, 확대했을 때는 끌어서 옮기기
  const zoom = lbGestures(lb, img, { step: d => { if (many) step(d); }, close });
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(lb);
  document.body.style.overflow = 'hidden';
  show();
  $('.lb-close', lb).focus();
}
/** 크게 보기의 손동작. 돌려주는 reset()은 사진을 넘길 때 원래 크기로 */
function lbGestures(lb, img, on) {
  let k = 1, x = 0, y = 0;      // 배율과 옮긴 거리(화면 픽셀)
  let g = null;                 // 지금 하는 손동작
  let lastTap = 0;
  const paint = smooth => {
    img.style.transition = smooth ? 'transform .2s ease' : 'none';
    img.style.transform = k === 1 && !x && !y ? '' : `translate(${x}px, ${y}px) scale(${k})`;
  };
  // 확대한 사진이 화면 밖으로 달아나지 않게
  const clamp = () => {
    const mx = Math.max(0, (img.offsetWidth * k - lb.clientWidth) / 2), my = Math.max(0, (img.offsetHeight * k - lb.clientHeight) / 2);
    x = Math.max(-mx, Math.min(mx, x));
    y = Math.max(-my, Math.min(my, y));
  };
  const reset = smooth => { k = 1; x = 0; y = 0; g = null; lb.style.removeProperty('--lb-dim'); paint(smooth === true); };
  /** (cx, cy) 아래의 점이 제자리에 있도록 배율을 nk로 */
  const zoomAt = (nk, cx, cy) => {
    const r = img.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
    x += ox * (1 - nk / k);
    y += oy * (1 - nk / k);
    k = nk;
  };
  const mid = t => ({ x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2, d: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) });
  lb.addEventListener('touchstart', e => {
    const t = e.touches;
    if (t.length === 1 && e.target.closest('.lb-close, .lb-save')) { g = null; return; }
    if (t.length === 2) { const m = mid(t); g = { type: 'pinch', d: Math.max(1, m.d), k, mx: m.x, my: m.y }; } else if (t.length === 1) g = { type: k > 1 ? 'pan' : 'swipe', sx: t[0].clientX, sy: t[0].clientY, x, y, dx: 0, dy: 0 };
    else g = null;
  }, { passive: true });
  lb.addEventListener('touchmove', e => {
    if (!g) return;
    if (e.cancelable) e.preventDefault(); // 화면 전체가 확대되거나 밀리지 않게
    const t = e.touches;
    if (g.type === 'pinch' && t.length === 2) {
      const m = mid(t);
      zoomAt(Math.max(1, Math.min(6, g.k * m.d / g.d)), m.x, m.y);
      x += m.x - g.mx; y += m.y - g.my;
      g.mx = m.x; g.my = m.y;
      clamp();
      paint();
      return;
    }
    if (g.type === 'pinch') return;
    g.dx = t[0].clientX - g.sx;
    g.dy = t[0].clientY - g.sy;
    if (g.type === 'pan') { x = g.x + g.dx; y = g.y + g.dy; clamp(); paint(); return; }
    if (!g.axis && Math.hypot(g.dx, g.dy) > 10) g.axis = Math.abs(g.dx) > Math.abs(g.dy) ? 'x' : 'y';
    x = g.axis === 'x' ? g.dx : 0;
    y = g.axis === 'y' ? Math.max(0, g.dy) : 0;
    if (g.axis === 'y') lb.style.setProperty('--lb-dim', String(Math.max(0.35, 1 - y / 500)));
    paint();
  }, { passive: false });
  const end = e => {
    if (!g) return;
    if (e.touches.length) { // 두 손가락 중 하나만 뗌: 남은 손가락으로 이어서 옮기기
      const t = e.touches[0];
      g = k > 1 ? { type: 'pan', sx: t.clientX, sy: t.clientY, x, y, dx: 0, dy: 0 } : null;
      if (!g) reset(true);
      return;
    }
    const was = g;
    g = null;
    if (was.type === 'pinch') { if (k < 1.05) reset(true); return; }
    const moved = Math.hypot(was.dx, was.dy) > 10;
    if (was.type === 'swipe' && moved) {
      if (was.axis === 'y' && was.dy > 90) { on.close(); return; }
      reset(true);
      if (was.axis === 'x' && Math.abs(was.dx) > 50) on.step(was.dx < 0 ? 1 : -1);
      return;
    }
    if (moved || e.target !== img) { lastTap = 0; return; }
    if (Date.now() - lastTap < 320) {
      lastTap = 0;
      if (k > 1) reset(true); else { zoomAt(2.5, was.sx, was.sy); clamp(); paint(true); }
    } else lastTap = Date.now();
  };
  lb.addEventListener('touchend', end);
  lb.addEventListener('touchcancel', () => { g = null; if (k <= 1) reset(true); });
  return { reset };
}
/** 크게 보던 이미지를 이 기기에 저장 */
async function saveLbImage(btn, item, i) {
  btn.disabled = true;
  try {
    if (!btn.blob || btn.blobSrc !== item.src) {
      btn.textContent = '받는 중…';
      const r = await imageFile(item.src);
      btn.blob = new Blob([r.data], { type: 'image/' + (r.ext === 'jpg' ? 'jpeg' : r.ext) });
      btn.blobName = `${safeName(siteTitle())} ${fileStamp()}-${i + 1}.${r.ext}`;
      btn.blobSrc = item.src;
    }
    await giveFiles([new File([btn.blob], btn.blobName, { type: btn.blob.type })], !platform().ios);
  } catch (e) {
    // 다른 곳에 있는 프로필 이미지처럼 직접 받을 수 없으면 새 창으로 열어 브라우저에서 저장하게
    window.open(item.src, '_blank', 'noopener');
  } finally {
    btn.disabled = false;
    btn.textContent = '저장';
  }
}
/** 화면에 보이는 이미지 주소의 파일. 이 사이트 서버의 것은 바로, 드라이브는 서버가 대신(CF판) */
async function imageFile(src) {
  let r2 = '';
  try { const u = new URL(src, location.href); if (CF && u.origin === new URL(API_BASE).origin && u.pathname.indexOf('/media/') === 0) r2 = 'r2:' + u.pathname.slice(7); } catch (e) { /* 아래에서 처리 */ }
  if (CF && (r2 || /^https:\/\/lh3\.googleusercontent\.com\//.test(src))) return fetchMediaBytes({ u: r2 || src });
  const r = await fetch(src, { credentials: 'omit' });
  const type = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok || !/^image\//.test(type)) throw new Error('HTTP ' + r.status);
  return { data: new Uint8Array(await r.arrayBuffer()), ext: /png/.test(type) ? 'png' : /gif/.test(type) ? 'gif' : /webp/.test(type) ? 'webp' : 'jpg' };
}
/** 파일을 기기의 공유 창으로(아이폰은 여기의 [이미지 저장]이 사진 앱으로 감). 공유할 수 없거나 save면 내려받기 */
export async function giveFiles(files, save) {
  if (!save && navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); return; } catch (e) {
      if (e && e.name === 'AbortError') return; // 공유 창을 닫음
      if (e && e.name === 'NotAllowedError') { toast('준비되었습니다. 한 번 더 눌러 주세요.'); return; } // 받는 사이 누른 효력이 끝남
    }
  }
  for (const f of files) { downloadBlob(f.name, f); if (files.length > 1) await new Promise(r => setTimeout(r, 400)); }
}
