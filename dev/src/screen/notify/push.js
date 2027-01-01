// 이 기기로 바로 받는 알림(웹 푸시)
import { expired } from '../app/auth.js';
import { isStandalone, platform } from '../app/install.js';
import { STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr, rawMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { handleErr, toast, toastBad } from '../core/ui.js';

export function pushSupported() {
  return STATIC && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && !!window.crypto && !!crypto.subtle;
}
function b64uBytes(s) {
  s = String(s || '').replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
async function endpointId(endpoint) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint)));
  return btoa(String.fromCharCode.apply(null, h.subarray(0, 9))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function sameKey(sub, key) {
  try {
    const a = new Uint8Array(sub.options.applicationServerKey);
    const b = b64uBytes(key);
    return a.length === b.length && a.every((x, i) => x === b[i]);
  } catch (e) { return true; } // 알 수 없으면 그대로 둡니다
}
function deviceLabel() {
  const ua = navigator.userAgent || '';
  const dev = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone'
    : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '기기';
  const br = /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox'
    : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return (dev + (br ? ' ' + br : '') + (isStandalone() ? ' 앱' : '')).slice(0, 40);
}
async function currentSub() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
export async function renderPushBox(n) {
  const box = $('#push-box');
  if (!box) return;
  if (n && n.push) { S.pushKey = n.push.key; S.pushDevices = n.push.devices || []; }
  const st = $('#push-state'), on = $('[data-act="push-on"]', box), off = $('[data-act="push-off"]', box), inst = $('[data-push-install]', box);
  const devs = S.pushDevices || [];
  on.hidden = off.hidden = inst.hidden = true;
  $('#push-devices').textContent = devs.length
    ? '알림을 켠 기기: ' + devs.map(d => (d.label || '기기') + '(' + (d.events === 'all' ? '모든 글' : '멘션·답글') + ')').join(', ')
    : '';
  const prefs = $('#push-prefs');
  prefs.hidden = true;
  S.pushEndpoint = '';
  const pf = platform();
  if (pf.ios && !isStandalone()) {
    st.textContent = '아이폰·아이패드는 이 사이트를 홈 화면에 추가한 뒤 그 아이콘으로 열었을 때만 켤 수 있습니다(iOS 16.4 이상).';
    inst.hidden = false;
    return;
  }
  if (!pushSupported()) { st.textContent = '이 브라우저는 앱 알림을 지원하지 않습니다. 아래의 이메일 알림을 사용하세요.'; return; }
  if (Notification.permission === 'denied') {
    st.textContent = '이 기기에서 이 사이트의 알림이 차단되어 있습니다. 브라우저(또는 휴대폰) 설정에서 알림을 허용한 뒤 새로고침하세요.';
    return;
  }
  let sub = null;
  try { sub = await currentSub(); } catch (e) { /* noop */ }
  const id = sub ? await endpointId(sub.endpoint) : '';
  const here = sub ? devs.find(d => d.id === id) : null;
  const onHere = !!here;
  st.textContent = onHere ? '이 기기에서 켜져 있습니다.' : '이 기기에서는 꺼져 있습니다.';
  on.hidden = onHere;
  off.hidden = !onHere;
  S.pushEndpoint = onHere ? sub.endpoint : '';
  if (onHere) {
    $$('input[name=pEvents]', prefs).forEach(r => { r.checked = r.value === (here.events || 'mentions'); });
    $('input[name=pOnlyAway]', prefs).checked = here.onlyAway !== false;
    $('input[name=pPreview]', prefs).checked = !!here.preview;
    prefs.hidden = false;
  }
}
/** 이 기기의 앱 알림 조건: 바꾸면 바로 저장 */
export async function savePushPrefs() {
  const box = $('#push-prefs');
  if (!box || !S.pushEndpoint) return;
  const out = $('#push-prefs-state');
  const inputs = $$('input', box);
  const prefs = {
    events: ($('input[name=pEvents]:checked', box) || {}).value || 'mentions',
    onlyAway: $('input[name=pOnlyAway]', box).checked,
    preview: $('input[name=pPreview]', box).checked,
  };
  inputs.forEach(i => { i.disabled = true; });
  out.textContent = '저장하는 중…';
  try {
    const n = await call('apiSavePushPrefs', S.token, S.pushEndpoint, prefs);
    await renderPushBox(n);
    out.textContent = '이 기기의 알림 조건을 저장했습니다.';
  } catch (e) {
    if (isAuthErr(e)) return expired();
    out.textContent = errMsg(e);
  } finally {
    inputs.forEach(i => { i.disabled = false; });
  }
}
export async function enablePush(btn) {
  if (!pushSupported()) return;
  // 아이폰은 버튼을 누른 바로 그 순간에 권한을 물어야 합니다(앞에 다른 기다림을 두지 않음)
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast('알림을 허용해야 켤 수 있습니다.'); renderPushBox(); return; }
  btn.disabled = true;
  try {
    if (!S.pushKey) { const n0 = await call('apiGetNotify', S.token); S.pushKey = n0.push && n0.push.key; }
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, S.pushKey)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(S.pushKey) });
    const n = await call('apiSavePush', S.token, sub.toJSON(), deviceLabel());
    store.set(K.push, '1');
    await renderPushBox(n);
    toast('이 기기에서 알림을 켰습니다. ‘시험 알림 보내기’로 확인할 수 있습니다.');
  } catch (e) {
    if (isAuthErr(e)) return expired();
    toastBad(/permission|denied|NotAllowed/i.test(rawMsg(e)) ? '알림 권한을 얻지 못했습니다.' : errMsg(e));
  } finally {
    btn.disabled = false;
  }
}
export async function disablePush(btn, quiet) {
  if (btn) btn.disabled = true;
  try {
    const sub = await currentSub();
    store.del(K.push);
    if (sub) {
      const endpoint = sub.endpoint;
      await sub.unsubscribe().catch(() => {});
      const n = await call('apiDeletePush', S.token, endpoint);
      if (!quiet) { await renderPushBox(n); toast('이 기기에서 알림을 껐습니다.'); }
    }
  } catch (e) {
    if (!quiet) handleErr(e);
  } finally {
    if (btn) btn.disabled = false;
  }
}
/** 켜 둔 기기는 열 때마다 구독을 서버에 다시 알려 줍니다(서명 키가 바뀌었으면 새로 구독) */
export async function syncPush() {
  if (!pushSupported() || !store.get(K.push) || Notification.permission !== 'granted') return;
  try {
    const n = await call('apiGetNotify', S.token);
    S.pushKey = n.push && n.push.key;
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, S.pushKey)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(S.pushKey) });
    await call('apiSavePush', S.token, sub.toJSON(), deviceLabel());
  } catch (e) { console.warn('push sync', e); }
}
