// 자동봇 설정
import { expired } from '../app/auth.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { botUser, setBot } from '../core/users.js';
import { modalHead, openModal } from '../ui/modal.js';
import { formSaved, markDirty } from '../ui/unsaved.js';

export function botHelpHTML(handle, where) {
  const h = '@' + esc(handle);
  return `<p><code>${h} [2d6]</code> 6면 주사위 2개. <code>[d20]</code> <code>[1d100+5]</code> <code>[3d6-2]</code>도 됩니다</p>
    <p><code>${h} [선택](항목1, 항목2, 항목3)</code> 쉼표로 나눈 항목 중 하나</p>
    <p><code>${h} [목록 이름]</code> ${where === 'modal' ? '설정 → 자동봇에서' : '아래에서'} 만든 문구 목록에서 한 줄</p>
    ${(S.plugins || []).filter(p => p.cmds && p.cmds.length).map(p => `<p>${esc(p.name)}: ${p.cmds.map(c => `<code>[${esc(c)}]</code>`).join(' ')}</p>`).join('')}
    <p class="hint-line">한 글에 명령을 10개까지 작성할 수 있습니다. 내가 호출한 봇 답글은 삭제할 수 있지만 수정할 수는 없습니다.</p>`;
}
function botListHTML(l) {
  return `<div class="bot-list">
    <div class="row"><input name="ln" maxlength="20" placeholder="목록 이름" value="${esc(l.name || '')}" aria-label="목록 이름">
      <button type="button" class="link-btn" data-bot-del>목록 삭제</button></div>
    <textarea class="field" rows="4" placeholder="한 줄에 하나씩" aria-label="문구, 한 줄에 하나씩">${esc((l.items || []).join('\n'))}</textarea>
  </div>`;
}
export function bindBotForm(form) {
  const myView = S.view;
  const box = $('#bot-lists', form);
  let color = botUser().color;
  const show = b => {
    color = b.color;
    form.elements.handle.value = b.handle;
    form.elements.name.value = b.displayName;
    form.elements.auto.checked = !!b.auto;
    box.innerHTML = (b.lists || []).map(botListHTML).join('');
    const help = $('#bot-help');
    if (help) help.innerHTML = botHelpHTML(b.handle);
  };
  call('apiGetBot', S.token).then(b => { if (S.view === myView) show(b); }).catch(e => handleErr(e, true));
  $('[data-bot-add]', form).addEventListener('click', () => {
    box.insertAdjacentHTML('beforeend', botListHTML({}));
    const last = box.lastElementChild;
    if (last) $('input', last).focus();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-bot-del]');
    if (b) { b.closest('.bot-list').remove(); markDirty(form); }
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', form);
    const btn = $('[type=submit]', form);
    err.textContent = '';
    btn.disabled = true;
    const lists = $$('.bot-list', box).map(row => ({ name: $('input', row).value.trim(), items: $('textarea', row).value }));
    try {
      const b = await call('apiSaveBot', S.token, {
        handle: form.elements.handle.value.trim().replace(/^@/, ''), name: form.elements.name.value.trim(),
        color, auto: form.elements.auto.checked, lists,
      });
      setBot({ id: b.id, handle: b.handle, displayName: b.displayName, color: b.color, avatarUrl: '', headerUrl: '', bio: '', bot: true });
      show(b);
      formSaved(form);
      toast('자동봇 설정을 저장했습니다. 이제 @' + b.handle + ' (으)로 호출합니다.');
    } catch (x) {
      if (isAuthErr(x)) return expired();
      err.textContent = errMsg(x);
    } finally { btn.disabled = false; }
  });
}

/** 봇 이름·사진을 눌렀을 때: 프로필 대신 사용법 */
export function botInfo() {
  const b = botUser();
  openModal(modalHead(b.displayName + ' @' + b.handle) +
    `<div class="bot-info"><p class="lead">호출하면 결과를 정해 멘션하는 자동봇입니다.</p>
    <div class="bot-help">${botHelpHTML(b.handle, 'modal')}</div>
    <div class="row"><button type="button" class="btn" data-act="bot-settings">봇 설정</button></div></div>`);
}
