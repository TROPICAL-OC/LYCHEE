// 시각 표시
import { S } from './state.js';
import { pad } from './text.js';

export const now = () => Date.now() + S.skew;

export function relTime(ts) {
  const d = (now() - ts) / 1000;
  if (d < 45) return '방금';
  if (d < 3600) return Math.floor(d / 60) + '분 전';
  if (d < 86400) return Math.floor(d / 3600) + '시간 전';
  const t = new Date(ts), n = new Date(now());
  if (t.getFullYear() === n.getFullYear()) return `${t.getMonth() + 1}월 ${t.getDate()}일`;
  return `${t.getFullYear()}. ${t.getMonth() + 1}. ${t.getDate()}.`;
}
/** 시:분(24시간) */
export function clock(ts) { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
/** 글에 표시하는 작성 시간: 하루 안은 '3시간 전 · 14:05', 그 뒤는 '12월 3일 14:05' */
export function postTime(ts) {
  const r = relTime(ts);
  return r === '방금' ? r : `${r}${/전$/.test(r) ? ' ·' : ''} ${clock(ts)}`;
}
export function fullTime(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fileStamp() {
  const d = new Date();
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

// ───────────── 보관함 ─────────────
export function fmtDate(ts) { const d = new Date(ts); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; }
export function dateRange(a, b) {
  if (fmtDate(a) === fmtDate(b)) return fmtDate(a);
  const x = new Date(a), y = new Date(b);
  if (x.getFullYear() === y.getFullYear()) return `${fmtDate(a)} – ${y.getMonth() + 1}. ${y.getDate()}.`;
  return `${fmtDate(a)} – ${fmtDate(b)}`;
}
