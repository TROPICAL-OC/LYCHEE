// 글 목록: 순서, 이어진 글 묶기와 접기, 글 찾아가기
import { callKept } from '../app/offline.js';
import { isTemp } from '../compose/send.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { byNewest, homeable, newerId } from '../core/feed-ids.js';
import { ingest } from '../core/ingest.js';
import { S } from '../core/state.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { appendPosts } from './more.js';
import { postHTML } from '../post/card.js';
import { homeList } from '../view/home.js';
import { highlightIn } from '../view/search.js';

/** 타래 안의 원래 글(또는 채팅 메시지)로 옮겨 가 잠깐 강조합니다 */
export function jumpTo(id) {
  const el = $(`#thread-list .post[data-id="${id}"], #thread-list .msg[data-id="${id}"], #thread-list [data-post-id="${id}"]`);
  if (!el) { toast('원래 글이 타래에 존재하지 않습니다.'); return; }
  el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1700);
}

/** 서로 답글 관계인 글이 붙어 있으면 두 가닥 선으로 잇습니다 */
/** 홈 타임라인 순서: 같은 타래의 글은 한데 모아 오래된 글부터 보여 주고,
 *  타래끼리는 그 타래의 가장 최근 글 순서로 놓습니다 */
function feedOrder(ids) {
  const groups = new Map();
  ids.slice().sort(byNewest).forEach(id => {
    const p = S.posts.get(id);
    const key = p ? (p.rootId || p.id) : id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(id);
  });
  const out = [];
  groups.forEach(g => { for (let i = g.length - 1; i >= 0; i--) out.push(g[i]); });
  return out;
}
// ── 타래의 첫 글 ──
// 목록은 최근 글부터 나눠 받으므로 옛 타래에 이어 쓴 글은 첫 글 없이 올 수 있습니다. 서버가 그 타래의 첫 글과 글 수를 따로 주면(GitHub판)
// 맨 앞에 첫 글을 두고, 아직 받지 않은 가운데는 접힌 줄의 글 수에 넣습니다
export function addHeads(list) {
  (list || []).forEach(h => {
    ingest([h.post]);
    S.heads.set(h.post.rootId || h.post.id, { id: h.post.id, n: h.n });
  });
}
/** 홈에 그릴 글 번호: 받은 글(L.ids)과 그 타래들의 첫 글(가운데를 펼친 타래는 모든 글) */
export function feedIds(L) {
  const out = L.ids.slice();
  const have = new Set(out);
  const seen = new Set();
  L.ids.forEach(id => {
    const p = S.posts.get(id);
    const root = p && (p.rootId || p.id);
    if (!root || seen.has(root)) return;
    seen.add(root);
    const h = S.heads.get(root);
    (S.thFull.get(root) || (h ? [h.id] : [])).forEach(x => {
      const e = S.posts.get(x);
      if (e && !e.deleted && !have.has(x)) { have.add(x); out.push(x); }
    });
  });
  return out;
}
/** 홈에 놓인 이 타래의 글 칸들(els) 가운데에 아직 받지 않은 글 수 */
function threadGap(root, els) {
  const h = S.heads.get(root);
  if (!h || els.length < 2 || !homeList().hasMore) return 0;
  return Math.max(0, h.n - els.filter(el => !isTemp(+el.dataset.id)).length);
}
/** 홈 목록의 글 칸을 feedOrder 순서로 옮깁니다(다시 그리지 않고 자리만 바꿈) */
function arrangeFeed(list) {
  const els = $$(':scope > .post', list);
  if (els.length < 2) return;
  const byId = new Map(els.map(el => [+el.dataset.id, el]));
  const order = feedOrder(Array.from(byId.keys()));
  if (order.every((id, i) => +els[i].dataset.id === id)) return;
  const frag = document.createDocumentFragment();
  order.forEach(id => frag.appendChild(byId.get(id)));
  list.appendChild(frag);
}
export function linkLines(list) {
  if (!list) return;
  const isFeed = list.id === 'feed';
  if (isFeed) {
    $$(':scope > .feed-fold', list).forEach(el => el.remove());
    arrangeFeed(list);
  }
  const all = $$(':scope > .post', list);
  all.forEach(el => el.classList.remove('ln-top', 'ln-bottom', 'fold-hid'));
  const folds = isFeed ? foldFeed(all) : [];
  const els = all.filter(el => !el.classList.contains('fold-hid'));
  // 바로 위 칸이 같은 타래의 글인지(th-cont): 스킨이 '어느 게시물의 댓글'인지 보여 줄지 정할 때 씁니다(접혀 숨은 칸도 포함)
  all.forEach((el, i) => {
    const p = S.posts.get(+el.dataset.id), q = i ? S.posts.get(+all[i - 1].dataset.id) : null;
    el.classList.toggle('th-cont', !!(p && q && (q.rootId || q.id) === (p.rootId || p.id)));
  });
  for (let i = 0; i < els.length - 1; i++) {
    const a = S.posts.get(+els[i].dataset.id);
    const b = S.posts.get(+els[i + 1].dataset.id);
    if (!a || !b) continue;
    if (a.replyToId === b.id || b.replyToId === a.id) {
      els[i].classList.add('ln-bottom');
      els[i + 1].classList.add('ln-top');
    }
  }
  // 접은 자리: 위아래 글을 접힌 줄로 잇습니다
  folds.forEach(([a, b]) => { a.classList.add('ln-bottom'); b.classList.add('ln-top'); });
}
/** 홈: 한 타래의 글이 4개 이상 이어지면 첫 글과 마지막 두 글만 두고 가운데를 접습니다(트위터·마스토돈처럼).
 *  접힌 줄을 누르면 그 타래는 이번 접속 동안 펼쳐 둡니다. 돌려주는 값: 접힌 줄 위아래 글 칸의 짝 */
