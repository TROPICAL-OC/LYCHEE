// 사이트 꾸미기와 내 꾸미기
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { clone, esc } from '../core/text.js';
import { toast } from '../core/ui.js';
import { applyTheme } from './apply.js';
import { renderThemeForm, syncPalTab } from './editor.js';
import { fallbackFor, findFont, fontFaceCss, fontStack } from './fonts.js';
import { themeMode, themePalettes } from './palette.js';
import { BUILTIN_FONTS, PRESETS, SAFE_LINK, SANS_FALLBACK, THEME_DEFAULT } from './presets.js';

// S.theme: 사이트 꾸미기(사이트 이름·로고·추가한 글꼴 + 기본 꾸미기, 두 사람 공용). 로그인 화면도 이것으로 그립니다.
// S.mine: 내 꾸미기(색·배경·글꼴 고르기·글자 크기와 간격). 없으면(null) 사이트 기본 꾸미기를 씁니다.
const LOOK_KEYS = ['preset', 'colors', 'colors2', 'scheme', 'bg', 'type', 'shape'];
// 예전에 저장한 내 꾸미기에는 colors2·scheme이 없음 → null(정하지 않음: 명도 반전, 색의 밝기 그대로). 사이트 꾸미기 값이 섞여 들지 않게
export function lookOf(t) { const o = {}; LOOK_KEYS.forEach(k => { o[k] = t[k] === undefined ? null : clone(t[k]); }); return o; }
/** 지금 화면에 입힐 꾸미기: 사이트 꾸미기 위에 내 꾸미기. 모서리를 정하기 전의 내 꾸미기(shape 없음)는 사이트 것을 따름 */
export function shownTheme() {
  if (!(S.token && S.mine)) return S.theme;
  const look = lookOf(S.mine);
  if (!look.shape) delete look.shape;
  return Object.assign(clone(S.theme), look);
}
export function setMine(m) {
  S.mine = m || null;
  if (S.mine) store.set(K.mine, JSON.stringify(S.mine)); else store.del(K.mine);
}
export function storedMine() {
  try { const m = JSON.parse(store.get(K.mine) || 'null'); return m && typeof m === 'object' && m.type ? m : null; } catch (e) { return null; }
}
export const isThemeEditor = name => name === 'theme' || name === 'siteadmin';
/** 편집을 시작할 값: 사이트 관리는 사이트 꾸미기, 꾸미기는 지금 보이는 내 꾸미기 */
export function editorBase() { return clone(S.themeMode === 'site' ? S.theme : shownTheme()); }
const SITE_KEYS = ['siteTitle', 'showTitle', 'logoUrl', 'fonts'];
export function siteIdentity(t) { const o = {}; SITE_KEYS.forEach(k => { o[k] = clone(t[k]); }); return o; }

/** 꾸미기가 바뀌었을 때(상대가 사이트 관리를 저장, 내 다른 기기에서 내 꾸미기를 저장). mine이 undefined면 내 꾸미기는 그대로 */
export function receiveTheme(theme, v, mine) {
  const vChanged = v != null && Number(v) !== S.themeV;
  if (vChanged) S.themeV = Number(v);
  const before = JSON.stringify([S.theme, S.mine]);
  const beforeMine = JSON.stringify(S.mine);
  if (vChanged && theme) S.theme = theme;
  if (mine !== undefined && S.token) setMine(mine); // 처음 열 때(서버 답)는 번호가 같아도 내 꾸미기를 맞춥니다
  if (JSON.stringify([S.theme, S.mine]) === before) return; // 상대가 자기 꾸미기만 바꿈
  const editing = S.view && isThemeEditor(S.view.name) && S.themeDraft;
  if (editing && S.themeDirty) {
    if (S.themeMode === 'site') {
      if (!S.themeFonts && JSON.stringify(S.themeDraft.fonts) !== JSON.stringify(theme.fonts)) { // 추가·제거한 글꼴은 이미 저장된 것이라 목록만 맞춤
        S.themeDraft.fonts = clone(theme.fonts);
        renderThemeForm();
      }
      toast('사이트 관리가 다른 곳에서 변경되었습니다. 지금 저장하면 내 변경 사항으로 덮어씁니다.');
      return;
    }
    // 내 꾸미기를 고치는 중: 사이트 이름·로고·글꼴은 새 값으로, 고치던 색·글자는 그대로
    Object.assign(S.themeDraft, siteIdentity(theme));
    applyTheme(S.themeDraft);
    renderThemeForm();
    if (JSON.stringify(S.mine) !== beforeMine) toast('다른 기기에서 내 꾸미기가 변경되었습니다. 지금 저장하면 내 변경 사항으로 덮어씁니다.');
    return;
  }
  if (editing) { S.themeDraft = editorBase(); syncPalTab(S.themeDraft); applyTheme(S.themeDraft); renderThemeForm(); return; }
  applyTheme(shownTheme());
}

/** 내보내기(웹 페이지 로그)에 지금 꾸미기를 입힙니다 */
export function exportLook() {
  const t = S.themeShown || THEME_DEFAULT;
  const c = t.preset !== 'auto' && t.colors ? themePalettes(t)[themeMode(t)] : PRESETS.lilac.colors;
  const ty = t.type || THEME_DEFAULT.type;
  const links = [];
  const faces = [];
  [ty.body.font, ty.display.font, ty.ui.font].forEach(k => {
    if (String(k).indexOf('u:') === 0) {
      const f = findFont(t, k);
      if (f && f.kind === 'css' && SAFE_LINK.test(f.url)) links.push(`<link rel="stylesheet" href="${esc(f.url)}">`);
      else if (f) faces.push(fontFaceCss(f));
    } else if (BUILTIN_FONTS[k] && BUILTIN_FONTS[k].gf) {
      links.push(`<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${BUILTIN_FONTS[k].gf}&amp;display=swap">`);
    }
  });
  const vars = [
    `--bg:${c.bg}`, `--surface:${c.surface}`, `--ink:${c.ink}`, `--muted:${c.muted}`, `--rule:${c.rule}`,
    `--body:${fontStack(ty.body.font, t, fallbackFor(ty.body.font, t, SANS_FALLBACK))}`,
    `--display:${fontStack(ty.display.font, t, fallbackFor(ty.display.font, t, SANS_FALLBACK))}`,
    `--ui:${fontStack(ty.ui.font, t, fallbackFor(ty.ui.font, t, SANS_FALLBACK))}`,
    `--size:${ty.body.size}px`, `--line:${ty.body.line}`, `--track:${ty.body.track}em`,
  ].join(';');
  return { vars, links: Array.from(new Set(links)).join(''), fontCss: faces.join('\n') };
}
