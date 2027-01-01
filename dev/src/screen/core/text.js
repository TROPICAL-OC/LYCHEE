// 글자 다루기: HTML 이스케이프, 조사, 파일 이름

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
/** ‘이름’ 뒤 조사 로/으로: 받침이 있으면 으로, 받침이 없거나 ㄹ 받침이면 로, 한글로 끝나지 않으면 (으)로 */
export function ro(w) {
  const c = String(w || '').trim().slice(-1).charCodeAt(0);
  if (!(c >= 0xac00 && c <= 0xd7a3)) return '(으)로';
  const j = (c - 0xac00) % 28;
  return j === 0 || j === 8 ? '로' : '으로';
}
export const pad = n => String(n).padStart(2, '0');
export function safeName(s) { return String(s || 'backup').replace(/[^\p{L}\p{N} ._-]+/gu, '_').trim() || 'backup'; }
// 값이 없으면(undefined) 그대로 돌려줌: JSON.stringify(undefined)는 글자가 아니라 JSON.parse가 멈춤
export const clone = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
export const nf = n => Number(n || 0).toLocaleString('ko-KR');
