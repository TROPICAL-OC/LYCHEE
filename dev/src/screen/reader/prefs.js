// 타래 읽기의 보기 설정
import { store } from '../core/store.js';

// 보기 설정(배경·밝기·글꼴·글자 크기·줄 간격·문단 간격·문단 너비·정렬·보기 방식)은 이 기기에, 읽던 곳·책갈피는 타래마다 기억합니다
export const BOOK = {
  sizes: [14, 15, 16.5, 18, 19.5, 21, 22.5, 24, 26],
  lines: [1.5, 1.6, 1.7, 1.8, 1.9, 2.0, 2.15],
  paras: [0, 0.25, 0.5, 0.8, 1.1],
  // [한 쪽일 때 글 폭 최대, 두 쪽일 때 한 쪽 폭 최대, 좁은 화면 양옆 여백]
  widths: [[520, 400, 36], [580, 440, 30], [640, 480, 24], [720, 520, 20], [820, 560, 16]],
  themes: [['white', '흰색', '#ffffff', '#222222'], ['paper', '미색', '#f4eee1', '#2b2620'], ['green', '연두', '#e3ebd8', '#26331f'], ['gray', '회색', '#3c3c40', '#deddd8'], ['night', '검정', '#1a1a1f', '#d8d3c8']],
  fonts: [['base', '기본'], ['serif', '바탕'], ['sans', '고딕']],
};
export const BOOK_DEF = { size: 4, line: 4, para: 2, width: 3, align: 'left', font: 'base', theme: 'paper', bright: 100, mode: 'page', anim: 'slide', spread: 'auto' };
const BOOK_PICKS = { align: ['left', 'justify'], font: BOOK.fonts.map(f => f[0]), theme: BOOK.themes.map(t => t[0]), mode: ['page', 'scroll'], anim: ['slide', 'none'], spread: ['auto', 'one'] };
export const BOOK_STEPS = { size: BOOK.sizes.length, line: BOOK.lines.length, para: BOOK.paras.length, width: BOOK.widths.length };
export function bookPrefs() {
  let p = {};
  try { p = JSON.parse(store.get('rp.book.prefs') || '{}') || {}; } catch (e) { p = {}; }
  // 예전 설정(글자 크기 5단계·바탕 3가지)을 이어 받음
  const oldSize = store.get('rp.book.size'), oldTheme = store.get('rp.book.theme');
  if (p.size == null && oldSize != null && oldSize !== '') p.size = [2, 3, 4, 5, 7][Number(oldSize)];
  if (p.theme == null && oldTheme) p.theme = oldTheme;
  const o = Object.assign({}, BOOK_DEF);
  Object.keys(BOOK_STEPS).forEach(k => { const v = Math.round(Number(p[k])); if (v >= 1 && v <= BOOK_STEPS[k]) o[k] = v; });
  Object.keys(BOOK_PICKS).forEach(k => { if (BOOK_PICKS[k].indexOf(p[k]) >= 0) o[k] = p[k]; });
  const br = Number(p.bright);
  if (br >= 30 && br <= 100) o.bright = Math.round(br);
  return o;
}
