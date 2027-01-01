// 보관함: 보관한 타래
import { callKept, OFF, offOn, offPaint, offSoon } from '../app/offline.js';
import { auName, auOptions } from '../core/aus.js';
import { $, $$ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { isNetErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, nf } from '../core/text.js';
import { dateRange } from '../core/time.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { postHTML } from '../post/card.js';
import { confirmBox } from '../ui/modal.js';
import { setThreadSaved } from '../view/thread-save.js';

export function renderSaved(el) {
  const prev = S.sv || {};
  S.sv = { order: prev.order || 'saved', au: prev.au || 'all', threads: [], nextOffset: 0, total: 0, saved: 0, loaded: false };
  el.innerHTML = `<div class="arch-tools">
      <p class="arch-sum" id="arch-sum">불러오는 중…</p>
      <div class="seg seg-sm seg-3" role="group" aria-label="정렬">
        <button type="button" data-act="saved-order" data-order="saved" title="최근에 보관한 타래부터">보관한 순</button>
        <button type="button" data-act="saved-order" data-order="desc" title="타래 첫 글의 날짜가 최근인 것부터">최신순</button>
        <button type="button" data-act="saved-order" data-order="asc" title="먼저 시작한 타래부터">오래된 순</button>
      </div>
      ${S.aus.size ? `<select id="saved-au" class="sel-sm" aria-label="구분">${auOptions(S.sv.au, true)}</select>` : ''}
      <button type="button" class="btn" data-act="bulk-save">한꺼번에 보관</button>
    </div>
    <p class="off-line" id="off-line" role="status" hidden></p>
    <div class="feed" id="alist"></div>
    <div class="feed-more" id="amore"></div>`;
  const auSel = $('#saved-au', el);
  if (auSel) auSel.addEventListener('change', () => { S.sv.au = auSel.value; loadSaved(true); });
  renderSavedList();
  loadSaved(true);
  offPaint();
  if (offOn() && !OFF.checked) offSoon(500);
}
export async function loadSaved(reset, btn) {
  const st = S.sv;
  if (!st || st.loading) return;
  st.loading = true;
  if (btn) { btn.disabled = true; btn.textContent = '불러오는 중…'; }
  const myView = S.view;
  try {
    const r = await callKept('apiSavedThreads', reset ? 0 : st.nextOffset, st.order, st.au === 'all' ? null : Number(st.au));
    if (S.view !== myView) return;
    myView.off = r.off || 0;
    offPaint();
    r.threads.forEach(t => ingest([t.post]));
    st.threads = reset ? r.threads : st.threads.concat(r.threads);
    Object.assign(st, { nextOffset: r.nextOffset, total: r.total, saved: r.saved, loaded: true });
    renderSavedList();
    if (reset) window.scrollTo(0, 0);
  } catch (e) {
    if (isNetErr(e) && !st.loaded && S.view === myView) {
      myView.off = 1;
      const list = $('#alist'), sum = $('#arch-sum');
      if (sum) sum.textContent = '';
      if (list) list.innerHTML = emptyHTML('오프라인입니다.', offOn() ? '아직 이 기기에 저장한 타래가 없습니다. 연결되면 저절로 다시 불러옵니다.' : '연결되면 저절로 다시 불러옵니다.');
      const l = $('#off-line');
      if (l) l.hidden = true;
      return;
    }
    handleErr(e);
  } finally {
    st.loading = false;
  }
}
export function renderSavedList() {
  const st = S.sv;
  if (!st) return;
  $$('[data-act="saved-order"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.order === st.order)));
  const sum = $('#arch-sum');
  if (sum) sum.textContent = !st.loaded ? '불러오는 중…' : st.saved ? `보관한 타래 ${nf(st.saved)}개` : '';
  const list = $('#alist');
  if (!list) return;
  if (!st.loaded) { list.innerHTML = '<div class="loading">불러오는 중…</div>'; return; }
  list.innerHTML = st.threads.length
    ? st.threads.map(t => `<div class="sv-item">${t.title || t.memo ? `<div class="sv-note">${t.title ? `<h3>${esc(t.title)}</h3>` : ''}${t.memo ? `<p>${esc(t.memo)}</p>` : ''}</div>` : ''}${postHTML(S.posts.get(t.post.id) || t.post, {
      threadCount: t.count, metaLine: `글 ${nf(t.count)}개, ${dateRange(t.firstAt, t.lastAt)}`, unsave: t.rootId, noThreadBtn: true, noteBtn: t.rootId, readBtn: t.rootId, hasNote: !!(t.title || t.memo),
    })}</div>`).join('')
    : st.saved && st.au !== 'all'
    ? emptyHTML(`‘${st.au === '0' ? '기본' : auName(+st.au)}’에 보관한 타래가 없습니다.`)
    : emptyHTML('보관한 타래가 없습니다.', '타래를 열고 위쪽의 ‘타래 보관’을 누르면 타래 전체를 이곳에 모아 둘 수 있습니다. 가져온 타래를 한 번에 넣으려면 ‘한꺼번에 보관’을 누르세요. 보관함은 나에게만 보입니다.');
  const m = $('#amore');
  if (m) m.innerHTML = st.nextOffset ? '<button type="button" class="btn" data-act="more-saved">타래 더 보기</button>' : '';
}
export async function unsaveFromList(rootId, btn) {
  const t = S.sv && S.sv.threads.find(x => x.rootId === rootId);
  if (t && (t.title || t.memo) && !(await confirmBox('보관을 해제하면 이 타래에 넣은 제목·메모도 지워집니다. 해제하시겠습니까?', '보관 해제'))) return;
  if (btn) btn.disabled = true;
  const ok = await setThreadSaved(rootId, false);
  if (btn) btn.disabled = false;
  if (!ok || !S.sv) return;
  S.sv.threads = S.sv.threads.filter(t => t.rootId !== rootId);
  S.sv.saved = Math.max(0, S.sv.saved - 1);
  renderSavedList();
}
