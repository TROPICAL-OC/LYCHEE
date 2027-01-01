// @ts-check
// 구분 보기 방식(플러그인 스킨)
import { LOCK_TEXT } from '../app/notice.js';
import { openEdit, replyTo } from '../compose/windows.js';
import { auList, auView } from '../core/aus.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { toast, toastBad } from '../core/ui.js';
import { persona } from '../core/users.js';
import { jumpTo } from '../feed/list.js';
import { go } from '../nav/router.js';
import { livePlugins } from './runtime.js';
import { deletePost, todoBtnHTML } from '../post/actions.js';
import { openShare } from '../share/share.js';
import { closeModal } from '../ui/modal.js';

// ── 구분 보기 방식(플러그인 스킨): 채팅 형식처럼 구분마다 고르는 형식을 플러그인이 더합니다 ──
const SKIN_ID_RE = /^[a-z0-9][a-z0-9-]{0,29}$/;
/** 켜진 플러그인의 보기 방식 [{ key: 'skin:<플러그인>.<스킨>', pl, id, name, desc, hook }] */
function pluginSkins() {
  return livePlugins().flatMap(pl => (Array.isArray(pl.hooks.skins) ? pl.hooks.skins : [])
    .filter(sk => sk && SKIN_ID_RE.test(String(sk.id || '')) && sk.name)
    .map(sk => ({ key: 'skin:' + pl.id + '.' + sk.id, pl: pl.id, id: String(sk.id), name: String(sk.name).slice(0, 20), desc: String(sk.desc || '').slice(0, 80), hook: sk })));
}
/** 이 구분에 쓸 플러그인 스킨. 기본·채팅 형식이거나 그 플러그인이 꺼졌으면 null(기본 형식으로 보임) */
export function skinFor(au) {
  const v = auView(au);
  return v.indexOf('skin:') === 0 ? pluginSkins().find(sk => sk.key === v) || null : null;
}
/** 타임라인 카드: 스킨의 card(글, 정보)가 돌려준 내용을 글 칸(.post)으로 감쌉니다. 오류·빈 값이면 ''(기본 카드). 답하지 않은 멘션 목록이면 아래에 ×를 붙입니다 */
export function skinCardHTML(sk, p, ctx) {
  let r;
  try { r = sk.hook.card(p, { au: p.au, showAu: !ctx.hideAu }); } catch (e) { console.error('플러그인 스킨 오류: ' + sk.pl, e); return ''; }
  const html = typeof r === 'string' ? r : r && typeof r.html === 'string' ? r.html : '';
  if (!html) return '';
  const cls = r && typeof r === 'object' && r.cls ? String(r.cls).split(/\s+/).filter(c => /^[a-z][a-z0-9-]{0,40}$/.test(c)) : [];
  return `<article class="${['post', 'skin-card', 'skin-' + sk.pl].concat(cls).join(' ')}" data-id="${p.id}" style="--c:${esc(persona(p.userId, p.au).color)}">${html}${ctx.todo ? `<div class="skin-todo">${todoBtnHTML(p)}</div>` : ''}</article>`;
}
/** 이 구분의 스킨이 글쓰기 창을 직접 그리면 그 도구 { label, open } (아니면 null). 타래에서는 rootId를 주면 스킨의 inline이 참인 타래(메신저 등)는 보통 입력칸을 씁니다 */
export function skinWriter(au, rootId) {
  const sk = skinFor(Number(au) || 0);
  const w = sk && sk.hook.write;
  if (w && rootId && typeof w.inline === 'function') {
    const posts = Array.from(S.posts.values()).filter(p => (p.rootId || p.id) === rootId && !p.deleted && !p.pending).sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
    try { if (posts.length && w.inline(posts)) return null; } catch (e) { console.error('플러그인 스킨 오류: ' + sk.pl, e); }
  }
  return w && typeof w.open === 'function' ? { label: String(w.label || '글쓰기').slice(0, 12), replyLabel: String(w.replyLabel || w.label || '답글').slice(0, 12), open: w.open, pl: sk.pl } : null;
}
/** 스킨의 글쓰기 창 열기. o: { au, replyTo(답글을 달 글, 새 글이면 0), rootId, text } */
export function openSkinWriter(w, o) {
  if (S.locked) { toast(LOCK_TEXT); return; }
  try { w.open(Object.assign({ au: 0, replyTo: 0, rootId: 0, text: '' }, o)); } catch (e) { console.error('플러그인 글쓰기 창 오류: ' + w.pl, e); toastBad('글쓰기 창을 열지 못했습니다.'); }
}
/** 타래 화면: 스킨의 thread(글 목록, 정보). 오류·빈 값이면 ''(기본 형식) */
export function skinThreadHTML(sk, posts) {
  try {
    const r = sk.hook.thread(posts.slice(), { au: S.thread.au || 0, rootId: S.thread.rootId, focusId: S.thread.focusId, replyTo: S.thread.replyTo || 0 });
    return typeof r === 'string' ? r : '';
  } catch (e) { console.error('플러그인 스킨 오류: ' + sk.pl, e); return ''; }
}
/** 스킨 타래의 입력칸 문구 { placeholder, submit }(스킨이 아니면 null) */
export function skinComposer() {
  const sk = S.thread && S.thread.skin ? skinFor(S.thread.au) : null;
  if (!sk) return null;
  const c = sk.hook.composer || {};
  return { placeholder: String(c.placeholder || '댓글 달기').slice(0, 30), submit: String(c.submit || '게시').slice(0, 10) };
}
/** 구분 설정에서 고를 보기 방식(플러그인 스킨이 있을 때만 고르는 칸으로, 없으면 예전처럼 채팅 형식 체크 칸) */
export function auViewPicker() { return pluginSkins().length > 0 || auList().some(a => auView(a.id).indexOf('skin:') === 0); }
export function auViewOptions(cur) {
  const opts = [{ v: '', t: '기본 형식' }, { v: 'chat', t: '채팅 형식' }].concat(pluginSkins().map(sk => ({ v: sk.key, t: sk.name })));
  if (cur && !opts.some(o => o.v === cur)) opts.push({ v: cur, t: '꺼진 플러그인의 형식' });
  return opts.map(o => `<option value="${esc(o.v)}"${o.v === cur ? ' selected' : ''}>${esc(o.t)}</option>`).join('');
}
export function auViewDesc(v) {
  if (v === 'chat') return '타래를 메신저처럼 말풍선으로 표시합니다.';
  if (v.indexOf('skin:') === 0) { const sk = pluginSkins().find(x => x.key === v); return sk ? sk.desc : '이 형식을 더한 플러그인이 꺼져 있어 기본 형식으로 보입니다.'; }
  return '타래를 글 목록으로 표시합니다.';
}
/** 플러그인 api.postAction: 글에 하는 일 */
export const SKIN_ACTS = {
  reply: (id, o) => replyTo(id, o && typeof o.text === 'string' ? o.text.slice(0, 500) : ''),
  thread: id => { closeModal(); go('thread', { id }); },
  edit: id => { closeModal(); openEdit(id); },
  delete: id => { closeModal(); deletePost(id); },
  share: id => { closeModal(); openShare(id); },
  jump: id => jumpTo(id),
};
