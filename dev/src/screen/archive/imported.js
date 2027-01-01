// 보관함: 가져온 기록
import { renderSaved } from './saved.js';
import { auName, auOptions } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { nf } from '../core/text.js';
import { dateRange } from '../core/time.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { listLoading } from '../feed/list.js';
import { loadImportCount } from '../import/run.js';
import { postHTML } from '../post/card.js';
import { confirmBox } from '../ui/modal.js';

export function renderArchive(el) {
  if (CFG.threadSaves) return renderSaved(el);
  S.arch = {
    order: (S.arch && S.arch.order) || 'desc', filter: S.archChoice || 'auto', au: S.archAu || 'all',
    threads: [], nextOffset: 0, total: 0, totalAll: 0, posts: 0, mine: 0, loaded: false,
  };
  el.innerHTML = `<div class="arch-tools">
      <p class="arch-sum" id="arch-sum">불러오는 중…</p>
      <div class="seg seg-sm" role="group" aria-label="보기">
        <button type="button" data-act="arch-filter" data-filter="shared">함께 쓴 타래</button>
        <button type="button" data-act="arch-filter" data-filter="all">모든 타래</button>
      </div>
      <div class="seg seg-sm" role="group" aria-label="정렬">
        <button type="button" data-act="arch-order" data-order="desc">최신순</button>
        <button type="button" data-act="arch-order" data-order="asc">오래된 순</button>
      </div>
      ${S.aus.size ? `<select id="arch-au" class="sel-sm" aria-label="구분">${auOptions(S.archAu || 'all', true)}</select>` : ''}
      <button type="button" class="btn" data-act="open-import">가져오기</button>
    </div>
    <div class="feed" id="alist"></div>
    <div class="feed-more" id="amore"></div>`;
  const auSel = $('#arch-au', el);
  if (auSel) auSel.addEventListener('change', () => { S.archAu = auSel.value; if (S.arch) { S.arch.au = auSel.value; loadArchive(true); } });
  const hit = S.archCache && S.archCache.get(archKey());
  if (hit) {
    // 이번에 한 번 열어 본 목록이면 바로 보여 주고, 뒤에서 최신으로 바꿉니다
    hit.threads.forEach(t => ingest([t.post]));
    Object.assign(S.arch, { threads: hit.threads, nextOffset: hit.nextOffset, total: hit.total, totalAll: hit.totalAll, posts: hit.posts, mine: hit.mine, filter: hit.filter, loaded: true });
    renderArchiveList();
    listLoading('#alist', true);
  }
  loadArchive(true, null, !!hit);
}
/** 보관함 내용이 바뀌면(가져오기·지우기·세계관 옮기기·상대 쪽 변경) 기억해 둔 목록을 버립니다 */
export function forgetArchive() { if (S.archCache) S.archCache.clear(); }
function archKey() { const st = S.arch; return [st.order, S.archChoice || 'auto', st.au].join('|'); }

export async function loadArchive(reset, btn, quiet) {
  const st = S.arch;
  if (!st || st.loading) return;
  st.loading = true;
  if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
  const myView = S.view;
  try {
    // 직접 고른 보기만 기억합니다. 안 골랐으면 서버가 정함(두 사람 모두 가져왔으면 '함께 쓴 타래')
    const r = await call('apiArchive', S.token, reset ? 0 : st.nextOffset, st.order, S.archChoice || 'auto', st.au === 'all' ? null : Number(st.au));
    if (S.view !== myView) return;
    r.threads.forEach(t => ingest([t.post]));
    st.threads = reset ? r.threads : st.threads.concat(r.threads);
    Object.assign(st, { nextOffset: r.nextOffset, total: r.total, totalAll: r.totalAll, posts: r.posts, mine: r.mine, filter: r.filter, loaded: true });
    if (reset) { S.archCache = S.archCache || new Map(); S.archCache.set(archKey(), r); }
    listLoading('#alist', false);
    const y = window.scrollY;
    renderArchiveList();
    if (reset) window.scrollTo(0, quiet ? y : 0);
  } catch (e) {
    handleErr(e);
  } finally {
    listLoading('#alist', false);
    st.loading = false;
  }
}

function renderArchiveList() {
  const st = S.arch;
  $$('[data-act="arch-order"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.order === st.order)));
  $$('[data-act="arch-filter"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === st.filter)));
  const sum = $('#arch-sum');
  if (sum) sum.textContent = st.posts ? `가져온 글 ${nf(st.posts)}개, 타래 ${nf(st.totalAll)}개` : '';
  const list = $('#alist');
  if (!list) return;
  const sharedEmpty = !st.threads.length && st.filter === 'shared' && st.totalAll;
  list.innerHTML = !st.threads.length && st.au !== 'all' && st.totalAll
    ? emptyHTML(`‘${st.au === '0' ? '기본' : auName(+st.au)}’의 타래가 없습니다.`, '타래를 열어 ‘구분 변경’으로 이동할 수 있습니다.')
    : sharedEmpty
    ? emptyHTML('두 사람이 함께 작성한 타래가 아직 없습니다.', '상대도 자신의 아카이브를 가져오면 주고받은 답글이 이어져 이곳에 표시됩니다.')
    : st.threads.length
    ? st.threads.map(t => postHTML(S.posts.get(t.post.id) || t.post, {
      threadCount: t.count, metaLine: `글 ${nf(t.count)}개, ${dateRange(t.firstAt, t.lastAt)}`, noThreadBtn: true, readBtn: t.rootId,
    })).join('')
    : emptyHTML('아직 가져온 기록이 없습니다.', '마스토돈이나 트위터(X) 아카이브 파일을 업로드하면 지난 역극을 타래별로 모아 볼 수 있습니다.') +
      '<div class="empty-cta"><button type="button" class="btn btn-primary" data-act="open-import">기록 가져오기</button></div>';
  const m = $('#amore');
  if (m) {
    m.innerHTML = (st.nextOffset ? '<button type="button" class="btn" data-act="more-arch">타래 더 보기</button>' : '') +
      (st.mine ? `<p class="end arch-clear"><button type="button" class="link-btn" data-act="clear-import">내가 가져온 글 ${nf(st.mine)}개 삭제</button></p>` : '');
  }
}

export async function clearMyImport() {
  const n = CFG.importFeed ? ((S.impCount && S.impCount.mine) || 0) : ((S.arch && S.arch.mine) || 0);
  const ok = await confirmBox(CFG.importFeed
    ? `내가 가져온 글 ${nf(n)}개를 삭제하시겠습니까? 홈과 프로필에서도 사라집니다. 상대가 가져온 글은 그대로 남으며, 같은 파일로 다시 가져올 수 있습니다.`
    : `내가 가져온 글 ${nf(n)}개를 보관함에서 삭제하시겠습니까? 상대가 가져온 글은 그대로 남으며, 같은 파일로 다시 가져올 수 있습니다.`, '삭제');
  if (!ok) return;
  try {
    const r = await call('apiClearMyImport', S.token);
    forgetArchive();
    toast(`${nf(r.cleared)}개를 삭제했습니다.`);
    if (S.view && S.view.name === 'archive' && !CFG.threadSaves) loadArchive(true);
    if (S.view && S.view.name === 'import') loadImportCount();
  } catch (e) { handleErr(e); }
}
