// 글쓰기 창: 새 글, 답글, 수정, 다른 앱에서 공유받은 글
import { bindComposer, composerHTML } from './composer.js';
import { addMediaFiles, mediaItemFrom, renderTray } from './media-tray.js';
import { KEPT_TEXT } from './send.js';
import { CF, CFG } from '../core/config.js';
import { $, narrow } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { persona } from '../core/users.js';
import { openSkinWriter, skinWriter } from '../plugins/skins.js';
import { postHTML } from '../post/card.js';
import { mediaOn } from '../post/media.js';
import { splitCw } from '../post/text.js';
import { closeModal, modalHead, openModal } from '../ui/modal.js';
import { updateThreadTarget } from '../view/thread-composer.js';

export function defaultAu() {
  if (S.homeAu !== 'all') return Number(S.homeAu) || 0;
  const last = Number(store.get(K.lastAu) || 0);
  return S.aus.has(last) ? last : 0;
}
/** give: 다른 앱에서 공유받은 { text, files } */
export function openCompose(give) {
  // 휴대폰에서는 숨긴 홈 작성창과 같은 임시 저장을 이어 씁니다
  const key = give ? 'share' : narrow() ? 'home' : 'new';
  openModal(modalHead('새 글') + composerHTML(key, { placeholder: '무슨 일이 일어나고 있나요?', rows: 4, auPick: true, au: defaultAu() }), card => {
    const form = $('.composer', card);
    const ctx = { key, replyTo: 0, onDone: t => { closeModal(); toast(t.waiting ? KEPT_TEXT : '게시했습니다.'); } };
    bindComposer(form, ctx);
    if (give) {
      form.elements.content.value = give.text;
      form.elements.content.dispatchEvent(new Event('input'));
      if (give.files.length) { if (mediaOn()) addMediaFiles(ctx, give.files); else toast('이 사이트에서는 글에 이미지를 첨부할 수 없습니다.'); }
    }
    form.elements.content.focus();
  });
}
/** 다른 앱의 '공유'에서 리치를 골라 열었으면(서비스 워커가 잠깐 적어 둠) 그 내용으로 새 글 창을 엽니다 */
export async function takeShare() {
  if (!CF || !S.me || !/[?&]share=1/.test(location.search) || !('caches' in window)) return;
  history.replaceState(history.state, '', location.pathname + location.hash);
  try {
    const c = await caches.open('lychee-share');
    const r = await c.match('data');
    if (!r) return;
    const d = await r.json();
    const files = [];
    for (let i = 0; i < d.n; i++) {
      const f = await c.match('file-' + i);
      if (f) { const b = await f.blob(); files.push(new File([b], 'share-' + i, { type: b.type })); }
    }
    await caches.delete('lychee-share');
    if (Date.now() - d.at > 10 * 60000) return;
    // 크롬은 주소를 text에 넣어 주는 일이 많아 같은 것은 한 번만
    const parts = [];
    [d.title, d.text, d.url].forEach(x => { x = String(x || '').trim(); if (x && !parts.some(p => p.indexOf(x) >= 0)) parts.push(x); });
    openCompose({ text: parts.join('\n').slice(0, CFG.maxPost), files });
  } catch (e) { console.warn('share', e); }
}

let replyWait = 0;
export function replySoon(id) {
  clearInterval(replyWait);
  let n = 0;
  replyWait = setInterval(() => {
    const here = S.view && S.view.name === 'thread' && S.thread && S.posts.has(id) && S.thread.ids && S.thread.ids.indexOf(id) >= 0;
    if (!here && ++n < 60) return;
    clearInterval(replyWait);
    if (here && !S.locked) openReply(id);
  }, 150);
}
function openReply(id) {
  const p = S.posts.get(id);
  if (!p) return;
  if (skinWriter(p.au, p.rootId || p.id)) { replyTo(id); return; }
  const u = persona(p.userId, p.au);
  const key = 'reply.' + id;
  openModal(modalHead('답글 작성') +
    `<div class="parent">${postHTML(p, { compact: true })}</div>` +
    composerHTML(key, { placeholder: `${u.displayName} 님에게 답글`, submitLabel: '답글 달기', rows: 3, au: p.au || 0, cw: store.get(K.draft(key) + '.cw') || splitCw(p).cw }), card => {
    $('.parent .post', card).classList.add('ln-bottom');
    const form = $('.composer', card);
    bindComposer(form, { key, replyTo: id, rootId: p.rootId, au: p.au || 0, onDone: t => { closeModal(); toast(t.waiting ? KEPT_TEXT : '답글을 달았습니다.'); } });
    form.elements.content.focus();
  });
}

export function openEdit(id) {
  const p = S.posts.get(id);
  if (!p) return;
  const sp = splitCw(p);
  const isRoot = (p.rootId || p.id) === p.id;
  openModal(modalHead('글 수정') + composerHTML('edit.' + id, { value: sp.body, cw: sp.cw, submitLabel: '수정', rows: 4, au: p.au || 0, noEdit: true, eventOk: isRoot, event: p.event || null }), card => {
    const form = $('.composer', card);
    const ctx = { key: 'edit.' + id, editId: id, rootId: p.rootId, au: p.au || 0, max: p.imported ? CFG.importMax : CFG.maxPost, onDone: () => { closeModal(); toast('수정했습니다.'); } };
    bindComposer(form, ctx);
    if (ctx.media && p.media && p.media.length) { ctx.media = p.media.map(mediaItemFrom); renderTray(ctx); }
    const ta = form.elements.content;
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  });
}

/** 답글 쓰기. text를 주면 입력칸의 커서 자리에 넣어 둡니다(플러그인 api.postAction('reply', 글, { text })) */
export function replyTo(id, text) {
  const rp = S.posts.get(id);
  const sw = rp && skinWriter(rp.au, rp.rootId || rp.id);
  if (sw) { closeModal(); openSkinWriter(sw, { au: rp.au || 0, replyTo: id, rootId: rp.rootId || id, text: text || '' }); return; }
  if (S.view && S.view.name === 'thread' && S.thread && S.thread.ids.indexOf(id) >= 0) {
    // 스킨 타래에서 첫 글(게시물)에 다는 것은 기본 자리(댓글)라 답글 줄을 띄우지 않음
    S.thread.replyTo = S.thread.skin && id === S.thread.rootId ? 0 : id;
    updateThreadTarget();
    const ta = $('#thread-tail textarea');
    if (ta) { ta.scrollIntoView({ block: 'center' }); ta.focus(); if (text) insertComposerText(ta, text); }
    return;
  }
  openReply(id);
  const ta = $('#modal .composer textarea[name="content"]');
  if (ta && text) insertComposerText(ta, text);
}
/** 글쓰기 칸의 커서 자리에 글 넣기(앞 글과 붙지 않게 띄어 씀) */
export function insertComposerText(ta, text) {
  const a = ta.selectionStart, b = ta.selectionEnd;
  const before = ta.value.slice(0, a);
  ta.setRangeText((before && !/\s$/.test(before) ? ' ' : '') + text, a, b, 'end');
  ta.dispatchEvent(new Event('input', { bubbles: true }));
  ta.focus();
}
