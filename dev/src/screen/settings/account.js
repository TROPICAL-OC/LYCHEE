// 비밀번호 바꾸기와 비밀번호 찾기 메일
import { expired } from '../app/auth.js';
import { renderNotice } from '../app/notice.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { handleErr, toast } from '../core/ui.js';

export function bindPasswordForm(form) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', form);
    const f = form.elements;
    err.textContent = '';
    if (f.pw1.value !== f.pw2.value) { err.textContent = '새 비밀번호가 서로 일치하지 않습니다.'; return; }
    try {
      await call('apiChangePassword', S.token, f.old.value, f.pw1.value);
      form.reset();
      if (S.pwTemp) { S.pwTemp = false; renderNotice(); const tn = $('#pw-temp-note'); if (tn) tn.remove(); }
      toast('비밀번호를 변경했습니다.');
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    }
  });
}

/** 설정 → 계정: 비밀번호 찾기 이메일(구글 도우미를 연결한 사이트에서만) */
export function bindRecoverForm(form) {
  const myView = S.view;
  const f = form.elements;
  const show = r => {
    f.email.value = r.email;
    $('#recover-state', form).textContent = (r.email ? '등록됨: ' + r.email : '등록된 이메일이 없습니다.')
      + (r.ready ? '' : ' 구글 도우미가 연결되지 않아 지금은 사용할 수 없습니다.');
    f.email.disabled = f.pw.disabled = $('[type=submit]', form).disabled = !r.ready && !r.email;
  };
  call('apiGetRecover', S.token).then(r => { if (S.view === myView) show(r); }).catch(e => handleErr(e, true));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', form);
    const btn = $('[type=submit]', form);
    err.textContent = '';
    if (!f.pw.value) { err.textContent = '현재 비밀번호를 입력해 주세요.'; return; }
    btn.disabled = true;
    try {
      const r = await call('apiSaveRecover', S.token, f.pw.value, f.email.value.trim());
      f.pw.value = '';
      btn.disabled = false;
      show(r);
      toast(r.email ? '비밀번호 찾기 이메일을 저장했습니다.' : '비밀번호 찾기 이메일을 삭제했습니다.');
    } catch (ex) {
      btn.disabled = false;
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    }
  });
}
