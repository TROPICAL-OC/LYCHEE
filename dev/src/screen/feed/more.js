// @ts-check
// 이전 글 이어 받기
import { $, $$ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { handleErr } from '../core/ui.js';
import { addHeads, feedCtx, linkLines } from './list.js';
import { postHTML } from '../post/card.js';
import { renderBmMore } from '../view/bookmarks.js';
import { isNotifHidden, paintTodoCount, renderNotifMore, renderTodoMore } from '../view/notifications.js';
import { fetchProf, renderProfMore } from '../view/profile.js';

// 목록 끝에 가까워지면 [이전 글 더 보기]를 대신 누릅니다. 받지 못했으면 잠시 쉬고, 단추는 그대로 남아 직접 누를 수 있습니다
let moreOff = 0;
/** 받지 못했으면 잠시 쉽니다 */
export function pauseMore() { moreOff = Date.now() + 15000; }
export function autoMore() {
  const btn = $('#view .feed-more [data-act="more-home"], #view .feed-more [data-act="more-list"]');
  if (!btn || btn.disabled || !btn.offsetParent || Date.now() < moreOff || !$('#modal').hidden) return;
  if (btn.getBoundingClientRect().top < window.innerHeight * 2.2) btn.click();
}
/** 목록 끝에 새로 받은 글만 붙입니다(이미 있는 글 칸은 그대로) */
export function appendPosts(sel, ids) {
  const list = $(sel);
  if (!list) return;
  const have = new Set($$(':scope > .post', list).map(el => +el.dataset.id));
  const ctx = feedCtx(list);
  const html = ids.filter(id => !have.has(id)).map(id => S.posts.get(id)).filter(p => p && !p.deleted).map(p => postHTML(p, ctx)).join('');
  if (html) { const none = list.querySelector(':scope > .empty'); if (none) none.remove(); list.insertAdjacentHTML('beforeend', html); }
  linkLines(list);
}

export async function loadMoreList(kind, btn) {
  const st = kind === 'prof' ? S.prof : kind === 'bm' ? S.bm : kind === 'todo' ? S.todo : S.notif;
  if (!st || st.loading) return;
  st.loading = true;
  btn.disabled = true;
  btn.textContent = '불러오는 중…';
  try {
    if (kind === 'prof') { await fetchProf(false); if (S.prof === st) { appendPosts('#plist', st.ids); renderProfMore(); } return; }
    const r = kind === 'bm' ? await call('apiBookmarks', S.token, st.cursor)
      : kind === 'todo' ? await call('apiUnanswered', S.token, st.cursor)
        : await call('apiNotifications', S.token, st.cursor);
    ingest(r.posts);
    // 알림·대기열은 서버가 쓴 시각 순으로 줌(가져온 글이 원래 날짜 자리에 섞임)
    r.posts.forEach(p => { if (st.ids.indexOf(p.id) < 0) st.ids.push(p.id); });
    st.hasMore = r.hasMore;
    st.cursor = r.cursor;
    if (kind === 'todo') { st.total = r.total; paintTodoCount(); if (S.todo === st) { appendPosts('#qlist', st.ids); renderTodoMore(); } }
    else if (kind === 'bm') { if (S.bm === st) { appendPosts('#blist', st.ids); renderBmMore(); } }
    else if (S.notif === st) { appendPosts('#nlist', st.ids.filter(id => !isNotifHidden(id))); renderNotifMore(); }
  } catch (e) {
    pauseMore();
    handleErr(e);
    if (btn.isConnected) { btn.disabled = false; btn.textContent = '더 보기'; }
  } finally {
    st.loading = false;
    requestAnimationFrame(autoMore);
  }
}

/** 가져오기를 마치면(GitHub판) 홈 첫 쪽을 다시 받고 구분별 목록은 다음에 열 때 다시 받습니다(가져온 글이 날짜 자리에 들어가게) */
export async function resetFeedLists() {
  Object.keys(S.lists).forEach(k => { S.lists[k].loaded = false; });
  if (S.prof) S.prof.loaded = false;
  try {
    const r = await call('apiTimeline', S.token, 0);
    ingest(r.posts);
    S.heads.clear();
    S.thFull.clear();
    addHeads(r.heads);
    S.home = { ids: r.posts.map(p => p.id), hasMore: r.hasMore, loading: false, loaded: true };
  } catch (e) { /* 다음 동기화 때 맞춰짐 */ }
}
