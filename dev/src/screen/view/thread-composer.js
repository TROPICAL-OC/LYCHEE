// 타래의 답글 입력창
import { bindComposer, composerHTML } from '../compose/composer.js';
import { isTemp } from '../compose/send.js';
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { isMine, npcsFor, persona } from '../core/users.js';
import { skinComposer, skinFor, skinWriter } from '../plugins/skins.js';
import { splitCw } from '../post/text.js';
import { watchDock } from '../ui/viewport.js';
import { quoteText } from './chat.js';
import { renderThreadList, threadPosts } from './thread.js';

export function threadTarget() {
  const live = threadPosts().filter(p => !p.deleted);
  const chosen = S.thread.replyTo && S.posts.get(S.thread.replyTo);
  if (chosen && !chosen.deleted) return chosen;
  S.thread.replyTo = 0;
  // 스킨이 replyTo: 'root'면 고른 글이 없을 때 첫 글(게시물)에 답글(댓글)
  const sk = S.thread.skin ? skinFor(S.thread.au) : null;
  if (sk && sk.hook.replyTo === 'root') {
    const root = S.posts.get(S.thread.rootId);
    if (root && !root.deleted && !isTemp(root.id)) return root;
  }
  return live[live.length - 1] || null;
}
function replyingHTML(target) {
  const tu = persona(target.userId, target.au);
  if (S.thread.skin) {
    return `<span><b>${esc(tu.displayName)}</b> 님에게 답글 남기는 중</span>` +
      '<button type="button" class="link-btn" data-act="reply-last">취소</button>';
  }
  if (S.thread.chat) {
    return `<span><b>${esc(tu.displayName)}</b> 님의 메시지에 답장: ${esc(quoteText(target))}</span>` +
      '<button type="button" class="link-btn" data-act="reply-last">취소</button>';
  }
  return `<span><b>${esc(tu.displayName)}</b> 님의 ${S.thread.replyTo ? '선택한 글에 답글' : '마지막 글에 이어서'}${S.aus.size ? '<span class="replying-hint"> · 타래의 구분은 위쪽 [변경]에서</span>' : ''}</span>` +
    (S.thread.replyTo ? '<button type="button" class="link-btn" data-act="reply-last">마지막 글에 달기</button>' : '');
}
export function renderThreadComposer() {
  const tail = $('#thread-tail');
  if (!tail) return;
  const target = threadTarget();
  if (!target) { tail.innerHTML = ''; return; }
  const key = 'thread.' + S.thread.rootId;
  const chat = !!S.thread.chat;
  const sw = S.thread.skin ? skinWriter(S.thread.au, S.thread.rootId) : null;
  if (sw) { // 글쓰기 창을 직접 그리는 스킨: 입력칸 대신 단추
    S.thread.ctx = null;
    tail.innerHTML = `<div class="skin-write"><button type="button" class="btn btn-primary" data-act="skin-write">${esc(sw.replyLabel)}</button></div>`;
    return;
  }
  const sc = skinComposer();
  const quiet = chat || !!sc; // 채팅·스킨: 기본으로 정해진 곳에 달 때는 답글 줄을 숨김
  tail.innerHTML = '<div class="thread-dock" id="thread-dock">' + composerHTML(key, {
    placeholder: sc ? sc.placeholder : chat ? '메시지 입력' : '이 타래에 이어 쓰기', submitLabel: sc ? sc.submit : chat ? '보내기' : '이어 쓰기', au: S.thread.au || 0, grow: true,
    cw: store.get(K.draft(key) + '.cw') || splitCw(target).cw,
    // 채팅에서는 마지막 메시지에 이어 쓰는 게 기본이라, 특정 메시지에 답장할 때만 줄을 보여 줍니다
    replyHTML: `<p class="replying" style="--c:${esc(persona(target.userId, target.au).color)}"${quiet && !S.thread.replyTo ? ' hidden' : ''}>${replyingHTML(target)}</p>`,
  }) + `</div><div class="row thread-save">
      <button type="button" class="link-btn" data-act="thread-export" data-fmt="log">이 타래를 텍스트로 저장</button>
      <button type="button" class="link-btn" data-act="thread-export" data-fmt="html">웹 페이지로 저장</button></div>`;
  const ctx = {
    key, replyTo: target.id, rootId: S.thread.rootId, au: S.thread.au || 0, keepCw: true,
    onDone: t => {
      S.thread.replyTo = 0;
      keepNpc(t);
      if (ctx.setBig) ctx.setBig(false); // 보내면 다시 두 줄로
      updateThreadTarget();
      setTimeout(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }), 30);
    },
  };
  // 스킨이 보통 입력칸을 쓰게 한 타래(메신저)에서는 내가 NPC로 말하던 대화면 그 NPC가 골라져 있게 합니다
  const inline = S.thread.skin && !!skinWriter(S.thread.au);
  const keepNpc = sent => {
    if (!inline || !ctx.setNpc) return;
    const mine = sent || S.thread.ids.map(i => S.posts.get(i)).filter(p => p && !p.deleted && isMine(p)).pop();
    const n = mine && mine.npc && mine.npc.id && npcsFor(ctx.au).find(x => x.id === mine.npc.id);
    ctx.setNpc(n ? { id: n.id } : null);
    ctx.npcWait = !!(mine && mine.npc && mine.npc.id && !n); // 아직 모르는 NPC(다른 기기에서 만듦): 목록을 받으면 다시 고름
  };
  ctx.recallNpc = () => { if (ctx.npcWait && !ctx.npc) keepNpc(); };
  S.thread.ctx = ctx;
  bindComposer($('.composer', tail), ctx);
  keepNpc();
  watchDock($('#thread-dock'));
}
export function updateThreadTarget() {
  if (!S.thread) return;
  const target = threadTarget();
  if (!target) { renderThreadComposer(); return; }
  if (!S.thread.ctx || !$('#thread-tail .composer')) { renderThreadComposer(); if (S.thread.skin) renderThreadList(); return; }
  S.thread.ctx.replyTo = target.id;
  S.thread.ctx.recallNpc();
  const line = $('#thread-tail .replying');
  if (line) {
    line.style.setProperty('--c', persona(target.userId, target.au).color);
    line.innerHTML = replyingHTML(target);
    line.hidden = !!((S.thread.chat || S.thread.skin) && !S.thread.replyTo);
  }
  if (S.thread.skin) renderThreadList(); // 스킨은 답글을 달 글을 표시해 둘 수 있게 다시 그림
}
