// 색 계산: 밝기, 대비, 명도 뒤집기
import { COLOR_FIELDS } from './presets.js';

function hexRgb(h) { const n = parseInt(String(h).slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; }
function rgbHex(c) { return '#' + c.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join(''); }
export function mixHex(a, b, t) { const x = hexRgb(a), y = hexRgb(b); return rgbHex(x.map((v, i) => v + (y[i] - v) * t)); }
export function luminance(h) {
  return hexRgb(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
}
export function inkOn(h) { const L = luminance(h); return (L + 0.05) / 0.05 > 1.05 / (L + 0.05) ? '#15141c' : '#ffffff'; }
/** 시각·안내 글자 색: 보조 글자보다 흐리되 바탕과의 명암비 4.5를 지킵니다(보조 글자가 그보다 낮으면 보조 글자 색) */
export function faintHex(c) {
  const on = [c.surface, mixHex(c.surface, c.ink, 0.045)];
  for (let t = 0.35; t > 0; t -= 0.05) { const h = mixHex(c.muted, c.surface, t); if (on.every(b => contrastHex(h, b) >= 4.5)) return h; }
  return normHex(c.muted);
}
export function normHex(v) {
  v = String(v || '').trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(v)) v = '#' + v.slice(1).split('').map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/.test(v) ? v : '#888888';
}
// ── 밝은 화면·어두운 화면 ──
// 꾸미기의 색(colors)은 한쪽 밝기의 색이고, 다른 쪽(colors2)은 따로 정하지 않으면 명도를 뒤집어 만듭니다.
// 명도는 사람 눈에 고르게 보이는 OKLCH로 뒤집고(색상·채도는 그대로), 흐린 글자·강조는 글 영역 위에서 읽힐 만큼 대비(4.5)를 맞춥니다
const srgbLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
const linSrgb = v => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
function hexLch(hex) {
  const [r, g, b] = hexRgb(normHex(hex)).map(srgbLin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const A = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * q;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * q;
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * q, Math.hypot(A, B), Math.atan2(B, A)];
}
function lchHex(L, C, h) {
  L = Math.max(0, Math.min(1, L));
  const rgb = c => {
    const A = c * Math.cos(h), B = c * Math.sin(h);
    const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
    const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
    const q = (L - 0.0894841775 * A - 1.2914855480 * B) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * q, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * q, -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * q];
  };
  let x = rgb(C);
  for (let i = 0; i < 24 && !x.every(v => v >= -0.0005 && v <= 1.0005); i++) x = rgb(C *= 0.85); // 화면에 낼 수 없는 색은 채도를 줄여서
  return rgbHex(x.map(v => linSrgb(Math.max(0, Math.min(1, v)))));
}
function contrastHex(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
// 밝은 바탕(명도 0.97) ↔ 어두운 바탕(0.2), 진한 글자(0.25) ↔ 밝은 글자(0.93)를 잇는 직선으로 뒤집습니다
const toDarkL = L => Math.max(0.12, Math.min(0.97, 0.2 + (0.97 - L) * 1.014));
const toLightL = L => Math.max(0.15, Math.min(1, 0.97 - (L - 0.2) / 1.014));
/** 색 조합을 반대 밝기(to: 'dark'|'light')로 */
export function invertPalette(p, to) {
  const f = to === 'dark' ? toDarkL : toLightL;
  const lc = {};
  COLOR_FIELDS.forEach(([k]) => { lc[k] = hexLch(p[k]); });
  // 흰색·검정처럼 색기가 없는 칸은 바탕의 색기를 빌려 와 혼자 회색으로 뜨지 않게
  const tint = k => (lc[k][1] < 0.012 ? [lc.bg[1], lc.bg[2]] : [lc[k][1], lc[k][2]]);
  const o = {};
  const bgL = f(lc.bg[0]);
  o.bg = lchHex(bgL, lc.bg[1], lc.bg[2]);
  // 글 영역은 어느 밝기에서든 바탕보다 조금 밝게(떠 있는 느낌 그대로), 구분선은 글 영역과의 차이를 그대로
  const sL = Math.min(1, bgL + Math.max(0.02, Math.abs(lc.surface[0] - lc.bg[0])));
  o.surface = lchHex(sL, ...tint('surface'));
  const dr = Math.max(0.05, Math.abs(lc.surface[0] - lc.rule[0]));
  o.rule = lchHex(to === 'dark' ? sL + dr : sL - dr, ...tint('rule'));
  o.ink = lchHex(f(lc.ink[0]), lc.ink[1], lc.ink[2]);
  ['muted', 'accent'].forEach(k => {
    let L = f(lc[k][0]);
    let c = lchHex(L, lc[k][1], lc[k][2]);
    for (let i = 0; i < 50 && contrastHex(c, o.surface) < 4.5; i++) c = lchHex(L += to === 'dark' ? 0.015 : -0.015, lc[k][1], lc[k][2]);
    o[k] = c;
  });
  return o;
}
