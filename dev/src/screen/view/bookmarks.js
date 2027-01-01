// 북마크
import { $ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { renderIdList } from '../feed/list.js';
import { keepPos } from '../nav/position.js';

export function renderBookmarks(el) {
  el.innerHTML = '<div class="feed" id="blist"><div class="loading">불러오는 중…</div></div><div class="feed-more" id="bmore"></div>';
  const myView = S.view;
  S.bm = { ids: [], hasMore: false, cursor: '' };
  call('apiBookmarks', S.token, 0).then(r => {
    if (S.view !== myView) return;
    ingest(r.posts);
    Object.assign(S.bm, { ids: r.posts.map(p => p.id), hasMore: r.hasMore, cursor: r.cursor });
    keepPos(renderBmList);
  }).catch(e => {
    if (S.view === myView) $('#blist').innerHTML = emptyHTML(errMsg(e));
    handleErr(e, true);
  });
}
export function renderBmMore() {
  const m = $('#bmore');
  if (m) m.innerHTML = S.bm.hasMore ? '<button type="button" class="btn" data-act="more-list" data-kind="bm">이전 북마크 더 보기</button>' : '';
}
export function renderBmList() {
  // 북마크한 순서(최근에 북마크한 것부터) 그대로 보여 줍니다
  renderIdList('#blist', S.bm.ids, '북마크한 글이 없습니다.', '글 아래의 [북마크]를 누르면 이곳에 모입니다.');
  renderBmMore();
}
