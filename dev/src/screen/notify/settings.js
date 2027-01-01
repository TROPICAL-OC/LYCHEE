// 알림 설정
import { expired } from '../app/auth.js';
import { STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, nf } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { renderPushBox, savePushPrefs } from './push.js';
import { formSaved } from '../ui/unsaved.js';

function fillNotifyForm(form, n) {
  const f = form.elements;
  f.email.value = n.email || '';
  $$('input[name=events]', form).forEach(r => { r.checked = r.value === (n.events || 'mentions'); });
  f.onlyAway.checked = n.onlyAway !== false;
  f.preview.checked = !!n.preview;
  const q = $('#mail-quota');
  if (q) q.textContent = n.mailReady === false ? '(서버에 구글 도우미가 연결되지 않아 지금은 사용할 수 없습니다)'
    : n.mailQuota != null ? `오늘 남은 이메일 발송량: ${nf(n.mailQuota)}통` : '';
  f.email.disabled = n.mailReady === false && !n.email;
  if (n.push) renderPushBox(n);
}
function notifyFromForm(form) {
  const f = form.elements;
  return {
    email: f.email.value.trim(),
    events: (form.querySelector('input[name=events]:checked') || {}).value || 'mentions',
    onlyAway: f.onlyAway.checked, preview: f.preview.checked,
  };
}
export function bindNotifyForm(form) {
  fillNotifyForm(form, { events: 'mentions', onlyAway: true });
  const pp = $('#push-prefs', form);
  if (pp) pp.addEventListener('change', () => savePushPrefs());
  const myView = S.view;
  call('apiGetNotify', S.token).then(n => { if (S.view === myView) fillNotifyForm(form, n); }).catch(e => handleErr(e, true));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    await saveNotify(form);
  });
}
async function saveNotify(form) {
  const err = $('.form-err', form);
  const btn = $('[type=submit]', form);
  err.textContent = '';
  btn.disabled = true;
  try {
    const n = await call('apiSaveNotify', S.token, notifyFromForm(form));
    fillNotifyForm(form, n);
    formSaved(form);
    // 따로 올린 사이트는 앱 알림 조건을 기기마다 바로 저장하므로 이 단추는 이메일만
    toast(STATIC ? (n.email ? '이메일 알림을 저장했습니다.' : '이메일 알림을 껐습니다.')
      : n.email || (n.push && n.push.devices.length) ? '알림 설정을 저장했습니다.' : '알림을 껐습니다.');
    return n;
  } catch (e) {
    if (isAuthErr(e)) { expired(); return null; }
    err.textContent = errMsg(e);
    return null;
  } finally {
    btn.disabled = false;
  }
}
const VIA = { email: '이메일', push: '앱 알림' };
export async function testNotify(btn) {
  const form = $('#notify-form');
  const out = $('#notify-result');
  btn.disabled = true;
  out.textContent = '보내는 중…';
  try {
    const n = await saveNotify(form);
    if (!n) { out.textContent = ''; return; }
    const r = await call('apiTestNotify', S.token);
    out.innerHTML = r.map(x => `${VIA[x.via] || x.via}${x.label ? ' (' + esc(x.label) + ')' : ''}: ${x.ok ? '발송 완료' : '실패 (' + esc(x.error || '알 수 없음') + ')'}`).join('<br>');
  } catch (e) {
    out.textContent = errMsg(e);
  } finally {
    btn.disabled = false;
  }
}
