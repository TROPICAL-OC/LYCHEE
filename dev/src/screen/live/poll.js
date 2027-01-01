// @ts-check
// 바뀐 글 받기(주기적 확인)와 화면에 반영
import { expired } from '../app/auth.js';
import { updateBadges } from '../app/badges.js';
import { loadBootstrap } from '../app/boot.js';
import { setLocked } from '../app/notice.js';
import { offOn, offTouch } from '../app/offline.js';
import { renderPresence } from '../app/presence.js';
import { saveSnap } from '../app/snapshot.js';
import { forgetArchive } from '../archive/imported.js';
import { setSchedCounts } from '../compose/schedule.js';
import { isTemp } from '../compose/send.js';
import { setAus } from '../core/aus.js';
import { CFG, SITE, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { addSorted, ARCH_BASE, feedable, homeable, newerId, removeId } from '../core/feed-ids.js';
import { ingest, setUsers } from '../core/ingest.js';
import { call, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { BOT_ID, isMine, setBot, setGone, setNpcs } from '../core/users.js';
import { addHeads, feedCtx, feedIds, linkLines, placePost } from '../feed/list.js';
import { appendPosts } from '../feed/more.js';
import { LIVE, liveWanted } from './socket.js';
import { go } from '../nav/router.js';
import { clearShownNotifs } from '../notify/shown.js';
import { setPlugins } from '../plugins/manage.js';
import { notePlugRev, setCodeState } from '../plugins/runtime.js';
import { postHTML } from '../post/card.js';
import { renderGoneList } from '../settings/gone.js';
import { renderNpcMgr } from '../settings/npc.js';
import { renderThemeForm } from '../theme/editor.js';
import { isThemeEditor, receiveTheme } from '../theme/mine.js';
import { renderBmList } from '../view/bookmarks.js';
import { homeList, inHomeFilter, renderAuTabs, showNewPill } from '../view/home.js';
import { isNotifHidden, markNotifsRead, renderNotifList, renderTodoList, todoAfterMyPost } from '../view/notifications.js';
import { profMatch, renderProfList } from '../view/profile.js';
import { renderThreadAu, renderThreadList } from '../view/thread.js';
import { renderThreadComposer, updateThreadTarget } from '../view/thread-composer.js';

/** 안 보고 있을 때(다른 탭·화면 꺼짐)는 확인을 쉽니다. 다시 보면 visibilitychange에서 한 번 확인하고 이어 갑니다 */
export function pollPaused() { return S.refreshing || (document.hidden && !(Number(CFG.pollHiddenMs) > 0)); }
export function schedulePoll(delay) {
  clearTimeout(S.pollTimer);
  if (!S.token || !S.me || pollPaused()) return;
  S.pollTimer = setTimeout(poll, delay);
}
// 실시간 연결을 쓰는 사이트에서 연결만 끊겨 있으면, 바뀐 것이 없는 동안 확인 간격을 2초에서 30초(livePollMs)까지 늘립니다.
// 바뀐 것이 오거나, 화면을 다시 보거나, 연결이 방금 끊겼으면 다시 2초부터. 다시 연결되면 그 자리에서 한 번 받습니다(socket.js)
let idle = 0;
/** 지금 바로 확인하고 간격도 처음부터 */
export function pollNow() { idle = 0; schedulePoll(0); }
function pollGap() {
  const slow = CFG.livePollMs || 30000;
  if (document.hidden) return CFG.pollHiddenMs;
  if (LIVE.on) return slow;
  return liveWanted() ? Math.min(CFG.pollMs * Math.pow(1.5, idle), slow) : CFG.pollMs;
}
export async function poll() {
  if (!S.token || !S.me || pollPaused()) return;
  // 받는 중에 또 바뀌었다는 신호가 오면, 지금 것이 끝난 뒤 곧바로 한 번 더 받습니다(그 사이 바뀐 것을 놓치지 않게)
  if (S.polling) { S.pollAgain = true; return; }
  S.polling = true;
  S.pollAgain = false;
  let more = false;
  try {
    const rev = S.rev;
    const r = await call('apiPoll', S.token, S.lastId, S.rev, null, S.themeV, !document.hidden);
    more = await applyPoll(r);
    S.pollFails = 0;
    idle = S.rev !== rev || r.resync ? 0 : idle + 1;
  } catch (e) {
    S.polling = false;
    if (isAuthErr(e)) { expired(); return; }
    S.pollFails++;
    console.warn('poll', e);
  }
  S.polling = false;
  const again = S.pollAgain;
  S.pollAgain = false;
  schedulePoll(more || (again && !S.pollFails) ? 250 : Math.min(pollGap() * Math.pow(2, S.pollFails), 60000));
}

async function applyPoll(r) {
  S.skew = r.now - Date.now();
  receiveTheme(r.theme, r.themeV, r.myTheme);
  if (r.plugRev) notePlugRev(r.plugRev);
  if (r.resync) { await resync(); return false; }
  let usersChanged = false;
  if (r.users) usersChanged = setUsers(r.users);
  if (r.bot && setBot(r.bot)) usersChanged = true;
  if (r.gone && setGone(r.gone)) { usersChanged = true; renderGoneList(); }
  // 플러그인 테마가 바뀌면 꾸미기 화면의 프리셋도 다시 그립니다(고치던 내용은 S.themeDraft에 그대로)
  if (r.code && setCodeState(r.code)) usersChanged = true;
  if (r.plugins && setPlugins(r.plugins) && S.view && isThemeEditor(S.view.name) && S.themeDraft && $('#theme-form')) renderThemeForm();
  if (r.npcs && setNpcs(r.npcs)) {
    usersChanged = true;
    if ($('.npc-mgr')) renderNpcMgr();
    if (S.thread && S.thread.ctx) S.thread.ctx.recallNpc();
  }
  if (r.sched) setSchedCounts(r.sched);
  if (r.aus && setAus(r.aus)) {
    usersChanged = true;
    if (S.view && S.view.name === 'aus' && $('#modal').hidden) go('aus', {}, { replace: true, restore: true, noHistory: true });
    else if (S.view && S.view.name === 'home') renderAuTabs();
    else if (S.view && S.view.name === 'thread') renderThreadAu();
  }
  if (r.locked != null) setLocked(r.locked);
  if (r.lastId != null) S.lastId = Math.max(S.lastId, r.lastId);
  if (r.rev != null) S.rev = r.rev;
  if ((r.posts && r.posts.length) || (r.updated && r.updated.length)) applyChanges(r.posts || [], r.updated || [], r.heads);
  if (usersChanged) { repaintUsers(); renderPresence(); }
  if ((r.posts && r.posts.length) || (r.updated && r.updated.length) || usersChanged) saveSnap();
  return !!r.more;
}

export function applyChanges(fresh, upd, heads) {
  const brandNew = fresh.filter(p => !S.posts.has(p.id));
  // 첫 글을 따로 받아 둔 타래의 글 수 맞추기(서버가 heads를 주면 그 값으로)
  const count = (p, d) => { const h = !isTemp(p.id) && S.heads.get(p.rootId); if (h) h.n += d; };
  brandNew.forEach(p => { if (!p.deleted) count(p, 1); });
  upd.forEach(p => { const old = S.posts.get(p.id); if (p.deleted && !(old && old.deleted)) count(p, -1); });
  ingest(fresh);
  ingest(upd);
  addHeads(heads);
  const isNew = new Set(fresh.map(p => p.id));
  fresh.forEach(p => { if (!p.deleted) addSorted(S.home.ids, p.id); });
  upd.forEach(p => { if (p.deleted) { removeId(S.home.ids, p.id); if (S.pins) S.pins.delete(p.id); } });
  upd.forEach(p => fitImported(S.home, p, () => true));
  // 세계관별 목록(불러온 것만): 새 글은 맞는 목록에, 세계관이 바뀐 글은 옮깁니다
  Object.keys(S.lists).forEach(k => {
    const L = S.lists[k];
    if (!L.loaded) return;
    fresh.concat(upd).forEach(p => {
      if (p.id > ARCH_BASE() && !p.pending) { fitImported(L, p, q => (q.au || 0) === Number(k)); return; }
      if (p.deleted || (p.au || 0) !== Number(k)) { removeId(L.ids, p.id); return; }
      // 고치거나 마음을 찍은 옛 글은 받아 둔 범위 안일 때만(범위 밖의 글이 끼면 순서와 이어 받는 자리가 어긋남)
      const last = L.ids[L.ids.length - 1];
      if (isNew.has(p.id) || !L.hasMore || last == null || newerId(p.id, last)) addSorted(L.ids, p.id);
    });
  });
  if (fresh.concat(upd).some(p => p.id > ARCH_BASE() || p.rootId > ARCH_BASE())) forgetArchive();
  const incoming = brandNew.filter(p => !p.deleted && !isMine(p));
  incoming.forEach(p => { if (!inHomeFilter(p)) S.auNew.add(p.au || 0); });
  if (S.view && S.view.name !== 'home') S.awayNew += incoming.filter(p => inHomeFilter(p) && p.id < ARCH_BASE()).length;
  incoming.forEach(p => {
    if (p.id < ARCH_BASE() && p.mentions.indexOf(S.me.id) >= 0 && p.id > S.notifRead) S.unread++;
  });
  updateBadges();
  if (S.saved && S.saved.size && offOn()) offTouch([...new Set(fresh.concat(upd).filter(p => !p.pending).map(p => p.rootId || p.id))].filter(r => S.saved.has(r)), 15000);
  patchView(fresh, upd, incoming);
}
/** 가져온 글(고친 글로 받음): 홈·구분 목록에서 받아 둔 범위 안이면 넣고, 지웠거나 보이지 않을 글이면 뺍니다(GitHub판) */
function fitImported(L, p, match) {
  if (!L || !L.ids || !CFG.importFeed || p.pending) return;
  // 사이트 글: 관리 계정이 숨겼다가 다시 보이게 한 글만(목록에 없고 지금은 보이는 글) 받아 둔 범위 안이면 다시 넣습니다
  if (p.id < ARCH_BASE() && (p.deleted || L.ids.indexOf(p.id) >= 0)) return;
  if (p.deleted || !homeable(p) || !match(p)) { removeId(L.ids, p.id); return; }
  const last = L.ids[L.ids.length - 1];
  if (!L.hasMore || last == null || newerId(p.id, last)) addSorted(L.ids, p.id);
}
function patchView(fresh, upd, incoming) {
  const v = S.view;
  if (!v) return;
  const freshIds = new Set(fresh.map(p => p.id));
  const all = fresh.concat(upd).sort((a, b) => a.id - b.id);
  if (!all.length) return;

  if (v.name === 'home') {
    const feed = $('#feed');
    if (!feed) return;
    const y0 = window.scrollY;
    const h0 = document.documentElement.scrollHeight;
    // 보고 있던 글(화면 맨 위에 걸친 글)의 자리를 기억해 두었다가, 타래 묶음이 자리를 바꿔도 그 글이 그대로 보이게 합니다
    const anchor = y0 > 120 ? $$(':scope > .post', feed).find(el => el.getBoundingClientRect().bottom > 0) : null;
    const anchorTop = anchor ? anchor.getBoundingClientRect().top : 0;
    const L = homeList();
    if (!L.loaded) return;
    const inList = new Set(feedIds(L));
    all.forEach(p => {
      if (p.deleted || !inList.has(p.id)) { const el = feed.querySelector(`:scope > .post[data-id="${p.id}"]`); if (el) el.remove(); }
      else placePost(feed, p, 'desc', true);
    });
    // 새로 붙은 첫 글은 넣고, 남은 글이 없어진 타래의 첫 글은 뺍니다
    $$(':scope > .post', feed).forEach(el => { if (!inList.has(+el.dataset.id)) el.remove(); });
    if (inList.size) appendPosts('#feed', [...inList]);
    incoming = incoming.filter(p => inList.has(p.id));
    renderAuTabs();
    // 답글이 달리면 부모 글의 '타래 보기' 숫자도 바뀝니다
    fresh.forEach(p => { if (p.replyToId && S.posts.has(p.replyToId)) placePost(feed, S.posts.get(p.replyToId), 'desc', false); });
    linkLines(feed);
    if (!feed.querySelector('.post')) feed.innerHTML = emptyHTML('아직 작성된 글이 없습니다.', '글 작성 시 상대의 화면에도 바로 나타납니다.');
    if (y0 > 120) {
      const kept = anchor ? feed.querySelector(`:scope > .post[data-id="${anchor.dataset.id}"]`) : null;
      if (kept) window.scrollTo(0, window.scrollY + (kept.getBoundingClientRect().top - anchorTop));
      else window.scrollTo(0, y0 + (document.documentElement.scrollHeight - h0));
      if (incoming.length) { S.newCount += incoming.length; showNewPill(); }
    }
    return;
  }
  if (v.name === 'thread' && S.thread) {
    const rootId = S.thread.rootId;
    let changed = false;
    all.forEach(p => {
      if (p.rootId === rootId) { if (S.thread.ids.indexOf(p.id) < 0) S.thread.ids.push(p.id); changed = true; }
    });
    if (!changed) return;
    clearShownNotifs();
    const rootPost = S.posts.get(rootId);
    if (rootPost && (rootPost.au || 0) !== (S.thread.au || 0)) {
      S.thread.au = rootPost.au || 0;
      renderThreadAu();
      renderThreadComposer();
    }
    const nearBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 260;
    renderThreadList();
    updateThreadTarget();
    if (nearBottom && incoming.some(p => p.rootId === rootId)) {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    }
    return;
  }
  if (v.name === 'profile' && S.prof && S.prof.loaded) {
    let changed = false;
    if (S.prof.pins) all.forEach(p => {
      if (S.prof.pins.indexOf(p.id) < 0) return;
      if (p.deleted || (S.prof.au != null && (p.au || 0) !== S.prof.au)) removeId(S.prof.pins, p.id);
      changed = true;
    });
    all.forEach(p => {
      if (p.userId !== S.prof.uid) return;
      if (S.prof.au != null && (p.au || 0) !== S.prof.au) { changed = removeId(S.prof.ids, p.id) || changed; return; }
      if (p.deleted || !feedable(p) || !profMatch(p, S.prof.tab)) changed = removeId(S.prof.ids, p.id) || changed;
      // 새 글이거나, 고쳐서 링크가 생긴 글·가져온 글(받아 둔 범위 안)이면 넣습니다
      else if (freshIds.has(p.id) || !S.prof.cursor || newerId(p.id, S.prof.cursor)) changed = addSorted(S.prof.ids, p.id) || changed;
      else changed = S.prof.ids.indexOf(p.id) >= 0 || changed;
    });
    if (changed) renderProfList();
    return;
  }
  if (v.name === 'notifs' && S.notif) {
    let changed = false;
    all.forEach(p => {
      const forMe = !p.deleted && !isMine(p) && p.mentions.indexOf(S.me.id) >= 0 && !isNotifHidden(p.id);
      if (forMe && freshIds.has(p.id)) { if (S.notif.ids.indexOf(p.id) < 0) { S.notif.ids.unshift(p.id); changed = true; } }
      else if (S.notif.ids.indexOf(p.id) >= 0) { if (!forMe) removeId(S.notif.ids, p.id); changed = true; }
    });
    if (changed) { renderNotifList(); markNotifsRead(Math.max(0, ...S.notif.ids.filter(id => id < ARCH_BASE()))); }
  }
  // 답하지 않은 멘션: 새로 온 멘션은 위에, 내가 쓴 글은 같은 타래의 그 전 멘션을 뺌
  if (S.todo && CFG.unanswered) {
    let n = 0;
    all.forEach(p => {
      if (!freshIds.has(p.id) || p.deleted) return;
      if (isMine(p)) { todoAfterMyPost(p); return; }
      if (p.userId !== BOT_ID && p.mentions.indexOf(S.me.id) >= 0 && S.todo.ids.indexOf(p.id) < 0) { S.todo.ids.unshift(p.id); S.todo.total++; n++; }
    });
    if (n) renderTodoList();
  }
  if (v.name === 'bookmarks' && S.bm) {
    if (all.some(p => S.bm.ids.indexOf(p.id) >= 0)) renderBmList();
  }
}

/** 프로필(이름·색·사진)이 바뀌면 보이는 글을 다시 그립니다. 쓰던 글은 그대로 둡니다 */
export function repaintUsers() {
  const v = S.view;
  if (!v) return;
  if (v.name === 'profile') { go('profile', v.params, { replace: true, restore: true }); return; }
  $$('#view .post[data-id]').forEach(el => {
    if (el.closest('#pf-preview, .imp-sample')) return;
    const p = S.posts.get(+el.dataset.id);
    if (p) el.outerHTML = postHTML(p, feedCtx(el.parentElement));
  });
  if (v.name === 'thread') renderThreadList();
  else $$('#view .feed').forEach(linkLines);
}

async function resync() {
  try {
    const r = await call('apiBootstrap', S.token, STATIC ? { siteUrl: SITE.siteUrl || '', origin: location.origin + '/' } : null);
    loadBootstrap(r);
    if (S.view) go(S.view.name, S.view.params, { replace: true, restore: true, noHistory: true });
  } catch (e) { handleErr(e, true); }
}
