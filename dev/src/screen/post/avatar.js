// 프로필 이미지: 주소, 작게 보이는 이미지를 선명하게 그리기
import { scaleDown } from '../compose/image-upload.js';
import { esc } from '../core/text.js';

/** 드라이브 사진(lh3)은 너비를 정해 작은 것으로 받을 수 있습니다. 다른 주소는 그대로 */
export const DRIVE_IMG_RE = /^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]{2,200}$/;
// 프로필 이미지·헤더는 올릴 때의 최대 크기(480px, 1600px)로, WEBP(-rw)로 받습니다.
// 구글이 저장된 크기보다 작게 줄이면 투명한 PNG가 검은 배경의 JPEG가 되는 파일이 있습니다(-rw·-rp를 붙여도 검은색).
// 올린 크기 이상을 요청하면 줄이지 않아 투명이 유지됩니다. 이보다 작은 값으로 바꾸지 마세요
const AV_OPT = 's480-rw';
export const HEADER_OPT = 's1600-rw';
export function smallImg(url, opt) { return DRIVE_IMG_RE.test(url) ? url + '=' + opt : url; }
/** 작은 이미지의 src와 원본(data-full: 크게 보기, 작은 이미지를 받지 못했을 때) 속성 */
export function smallImgAttrs(url, opt) {
  const src = smallImg(url, opt);
  return `src="${esc(src)}"${src !== url ? ` data-full="${esc(url)}"` : ''}`;
}
export function avatar(u, size) {
  const name = u.displayName || u.handle || '?';
  const initial = esc(Array.from(name)[0] || '?');
  // 사람 수만큼만 받는 작은 이미지라 미루지 않고(lazy 없이) 바로 받습니다
  const img = u.avatarUrl ? `<img ${size === 'lg' ? `src="${esc(u.avatarUrl)}"` : smallImgAttrs(u.avatarUrl, AV_OPT)} alt="" referrerpolicy="no-referrer">` : '';
  return `<span class="av${size ? ' av-' + size : ''}" style="--c:${esc(u.color)}" aria-hidden="true">${initial}${img}</span>`;
}
// ───── 작게 보이는 아바타를 곱게 ─────
// 프로필 이미지(480px)를 32~44px로 한 번에 줄이면 브라우저가 픽셀을 건너뛰어 가는 선이 끊겨 보입니다.
// 이미지를 다 받은 뒤 화면 크기(기기 픽셀)에 맞춰 반씩 줄인 그림을 캔버스로 덮습니다(<img>는 숨겨 둠: 크게 보기·오류 처리용)
const AV_THUMB = new Map(); // '주소|크기' → 줄여 둔 캔버스(같은 사람의 아바타는 한 번만 줄임)
let avObs = null;
function thumbAvatar(img) {
  const av = img.parentElement;
  if (!av || !av.classList.contains('av') || !img.isConnected || av.querySelector(':scope > canvas')) return;
  const nw = img.naturalWidth, nh = img.naturalHeight, css = av.getBoundingClientRect().width;
  if (!nw || !nh || !css) return;
  const px = Math.round(css * (window.devicePixelRatio || 1));
  const side = Math.min(nw, nh);
  if (side < px * 1.15) return; // 거의 그대로 크기면 브라우저에 맡김
  const key = (img.currentSrc || img.src) + '|' + px;
  let t = AV_THUMB.get(key);
  if (!t) {
    // object-fit: cover와 같게 가운데를 정사각형으로
    t = scaleDown(img, px, px, [(nw - side) / 2, (nh - side) / 2, side, side]);
    if (AV_THUMB.size > 300) AV_THUMB.clear();
    AV_THUMB.set(key, t);
  }
  const c = document.createElement('canvas');
  c.width = c.height = px;
  c.getContext('2d').drawImage(t, 0, 0);
  av.appendChild(c);
  av.classList.add('is-thumb');
}
/** 이미지를 받았을 때: 보이는(또는 곧 보일) 것부터. 접힌 글·숨은 화면은 보이게 될 때 */
export function watchAvatar(img) {
  if (!window.IntersectionObserver) return thumbAvatar(img);
  if (!avObs) avObs = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    avObs.unobserve(e.target);
    thumbAvatar(e.target);
  }), { rootMargin: '300px 0px' });
  avObs.observe(img);
}
/** 이미지가 있으면 눌러서 크게 볼 수 있는 아바타(프로필 화면·NPC 정보) */
export function avatarView(u, size) {
  if (!u.avatarUrl) return avatar(u, size);
  const name = u.displayName || u.handle || '';
  return `<button type="button" class="av-view" data-act="img-view" data-kind="av" data-alt="${esc(name + ' 프로필 이미지')}" aria-label="${esc(name + ' 프로필 이미지 크게 보기')}">${avatar(u, size)}</button>`;
}
