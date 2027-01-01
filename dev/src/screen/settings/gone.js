// 삭제된 계정 반영하기
import { expired } from '../app/auth.js';
import { saveSnap } from '../app/snapshot.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, nf } from '../core/text.js';
import { toast } from '../core/ui.js';
import { setGone } from '../core/users.js';

export function renderGoneList() {
  const box = $('#gone-list');
  if (!box) return;
  box.innerHTML = S.gone && S.gone.length
    ? `<ul class="gone-list">${S.gone.map(x => `<li><span>@${esc(x)}</span><button type="button" class="link-btn" data-gone="${esc(x)}" aria-label="@${esc(x)} 삭제">삭제</button></li>`).join('')}</ul>`
    : '<p class="hint-line">등록한 아이디가 없습니다.</p>';
}
export function bindGoneForm(form) {
  const err = $('.form-err', form);
  const save = async (name, on, btn) => {
    err.textContent = '';
    btn.disabled = true;
    try {
      const r = await call('apiSetGone', S.token, name, on);
      setGone(r.gone);
      renderGoneList();
      saveSnap();
      if (on) form.reset();
      toast((on ? '아이디를 추가했습니다.' : '아이디를 삭제했습니다.') + (r.moved ? (on ? ` 가져온 글 ${nf(r.moved)}개를 답글로 옮겼습니다.` : ` 가져온 글 ${nf(r.moved)}개를 원래대로 되돌렸습니다.`) : ''));
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    } finally { btn.disabled = false; }
  };
  renderGoneList();
  form.addEventListener('submit', e => { e.preventDefault(); save(form.elements.name.value, true, $('[type=submit]', form)); });
  $('#gone-list').addEventListener('click', e => {
    const b = e.target.closest('[data-gone]');
    if (b) save(b.dataset.gone, false, b);
  });
}
