// 빠른 시작: 마지막으로 본 화면을 이 기기에 저장해 두고, 열자마자 표시
import { updateBadges } from './badges.js';
import { loadBootstrap } from './boot.js';
import { offStart } from './offline.js';
import { renderPresence } from './presence.js';
import { takePendingOpen } from './pwa.js';
import { isTemp, outboxStart } from '../compose/send.js';
import { takeShare } from '../compose/windows.js';
import { CFG, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { now } from '../core/time.js';
import { loadPos, posNow, savePos } from '../nav/position.js';
import { go, hashNow, openHash } from '../nav/router.js';
import { PLUG } from '../plugins/api.js';
import { receiveTheme } from '../theme/mine.js';

// 서버 답(보통 1~3초)을 기다리지 않고 저장해 둔 타임라인부터 그리고, 서버에서 받은 최신 내용으로 바꿉니다.
// 글 내용이 이 기기 브라우저에 그대로 남으므로 설정에서 끌 수 있고, 로그아웃하면 지웁니다.
export function fastStartOn() { return store.get(K.fastStart) !== '0'; }
export function tokenTag(t) {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
let snapTimer = 0;
export function saveSnap() {
  if (!fastStartOn() || !S.token || !S.me || !S.home || !S.home.loaded || S.refreshing) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(writeSnap, 1200);
}
// 저장을 기다리는 중에 페이지를 떠나면(새로고침·닫기·다른 앱으로) 바로 저장합니다
function flushSnap() {
  if (!snapTimer) return;
  clearTimeout(snapTimer);
  snapTimer = 0;
  writeSnap();
}
// 첫 쪽보다 아래를 보고 있었으면 그 자리까지 담아야 하므로, 저장할 것이 없어 보여도 홈에서는 한 번 더 저장합니다
function leaveSnap() {
  savePos();
  if (S.view && S.view.name === 'home' && S.home.loaded && !S.refreshing && S.homeAu === 'all') { clearTimeout(snapTimer); writeSnap(); } else flushSnap();
}
/** 화면을 떠날 때 저장합니다(시작할 때 한 번) */
export function watchSnapshot() {
  window.addEventListener('pagehide', leaveSnap);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaveSnap(); });
}
function writeSnap() {
  snapTimer = 0;
  if (!fastStartOn() || !S.token || !S.me || !S.home) return;
  const all = S.home.ids.filter(id => !isTemp(id));
  // 보던 자리가 첫 쪽보다 아래면 거기까지(최대 네 쪽) 함께 담아, 다시 열 때 그 자리에서 이어지게 합니다
  const page = CFG.pageSize || 40;
  const at = S.view && S.view.pk === 'home:all' ? posNow() : S.scroll['home:all'];
  const deep = at && at.id ? all.indexOf(at.id) + 10 : 0;
  const ids = all.slice(0, Math.min(page * 4, Math.max(page, deep)));
  const nids = ((S.notif && S.notif.ids.length ? S.notif : S.notifKeep || {}).ids || []).filter(id => !isTemp(id)).slice(0, 20);
  const r = {
    me: S.me, users: Array.from(S.users.values()), aus: Array.from(S.aus.values()), gone: S.gone || [],
    cfg: (() => { const c = Object.assign({}, CFG); delete c.openPost; delete c.publicRef; return c; })(), theme: S.theme, themeV: S.themeV,
    code: PLUG.list.map(pl => ({ id: pl.id, on: !PLUG.off.has(pl.id) })),
    media: S.media || null, // 끊긴 채 열어도 사진을 붙여 쓸 수 있게
    rev: S.rev, lastId: S.lastId, now: now(), hasMore: S.home.hasMore || S.home.ids.length > ids.length,
    posts: ids.map(id => S.posts.get(id)).filter(Boolean),
    savedThreads: Array.from(S.saved || []),
    pins: Array.from(S.pins || []), // 프로필에 고정한 글(몇 개뿐)
    heads: [...new Set(ids.map(id => (S.posts.get(id) || {}).rootId))].map(r => S.heads.get(r)).filter(h => h && S.posts.has(h.id)).map(h => ({ post: S.posts.get(h.id), n: h.n })),
    notif: { ids: nids, posts: nids.filter(id => ids.indexOf(id) < 0).map(id => S.posts.get(id)).filter(Boolean) },
  };
  const json = JSON.stringify({ v: 1, tag: tokenTag(S.token), at: Date.now(), r });
  if (json.length > 2e6) { clearSnap(); return; }
  store.set(K.snap, json);
}
export function readSnap() {
  if (!fastStartOn() || !S.token) return null;
  try {
    const s = JSON.parse(store.get(K.snap) || 'null');
    if (s && s.v === 1 && s.tag === tokenTag(S.token) && Date.now() - s.at < 30 * 864e5 && s.r && s.r.me && Array.isArray(s.r.posts)) return s;
  } catch (e) { /* 깨졌으면 무시 */ }
  return null;
}
export function clearSnap() { clearTimeout(snapTimer); store.del(K.snap); store.del(K.pos); }
export function setRefreshing(on) {
  S.refreshing = !!on;
  const bar = $('#sync-bar');
  if (bar) bar.hidden = !on;
}
/** 저장해 둔 화면을 바로 그립니다. 서버 답이 오면 boot(false, true)가 최신으로 바꿉니다 */
export function showFromSnap(s) {
  // 알림·주소로 바로 들어온 글은 저장해 둔 설정을 입히기 전에 먼저 챙깁니다
  const hash = STATIC ? hashNow() : (CFG.openPost ? '#/post/' + CFG.openPost : '');
  CFG.openPost = 0;
  loadBootstrap(s.r);
  if (s.r.notif && s.r.notif.ids) { ingest(s.r.notif.posts); S.notifKeep = { ids: s.r.notif.ids, hasMore: false, cursor: 0 }; }
  loadPos();
  receiveTheme(s.r.theme, s.r.themeV); // 내 꾸미기는 저장해 둔 화면보다 따로 적어 둔 것(K.mine)이 최신
  $('#auth').hidden = true;
  $('#shell').hidden = false;
  $('#boot').hidden = true;
  setRefreshing(true);
  updateBadges();
  renderPresence();
  S.stack = [];
  S.view = null;
  openBootHash(hash);
  takePendingOpen();
  outboxStart();
    offStart();
  takeShare();
}
/** 처음 열 때: 홈을 깔고, 알림·주소로 바로 들어온 글이면 그 위에 엽니다(뒤로 가기 → 홈).
 *  새로 고침이면 이 칸 그대로 그 화면만(기록 칸이 늘지 않게) */
export function openBootHash(hash) {
  const deep = !!(hash && hash !== '#/');
  const reload = STATIC && !!(history.state && history.state.rp);
  go('home', {}, { root: true, noHistory: deep && reload, restore: true });
  if (!deep) return;
  if (!openHash(hash, reload ? { histReplace: true, restore: true } : {})) go('home', {}, { root: true });
  S.notifOpen = { hash, at: Date.now() };
}
