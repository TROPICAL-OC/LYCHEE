// 따로 올린 사이트: 설치와 서비스 워커, 공개 설정 저장
import { isAdminHash, showAdmin } from '../admin/admin.js';
import { paintForgot } from './auth.js';
import { installTipHTML, isStandalone, openInstallHelp } from './install.js';
import { API_HINT, CFG, SITE, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { closeLayers, navState, onNavPop } from '../nav/history.js';
import { go, hashNow, openHash, routeHash } from '../nav/router.js';
import { publicRef, showPublic } from '../share/public.js';
import { receiveTheme } from '../theme/mine.js';
import { closeModal } from '../ui/modal.js';

// 설치한 앱(홈 화면 앱)으로 연 창이면 서비스 워커에 알립니다. 알림을 누르면 서비스 워커가 브라우저 탭보다 이 창을 먼저 찾고,
// 이 창이 닫혀 있으면 앱으로 새로 엽니다
function markAppWindow() {
  if (!isStandalone()) return;
  navigator.serviceWorker.ready.then(r => { if (r.active) r.active.postMessage({ type: 'standalone' }); }).catch(() => {});
}
// 알림을 눌러 연 글(서비스 워커가 2분 동안 적어 둠). 아이폰 홈 화면 앱이 첫 화면으로만 열렸을 때 이어서 엽니다
const PENDING_MS = 120000;
export async function takePendingOpen() {
  if (!STATIC || !S.me || !('caches' in window)) return;
  try {
    const c = await caches.open('lychee-meta');
    const r = await c.match('pending');
    if (!r) return;
    await c.delete('pending');
    const p = await r.json();
    if (!p || !p.hash || Date.now() - (Number(p.at) || 0) > PENDING_MS) return;
    if (location.hash === p.hash) return;
    openFromNotif(p.hash);
  } catch (e) { /* 못 읽어도 알림은 첫 화면으로 열림 */ }
}
// 알림 하나에 '열어라'가 두 번(서비스 워커 메시지 + 적어 둔 글) 와도 한 번만 엽니다
function openFromNotif(h) {
  const now = Date.now();
  if (S.notifOpen && S.notifOpen.hash === h && now - S.notifOpen.at < 5000) return;
  S.notifOpen = { hash: h, at: now };
  closeModal();
  openHash(h);
}
function dropPendingOpen() {
  if ('caches' in window) caches.open('lychee-meta').then(c => c.delete('pending')).catch(() => {});
}
function showNewVersion() {
  if ($('.ver-bar')) return;
  document.body.insertAdjacentHTML('beforeend', `<div class="ver-bar" role="status"><button type="button" class="ver-go" data-act="ver-apply">새 버전이 있습니다. <b>적용</b></button>
    <button type="button" class="icon-btn" data-act="ver-close" aria-label="나중에">✕</button></div>`);
}
export function initPwa() {
  if ('serviceWorker' in navigator) {
    // 저장해 둔 화면으로 먼저 열기 때문에, 뒤에서 새 버전을 받았으면 알려 줍니다(누르지 않아도 다음에 열 때 적용)
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', showNewVersion);
    navigator.serviceWorker.register('sw.js').catch(e => console.warn('service worker', e));
    navigator.serviceWorker.addEventListener('message', e => {
      const d = e.data || {};
      if (d.type === 'update') showNewVersion();
      if (d.type === 'open' && S.me) { dropPendingOpen(); openFromNotif(d.hash || '#/'); }
    });
    if (navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ type: 'hello' });
    markAppWindow();
  }
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    S.installEvt = e;
    if (S.view && S.view.name === 'home') {
      const old = $('.install-tip');
      const html = installTipHTML();
      if (old) old.outerHTML = html;
      else if (html) $('#view').insertAdjacentHTML('afterbegin', html);
    }
  });
  window.addEventListener('appinstalled', () => {
    S.installEvt = null;
    store.set('rp.installTipClosed', '1');
    $$('.install-tip').forEach(x => x.remove());
    toast('설치했습니다. 홈 화면이나 앱 목록에서 열 수 있습니다.');
  });
  window.addEventListener('popstate', () => {
    // 관리 화면은 두 사람의 화면과 섞지 않습니다: 오가면 새로 엽니다
    if (isAdminHash() !== !$('#admin').hidden) { if (isAdminHash() && !S.me && $('#shell').hidden) showAdmin(); else location.reload(); return; }
    const pub = publicRef();
    if (pub) { showPublic(pub); return; }
    if (!$('#public').hidden) return;
    if (!S.me) return;
    const st = history.state;
    if (st && st.rp) { onNavPop(st); return; }
    // 주소의 #/…를 바꿔 연 경우(링크·알림): 그 화면을 새로 열고 이 칸에 표시. 주소는 이미 맞으므로 건드리지 않습니다
    closeLayers();
    const below = S.view ? routeHash(S.view.name, S.view.params) : '';
    if (!openHash(hashNow(), { noHistory: true })) go('home', {}, { root: true, noHistory: true });
    S.navD = (S.navD || 0) + 1;
    try { history.replaceState(navState(0, below), '', location.href); } catch (e) { /* noop */ }
  });
}
export async function installNow() {
  const e = S.installEvt;
  if (!e) return openInstallHelp();
  closeModal();
  S.installEvt = null;
  try {
    e.prompt();
    const r = await e.userChoice;
    if (r && r.outcome !== 'accepted') S.installEvt = null;
  } catch (x) { openInstallHelp(); }
}
/** 다음에 열 때 로그인 화면부터 꾸미기를 바로 입히려고 저장해 둡니다 */
export function savePub(r) {
  if (!STATIC || !r) return;
  store.set(K.pub, JSON.stringify({ cfg: r.cfg || null, theme: r.theme || null, themeV: r.themeV || 0 }));
}
export function readPub() { try { return JSON.parse(store.get(K.pub) || 'null'); } catch (e) { return null; } }
export function canonicalRedirect() {
  try {
    if (!SITE || !SITE.siteUrl) return false;
    const want = new URL(SITE.siteUrl);
    if (want.protocol !== 'https:' || location.origin === want.origin) return false;
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return false;
    location.replace(want.origin + '/' + location.hash);
    return true;
  } catch (e) { return false; }
}
export async function refreshPublic() {
  try {
    const r = await call('apiPublic');
    savePub(r);
    Object.assign(CFG, r.cfg || {});
    $('[data-invite]').hidden = !CFG.needInvite;
    paintForgot();
    receiveTheme(r.theme, r.themeV);
  } catch (e) {
    const err = $('#login-form .form-err');
    if (err) err.textContent = errMsg(e) + (STATIC ? ' (' + API_HINT + ')' : '');
  }
}