const FOLD_MIN = 4;
function foldFeed(els) {
  const out = [];
  for (let i = 0; i < els.length;) {
    const root = rootOfEl(els[i]);
    let j = i + 1;
    while (root && j < els.length && rootOfEl(els[j]) === root) j++;
    const run = els.slice(i, j);
    const gap = root ? threadGap(root, run) : 0;
    const open = S.feedOpen.has(root);
    if (root && (gap || (!open && run.length >= FOLD_MIN))) {
      const from = open ? 1 : Math.max(1, run.length - 2);
      const hide = run.slice(1, from);
      hide.forEach(el => el.classList.add('fold-hid'));
      const a = run[0], b = run[from];
      const sk = / skin-(?!card(?:\s|$))([a-z0-9-]+)/.exec(' ' + a.className);
      b.insertAdjacentHTML('beforebegin', `<button type="button" class="feed-fold" data-act="feed-unfold" data-root="${root}"${sk ? ` data-skin="${sk[1]}"` : ''}><span>이어진 글 ${hide.length + gap}개 더 보기</span></button>`);
      out.push([a, b]);
    }
    i = j;
  }
  return out;
}
/** 접힌 가운데를 펼칩니다(아직 받지 않은 글이 있으면 타래를 받아서). 단추가 사라지므로 처음 드러난 글로 초점을 옮깁니다 */
export async function unfoldFeed(btn) {
  const list = btn.closest('.feed');
  const root = +btn.dataset.root;
  const run = $$(':scope > .post', list).filter(el => rootOfEl(el) === root);
  const shown = new Set(run.filter(el => !el.classList.contains('fold-hid')).map(el => +el.dataset.id));
  if (threadGap(root, run)) {
    const span = btn.querySelector('span'), label = span.textContent;
    btn.disabled = true;
    span.textContent = '불러오는 중…';
    try {
      const r = await callKept('apiThread', run[0].dataset.id);
      ingest(r.posts);
      const ids = r.posts.filter(p => !p.deleted && !isTemp(p.id) && homeable(p)).map(p => p.id);
      S.thFull.set(root, ids);
      S.heads.set(root, { id: ids[0], n: ids.length });
    } catch (e) {
      handleErr(e);
      btn.disabled = false;
      span.textContent = label;
      return;
    }
  }
  S.feedOpen.add(root);
  if (!list.isConnected) return;
  appendPosts('#feed', feedIds(homeList()));
  const first = $$(':scope > .post', list).find(el => rootOfEl(el) === root && !shown.has(+el.dataset.id));
  const f = first && first.querySelector('button, a[href]');
  if (f) f.focus({ preventScroll: true });
}
function rootOfEl(el) { const p = S.posts.get(+el.dataset.id); return p ? (p.rootId || p.id) : 0; }

/** 목록에 글을 번호 순서대로 넣거나 바꿉니다 */
export function placePost(list, p, order, allowInsert, ctx) {
  const html = postHTML(p, ctx || feedCtx(list));
  const existing = list.querySelector(`:scope > .post[data-id="${p.id}"]`);
  if (existing) {
    existing.outerHTML = html;
    if (list.id === 'slist' && S.search) highlightIn(list.querySelector(`:scope > .post[data-id="${p.id}"]`), S.search.words);
    return 'replaced';
  }
  if (!allowInsert) return null;
  const empty = list.querySelector(':scope > .empty');
  if (empty) empty.remove();
  const kids = $$(':scope > .post', list);
  const before = kids.find(el => (order === 'asc' ? newerId(+el.dataset.id, p.id) : newerId(p.id, +el.dataset.id)));
  if (before) before.insertAdjacentHTML('beforebegin', html);
  else list.insertAdjacentHTML('beforeend', html);
  return 'inserted';
}

/** 이미 받아 둔 글 가운데 조건에 맞는 것(최신순). 서버 답을 기다리는 동안 먼저 보여 줄 때 씁니다 */
export function cachedIds(test) {
  const ids = [];
  S.posts.forEach(p => { if (!p.deleted && !p.pending && test(p)) ids.push(p.id); });
  return ids.sort(byNewest).slice(0, CFG.pageSize || 40);
}
/** 목록 위의 '최신 글을 불러오는 중…' 한 줄 */
export function listLoading(listSel, on) {
  const list = $(listSel);
  if (!list) return;
  const id = list.id + '-loading';
  const el = $('#' + id);
  if (on && !el) list.insertAdjacentHTML('beforebegin', `<p class="list-loading" id="${id}">최신 글을 불러오는 중…</p>`);
  else if (!on && el) el.remove();
}

export function renderIdList(sel, ids, emptyTitle, emptySub) {
  const list = $(sel);
  if (!list) return;
  const posts = ids.map(id => S.posts.get(id)).filter(p => p && !p.deleted);
  const ctx = feedCtx(list);
  list.innerHTML = posts.length ? posts.map(p => postHTML(p, ctx)).join('') : emptyHTML(emptyTitle, emptySub);
  linkLines(list);
}
/** 목록마다 세계관 표시를 숨길지(한 세계관만 보고 있으면 숨김) */
export function feedCtx(list) {
  if (!list) return {};
  if (list.id === 'thread-list') return { inThread: true, hideAu: true };
  if (list.id === 'feed') return { hideAu: S.homeAu !== 'all' };
  if (list.id === 'plist') return { hideAu: !!(S.prof && S.prof.au != null), prof: true };
  if (list.id === 'ppins') return { hideAu: !!(S.prof && S.prof.au != null), prof: true, pinned: true };
  if (list.id === 'nlist') return { notif: true };
  if (list.id === 'qlist') return { todo: true };
  return {};
}
