// 처음 자료 받기와 화면 열기
import { logoutLocal, showAuth } from './auth.js';
import { updateBadges } from './badges.js';
import { renderNotice } from './notice.js';
import { offStart } from './offline.js';
import { renderPresence } from './presence.js';
import { refreshPublic, savePub, takePendingOpen } from './pwa.js';
import { clearSnap, openBootHash, readSnap, saveSnap, setRefreshing, showFromSnap } from './snapshot.js';
import { checkUpdate } from './update.js';
import { outboxKeep, outboxStart } from '../compose/send.js';
import { takeShare } from '../compose/windows.js';
import { setAus } from '../core/aus.js';
import { API_HINT, CF, CFG, SITE, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { addSorted, ARCH_BASE, newerId } from '../core/feed-ids.js';
import { ingest, setUsers } from '../core/ingest.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { toast } from '../core/ui.js';
import { isMine, setBot, setGone, setNpcs } from '../core/users.js';
import { addHeads } from '../feed/list.js';
import { repaintUsers, schedulePoll } from '../live/poll.js';
import { liveStart } from '../live/socket.js';
import { keepPos, NEAR_TOP, posNow } from '../nav/position.js';
import { go, hashNow } from '../nav/router.js';
import { syncPush } from '../notify/push.js';
import { setPlugins } from '../plugins/manage.js';
import { pluginStart } from '../plugins/pages.js';
import { setCodeState } from '../plugins/runtime.js';
import { paintBookmark, paintPin } from '../post/actions.js';
import { renderThemeForm } from '../theme/editor.js';
import { ensureBrandIcons } from '../theme/icons.js';
import { isThemeEditor, receiveTheme } from '../theme/mine.js';
import { homeList, loadHomeFilter, renderAuTabs, renderHomeFeed, showNewPill } from '../view/home.js';
import { renderThreadList } from '../view/thread.js';
import { updateThreadTarget } from '../view/thread-composer.js';

export function loadBootstrap(r, merge) {
  S.me = r.me;
  S.usersSig = '';
  setUsers(r.users);
  S.botSig = '';
  setBot(r.bot);
  setGone(r.gone);
  setCodeState(r.code || []);
  S.plugRev = r.plugRev || {};
  S.media = r.media || null; // 글에 이미지 첨부(GitHub판): { max, store, pref, r2, drive }
  const hadThemes = JSON.stringify(S.plugins || []);
  S.pluginsSig = '';
  setPlugins(r.plugins || []);
  // 저장해 둔 화면으로 먼저 열었으면, 받은 플러그인 테마로 꾸미기 프리셋을 다시 그립니다
  if (hadThemes !== JSON.stringify(S.plugins) && S.view && isThemeEditor(S.view.name) && S.themeDraft && $('#theme-form')) renderThemeForm();
  S.ausSig = '';
  setAus(r.aus || []);
  S.npcsSig = '';
  setNpcs(r.npcs || []);
  S.sched = r.sched || { wait: 0, fail: 0 };
  if (!merge) { S.lists = {}; S.auNew = new Set(); }
  if (r.cfg) Object.assign(CFG, r.cfg);
  savePub(r);
  S.me = S.users.get(r.me.id) || r.me;
  S.rev = r.rev;
  S.lastId = r.lastId;
  S.skew = r.now - Date.now();
  if (!merge) { S.posts.clear(); S.kids.clear(); S.heads.clear(); S.thFull.clear(); }
  ingest(r.posts);
  addHeads(r.heads);
  S.home = { ids: r.posts.map(p => p.id), hasMore: r.hasMore, loading: false, loaded: true };
  outboxKeep();
  const saved = store.get(K.notifRead(S.me.id));
  S.notifRead = saved == null ? S.lastId : Number(saved);
  if (saved == null) store.set(K.notifRead(S.me.id), S.notifRead);
  // 가져온 글(옛 멘션)은 알림으로 세지 않습니다
  S.unread = r.posts.filter(p => !isMine(p) && p.id < ARCH_BASE() && p.mentions.indexOf(S.me.id) >= 0 && p.id > S.notifRead).length;
  S.bookmarks = new Set(r.bookmarks || []);
  S.saved = new Set(r.savedThreads || []);
  S.pins = new Set(r.pins || []);
  S.locked = Number(r.locked) || 0; // 관리 계정이 사이트를 잠금(GitHub판)
  S.pwTemp = !!r.pwTemp;            // 관리 계정이 만든 임시 비밀번호로 들어옴
  renderNotice();
}

/** 저장해 둔 홈을 첫 쪽보다 깊이 보고 있었으면, 새로 받은 첫 쪽과 맞닿을 때까지(최대 세 쪽) 이어 받아 보던 글이 사라지지 않게 합니다 */
async function fillHome(old) {
  const L = S.home;
  const pos = S.want && S.want.view === S.view ? S.want.pos : S.view && S.view.pk === 'home:all' ? posNow() : S.scroll['home:all'];
  const id = pos && pos.id;
  if (!id || old.ids.indexOf(id) < 0) return;
  for (let i = 0; i < 3 && L.hasMore && L.ids.length; i++) {
    const oldest = L.ids[L.ids.length - 1];
    if (!newerId(oldest, id)) break;
    let r;
    try { r = await call('apiTimeline', S.token, oldest, null); } catch (e) { return; }
    if (S.home !== L) return;
    ingest(r.posts);
    addHeads(r.heads);
    r.posts.forEach(p => addSorted(L.ids, p.id));
    L.hasMore = r.hasMore;
  }
}
export async function boot(isNew, refresh) {
  const r = await call('apiBootstrap', S.token, STATIC ? { siteUrl: SITE.siteUrl || '', origin: location.origin + '/' } : null);
  if (refresh && S.me && S.me.id === r.me.id && !$('#shell').hidden) {
    const seen = S.lastId;
    const old = S.home;
    // 저장해 둔 화면을 보여 주던 중: 화면을 새로 열지 않고 내용만 최신으로(스크롤·쓰던 글 그대로)
    const sigBefore = S.usersSig + '\n' + S.ausSig;
    loadBootstrap(r, true);
    const peopleChanged = S.usersSig + '\n' + S.ausSig !== sigBefore;
    receiveTheme(r.theme, r.themeV, r.myTheme);
    await fillHome(old);
    if (!S.me) return; // 이어 받는 사이 로그아웃
    setRefreshing(false);
    updateBadges();
    renderPresence();
    const v = S.view;
    if (v && v.name === 'home') {
      renderAuTabs();
      if (!homeList().loaded) loadHomeFilter();
      else {
        keepPos(renderHomeFeed);
        // 저장해 둔 화면을 보는 동안 위에 새로 온 글
        const n = S.home.ids.filter(id => id > seen && id < ARCH_BASE() && !isMine(S.posts.get(id))).length;
        if (n && window.scrollY > NEAR_TOP) { S.newCount = n; showNewPill(); }
      }
    } else if (v && v.name === 'thread') { renderThreadList(); updateThreadTarget(); }
    // 프로필 화면 등: 저장해 둔 뒤 이름·소개·프로필 항목·구분이 바뀌었으면 다시 그립니다
    else if (peopleChanged && v && v.name === 'aus' && $('#modal').hidden) go('aus', {}, { replace: true, restore: true, noHistory: true });
    else if (peopleChanged) repaintUsers();
    // 저장해 둔 화면에는 북마크·고정 표시가 없으므로 보이는 단추를 맞춥니다
    $$('#view [data-act="bookmark"][data-id]').forEach(b => paintBookmark(+b.dataset.id));
    $$('#view [data-act="pin"][data-id]').forEach(b => paintPin(+b.dataset.id));
    schedulePoll(300);
    liveStart();
    pluginStart();
    if (STATIC) { setTimeout(syncPush, 2500); setTimeout(ensureBrandIcons, 4000); setTimeout(checkUpdate, 3000); }
    saveSnap();
    return;
  }
  setRefreshing(false);
  loadBootstrap(r);
  receiveTheme(r.theme, r.themeV, r.myTheme);
  $('#auth').hidden = true;
  $('#shell').hidden = false;
  $('#boot').hidden = true;
  updateBadges();
  renderPresence();
  S.stack = [];
  S.view = null;
  const hash = STATIC ? hashNow() : (CFG.openPost ? '#/post/' + CFG.openPost : '');
  CFG.openPost = 0;
  if (isNew) go('settings', { onboarding: true }, { root: true });
  else {
    openBootHash(hash);
    takePendingOpen();
    outboxStart();
    offStart();
    takeShare();
  }
  schedulePoll(500);
  liveStart();
  pluginStart();
  if (STATIC) { setTimeout(syncPush, 2500); setTimeout(ensureBrandIcons, 4000); setTimeout(checkUpdate, 3000); }
  saveSnap();
}

export async function bootOrAuth(retry) {
  if (!S.token) { showAuth(); if (STATIC) refreshPublic(); return; }
  let shown = !!retry;
  if (!retry) {
    const snap = readSnap();
    if (snap) {
      try { showFromSnap(snap); shown = true; } catch (e) { clearSnap(); console.warn('snap', e); }
    }
  }
  try {
    await boot(false, shown);
  } catch (e) {
    if (isAuthErr(e)) { logoutLocal(); if (STATIC) refreshPublic(); return; }
    if (shown) {
      // 서버에 닿지 않으면 저장해 둔 화면을 그대로 두고 조금 뒤 다시 시도합니다
      setRefreshing(false);
      S.bootRetry = (S.bootRetry || 0) + 1;
      if (S.bootRetry === 1) toast('서버에 연결하지 못해 저장된 화면을 표시하고 있습니다. 잠시 후 다시 시도합니다.');
      setTimeout(() => { if (S.token) { setRefreshing(true); bootOrAuth(true); } }, Math.min(60000, 5000 * S.bootRetry));
      return;
    }
    $('#boot').innerHTML = `<div style="text-align:center;padding:24px"><p>${esc(errMsg(e))}</p>` +
      (STATIC ? '<p class="hint-line">' + (CF ? '계속 연결되지 않으면 ' + API_HINT + '.' : '계속 연결되지 않으면 config.js의 Apps Script 주소와 배포의 ‘액세스 권한: 모든 사용자’를 확인하세요.') + '</p>' : '') +
      '<button type="button" class="btn" data-act="retry">다시 시도</button></div>';
  }
}
