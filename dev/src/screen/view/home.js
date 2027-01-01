// @ts-check
// 홈
import { installTipHTML } from '../app/install.js';
import { updateTipHTML } from '../app/update.js';
import { bindComposer, composerHTML } from '../compose/composer.js';
import { defaultAu } from '../compose/windows.js';
import { auList, auName } from '../core/aus.js';
import { $, $$ } from '../core/dom.js';
import { addSorted, homeable } from '../core/feed-ids.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { addHeads, cachedIds, feedIds, listLoading, renderIdList } from '../feed/list.js';
import { appendPosts, autoMore, pauseMore } from '../feed/more.js';
import { keepPos, NEAR_TOP } from '../nav/position.js';
import { go } from '../nav/router.js';

export function homeList() {
  if (S.homeAu === 'all') return S.home;
  return S.lists[S.homeAu] || (S.lists[S.homeAu] = { ids: [], hasMore: false, loading: false, loaded: false });
}
export function inHomeFilter(p) { return S.homeAu === 'all' || (p.au || 0) === Number(S.homeAu); }
function auTabsHTML() {
  if (!S.aus.size) return '';
  const tab = (v, label, dot) => `<button type="button" role="tab" data-act="home-au" data-au="${v}" aria-selected="${String(S.homeAu) === String(v)}">${esc(label)}${dot ? '<i class="dot" aria-label="새 글"></i>' : ''}</button>`;
  return `<div class="au-tabs" role="tablist" aria-label="타임라인 구분">` +
    tab('all', '전체') + tab('0', '기본', S.auNew.has(0)) +
    auList().map(a => tab(a.id, a.name, S.auNew.has(a.id))).join('') +
    `<button type="button" class="au-add" data-nav="aus" aria-label="구분 관리">+</button></div>`;
}
export function renderHome(el) {
  const L = homeList();
  el.innerHTML = updateTipHTML() + installTipHTML() + auTabsHTML() +
    '<div class="home-composer">' + composerHTML('home', { placeholder: '무슨 일이 일어나고 있나요?', auPick: true, au: defaultAu() }) + '</div>' +
    '<div class="new-pill-wrap"><button type="button" class="new-pill" data-act="totop" hidden></button></div>' +
    '<div class="feed" id="feed"></div><div class="feed-more" id="feed-more"></div>';
  bindComposer($('.composer', el), { key: 'home', replyTo: 0 });
  S.newCount = 0;
  if (S.homeAu !== 'all') S.auNew.delete(Number(S.homeAu));
  if (!L.loaded) {
    // 받아 둔 글 중 이 세계관 글부터 보여 주고, 서버에서 받으면 바꿉니다
    const key = S.homeAu;
    const prov = key === 'all' ? [] : cachedIds(p => homeable(p) && (p.au || 0) === Number(key));
    if (prov.length) { renderIdList('#feed', prov); listLoading('#feed', true); }
    else $('#feed').innerHTML = '<div class="loading">불러오는 중…</div>';
    loadHomeFilter();
    return;
  }
  renderHomeFeed();
}
export function renderHomeFeed() {
  const L = homeList();
  const name = S.homeAu === 'all' ? '' : (S.homeAu === '0' ? '기본' : auName(+S.homeAu));
  renderIdList('#feed', feedIds(L), name ? `‘${name}’의 글이 없습니다.` : '아직 작성된 글이 없습니다.',
    name ? '글쓰기 칸에서 구분을 선택하여 글을 작성하세요.' : '글 작성 시 상대의 화면에도 바로 나타납니다.');
  renderFeedMore();
}
export async function loadHomeFilter() {
  const key = S.homeAu;
  const L = homeList();
  if (L.loading) return;
  L.loading = true;
  try {
    const r = await call('apiTimeline', S.token, 0, Number(key));
    ingest(r.posts);
    addHeads(r.heads);
    L.ids = r.posts.map(p => p.id);
    L.hasMore = r.hasMore;
    L.loaded = true;
    if (S.view && S.view.name === 'home' && S.homeAu === key) { keepPos(() => { listLoading('#feed', false); renderHomeFeed(); }); }
  } catch (e) {
    handleErr(e);
    const feed = $('#feed');
    if (feed && S.homeAu === key) {
      if ($('#feed-loading')) listLoading('#feed', false); // 먼저 보여 준 글은 그대로 둡니다
      else feed.innerHTML = emptyHTML(errMsg(e));
    }
  } finally {
    L.loading = false;
  }
}
export function setHomeAu(v) {
  if (S.view && S.view.name === 'home' && S.homeAu === String(v)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  S.awayNew = 0;
  S.homeAu = String(v);
  store.set(K.homeAu, S.homeAu);
  go('home', {}, { root: true, restore: true });
}
export function renderAuTabs() {
  const old = $('#view .au-tabs');
  const html = auTabsHTML();
  if (old) { if (html) old.outerHTML = html; else old.remove(); }
  else if (html && S.view && S.view.name === 'home') {
    const c = $('#view .composer');
    if (c) c.insertAdjacentHTML('beforebegin', html);
  }
}
function renderFeedMore() {
  const m = $('#feed-more');
  if (!m) return;
  const L = homeList();
  m.innerHTML = L.hasMore
    ? '<button type="button" class="btn" data-act="more-home">이전 글 더 보기</button>'
    : (L.ids.length > 5 ? '<p class="end">마지막 글입니다.</p>' : '');
}
export async function loadMoreHome(btn) {
  const L = homeList();
  const key = S.homeAu;
  if (L.loading) return;
  L.loading = true;
  btn.disabled = true;
  btn.textContent = '불러오는 중…';
  const oldest = L.ids.length ? L.ids[L.ids.length - 1] : S.lastId + 1;
  try {
    const r = await call('apiTimeline', S.token, oldest, key === 'all' ? null : Number(key));
    ingest(r.posts);
    addHeads(r.heads);
    r.posts.forEach(p => addSorted(L.ids, p.id));
    L.hasMore = r.hasMore;
    const feed = $('#feed');
    if (feed && S.view.name === 'home' && S.homeAu === key) {
      // 위에 있는 타래의 가운데에 글이 들어가도 보던 글은 제자리에
      const at = window.scrollY > NEAR_TOP ? $$(':scope > .post', feed).find(el => el.offsetHeight && el.getBoundingClientRect().bottom > 0) : null;
      const y = at ? at.getBoundingClientRect().top : 0;
      appendPosts('#feed', feedIds(L));
      const d = at && at.offsetHeight ? at.getBoundingClientRect().top - y : 0;
      if (Math.abs(d) > 1) window.scrollBy(0, d);
    }
  } catch (e) {
    pauseMore();
    handleErr(e);
  } finally {
    L.loading = false;
    renderFeedMore();
    requestAnimationFrame(autoMore);
  }
}
export function showNewPill() {
  const pill = $('.new-pill');
  if (!pill) return;
  pill.textContent = `새 글 ${S.newCount}개`;
  pill.hidden = false;
}
