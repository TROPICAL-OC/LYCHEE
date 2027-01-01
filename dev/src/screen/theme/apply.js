// 꾸미기를 화면에 적용
import { CFG, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { faintHex, inkOn, mixHex, normHex } from './color.js';
import { fallbackFor, fontStack, loadFont } from './fonts.js';
import { absUrl, BADGE, iconUrl, rememberBrand, themeIcons } from './icons.js';
import { logoInner } from './logo.js';
import { BUILTIN_LOOK, deviceDark, themeMode, themePalettes } from './palette.js';
import { COLOR_FIELDS, SAFE_URL, SANS_FALLBACK, THEME_DEFAULT, themeRound } from './presets.js';

/** 로그인 화면 제목: 기본 이름(리치)일 때만 영문 이름을 붙여요. 사이트 이름을 바꾸면 그 이름이 그대로 나와요 */
function authTitle(t) { return t === '리치' ? '리치-LYCHEE' : t; }
export function siteTitle() { return (S.themeShown && S.themeShown.siteTitle) || CFG.title; }

const COLOR_VARS = ['--bg', '--surface', '--sunk', '--ink', '--muted', '--faint', '--rule', '--accent', '--accent-ink', '--danger', 'color-scheme'];
export function applyTheme(t) {
  t = t || THEME_DEFAULT;
  S.themeShown = t;
  const st = document.documentElement.style;
  const mode = themeMode(t);
  const pals = themePalettes(t);
  document.documentElement.dataset.scheme = mode;
  if (pals.builtin && mode === (deviceDark() ? 'dark' : 'light')) {
    COLOR_VARS.forEach(v => st.removeProperty(v)); // 리치 기본을 기기와 같은 밝기로: Stylesheet가 알아서
  } else if (pals.builtin) {
    const b = BUILTIN_LOOK[mode];
    Object.keys(b).forEach(k => st.setProperty('--' + k, b[k]));
    st.setProperty('color-scheme', mode);
  } else {
    const c = pals[mode];
    const dark = mode === 'dark';
    COLOR_FIELDS.forEach(([k]) => st.setProperty('--' + k, normHex(c[k])));
    st.setProperty('--sunk', mixHex(c.surface, c.ink, 0.045));
    st.setProperty('--faint', faintHex(c));
    st.setProperty('--accent-ink', inkOn(c.accent));
    st.setProperty('--danger', dark ? '#ff7d93' : '#b4233c');
    st.setProperty('color-scheme', dark ? 'dark' : 'light');
  }
  const ty = t.type || THEME_DEFAULT.type;
  [ty.body.font, ty.ui.font, ty.display.font].forEach(k => loadFont(k, t));
  st.setProperty('--font-body', fontStack(ty.body.font, t, fallbackFor(ty.body.font, t, SANS_FALLBACK)));
  st.setProperty('--font-ui', fontStack(ty.ui.font, t, fallbackFor(ty.ui.font, t, SANS_FALLBACK)));
  st.setProperty('--font-display', fontStack(ty.display.font, t, fallbackFor(ty.display.font, t, SANS_FALLBACK)));
  st.setProperty('--body-size', ty.body.size + 'px');
  st.setProperty('--body-line', String(ty.body.line));
  st.setProperty('--body-track', ty.body.track + 'em');
  st.setProperty('--ui-size', ty.ui.size + 'px');
  st.setProperty('--ui-track', ty.ui.track + 'em');
  // 모서리: 원래 값 × --round. 알약 모양(태그·칩)은 100% 이상이면 그대로 둥글고, 그보다 작으면 모서리만 둥글게
  const round = themeRound(t);
  st.setProperty('--round', String(round));
  st.setProperty('--pill', round >= 1 ? '999px' : Math.round(round * 160) / 10 + 'px');

  const bg = t.bg || THEME_DEFAULT.bg;
  const bs = document.body.style;
  const bgImg = mode === 'dark' && bg.urlDark ? bg.urlDark : bg.url; // 어두운 화면 이미지를 따로 정했으면 그것
  if (bgImg && SAFE_URL.test(bgImg)) {
    const dim = `color-mix(in srgb, var(--bg) ${Number(bg.dim) || 0}%, transparent)`;
    bs.backgroundImage = `linear-gradient(${dim}, ${dim}), url("${bgImg}")`;
    bs.backgroundSize = bg.fit === 'repeat' ? 'auto' : bg.fit;
    bs.backgroundRepeat = bg.fit === 'repeat' ? 'repeat' : 'no-repeat';
    bs.backgroundPosition = 'center';
    bs.backgroundAttachment = bg.fixed ? 'fixed' : 'scroll';
    st.setProperty('--panel', (Number(bg.panel) || 100) + '%');
  } else {
    ['backgroundImage', 'backgroundSize', 'backgroundRepeat', 'backgroundPosition', 'backgroundAttachment'].forEach(k => { bs[k] = ''; });
    st.setProperty('--panel', '100%');
  }

  const title = t.siteTitle || CFG.title;
  if (STATIC) {
    document.title = title;
    // 로고로 만든 아이콘이 있으면 그것(정사각형, 홈 화면용은 배경색을 깔아 둠), 아직 없으면 로고 그대로
    const icon = t.logoUrl && SAFE_URL.test(t.logoUrl) ? t.logoUrl : '';
    const ic = themeIcons(t);
    $$('link[data-default-href]').forEach(l => {
      const kind = l.rel === 'apple-touch-icon' ? 'apple-180' : 'any-192';
      l.href = (ic && iconUrl(ic, kind)) || icon || l.dataset.defaultHref;
    });
  }
  $$('.brand-title').forEach(e => { e.textContent = title; });
  const at = $('.auth-title');
  if (at) at.textContent = authTitle(title);
  const brand = $('.brand');
  if (brand) brand.classList.toggle('no-title', t.showTitle === false && !!t.logoUrl);
  const logo = t.logoUrl && SAFE_URL.test(t.logoUrl) ? t.logoUrl : '';
  S.brand = { logo, title };
  $$('.logo-slot').forEach(slot => {
    const want = logo ? 'img:' + logo : 'mark';
    if (slot.dataset.cur === want) return;
    slot.dataset.cur = want;
    slot.innerHTML = logoInner(slot.dataset.logo, logo, title);
  });
  // 알림 아이콘에는 저장된 사이트 로고만(사이트 관리에서 고치는 중인 미리 보기는 빼고)
  if (S.theme) {
    const ic = themeIcons(S.theme);
    const saved = S.theme.logoUrl && SAFE_URL.test(S.theme.logoUrl) ? S.theme.logoUrl : '';
    rememberBrand((ic && absUrl(iconUrl(ic, 'any-192'))) || saved, S.theme.siteTitle || CFG.title, (ic && absUrl(iconUrl(ic, BADGE))) || '');
  }
}
