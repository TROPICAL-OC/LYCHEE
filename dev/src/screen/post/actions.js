// @ts-check
// 글에 하는 일: 삭제, 마음, ⋯ 메뉴, 북마크, 프로필 고정
import { closeAuMenu, openChipMenu } from '../compose/persona-chip.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { ARCH_BASE, feedable, removeId } from '../core/feed-ids.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { BOT_ID, persona } from '../core/users.js';
import { applyChanges } from '../live/poll.js';
import { plainText, splitCw } from './text.js';
import { confirmBox } from '../ui/modal.js';
import { renderBmList } from '../view/bookmarks.js';
import { renderTodoList } from '../view/notifications.js';
import { rememberPins, renderProfPins } from '../view/profile.js';

export async function deletePost(/** @type {number} */ id) {
  const tp = S.posts.get(id);
  const ok = await confirmBox(tp && tp.userId === BOT_ID ? '이 봇 답글을 삭제하시겠습니까? 결과는 다시 굴릴 수 없습니다.' : '이 글을 삭제하시겠습니까? 되돌릴 수 없습니다. 답글이 달린 글은 타래에 ‘삭제된 글’ 자리만 남습니다.', '삭제');
  if (!ok) return;
  try {
    const p = await call('apiDeletePost', S.token, id);
    applyChanges([], [p]);
    toast('글을 삭제했습니다.');
  } catch (e) { handleErr(e); }
}

/** 답하지 않은 멘션 목록에서 빼는 × */
export function todoBtnHTML(p) {
  return `<button type="button" class="todo-x" data-act="todo-done" data-id="${p.id}" aria-label="대기열에서 빼기" title="대기열에서 빼기">×</button>`;
}

// ───────────── 마음 ─────────────
// 멤버 모두에게 보이는 마음(♥). 글 아래 수와, 마우스를 올리면 누가 찍었는지
function likeNames(p) { return (p.likes || []).map(uid => persona(uid, p.au).displayName).join(', '); }
export function likeBtnHTML(p) {
  if (!CFG.likes || !S.me || !p.id || p.pending || p.deleted) return ''; // 가져온 글(lite의 보관함 글 포함)에도
  const n = (p.likes || []).length;
  const on = (p.likes || []).indexOf(S.me.id) >= 0;
  const who = n ? `${likeNames(p)} 님이 마음을 찍었습니다` : '';
  return `<button type="button" class="link-btn like-btn" data-act="like" data-id="${p.id}" aria-pressed="${on}" aria-label="${on ? '마음 취소' : '마음 찍기'}${n ? ` (${n}명: ${esc(likeNames(p))})` : ''}"${who ? ` title="${esc(who)}"` : ''}><svg aria-hidden="true"><use href="#i-heart"/></svg>${n ? `<span>${n}</span>` : ''}</button>`;
}
function paintLike(id) {
  const p = S.posts.get(id);
  if (!p) return;
  $$(`[data-act="like"][data-id="${id}"]`).forEach(b => { b.outerHTML = likeBtnHTML(p); });
  // 대기열: 마음을 찍으면 빠짐
  if (S.todo && (p.likes || []).indexOf(S.me.id) >= 0 && S.todo.ids.indexOf(id) >= 0) { removeId(S.todo.ids, id); S.todo.total = Math.max(0, S.todo.total - 1); renderTodoList(); }
}
export async function toggleLike(id, want) {
  const p = S.posts.get(id);
  if (!p || !CFG.likes) return null;
  const had = (p.likes || []).slice();
  const on = want == null ? had.indexOf(S.me.id) < 0 : !!want;
  p.likes = on ? Array.from(new Set(had.concat(S.me.id))) : had.filter(x => x !== S.me.id);
  if (!p.likes.length) delete p.likes;
  paintLike(id);
  try {
    const r = await call('apiLike', S.token, id, on);
    const cur = S.posts.get(id);
    if (cur) { if (r.likes.length) cur.likes = r.likes; else delete cur.likes; paintLike(id); }
    return r.likes;
  } catch (e) {
    const cur = S.posts.get(id);
    if (cur) { if (had.length) cur.likes = had; else delete cur.likes; paintLike(id); }
    handleErr(e);
    return null;
  }
}

// ───────────── 글 메뉴(⋯, 휴대폰 폭) ─────────────
// 넓은 화면에서 글 아래에 늘어놓는 단추(.pa-wide)를 휴대폰에서는 아래에서 올라오는 목록 하나로 모읍니다.
// 그 글에 실제로 있는 단추를 읽어서 만들므로, 넓은 화면과 할 수 있는 일이 늘 같습니다
const POST_MENU_ICON = { share: 'i-link', pin: 'i-tack', 'post-au': 'i-globe', edit: 'i-pen', delete: 'i-trash', 'notif-hide': 'i-bell' };
export function openPostMenu(btn, id) {
  const p = S.posts.get(id);
  const post = btn.closest('.post');
  if (!p || !post) return;
  const item = (act, label, icon) => `<button type="button" data-act="${act}" data-id="${id}"${act === 'delete' ? ' class="is-danger"' : ''}><svg aria-hidden="true"><use href="#${icon}"/></svg>${esc(label)}</button>`;
  const acts = $$('.pa-wide [data-act]', post).map(b => item(b.dataset.act, b.textContent.trim(), POST_MENU_ICON[b.dataset.act] || 'i-dots'));
  const text = splitCw(p).body.trim();
  if (text) acts.unshift(item('copy-post', '글 복사', 'i-copy'));
  const who = persona(p.userId, p.au).displayName;
  const el = openChipMenu(btn, `<div class="au-menu-head"><b id="pm-title">${esc(who)} 님의 글</b>${text ? `<span class="pm-snip">${esc(plainText(text).replace(/\s+/g, ' ').slice(0, 60))}</span>` : ''}</div><div class="au-menu-acts">${acts.join('')}</div>`,
    'pm-title', e => { if (e.target.closest('[data-act]')) closeAuMenu(); }, 'post-menu'); // 누른 일은 화면 공통 처리(onAct)가 이어서 합니다
  const first = $('.au-menu-acts button', el);
  if (first) first.focus({ preventScroll: true });
}

