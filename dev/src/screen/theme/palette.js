// 꾸미기에서 쓸 색 조합 고르기(밝은 화면·어두운 화면)
import { S } from '../core/state.js';
import { invertPalette, luminance, normHex } from './color.js';

export const MQ_DARK = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
export const deviceDark = () => !!(MQ_DARK && MQ_DARK.matches);
/** 리치 기본 색(Stylesheet의 :root와 같은 값). ‘늘 밝게·늘 어둡게’에서 기기 설정과 다르게 보일 때 씁니다 */
export const BUILTIN_LOOK = {
  light: { bg: '#f7f1f0', surface: '#ffffff', ink: '#2a1f21', muted: '#7b6a6d', accent: '#b93f47', rule: '#ece2e1', sunk: '#faf6f5', faint: '#7b6a6d', 'accent-ink': '#ffffff', danger: '#a3122a' },
  dark: { bg: '#1b1516', surface: '#241c1e', ink: '#f2e9e9', muted: '#b9a8aa', accent: '#f2998a', rule: '#3a2f31', sunk: '#2b2325', faint: '#9b8c8e', 'accent-ink': '#1b1516', danger: '#ff7d93' },
};
export const SCHEMES = ['system', 'light', 'dark'];
export function paletteDark(c) { return luminance(normHex(c.bg)) < 0.2; }
/** 화면 밝기: 'system'(기기 설정 따라가기)·'light'·'dark'. 예전 꾸미기(값 없음)는 리치 기본이면 기기 설정, 고른 색이면 그 색의 밝기 그대로 */
export function themeScheme(t) {
  if (t && SCHEMES.indexOf(t.scheme) >= 0) return t.scheme;
  return !t || t.preset === 'auto' || !t.colors ? 'system' : paletteDark(t.colors) ? 'dark' : 'light';
}
/** 밝은 화면·어두운 화면 색. set은 직접(또는 고른 조합으로) 정한 쪽, 아니면 명도 반전 */
export function themePalettes(t) {
  if (!t || t.preset === 'auto' || !t.colors) return { light: BUILTIN_LOOK.light, dark: BUILTIN_LOOK.dark, builtin: true, base: '', set: { light: true, dark: true } };
  const base = paletteDark(t.colors) ? 'dark' : 'light';
  const other = base === 'dark' ? 'light' : 'dark';
  const o = { builtin: false, base, set: {} };
  o[base] = t.colors;
  o[other] = t.colors2 || invertPalette(t.colors, other);
  o.set[base] = true;
  o.set[other] = !!t.colors2;
  return o;
}
/** 지금 쓸 밝기(꾸미기 화면에서는 고르고 있는 쪽을 미리 보기) */
export function themeMode(t) {
  if (S.themeForce) return S.themeForce;
  const sc = themeScheme(t);
  return sc === 'system' ? (deviceDark() ? 'dark' : 'light') : sc;
}
