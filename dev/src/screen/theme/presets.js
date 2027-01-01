// 꾸미기의 기본값: 내장 글꼴, 색 조합, 허용하는 주소 모양
import { S } from '../core/state.js';

// 사이트 전체에 하나. 서버가 값을 검사해 저장하고, 여기서는 CSS 변수로만 적용합니다.
export const BUILTIN_FONTS = {
  'gowun-batang': { name: '고운바탕', stack: "'Gowun Batang'", gf: 'Gowun+Batang:wght@400;700', loaded: true, serif: true },
  'gowun-dodum': { name: '고운돋움', stack: "'Gowun Dodum'", gf: 'Gowun+Dodum' },
  'nanum-myeongjo': { name: '나눔명조', stack: "'Nanum Myeongjo'", gf: 'Nanum+Myeongjo:wght@400;700;800', serif: true },
  'nanum-gothic': { name: '나눔고딕', stack: "'Nanum Gothic'", gf: 'Nanum+Gothic:wght@400;700;800' },
  'noto-serif': { name: '본명조 (Noto Serif KR)', stack: "'Noto Serif KR'", gf: 'Noto+Serif+KR:wght@400;600;700', serif: true },
  'noto-sans': { name: '본고딕 (Noto Sans KR)', stack: "'Noto Sans KR'", gf: 'Noto+Sans+KR:wght@400;500;700', loaded: true },
  'hahmlet': { name: '함렛', stack: "'Hahmlet'", gf: 'Hahmlet:wght@400;600;700', serif: true },
  'ibm-plex': { name: 'IBM Plex Sans KR', stack: "'IBM Plex Sans KR'", gf: 'IBM+Plex+Sans+KR:wght@400;500;600' },
  'song-myung': { name: '송명', stack: "'Song Myung'", gf: 'Song+Myung', serif: true },
  'nanum-pen': { name: '나눔손글씨 펜', stack: "'Nanum Pen Script'", gf: 'Nanum+Pen+Script' },
  'system': { name: '기기 기본 글꼴', stack: 'system-ui, -apple-system' },
};
export const SERIF_FALLBACK = "'Nanum Myeongjo', 'AppleMyungjo', 'Noto Serif CJK KR', serif";
export const SANS_FALLBACK = "'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans CJK KR', sans-serif";
export const PRESETS = {
  lilac: { name: '라일락', colors: { bg: '#f3f2f7', surface: '#ffffff', ink: '#24213a', muted: '#6d6987', accent: '#4a3f9c', rule: '#e3e1ec' } },
  night: { name: '밤', colors: { bg: '#15141c', surface: '#1c1b26', ink: '#ebe9f3', muted: '#a7a3be', accent: '#aa9dff', rule: '#2e2c3c' } },
  parchment: { name: '양피지', colors: { bg: '#ebe2cf', surface: '#f8f2e5', ink: '#3a2e22', muted: '#7a6a58', accent: '#6b4a2b', rule: '#ddd0b6' } },
  forest: { name: '숲', colors: { bg: '#e6eee8', surface: '#f8fbf8', ink: '#1f2d25', muted: '#5d7064', accent: '#2f6b4f', rule: '#d1dfd5' } },
  deepsea: { name: '심해', colors: { bg: '#0e1924', surface: '#142230', ink: '#e3edf5', muted: '#8fa6b8', accent: '#5fb3d9', rule: '#233547' } },
  rose: { name: '장미', colors: { bg: '#f6ecef', surface: '#fffafb', ink: '#3a2430', muted: '#84616f', accent: '#a83a63', rule: '#ebd8df' } },
  ink: { name: '먹', colors: { bg: '#e9e9e9', surface: '#ffffff', ink: '#141414', muted: '#626262', accent: '#1f1f1f', rule: '#d9d9d9' } },
  dusk: { name: '황혼', colors: { bg: '#1c161f', surface: '#251d29', ink: '#f1e6ef', muted: '#b3a1b0', accent: '#e58fb4', rule: '#3a2e3d' } },
};
// 플러그인 테마: 'pl:<플러그인 id>:<테마 id>'. 고르면 색을 내 테마에 복사하므로 플러그인을 지워도 색은 그대로예요
export const PLUGIN_PRESET_RE = /^pl:[a-z0-9][a-z0-9-]{1,38}[a-z0-9]:[a-z0-9][a-z0-9-]{0,29}$/;
const HEX6 = /^#[0-9a-f]{6}$/i;
export function pluginPresets() {
  const out = [];
  (S.plugins || []).forEach(p => (p.themes || []).forEach(t => {
    if (t && t.colors && COLOR_FIELDS.every(([k]) => HEX6.test(String(t.colors[k] || '')))) {
      out.push({ key: 'pl:' + p.id + ':' + t.id, name: String(t.name || t.id), plugin: String(p.name || p.id), colors: t.colors });
    }
  }));
  return out.filter(t => PLUGIN_PRESET_RE.test(t.key));
}
export function presetColors(key) {
  if (PRESETS[key]) return PRESETS[key].colors;
  const t = pluginPresets().find(x => x.key === key);
  return t ? t.colors : null;
}
export const COLOR_FIELDS = [['bg', '배경'], ['surface', '글 영역'], ['ink', '글자'], ['muted', '흐린 글자'], ['accent', '강조(버튼·링크)'], ['rule', '구분선']];
export const THEME_DEFAULT = {
  v: 1, preset: 'auto', colors: null, colors2: null, scheme: '', siteTitle: '', showTitle: true, logoUrl: '', icons: null,
  bg: { url: '', urlDark: '', fit: 'cover', fixed: true, dim: 0, panel: 100 }, // urlDark: 어두운 화면 이미지(비우면 url을 같이 씀)
  fonts: [],
  type: { body: { font: 'gowun-batang', size: 16.5, line: 1.75, track: 0 }, ui: { font: 'noto-sans', size: 15, track: 0 }, display: { font: 'gowun-batang' } },
  shape: { round: 100 }, // 모서리 둥글기(%): 0 각지게, 100 리치 기본, 200 두 배
};
/** 모서리 둥글기 배율(0~2). 값이 없거나 이상하면 1 */
export function themeRound(t) {
  const v = Number(t && t.shape && t.shape.round);
  return Number.isFinite(v) ? Math.min(200, Math.max(0, v)) / 100 : 1;
}
// CSS 안에 들어가는 주소(배경·로고·글꼴 파일)는 따옴표·괄호·역슬래시 금지, 링크로만 쓰는 CSS 주소는 조금 느슨하게
export const SAFE_URL = /^https:\/\/[^\s"'<>()\\;{}`]+$/;
export const SAFE_LINK = /^https:\/\/[^\s"'<>\\`]+$/;
export const SAFE_FAMILY = /^[\p{L}\p{N} _-]{1,40}$/u;
