// 로그인 화면, 로그아웃
import { admLoginView, admStore } from '../admin/admin.js';
import { forgetSwAuth, setAppCount } from './badges.js';
import { boot } from './boot.js';
import { renderNotice } from './notice.js';
import { offWipe } from './offline.js';
import { clearSnap, setRefreshing } from './snapshot.js';
import { forgetTemp, OUT } from '../compose/send.js';
import { startAu } from '../core/aus.js';
import { CF, CFG, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { setStrands } from '../core/ingest.js';
import { call, errMsg } from '../core/rpc.js';
import { ADM, S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { liveStop } from '../live/socket.js';
import { disablePush, pushSupported } from '../notify/push.js';
import { PLUG } from '../plugins/api.js';
import { applyTheme } from '../theme/apply.js';
import { setMine } from '../theme/mine.js';
import { closeModal, confirmBox } from '../ui/modal.js';
import { formSaved } from '../ui/unsaved.js';

/** 비밀번호 찾기 단추: 구글 도우미를 연결한 사이트에서만 */
export function paintForgot() {
  const b = $('[data-forgot="open"]');
  if (b) b.hidden = !(CF && CFG.forgot);
}
export function showAuth() {
  paintForgot();
  $('#boot').hidden = true;
  $('#shell').hidden = true;
  $('#auth').hidden = false;
  const note = $('#auth-note');
  if (note) note.hidden = !(STATIC ? /^#\/post\/\d+/.test(location.hash) : CFG.openPost);
  setStrands();
}

export function logoutLocal() {
  clearTimeout(OUT.timer);
  OUT.q = []; // 기기에 보관한 글은 남아, 다시 로그인하면 이어서 보냅니다
  OUT.uid = 0;
  offWipe();
  forgetSwAuth();
  setAppCount(0);
  clearTimeout(S.pollTimer);
  liveStop();
  clearSnap();
  setRefreshing(false);
  S.token = null;
  store.del(K.token);
  $$('form[data-dirty]').forEach(formSaved);
  S.me = null;
  S.view = null;
  S.stack = [];
  S.thread = S.prof = S.notif = S.bm = null;
  S.locked = 0;
  S.pwTemp = false;
  PLUG.started = false;
  renderNotice();
  setMine(null);
  applyTheme(S.theme); // 로그인 화면은 사이트 기본 꾸미기
  if (STATIC) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* noop */ } }
  closeModal();
  showAuth();
}
export function expired() {
  if (ADM.on) { admStore.set(''); admLoginView('관리 로그인이 끝났습니다. 관리 키를 다시 입력하세요.'); return; }
  if (!S.token) return;
  logoutLocal();
  toast('로그인이 만료되었습니다. 다시 로그인해 주세요.');
}
export async function logout() {
  const left = OUT.q.slice();
  const ok = await confirmBox((left.length ? `아직 보내지 못한 글 ${left.length}개가 삭제됩니다. ` : '') + '이 기기에서 로그아웃하시겠습니까?', '로그아웃');
  if (!ok) return;
  left.forEach(forgetTemp);
  const t = S.token;
  // 이 기기의 앱 알림도 끕니다(다른 사람이 이 기기로 로그인해도 내 알림이 오지 않게)
  if (pushSupported()) await disablePush(null, true);
  logoutLocal();
  try { await call('apiLogout', t); } catch (e) { /* 이미 끊김 */ }
}

export function bindAuth() {
  if (!CFG.needInvite) $('[data-invite]').hidden = true;
  $$('[data-auth-tab]').forEach(b => b.addEventListener('click', () => {
    const tab = b.dataset.authTab;
    $$('[data-auth-tab]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
    $('#login-form').hidden = tab !== 'login';
    $('#forgot-form').hidden = true;
    $('#signup-form').hidden = tab !== 'signup';
    $(tab === 'login' ? '#login-form input' : '#signup-form input').focus();
  }));
  const run = async (form, fn, payload, isNew) => {
    const err = $('.form-err', form);
    const btn = $('[type=submit]', form);
    err.textContent = '';
    btn.disabled = true;
    try {
      const r = await call(fn, payload);
      S.token = r.token;
      store.set(K.token, r.token);
      S.homeAu = startAu();
      form.reset();
      await boot(isNew);
    } catch (e) {
      err.textContent = errMsg(e);
    } finally {
      btn.disabled = false;
    }
  };
  $('#login-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements;
    run(e.target, 'apiLogin', { handle: f.handle.value, password: f.password.value }, false);
  });
  const forgot = $('#forgot-form');
  $$('[data-forgot]').forEach(b => b.addEventListener('click', () => {
    const open = b.dataset.forgot === 'open';
    const from = $(open ? '#login-form' : '#forgot-form').elements.handle;
    const to = $(open ? '#forgot-form' : '#login-form').elements.handle;
    to.value = from.value;
    $('#login-form').hidden = open;
    forgot.hidden = !open;
    $('#forgot-done').hidden = true;
    $('.form-err', forgot).textContent = '';
    to.focus();
  }));
  forgot.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', forgot);
    const btn = $('[type=submit]', forgot);
    err.textContent = '';
    $('#forgot-done').hidden = true;
    btn.disabled = true;
    try {
      await call('apiForgotPassword', { handle: forgot.elements.handle.value });
      $('#forgot-done').hidden = false;
    } catch (ex) {
      err.textContent = errMsg(ex);
    } finally {
      btn.disabled = false;
    }
  });
  $('#signup-form').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements;
    if (!/^[A-Za-z0-9_]{2,20}$/.test(f.handle.value.trim())) {
      $('.form-err', e.target).textContent = '아이디는 영문, 숫자, _를 사용해 2~20자로 정해 주세요.';
      return;
    }
    if (f.password.value.length < 6) { $('.form-err', e.target).textContent = '비밀번호는 6자 이상으로 정해 주세요.'; return; }
    run(e.target, 'apiSignup', { handle: f.handle.value, password: f.password.value, invite: f.invite.value }, true);
  });
}
