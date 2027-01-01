// 로고로 만든 아이콘: 브라우저 탭·홈 화면(설치한 앱)·앱 알림
import { hasAlpha, loadImageEl } from '../compose/image-upload.js';
import { API_BASE, CF, STATIC } from '../core/config.js';
import { call } from '../core/rpc.js';
import { ADM, S } from '../core/state.js';
import { clone } from '../core/text.js';
import { applyTheme } from './apply.js';
import { normHex } from './color.js';
import { isThemeEditor, shownTheme } from './mine.js';
import { SAFE_URL } from './presets.js';

// 로고를 정사각형에 맞춰 그려 서버에 맡깁니다(로고를 올려 저장할 때, 아직 없으면 접속할 때 한 번).
// 탭·알림·컴퓨터에 설치한 앱 아이콘은 투명한 그대로 둡니다.
// 홈 화면 아이콘은 투명하게 둘 수 없어(아이폰은 검게 칠함) 사이트 배경색을 깔고, 안드로이드 둥근 틀에 잘리지 않게 가운데에 작게 넣습니다.
// 배경이 있는 정사각형 로고는 홈 화면 아이콘도 꽉 채웁니다. lite는 앱 정보 파일을 바꿀 수 없어 탭·알림·아이폰용 두 장만 만듭니다.
const ICON_SET = CF ? { 'any-192': 192, 'any-512': 512, 'maskable-512': 512, 'apple-180': 180 } : { 'any-192': 192, 'apple-180': 180 };
/** 지금 로고로 만든 아이콘 정보. 로고가 바뀌었으면(저장 전 미리 보기 포함) null */
export function themeIcons(t) { return t && t.icons && t.logoUrl && t.icons.for === t.logoUrl ? t.icons : null; }
export function iconUrl(ic, kind) {
  if (kind === BADGE) {
    if (CF) return ic.badge === true && ic.v ? API_BASE + '/brand-icon/' + BADGE + '.png?v=' + encodeURIComponent(ic.v) : '';
    return typeof ic.badge === 'string' && SAFE_URL.test(ic.badge) ? ic.badge : '';
  }
  if (CF) return ic.v ? API_BASE + '/brand-icon/' + kind + '.png?v=' + encodeURIComponent(ic.v) : '';
  const u = kind === 'apple-180' ? ic.apple : ic.fav;
  return u && SAFE_URL.test(u) ? u : '';
}
// 알림 배지(안드로이드 상태 표시줄·알림 머리의 작은 단색 아이콘): 로고의 윤곽만 흰색으로. 윤곽을 뽑지 못하면 기본 배지
export const BADGE = 'badge-96';
/** 로고 그림 → 배지 PNG(data URL). 투명한 로고는 투명도 그대로, 배경이 있는 로고는 모서리 색과 다른 곳만. 알아보기 어려우면 null */
function drawBadge(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  if (!W || !H) return null;
  const n = 96, c = document.createElement('canvas');
  c.width = c.height = n;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = 'high';
  const k = Math.min(n * 0.9 / W, n * 0.9 / H);
  x.drawImage(img, (n - W * k) / 2, (n - H * k) / 2, W * k, H * k);
  const d = x.getImageData(0, 0, n, n), px = d.data;
  // 그림 안의 투명한 곳(모서리 쪽)이 있으면 투명도로, 아니면 바탕색(네 모서리)과의 차이로 윤곽을 잡음
  const m = Math.round(n * 0.05) + 1, a0 = (W * k < n - 2 * m && H * k < n - 2 * m) ? null : 1;
  let transparent = 0, total = 0;
  for (let i = 3; i < px.length; i += 4) { if (px[i] > 0) { total++; if (px[i] < 250) transparent++; } }
  const useAlpha = transparent > total * 0.02 || a0 === null;
  let bg = null;
  if (!useAlpha) {
    const at = (cx, cy) => { const i = (cy * n + cx) * 4; return [px[i], px[i + 1], px[i + 2]]; };
    const cs = [at(m, m), at(n - 1 - m, m), at(m, n - 1 - m), at(n - 1 - m, n - 1 - m)];
    bg = [0, 1, 2].map(j => cs.reduce((s2, q) => s2 + q[j], 0) / 4);
    if (cs.some(q => Math.hypot(q[0] - bg[0], q[1] - bg[1], q[2] - bg[2]) > 40)) return null; // 모서리 색이 제각각이면(사진 등) 윤곽을 알 수 없음
  }
  let on = 0;
  for (let i = 0; i < px.length; i += 4) {
    let a = px[i + 3];
    if (bg) { const dist = Math.hypot(px[i] - bg[0], px[i + 1] - bg[1], px[i + 2] - bg[2]); a = Math.round(Math.max(0, Math.min(1, (dist - 36) / 54)) * 255); }
    px[i] = px[i + 1] = px[i + 2] = 255;
    px[i + 3] = a;
    if (a > 127) on++;
  }
  const r = on / (n * n);
  if (r < 0.04 || r > 0.78) return null; // 거의 비었거나 거의 꽉 차면(네모로만 보임) 기본 배지
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}
export function absUrl(u) { try { return u ? new URL(u, location.href).href : ''; } catch (e) { return ''; } }
/** 홈 화면 아이콘 배경: 사이트 기본 꾸미기의 배경색(자동이면 밝은 바탕) */
function iconBg(t) {
  const c = t && t.preset !== 'auto' && t.colors ? normHex(t.colors.bg) : '';
  return /^#[0-9a-f]{6}$/.test(c) ? c : '#f7f1f0'; // 기준 색의 바탕(어두운 색으로 꾸몄으면 아이콘도 어둡게)
}
function loadImageSrc(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    img.src = src;
  });
}
/** 로고 그림 → 종류별 정사각형 PNG(data URL) */
function drawIcons(img, bg, kinds) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  if (!W || !H) throw new Error('로고 크기를 읽지 못했습니다.');
  const probe = document.createElement('canvas');
  probe.width = Math.min(W, 256);
  probe.height = Math.min(H, 256);
  probe.getContext('2d').drawImage(img, 0, 0, probe.width, probe.height);
  const full = !hasAlpha(probe) && Math.abs(W - H) <= Math.max(W, H) * 0.02; // 배경이 있는 정사각형 로고
  const out = {};
  Object.keys(kinds).forEach(kind => {
    const n = kinds[kind];
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = true;
    x.imageSmoothingQuality = 'high';
    let box = 1;
    if (kind === 'apple-180' || kind === 'maskable-512') {
      x.fillStyle = bg;
      x.fillRect(0, 0, n, n);
      if (!full) box = kind === 'apple-180' ? 0.8 : 0.62;
    }
    const k = Math.min(n * box / W, n * box / H);
    const w = W * k, h = H * k;
    x.drawImage(img, (n - w) / 2, (n - h) / 2, w, h);
    out[kind] = c.toDataURL('image/png');
  });
  return out;
}
/** 지금 로고로 만든 아이콘이 없으면(또는 알림 배지를 아직 만들어 보지 않았으면) 만들어 서버에 맡깁니다. force: 사이트 관리를 저장한 직후(실패했던 것도 다시) */
export async function ensureBrandIcons(force) {
  const t = S.theme;
  const have = themeIcons(t);
  if (!STATIC || !(S.token || ADM.on) || !t || !t.logoUrl || !SAFE_URL.test(t.logoUrl) || (have && have.badge !== undefined)) return;
  if (!force && S.iconTry === t.logoUrl) return; // 접속마다 한 번만 시도
  S.iconTry = t.logoUrl;
  try {
    const f = S.logoFile && S.logoFile.url === t.logoUrl ? S.logoFile.file : null;
    const img = f ? await loadImageEl(f) : await loadImageSrc(await call('apiLogoImage', S.token));
    if (S.theme.logoUrl !== t.logoUrl) return;
    const bg = iconBg(S.theme);
    let badge = null;
    try { badge = drawBadge(img); } catch (e) { badge = null; }
    gotBrandIcons(await call('apiSetBrandIcons', S.token, { logo: t.logoUrl, bg, icons: drawIcons(img, bg, ICON_SET), badge }));
  } catch (e) {
    console.warn('로고로 아이콘을 만들지 못했습니다(로고를 그대로 씁니다).', e);
  }
}
function gotBrandIcons(r) {
  if (!r || !r.theme) return;
  S.theme = r.theme;
  if (r.themeV != null) S.themeV = Number(r.themeV);
  if (S.themeDraft) S.themeDraft.icons = clone(r.theme.icons || null);
  applyTheme(S.view && isThemeEditor(S.view.name) && S.themeDraft ? S.themeDraft : shownTheme());
}
/** 앱 알림 아이콘·배지에 쓰도록 서비스 워커 저장소에 로고로 만든 아이콘 주소를 적어 둡니다(바뀌었을 때만) */
export function rememberBrand(logo, title, badge) {
  if (!STATIC || !('caches' in window)) return;
  const key = logo + '\n' + title + '\n' + badge;
  if (S.brandSaved === key) return;
  S.brandSaved = key;
  caches.open('lychee-meta').then(c => c.put('brand', new Response(JSON.stringify({ logo, title, badge })))).catch(() => {});
}
