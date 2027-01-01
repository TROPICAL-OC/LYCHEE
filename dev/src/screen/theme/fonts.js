// 글꼴 불러오기
import { API_BASE, CF } from '../core/config.js';
import { BUILTIN_FONTS, SAFE_FAMILY, SAFE_LINK, SAFE_URL, SANS_FALLBACK, SERIF_FALLBACK } from './presets.js';

export function findFont(t, key) { return (t.fonts || []).find(f => 'u:' + f.id === key) || null; }
export function fontStack(key, t, fallback) {
  if (String(key).indexOf('u:') === 0) {
    const f = findFont(t, key);
    return f && SAFE_FAMILY.test(f.family) ? `'${f.family}', ${fallback}` : fallback;
  }
  const b = BUILTIN_FONTS[key];
  return b ? `${b.stack}, ${fallback}` : fallback;
}
export function fallbackFor(key, t, prefer) {
  const b = BUILTIN_FONTS[key];
  if (b) return b.serif ? SERIF_FALLBACK : SANS_FALLBACK;
  return prefer;
}
/** 업로드한 글꼴 파일은 'font:<이름>'으로 적혀 있음 → 받을 주소. 쓸 수 없는 주소면 빈 글자 */
export const FONT_REF_RE = /^font:([0-9a-f]{24})$/;
export function fontFileUrl(u) {
  const m = CF && String(u).match(FONT_REF_RE);
  return m ? `${API_BASE}/font/${m[1]}?v=${m[1]}` : SAFE_URL.test(u) ? u : '';
}
function fontFormat(u) {
  const m = String(u).toLowerCase().match(/\.(woff2|woff|ttf|otf)(?:[?#]|$)/);
  return m ? { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' }[m[1]] : '';
}
function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
export function fontFaceCss(f) {
  return (f.files || []).filter(x => fontFileUrl(x.url)).map(x => {
    const fmt = fontFormat(x.url);
    return `@font-face{font-family:'${f.family}';src:url('${fontFileUrl(x.url)}')${fmt ? ` format('${fmt}')` : ''};` +
      `font-weight:${Number(x.weight) || 400};font-style:${x.style === 'italic' ? 'italic' : 'normal'};font-display:swap}`;
  }).join('\n');
}
/** 고른 글꼴만 불러옵니다 */
/** 기본 글꼴(고운바탕·본고딕): 화면을 먼저 그리고 받습니다(글꼴 서버가 느려도 화면이 막히지 않게) */
export function loadBaseFonts() {
  const el = document.createElement('link');
  el.rel = 'stylesheet';
  el.href = 'https://fonts.googleapis.com/css2?' + Object.values(BUILTIN_FONTS).filter(f => f.loaded).map(f => 'family=' + f.gf).join('&') + '&display=swap';
  document.head.appendChild(el);
}
/** 글꼴 하나를 불러옵니다. 이번에 새로 붙인 것이면 그 요소를 돌려줌 */
export function loadFont(key, t) {
  let el;
  let id;
  if (String(key).indexOf('u:') === 0) {
    const f = findFont(t, key);
    if (!f || !SAFE_FAMILY.test(f.family)) return;
    id = 'font-u-' + hashStr(JSON.stringify(f));
    if (document.getElementById(id)) return;
    if (f.kind === 'css') {
      if (!SAFE_LINK.test(f.url)) return;
      el = document.createElement('link');
      el.rel = 'stylesheet';
      el.href = f.url;
    } else {
      el = document.createElement('style');
      el.textContent = fontFaceCss(f);
    }
  } else {
    const b = BUILTIN_FONTS[key];
    if (!b || !b.gf || b.loaded) return;
    id = 'font-' + key;
    if (document.getElementById(id)) return;
    el = document.createElement('link');
    el.rel = 'stylesheet';
    el.href = 'https://fonts.googleapis.com/css2?family=' + b.gf + '&display=swap';
  }
  el.id = id;
  document.head.appendChild(el);
  return el;
}