// ───────────── 북마크 ─────────────
export function bookmarkBtnHTML(p) {
  if (!S.me || !p.id || p.pending || p.deleted || (p.id >= ARCH_BASE() && !CFG.importFeed)) return '';
  const on = !!(S.bookmarks && S.bookmarks.has(p.id));
  return `<button type="button" class="link-btn bm-btn" data-act="bookmark" data-id="${p.id}" aria-pressed="${on}"><svg aria-hidden="true"><use href="#i-bookmark${on ? '-on' : ''}"/></svg><span>${on ? '북마크 해제' : '북마크'}</span></button>`;
}
export function paintBookmark(id) {
  const on = S.bookmarks.has(id);
  $$(`[data-act="bookmark"][data-id="${id}"]`).forEach(b => { b.setAttribute('aria-pressed', String(on)); const t = $('span', b), u = $('use', b); if (t) t.textContent = on ? '북마크 해제' : '북마크'; if (u) u.setAttribute('href', on ? '#i-bookmark-on' : '#i-bookmark'); });
}
// ───────────── 프로필에 고정한 글(메인트) ─────────────
const PIN_MAX = 5;
/** 고정할 수 있는 글: 내가 쓴 글(NPC로 쓴 글·DM은 빼고), 프로필 목록에 보이는 글 */
function pinnable(p) { return !!(S.me && p && p.id && !p.pending && !p.deleted && p.userId === S.me.id && !p.npc && !p.direct && feedable(p)); }
/** [고정] 단추: 내 프로필 목록과 타래 화면에서만(다른 목록은 단추가 많아서) */
export function pinBtnHTML(p, ctx) {
  if (!(ctx.inThread || (ctx.prof && S.prof && S.me && S.prof.uid === S.me.id)) || !pinnable(p)) return '';
  const on = !!(S.pins && S.pins.has(p.id));
  return `<button type="button" class="link-btn pin-btn" data-act="pin" data-id="${p.id}" aria-pressed="${on}">${on ? '고정 해제' : '고정'}</button>`;
}
export function paintPin(id) {
  const on = S.pins.has(id);
  $$(`[data-act="pin"][data-id="${id}"]`).forEach(b => { b.setAttribute('aria-pressed', String(on)); b.textContent = on ? '고정 해제' : '고정'; });
}
/** 보고 있는 내 프로필의 고정한 글 칸을 맞춥니다 */
function syncProfPins(id, on) {
  const st = S.prof;
  if (!st || st.plugin || st.tab || !st.pins || !S.me || st.uid !== S.me.id) return;
  const p = S.posts.get(id);
  removeId(st.pins, id);
  if (on && p && (st.au == null || (p.au || 0) === st.au)) st.pins.unshift(id);
  rememberPins(st);
  renderProfPins();
}
export async function togglePin(id) {
  if (!S.pins) S.pins = new Set();
  const on = !S.pins.has(id);
  if (on) {
    const live = Array.from(S.pins).filter(x => { const p = S.posts.get(x); return !p || !p.deleted; });
    if (live.length >= PIN_MAX) { toast(`프로필에는 글을 ${PIN_MAX}개까지 고정할 수 있습니다. 고정한 글 하나를 해제한 뒤 다시 시도해 주세요.`); return; }
  }
  if (on) S.pins.add(id); else S.pins.delete(id);
  paintPin(id);
  syncProfPins(id, on);
  try {
    await call('apiPinPost', S.token, id, on);
    toast(on ? '프로필 맨 위에 고정했습니다.' : '고정을 해제했습니다.');
  } catch (e) {
    if (on) S.pins.delete(id); else S.pins.add(id);
    paintPin(id);
    syncProfPins(id, !on);
    handleErr(e);
  }
}

export async function toggleBookmark(id) {
  if (!S.bookmarks) S.bookmarks = new Set();
  const on = !S.bookmarks.has(id);
  if (on) S.bookmarks.add(id); else S.bookmarks.delete(id);
  paintBookmark(id);
  try {
    await call('apiBookmark', S.token, id, on);
    toast(on ? '북마크에 추가했습니다.' : '북마크에서 삭제했습니다.');
    if (!on && S.bm && S.view && S.view.name === 'bookmarks') { removeId(S.bm.ids, id); renderBmList(); }
  } catch (e) {
    if (on) S.bookmarks.delete(id); else S.bookmarks.add(id);
    paintBookmark(id);
    handleErr(e);
  }
}
