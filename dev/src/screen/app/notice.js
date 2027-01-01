// 사이트 잠금·임시 비밀번호 안내(관리 계정이 한 일)
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';

export const LOCK_TEXT = '사이트가 잠겨 있어 지금은 글을 읽을 수만 있습니다.';
export function renderNotice() {
  const el = $('#site-notice');
  if (!el) return;
  const parts = [];
  if (S.locked) parts.push('<p><b>사이트가 잠겨 있습니다.</b> 관리 계정이 잠금을 풀 때까지 글을 읽을 수만 있습니다.</p>');
  if (S.pwTemp) parts.push('<p><b>임시 비밀번호로 로그인했습니다.</b> 새 비밀번호로 바꿔 주세요. <button type="button" class="link-btn" data-set="account">비밀번호 변경</button></p>');
  el.innerHTML = parts.join('');
  el.hidden = !parts.length;
  document.body.classList.toggle('site-locked', !!S.locked);
}
export function setLocked(at) {
  at = Number(at) || 0;
  if (at === (S.locked || 0)) return;
  S.locked = at;
  renderNotice();
}
