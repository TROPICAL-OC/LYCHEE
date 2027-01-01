// 멤버 목록과 입력 중 표시
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { others } from '../core/users.js';
import { avatar } from '../post/avatar.js';
import { logoSlot } from '../theme/logo.js';

/** 오른쪽(태블릿은 위쪽)의 상대 바로가기. 접속 여부는 보여 주지 않습니다 */
export function renderPresence() {
  const side = $('#presence');
  const top = $('#top-presence');
  if (!S.me) { side.innerHTML = ''; top.innerHTML = ''; return; }
  const list = others();
  side.innerHTML = `<div class="pp-mark">${logoSlot('pp')}${list.length ? '멤버 목록' : '다른 멤버가 없습니다'}</div>` +
    list.map(u => `<button type="button" class="pp" data-act="profile" data-uid="${u.id}">
        <span class="av-wrap">${avatar(u, 'sm')}</span>
        <span><span class="pp-name">${esc(u.displayName)}</span><br><span class="pp-status">@${esc(u.handle)}</span></span></button>`).join('') +
    (list.length ? '' : `<p class="pp-status" style="padding:0 10px">가입 코드를 알려 주면 상대가 계정을 만들 수 있습니다.</p>`);
  // 좁은 화면 오른쪽 위: '멤버' 제목 + 나를 뺀 멤버 사진(누르면 그 사람 프로필)
  top.innerHTML = list.length ? `<span class="top-pp-label">멤버</span>` + list.map(u => `<button type="button" class="av-wrap" data-act="profile" data-uid="${u.id}" title="${esc(u.displayName)}" aria-label="멤버 ${esc(u.displayName)} 프로필">${avatar(u, 'xs')}</button>`).join('') : '';
}
