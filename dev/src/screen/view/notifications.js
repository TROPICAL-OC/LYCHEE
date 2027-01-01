// 알림과 답하지 않은 멘션
import { updateBadges } from '../app/badges.js';
import { saveSnap } from '../app/snapshot.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { addSorted, ARCH_BASE, newerId, removeId } from '../core/feed-ids.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { nf } from '../core/text.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { isMine } from '../core/users.js';
import { cachedIds, listLoading, renderIdList } from '../feed/list.js';
import { keepPos } from '../nav/position.js';
import { confirmBox } from '../ui/modal.js';

export function markNotifsRead(maxId) {
  S.notifRead = Math.max(S.notifRead, maxId || 0, S.lastId);
  store.set(K.notifRead(S.me.id), S.notifRead);
  S.unread = 0;
  updateBadges();
}
/** 알림창에서 삭제한 알림(서버가 기준, 여기 것은 서버 답을 받기 전 잠깐 보이지 않게 하는 용도) */
// 알림창에서 지운 알림: 이 기기에 적어 두어, 새로 열 때 서버 답이 오기 전에도 보이지 않게 합니다
// (저장소는 글자만 담으므로 JSON으로 넣고 꺼냅니다)
function notifHidden() {
  let h = null;
  try { h = JSON.parse(store.get(K.notifHide(S.me.id)) || 'null'); } catch (e) { h = null; }
  return h && typeof h === 'object' ? { before: Number(h.before) || 0, ids: Array.isArray(h.ids) ? h.ids.map(Number) : [] } : { before: 0, ids: [] };
}
export function isNotifHidden(id) {
  const h = notifHidden();
  return id <= h.before || h.ids.indexOf(id) >= 0;
}
function saveNotifHidden(h) { h.ids = h.ids.slice(-300); store.set(K.notifHide(S.me.id), JSON.stringify(h)); }
export async function hideNotif(id) {
  if (!S.notif) return;
  const h = notifHidden();
  if (h.ids.indexOf(id) < 0) h.ids.push(id);
  saveNotifHidden(h);
  removeId(S.notif.ids, id);
  renderNotifList();
  try {
    await call('apiHideNotification', S.token, id);
    toast('알림을 삭제했습니다.');
  } catch (e) {
    const h2 = notifHidden();
    h2.ids = h2.ids.filter(x => x !== id);
    saveNotifHidden(h2);
    if (S.notif && S.posts.has(id)) { addSorted(S.notif.ids, id); renderNotifList(); }
    handleErr(e);
  }
}
export async function clearNotifs() {
  if (!S.notif || !S.notif.ids.length) return;
  if (!(await confirmBox('알림을 모두 삭제하시겠습니까? 글은 삭제되지 않습니다.', '모두 삭제'))) return;
  try {
    await call('apiClearNotifications', S.token);
    saveNotifHidden({ before: Math.max(S.lastId || 0, S.notif.ids[0] || 0), ids: [] });
    S.notif.ids = [];
    S.notif.hasMore = false;
    renderNotifList();
    toast('알림을 모두 삭제했습니다.');
  } catch (e) { handleErr(e); }
}
// 알림: [알림](멘션·답글, 쓴 시각 순, 가져온 글 포함)과 [답하지 않은 멘션](같은 타래에 그 뒤로 글을 쓰거나 마음을 찍거나 ×로 빼면 사라짐)
const notifTab = () => (CFG.unanswered && store.get(K.notifTab) === 'todo' ? 'todo' : 'all');
export function renderNotifs(el) {
  const tab = notifTab();
  el.innerHTML = (CFG.unanswered ? `<div class="notif-tabs" role="tablist" aria-label="알림 종류">
      <button type="button" role="tab" data-act="notif-tab" data-tab="all" aria-selected="${tab === 'all'}">알림</button>
      <button type="button" role="tab" data-act="notif-tab" data-tab="todo" aria-selected="${tab === 'todo'}">답하지 않은 멘션 <span class="notif-todo-n" id="todo-n"></span></button>
    </div>` : '') +
    `<div class="list-tools">${tab === 'todo' ? '<span class="hint-line">같은 타래에 그 뒤로 글을 쓰거나, 마음을 찍거나, ×로 빼면 사라집니다.</span><button type="button" class="btn btn-sm" data-act="todo-clear">모두 비우기</button>' : '<button type="button" class="btn btn-sm" data-act="notif-clear">알림 모두 삭제</button>'}</div>` +
    `<div class="feed" id="${tab === 'todo' ? 'qlist' : 'nlist'}"><div class="loading">불러오는 중…</div></div><div class="feed-more" id="${tab === 'todo' ? 'qmore' : 'nmore'}"></div>`;
  const myView = S.view;
  markNotifsRead(0);
  if (tab === 'todo') { loadTodo(myView); return; }
  const last = S.notif && S.notif.ids.length ? S.notif : S.notifKeep || { ids: [], hasMore: false, cursor: 0 };
  S.notif = { ids: [], hasMore: false, cursor: 0 };
  const meId = S.me.id;
  // 마지막으로 본 알림 목록 위에, 그 뒤로 받아 둔 멘션을 얹어 먼저 보여 줍니다
  const lastIds = last.ids.filter(id => S.posts.has(id) && !isNotifHidden(id));
  const got = cachedIds(p => p.userId !== meId && p.id < ARCH_BASE() && (p.mentions || []).indexOf(meId) >= 0 && !isNotifHidden(p.id));
  const prov = lastIds.length ? got.filter(id => lastIds.indexOf(id) < 0 && newerId(id, lastIds[0])).concat(lastIds) : got;
  if (prov.length) { S.notif.ids = prov; renderNotifList(); listLoading('#nlist', true); }
  if (CFG.unanswered) refreshTodoCount();
  call('apiNotifications', S.token, 0).then(r => {
    if (S.view !== myView) return;
    ingest(r.posts);
    Object.assign(S.notif, joinPages({ ids: r.posts.map(p => p.id), hasMore: r.hasMore, cursor: r.cursor }, last));
    keepPos(() => { listLoading('#nlist', false); renderNotifList(); });
    saveSnap();
    // 읽음 표시는 사이트 글 번호로만(가져온 글은 번호가 따로라 섞지 않음)
    markNotifsRead(Math.max(0, ...r.posts.filter(p => p.id < ARCH_BASE()).map(p => p.id)));
  }).catch(e => {
    if (S.view === myView) { if (prov.length) listLoading('#nlist', false); else $('#nlist').innerHTML = emptyHTML(errMsg(e)); }
    handleErr(e, true);
  });
}
/** 새로 받은 첫 쪽에, 전에 더 내려가며 받아 둔 뒤쪽을 이어 붙입니다(맞닿는 글이 있을 때만) */
export function joinPages(first, old) {
  const i = old && first.ids.length ? old.ids.indexOf(first.ids[first.ids.length - 1]) : -1;
  if (i < 0 || i === old.ids.length - 1) return first;
  return { ids: first.ids.concat(old.ids.slice(i + 1).filter(id => first.ids.indexOf(id) < 0)), hasMore: old.hasMore, cursor: old.cursor };
}
export function renderNotifList() {
  renderIdList('#nlist', S.notif.ids, '아직 받은 멘션이 없습니다.', '누군가 나를 멘션하거나 내 글에 답글을 달면 이곳에 표시됩니다.');
  renderNotifMore();
}
export function renderNotifMore() {
  const m = $('#nmore');
  if (m) m.innerHTML = S.notif.hasMore ? '<button type="button" class="btn" data-act="more-list" data-kind="notif">이전 알림 더 보기</button>' : '';
  const t = $('.list-tools [data-act="notif-clear"]');
  if (t) t.hidden = !S.notif.ids.length;
}
export function setNotifTab(tab) {
  store.set(K.notifTab, tab === 'todo' ? 'todo' : 'all');
  if (S.view && S.view.name === 'notifs') renderNotifs($('#view'));
}
export function paintTodoCount() {
  const n = S.todo ? S.todo.total : 0;
  $$('#todo-n').forEach(e => { e.textContent = n ? nf(n) : ''; });
}
async function refreshTodoCount() {
  try {
    const r = await call('apiUnanswered', S.token, 0);
    S.todo = Object.assign(S.todo || { ids: [] }, { total: r.total });
    paintTodoCount();
  } catch (e) { /* 다음에 */ }
}
function loadTodo(myView) {
  S.todo = { ids: [], hasMore: false, cursor: 0, total: S.todo ? S.todo.total : 0 };
  paintTodoCount();
  call('apiUnanswered', S.token, 0).then(r => {
    if (S.view !== myView) return;
    ingest(r.posts);
    Object.assign(S.todo, { ids: r.posts.map(p => p.id), hasMore: r.hasMore, cursor: r.cursor, total: r.total });
    renderTodoList();
  }).catch(e => {
    if (S.view === myView && $('#qlist')) $('#qlist').innerHTML = emptyHTML(errMsg(e));
    handleErr(e, true);
  });
}
export function renderTodoList() {
  paintTodoCount();
  if (!$('#qlist')) return;
  renderIdList('#qlist', S.todo.ids, '답하지 않은 멘션이 없습니다.', '받은 멘션에 답글을 달거나 마음을 찍으면 이곳에서 사라집니다.');
  renderTodoMore();
}
export function renderTodoMore() {
  const m = $('#qmore');
  if (m) m.innerHTML = S.todo.hasMore ? '<button type="button" class="btn" data-act="more-list" data-kind="todo">더 보기</button>' : '';
  const t = $('.list-tools [data-act="todo-clear"]');
  if (t) t.hidden = !S.todo.ids.length;
}
export async function todoDone(id) {
  if (!S.todo) return;
  const at = S.todo.ids.indexOf(id);
  if (at < 0) return;
  S.todo.ids.splice(at, 1);
  S.todo.total = Math.max(0, S.todo.total - 1);
  renderTodoList();
  try {
    await call('apiMentionDone', S.token, id);
    toast('대기열에서 뺐습니다.');
  } catch (e) {
    if (S.todo) { S.todo.ids.splice(at, 0, id); S.todo.total++; renderTodoList(); }
    handleErr(e);
  }
}
export async function todoClear() {
  if (!S.todo || !S.todo.total) return;
  if (!(await confirmBox(`답하지 않은 멘션 ${nf(S.todo.total)}개를 모두 대기열에서 빼시겠습니까? 알림과 글은 그대로 남습니다.`, '모두 비우기'))) return;
  try {
    await call('apiMentionDoneAll', S.token);
    S.todo = { ids: [], hasMore: false, cursor: 0, total: 0 };
    renderTodoList();
    toast('대기열을 비웠습니다.');
  } catch (e) { handleErr(e); }
}
/** 내가 새 글을 쓰면 같은 타래의 그 전 멘션은 대기열에서 빠짐(화면에서 바로) */
export function todoAfterMyPost(p) {
  if (!S.todo || !p || !isMine(p)) return;
  const before = S.todo.ids.length;
  S.todo.ids = S.todo.ids.filter(id => { const q = S.posts.get(id); return !(q && q.rootId === p.rootId && q.createdAt < p.createdAt); });
  const gone = before - S.todo.ids.length;
  if (gone) { S.todo.total = Math.max(0, S.todo.total - gone); renderTodoList(); }
}
