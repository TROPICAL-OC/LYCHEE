// 구글 도우미와 이미지를 둘 곳
import { expired } from '../app/auth.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { handleErr, toast } from '../core/ui.js';
import { mediaOn } from '../post/media.js';
import { confirmBox } from '../ui/modal.js';
import { formSaved } from '../ui/unsaved.js';

export function bindHelperForm(form) {
  const myView = S.view;
  const show = h => {
    CFG.forgot = h.connected; // 로그인 화면의 [비밀번호 찾기]
    $('#helper-state', form).textContent = h.connected ? '연결됨: ' + h.url : '아직 연결되지 않았습니다.';
    form.elements.url.value = h.connected ? h.url : '';
    form.elements.secret.value = '';
    form.elements.secret.placeholder = h.connected ? '변경할 때만 입력하세요' : '';
    $('[data-act="helper-off"]', form).hidden = !h.connected || h.fixed;
    form.querySelectorAll('input, [type=submit]').forEach(x => { x.disabled = !!h.fixed; });
    if (h.fixed) $('#helper-state', form).textContent += ' (서버 설정으로 지정되어 있습니다)';
  };
  call('apiGetHelper', S.token).then(h => { if (S.view === myView) show(h); }).catch(e => handleErr(e, true));
  const save = async (url, secret, btn) => {
    const err = $('.form-err', form);
    err.textContent = '';
    btn.disabled = true;
    try {
      const h = await call('apiSetHelper', S.token, url, secret);
      show(h);
      formSaved(form);
      toast(h.connected ? '구글 도우미를 연결했습니다.' : '구글 도우미 연결을 해제했습니다.');
      if (mediaOn()) refreshMediaInfo(); // 이미지 저장 위치가 바뀌었을 수 있음
    } catch (e) {
      if (isAuthErr(e)) return expired();
      err.textContent = errMsg(e);
    } finally { btn.disabled = false; }
  };
  form.addEventListener('submit', e => {
    e.preventDefault();
    save(form.elements.url.value.trim(), form.elements.secret.value.trim(), $('[type=submit]', form));
  });
  $('[data-act="helper-off"]', form).addEventListener('click', async e => {
    e.stopPropagation();
    if (await confirmBox('구글 도우미 연결을 해제하시겠습니까? 이미지 업로드·메일 알림·비밀번호 찾기·드라이브 백업이 중지됩니다.', '해제')) save('', '', e.target);
  });
}

/** 설정: 이미지 저장 위치(구글 드라이브 / Cloudflare R2). 관리 화면에서도 씀 */
export function mediaFormHTML() {
  return `<h3>이미지 저장 위치</h3>
    <p class="lead">글에 첨부한 이미지를 저장할 곳입니다. 글은 암호화하지만 이미지 파일은 암호화하지 않으며, 이미지 주소를 아는 사람은 열람할 수 있습니다. 저장 위치를 변경해도 이미 업로드한 이미지는 이동하지 않습니다.</p>
    <form id="media-form" class="stack" novalidate>
      <label class="check"><input type="radio" name="store" value="drive"><span>구글 드라이브 <small>기본. 구글 도우미를 연결해야 사용할 수 있으며, 도우미를 만든 계정의 ‘역극 이미지’ 폴더에 저장됩니다</small></span></label>
      <label class="check"><input type="radio" name="store" value="r2"><span>Cloudflare R2 <small>설치 안내의 ‘이미지를 R2에 저장하기’대로 R2 버킷을 연결한 사이트에서만 선택할 수 있습니다</small></span></label>
      <p class="hint-line" id="media-state"></p>
    </form>`;
}
function showMediaInfo(form, m) {
  S.media = m;
  form.elements.store.forEach(r => {
    r.checked = r.value === m.pref;
    r.disabled = r.value === 'r2' && !m.r2;
  });
  const where = { drive: '구글 드라이브', r2: 'Cloudflare R2' };
  $('#media-state', form).textContent = m.store
    ? `현재 ${where[m.store]}에 저장합니다.` + (m.pref === 'drive' && m.store === 'r2' ? ' (구글 도우미가 연결되지 않아 R2를 사용합니다)' : '')
    : '지금은 이미지를 저장할 곳이 없습니다. 위의 구글 도우미를 먼저 연결하세요.';
}
function refreshMediaInfo() {
  return call('apiMediaInfo', S.token).then(m => {
    S.media = m;
    const f = $('#media-form');
    if (f) showMediaInfo(f, m);
    return m;
  }).catch(e => handleErr(e, true));
}
export function bindMediaForm(form) {
  const myView = S.view;
  if (S.media) showMediaInfo(form, S.media);
  call('apiMediaInfo', S.token).then(m => { if (S.view === myView) showMediaInfo(form, m); else S.media = m; }).catch(e => handleErr(e, true));
  form.addEventListener('change', async e => {
    const r = e.target.closest('input[name=store]');
    if (!r) return;
    form.elements.store.forEach(x => { x.disabled = true; });
    try {
      showMediaInfo(form, await call('apiSetMediaStore', S.token, r.value));
      toast('이미지 저장 위치를 변경했습니다.');
    } catch (ex) {
      handleErr(ex);
      if (S.media) showMediaInfo(form, S.media);
    }
  });
}
