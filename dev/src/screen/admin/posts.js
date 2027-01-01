// 관리 화면: 글 찾기와 타래 보기
import { admAuName, admFail, admPersona, admUser } from './admin.js';
import { $ } from '../core/dom.js';
import { call } from '../core/rpc.js';
import { ADM } from '../core/state.js';
import { esc } from '../core/text.js';
import { fullTime } from '../core/time.js';
import { emptyHTML } from '../core/ui.js';
import { avatar } from '../post/avatar.js';
import { postBodyHTML } from '../post/text.js';
import { koDate } from '../view/search.js';

/** 검색 색인: 상태와 다시 만들기(색인이 이상할 때만) */
export function admSearchHTML() {
  const x = ADM.st.search;
  if (!x) return '';
  const state = !x.ready ? '<b>아직 없습니다.</b> 누군가 처음 검색할 때 만듭니다.'
    : x.before ? `<b>예전 글을 색인하는 중입니다.</b> ${Number(x.done || 0).toLocaleString('ko-KR')}/${Number(x.total || 0).toLocaleString('ko-KR')}개, ${esc(koDate(x.before))} 이전 글이 남았습니다.`
      : `<b>모든 글을 색인했습니다.</b> ${esc(koDate(x.since))}부터 쓰는 색인입니다.`;
  return `<section class="adm-sec" id="adm-search" aria-labelledby="adm-search-h">
      <h2 id="adm-search-h">검색 색인</h2>
      <p class="adm-state">${state}</p>
      <p class="hint-line">예전 글은 데이터베이스 하루 쓰기 한도를 지키려고 하루에 ${Number(x.perDay || 20000).toLocaleString('ko-KR')}개씩 색인합니다. 새로 쓰거나 고친 글은 검색할 때 바로 색인합니다. 검색 결과가 이상할 때만 다시 만드세요.</p>
      <div class="row"><button type="button" class="btn" data-adm="search-rebuild">색인 다시 만들기</button></div>
    </section>`;
}
function admFilterHTML() {
  const users = (ADM.st.users || []).map(u => `<option value="${u.id}"${ADM.user === u.id ? ' selected' : ''}>@${esc(u.handle)}</option>`).join('');
  const bot = ADM.st.bot ? `<option value="-1"${ADM.user === -1 ? ' selected' : ''}>자동봇 @${esc(ADM.st.bot.handle)}</option>` : '';
  return `<div class="row adm-filter">
      <label class="adm-select">쓴 사람 <select data-adm-user><option value="0">모두</option>${users}${bot}</select></label>
      <label class="check"><input type="checkbox" data-adm-hidden${ADM.hidden ? ' checked' : ''}><span>숨긴 글만</span></label>
    </div>`;
}
export async function admLoadPosts(reset, btn) {
  if (ADM.busy) return;
  if (reset) ADM.list = { ids: [], hasMore: false, cursor: 0, loaded: false };
  const L = ADM.list;
  ADM.busy = true;
  if (btn) btn.disabled = true;
  if (reset) admRenderList();
  try {
    const r = await call('apiAdminPosts', ADM.token, reset ? 0 : L.cursor, ADM.user, ADM.hidden);
    if (L !== ADM.list) return;
    r.posts.forEach(p => { ADM.posts.set(p.id, p); if (L.ids.indexOf(p.id) < 0) L.ids.push(p.id); });
    L.hasMore = r.hasMore;
    L.cursor = r.cursor;
    L.loaded = true;
  } catch (e) {
    if (admFail(e)) return;
  } finally {
    ADM.busy = false;
    if (btn) btn.disabled = false;
  }
  if (!ADM.thread) admRenderList();
}
export function admRenderList() {
  const box = $('#adm-list');
  if (!box) return;
  const L = ADM.list;
  const posts = L.ids.map(id => ADM.posts.get(id)).filter(Boolean);
  box.innerHTML = admFilterHTML() + `<div class="adm-posts" id="adm-posts">${
    !L.loaded ? '<div class="loading">불러오는 중…</div>'
      : posts.length ? posts.map(p => admPostHTML(p, false)).join('')
        : emptyHTML(ADM.hidden ? '숨긴 글이 없습니다.' : '아직 작성된 글이 없습니다.')}</div>` +
    (L.hasMore ? '<div class="adm-more"><button type="button" class="btn" data-adm="more">더 보기</button></div>' : '');
}
function admPostHTML(p, inThread) {
  const u = admPersona(p);
  const tags = [];
  const au = admAuName(p.au);
  if (au) tags.push('구분 ' + au);
  if (!inThread && p.replyToId) tags.push('답글');
  if (p.imported) tags.push(p.visibility === 'direct' ? '가져온 글(멘션한 사람만)' : '가져온 글');
  if (p.hidden) tags.push('숨김');
  if (p.npcWriter) tags.push('NPC 글 · 쓴 멤버 @' + admUser(p.npcWriter).handle);
  const focus = inThread && ADM.thread && ADM.thread.focusId === p.id;
  const head = `<header class="post-head"><span class="name"><strong>${esc(u.displayName)}</strong><span class="handle">@${esc(u.handle)}</span></span>
      <time title="${esc(fullTime(p.createdAt))}">${esc(fullTime(p.createdAt))}</time></header>`;
  if (p.deleted) {
    return `<article class="post adm-post is-deleted" data-pid="${p.id}" style="--c:${esc(u.color)}"><div class="post-av">${avatar(u)}</div>
      <div class="post-main">${head}<p class="gone">삭제된 글입니다.</p></div></article>`;
  }
  return `<article class="post adm-post${p.hidden ? ' is-hidden' : ''}${focus ? ' is-focus' : ''}" data-pid="${p.id}" style="--c:${esc(u.color)}">
      <div class="post-av">${avatar(u)}</div>
      <div class="post-main">${head}
        ${tags.length ? `<p class="adm-tags">${tags.map(t => `<span class="adm-tag${t === '숨김' ? ' is-hidden' : ''}">${esc(t)}</span>`).join('')}</p>` : ''}
        ${postBodyHTML(p, { inThread })}
        <footer class="adm-acts">
          ${inThread ? '' : '<button type="button" class="link-btn" data-adm="thread">타래 보기</button>'}
          <button type="button" class="link-btn" data-adm="hide">${p.hidden ? '다시 보이기' : '숨기기'}</button>
          <button type="button" class="link-btn adm-del" data-adm="delete">삭제</button>
        </footer>
      </div></article>`;
}
export async function admOpenThread(id) {
  ADM.listY = window.scrollY;
  ADM.thread = { focusId: id, posts: null };
  admRenderThread();
  try {
    const r = await call('apiAdminThread', ADM.token, id);
    if (!ADM.thread || ADM.thread.focusId !== id) return;
    r.posts.forEach(p => { if (!p.deleted) ADM.posts.set(p.id, p); });
    ADM.thread = { focusId: id, rootId: r.rootId, posts: r.posts };
  } catch (e) {
    if (admFail(e)) return;
    ADM.thread = null;
    admRenderList();
    return;
  }
  admRenderThread();
  const el = $(`#adm-list .adm-post[data-pid="${id}"]`);
  if (el) el.scrollIntoView({ block: 'center' });
}
export function admRenderThread() {
  const T = ADM.thread;
  const box = $('#adm-list');
  if (!box || !T) return;
  const posts = (T.posts || []).map(p => (p.deleted ? p : ADM.posts.get(p.id) || p));
  box.innerHTML = `<div class="row adm-thread-head"><button type="button" class="btn" data-adm="back">글 목록으로</button>
      <span class="hint-line">${T.posts ? `타래, 글 ${posts.filter(p => !p.deleted).length}개` : ''}</span></div>
    <div class="adm-posts adm-thread" id="adm-posts">${T.posts ? posts.map(p => admPostHTML(p, true)).join('') : '<div class="loading">불러오는 중…</div>'}</div>`;
}
export function admBack() {
  ADM.thread = null;
  admRenderList();
  window.scrollTo(0, ADM.listY || 0);
}
