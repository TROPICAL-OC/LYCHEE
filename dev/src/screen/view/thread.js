// @ts-check
// 타래
import { callKept, offNote, offOn } from '../app/offline.js';
import { isTemp } from '../compose/send.js';
import { auName, auViewName, isChatAu } from '../core/aus.js';
import { CF, CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { errMsg, isNetErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { fillList } from '../feed/keep.js';
import { linkLines } from '../feed/list.js';
import { applyPos } from '../nav/position.js';
import { clearShownNotifs } from '../notify/shown.js';
import { skinFor, skinThreadHTML } from '../plugins/skins.js';
import { postHTML } from '../post/card.js';
import { chatParts } from './chat.js';
import { renderThreadComposer, updateThreadTarget } from './thread-composer.js';
import { threadSaveBtnHTML } from './thread-save.js';

// 타래를 열 때: 이미 받아 둔 글(타임라인 등)이 있으면 그것부터 바로 보여 주고, 서버에서 나머지를 받아 채웁니다
export function renderThread(el, params) {
  const myView = S.view;
  const known = S.posts.get(params.id);
  let shown = false;
  const back = !!S.want; // 뒤로 와서 되찾을 자리가 있으면 첫 자리로 옮기지 않습니다
  const scrollToStart = () => {
    const t = S.thread;
    if (!t) return; // 그리기 전에 다른 화면으로 옮겨 감
    const f = $(`#thread-list .post[data-id="${t.focusId}"], #thread-list .msg[data-id="${t.focusId}"], #thread-list [data-post-id="${t.focusId}"]`);
    if (f && t.focusId !== t.rootId) f.scrollIntoView({ block: 'center' });
    else if (t.chat) window.scrollTo(0, document.documentElement.scrollHeight); // 채팅은 최근 메시지부터
  };
  const mount = (rootId, focusId, ids, au) => {
    params.rootId = rootId;
    S.thread = { rootId, focusId, ids, replyTo: 0, ctx: null, au: au || 0 };
    el.innerHTML = '<div id="thread-au"></div><p class="thread-loading" id="thread-loading" hidden>나머지 글을 불러오는 중…</p><div class="feed" id="thread-list"></div><div class="thread-tail" id="thread-tail"></div>';
    clearShownNotifs();
    renderThreadAu();
    renderThreadList();
    renderThreadComposer();
    // 화면 이동(go)이 맨 위로 올린 다음에 움직이도록 한 박자 늦춥니다
    if (!back) requestAnimationFrame(scrollToStart);
    else if (S.want && S.want.view === S.view && applyPos(S.want.pos)) S.want = null;
  };
  if (known && !known.deleted && !isTemp(known.id)) {
    const rootId = known.rootId || known.id;
    const ids = [];
    S.posts.forEach(p => { if (p.rootId === rootId && !isTemp(p.id)) ids.push(p.id); });
    const root = S.posts.get(rootId);
    mount(rootId, params.id, ids, (root || known).au);
    $('#thread-loading').hidden = false;
    shown = true;
  } else {
    el.innerHTML = '<div class="loading">타래를 불러오는 중…</div>';
  }
  const offMark = r => { // 저장해 둔 타래로 연 것이면 위에 한 줄로 알림
    myView.off = r.off || 0;
    const box = $('#thread-loading');
    if (r.off && box) { box.insertAdjacentHTML('beforebegin', offNote(r.off)); box.hidden = true; }
  };
  callKept('apiThread', params.id).then(r => {
    if (S.view !== myView) return;
    ingest(r.posts);
    if (!shown || !S.thread || S.thread.rootId !== r.rootId || !$('#thread-list')) {
      mount(r.rootId, r.focusId, r.posts.map(p => p.id), r.au);
      S.thread.note = r.note || null;
      if (r.note) renderThreadAu();
      offMark(r);
      return;
    }
    offMark(r);
    S.thread.note = r.note || null;
    if (r.note) renderThreadAu();
    // 먼저 보여 준 화면에 빠진 글만 채웁니다(입력하던 글·스크롤은 그대로)
    const before = S.thread.ids.length;
    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 80;
    r.posts.forEach(p => { if (S.thread.ids.indexOf(p.id) < 0) S.thread.ids.push(p.id); });
    const auChanged = (S.thread.au || 0) !== (r.au || 0);
    S.thread.au = r.au || 0;
    $('#thread-loading').hidden = true;
    if (auChanged) { renderThreadAu(); renderThreadComposer(); }
    if (S.thread.ids.length !== before || auChanged) {
      const f = $(`#thread-list [data-id="${S.thread.focusId}"]`);
      const top0 = f ? f.getBoundingClientRect().top : null;
      renderThreadList();
      updateThreadTarget();
      // 위쪽에 글이 끼어들어도 보던 글이 제자리에 있게
      if (S.thread.chat && atBottom) window.scrollTo(0, document.documentElement.scrollHeight);
      else if (top0 != null) {
        const f2 = $(`#thread-list .post[data-id="${S.thread.focusId}"], #thread-list .msg[data-id="${S.thread.focusId}"]`);
        if (f2) window.scrollBy(0, f2.getBoundingClientRect().top - top0);
      }
      if (S.want && S.want.view === S.view && applyPos(S.want.pos)) S.want = null;
    }
  }).catch(e => {
    if (S.view !== myView) return;
    if (shown) { const l = $('#thread-loading'); if (l) { l.hidden = !isNetErr(e); l.textContent = '오프라인이라 받아 둔 글만 보입니다.'; } if (isNetErr(e)) myView.off = 1; handleErr(e, true); return; }
    if (isNetErr(e) && CF) { myView.off = 1; el.innerHTML = emptyHTML('오프라인이라 이 타래를 열 수 없습니다.', offOn() ? '보관한 타래는 오프라인에서도 볼 수 있습니다. 연결되면 저절로 다시 엽니다.' : '연결되면 저절로 다시 엽니다.'); } else el.innerHTML = emptyHTML(errMsg(e));
    handleErr(e, true);
  });
}
export function renderThreadAu() {
  const box = $('#thread-au');
  if (!box || !S.thread) return;
  const save = threadReadBtnHTML() + threadSaveBtnHTML();
  const note = threadNoteHTML();
  if (!S.aus.size && !S.thread.au) { box.innerHTML = (save ? `<div class="thread-au">${save}</div>` : '') + note; return; }
  const name = auName(S.thread.au) || '기본';
  const mode = auViewName(S.thread.au);
  box.innerHTML = `<div class="thread-au"><span>구분</span><b>${esc(name)}</b>${mode ? `<span class="au-mode">${esc(mode)}</span>` : ''}
    <button type="button" class="link-btn" data-act="thread-au">변경</button>${save}</div>${note}`;
}
/** 보관한 타래: 내 제목·메모와 [제목·메모](나만 봄). [타래 읽기]는 위 줄에 모든 타래에 있습니다 */
function threadNoteHTML() {
  if (!CFG.threadSaves || !S.thread || isTemp(S.thread.rootId) || !(S.saved && S.saved.has(S.thread.rootId))) return '';
  const n = S.thread.note || {};
  return `<div class="thread-note">
    <div class="tn-text">${n.title ? `<b>${esc(n.title)}</b>` : '<b class="tn-empty">보관한 타래</b>'}${n.memo ? `<p>${esc(n.memo)}</p>` : ''}</div>
    <div class="tn-acts"><button type="button" class="link-btn" data-act="thread-note" data-id="${S.thread.rootId}">${n.title || n.memo ? '제목·메모 수정' : '제목·메모 넣기'}</button></div>
  </div>`;
}
/** [타래 읽기]: 보관하지 않은 타래도 책처럼 읽기(GitHub판·lite 모두) */
function threadReadBtnHTML() {
  if (!S.thread || isTemp(S.thread.rootId)) return '';
  return `<button type="button" class="link-btn thread-read" data-act="read-book" data-id="${S.thread.rootId}">타래 읽기</button>`;
}
export function threadPosts() {
  const posts = S.thread.ids.map(id => S.posts.get(id))
    .filter(p => p && p.rootId === S.thread.rootId)
    .sort((a, b) => (a.createdAt - b.createdAt) || (a.id - b.id));
  const hasReply = new Set(posts.filter(p => !p.deleted).map(p => p.replyToId));
  return posts.filter(p => !p.deleted || hasReply.has(p.id));
}
export function renderThreadList() {
  const list = $('#thread-list');
  if (!list) return;
  const posts = threadPosts();
  const chat = isChatAu(S.thread.au);
  const sk = chat ? null : skinFor(S.thread.au);
  const skin = sk && typeof sk.hook.thread === 'function' ? sk.key : '';
  const was = S.thread.chat, wasSkin = S.thread.skin;
  S.thread.chat = chat;
  S.thread.skin = skin;
  list.classList.toggle('is-chat', chat);
  list.classList.toggle('is-skin', !!skin);
  if (sk && skin) list.dataset.skin = sk.pl; else delete list.dataset.skin;
  // 보기 방식이 바뀌면 입력칸 문구도
  if (((was !== undefined && was !== chat) || (wasSkin !== undefined && wasSkin !== skin)) && $('#thread-tail .composer')) renderThreadComposer();
  if (!posts.length) { list.innerHTML = emptyHTML('이 타래의 글이 모두 지워졌습니다.'); return; }
  if (chat) { fillList(list, chatParts(posts)); return; }
  if (skin) {
    const html = skinThreadHTML(sk, posts);
    if (html) { list.innerHTML = html; return; }
  }
  fillList(list, posts.map((p, i) => postHTML(p, {
    prevId: i ? posts[i - 1].id : 0, inThread: true, focus: p.id === S.thread.focusId && p.id !== S.thread.rootId,
  })));
  linkLines(list);
}
