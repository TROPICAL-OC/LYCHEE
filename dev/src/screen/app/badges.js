// 안 읽음 숫자: 메뉴, 앱 아이콘, 서비스 워커에 알려 주는 값
import { API_BASE, CF, CFG, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';

/** 검색 메뉴: 서버가 검색을 지원할 때만(휴대폰은 화면 위의 돋보기, 검색 화면에서는 숨김) */
export function syncSearchNav() {
  $$('.rail .nav[data-nav="search"]').forEach(n => { n.hidden = !CFG.search; });
  $$('.top-search').forEach(n => { n.hidden = !CFG.search || !S.me || !!(S.view && S.view.name === 'search'); });
}
/** 서비스 워커가 볼 수 있게 적어 두는 작은 기록(lychee-meta). null이면 지움 */
function setSwMeta(k, v) {
  if (!STATIC || !('caches' in window)) return;
  caches.open('lychee-meta').then(c => (v == null ? c.delete(k) : c.put(k, new Response(JSON.stringify(v))))).catch(() => {});
}
/** 홈 화면 앱 아이콘의 안 읽음 숫자(아이폰·컴퓨터. 안드로이드는 알림이 오면 저절로 점이 붙음) */
let appCount = -1;
export function setAppCount(n) {
  if (!CF || n === appCount) return;
  appCount = n;
  setSwMeta('badge', { n });
  try { const p = n ? navigator.setAppBadge && navigator.setAppBadge(n) : navigator.clearAppBadge && navigator.clearAppBadge(); if (p) p.catch(() => {}); } catch (e) { /* 지원하지 않음 */ }
}
let swToken = '';
/** 로그아웃: 알림의 [마음] 단추용 로그인 값을 지웁니다 */
export function forgetSwAuth() {
  swToken = '';
  setSwMeta('auth', null);
}
export function updateBadges() {
  if (S.me) {
    setAppCount(S.unread || 0);
    if (CF && S.token && swToken !== S.token) { swToken = S.token; setSwMeta('auth', { token: S.token, api: API_BASE + '/api' }); } // 알림의 [마음] 단추용
  }
  syncSearchNav();
  $$('.nav[data-nav="notifs"] .badge').forEach(b => {
    b.hidden = !S.unread;
    b.textContent = S.unread > 99 ? '99+' : String(S.unread);
  });
  // 예약된 글: 예약이 있을 때만 메뉴에 보이고, 못 올린 글 수를 빨간 표로
  const sc = S.sched || { wait: 0, fail: 0 };
  $$('.rail .nav[data-nav="scheduled"]').forEach(n => {
    n.hidden = !(CFG.schedule && (sc.wait + sc.fail > 0 || (S.view && S.view.name === 'scheduled')));
    const b = $('.badge', n);
    if (b) { b.hidden = !sc.fail; b.textContent = String(sc.fail || ''); }
  });
}
