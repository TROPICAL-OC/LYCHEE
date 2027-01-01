// 글 하나의 모양
import { sendingHTML } from '../compose/send.js';
import { auName } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { fullTime, postTime } from '../core/time.js';
import { goneText, isMine, isMyBot, npcTagHTML, persona } from '../core/users.js';
import { skinCardHTML, skinFor } from '../plugins/skins.js';
import { bookmarkBtnHTML, likeBtnHTML, pinBtnHTML, todoBtnHTML } from './actions.js';
import { avatar } from './avatar.js';
import { postEventHTML } from './event.js';
import { plainText, postBodyHTML, splitCw } from './text.js';
import { botTag } from '../view/chat.js';
import { auMoveBtnHTML } from '../view/thread-au.js';

export function postHTML(p, ctx) {
  ctx = ctx || {};
  // 플러그인 보기 방식(스킨)을 쓰는 구분의 글: 타임라인·프로필·북마크 목록에서는 스킨의 카드로
  if (p.id && p.au && !p.deleted && !p.pending && !ctx.inThread && !ctx.compact && !ctx.notif && !ctx.metaLine && !ctx.unsave && !ctx.user) {
    const sk = skinFor(p.au);
    const html = sk && typeof sk.hook.card === 'function' ? skinCardHTML(sk, p, ctx) : '';
    if (html) return html;
  }
  const u = ctx.user || persona(p.userId, p.au);
  const c = esc(u.color);
  if (p.deleted) {
    return `<article class="post is-deleted" data-id="${p.id}" style="--c:${c}">
      <div class="post-av">${avatar(u)}</div><div class="post-main"><p class="gone">삭제된 글입니다.</p></div></article>`;
  }
  const mine = isMine(p);
  const toMe = S.me && !mine && p.mentions && p.mentions.indexOf(S.me.id) >= 0;
  let replyLine = '';
  if (p.replyToId && ctx.prevId !== p.replyToId) {
    // 바로 위 글이 아닌 글에 단 답글: 어느 글에 달았는지 앞부분을 보여 줍니다.
    // 타래 화면에서는 누르면 그 글로 옮겨 가 잠깐 강조하고, 다른 곳에서는 타래를 엽니다.
    const parent = S.posts.get(p.replyToId);
    const label = replyLabel(p, parent);
    replyLine = ctx.inThread && parent
      ? `<button type="button" class="reply-to" data-act="jump" data-id="${parent.id}" title="원래 글로 가기">${label}</button>`
      : `<button type="button" class="reply-to" data-act="thread" data-id="${p.id}">${label}</button>`;
  } else if (p.orphan) {
    replyLine = '<span class="reply-to">미확인 게시물의 답글</span>';
  }
  if (p.pending) return pendingPostHTML(p, u, replyLine, ctx);
  const kids = ctx.threadCount ? ctx.threadCount - 1 : (S.kids.get(p.id) || 0);
  // 보관함 목록(noThreadBtn)은 글을 누르면 타래가 열리고 글 수는 아래 줄에 있어서 [타래 보기]를 두지 않습니다
  const threaded = !ctx.inThread && !ctx.noThreadBtn && (p.replyToId || kids > 0);
  const cls = ['post'];
  if (toMe && !ctx.inThread) cls.push('is-mention');
  if (ctx.focus) cls.push('is-focus');
  if (ctx.compact) cls.push('compact');
  const auAttr = p.au && S.aus.has(p.au) ? ` data-au="${p.au}"` : '';
  const auTag = p.au && !ctx.hideAu && auName(p.au) ? `<span class="au-tag">${esc(auName(p.au))}</span>` : '';
  return `<article class="${cls.join(' ')}" data-id="${p.id}" style="--c:${c}">
    <button type="button" class="post-av" data-act="profile" data-uid="${u.id}"${auAttr} aria-label="${esc(u.displayName)} 프로필">${avatar(u)}</button>
    <div class="post-main">
      ${ctx.pinned ? '<p class="pin-line"><svg aria-hidden="true"><use href="#i-tack"/></svg>고정한 글</p>' : ''}
      <header class="post-head">
        <button type="button" class="name" data-act="profile" data-uid="${u.id}"${auAttr}><strong>${esc(u.displayName)}</strong>${u.handle ? `<span class="handle">@${esc(u.handle)}</span>` : ''}</button>
        ${botTag(u)}${npcTagHTML(u)}${auTag}<time data-ts="${p.createdAt}" data-clock title="${fullTime(p.createdAt)}">${postTime(p.createdAt)}</time>
      </header>
      ${replyLine}
      ${p.event && (p.rootId || p.id) === p.id ? postEventHTML(p.event) : ''}
      ${postBodyHTML(p, ctx)}
      ${ctx.metaLine ? `<p class="post-meta">${esc(ctx.metaLine)}</p>` : ''}
      <footer class="post-actions">
        <button type="button" class="link-btn" data-act="reply" data-id="${p.id}">답글</button>
        ${threaded ? `<button type="button" class="link-btn" data-act="thread" data-id="${p.id}">타래 보기${kids ? ' ' + (ctx.threadCount || kids) : ''}</button>` : ''}
        ${p.editedAt ? `<span class="edited" title="${fullTime(p.editedAt)}">수정됨</span>` : ''}
        ${p.pub ? '<span class="pub-badge" title="로그인 없이 열람 가능한 게시물입니다.">공개</span>' : ''}
        ${p.priv ? '<span class="pub-badge" title="보낸 멤버와 받는 멤버만 볼 수 있는 글입니다.">둘만 보기</span>' : ''}
        ${p.imported && !CFG.importFeed ? `<span class="edited" title="${esc(p.sourceUri || '')}">${importedFrom(p)}</span>` : ''}
        ${ctx.readBtn ? `<button type="button" class="link-btn" data-act="read-book" data-id="${ctx.readBtn}">타래 읽기</button>` : ''}
        ${ctx.noteBtn ? `<button type="button" class="link-btn" data-act="thread-note" data-id="${ctx.noteBtn}">${ctx.hasNote ? '제목·메모 수정' : '제목·메모'}</button>` : ''}
        ${ctx.unsave ? `<button type="button" class="link-btn" data-act="unsave-thread" data-id="${ctx.unsave}">보관 해제</button>` : ''}
        <span class="pa-end">
        ${likeBtnHTML(p)}
        ${bookmarkBtnHTML(p)}
        <span class="pa-wide">
        ${p.id ? `<button type="button" class="link-btn" data-act="share" data-id="${p.id}">공유</button>` : ''}
        ${pinBtnHTML(p, ctx)}
        ${auMoveBtnHTML(p, ctx, kids)}
        ${mine ? `${p.sentBy ? '' : `<button type="button" class="link-btn" data-act="edit" data-id="${p.id}">수정</button>`}<button type="button" class="link-btn" data-act="delete" data-id="${p.id}">삭제</button>` : ''}
        ${isMyBot(p) ? `<button type="button" class="link-btn" data-act="delete" data-id="${p.id}">삭제</button>` : ''}
        ${ctx.notif ? `<button type="button" class="link-btn" data-act="notif-hide" data-id="${p.id}">알림 삭제</button>` : ''}
        </span>
        ${p.id ? `<button type="button" class="link-btn pa-dots" data-act="post-menu" data-id="${p.id}" aria-haspopup="dialog" aria-label="더 보기"><svg aria-hidden="true"><use href="#i-dots"/></svg></button>` : ''}
        ${ctx.todo ? todoBtnHTML(p) : ''}
        </span>
      </footer>
    </div>
  </article>`;
}

function pendingPostHTML(p, u, replyLine, ctx) {
  const auTag = p.au && !ctx.hideAu && auName(p.au) ? `<span class="au-tag">${esc(auName(p.au))}</span>` : '';
  return `<article class="post is-pending" data-id="${p.id}" style="--c:${esc(u.color)}" aria-busy="true">
    <div class="post-av">${avatar(u)}</div>
    <div class="post-main">
      <header class="post-head"><span class="name"><strong>${esc(u.displayName)}</strong><span class="handle">@${esc(u.handle)}</span></span>
        ${auTag}<span class="sending">${sendingHTML(p)}</span></header>
      ${replyLine}
      ${postBodyHTML(p, ctx)}
    </div>
  </article>`;
}

/** 가져온 글이 어디서 왔는지(원래 주소로) */
export function importedFrom(p) {
  const u = p.sourceUri || '';
  return /^https:\/\/(x|twitter)\.com\//.test(u) ? '트위터에서 가져옴' : /^https:\/\/discord\.com\//.test(u) ? '디스코드에서 가져옴' : '마스토돈에서 가져옴';
}
/** "‘원래 글 앞부분’에 단 답글". 상대 글에 달았으면 앞에 이름을 붙입니다 */
function replyLabel(p, parent) {
  if (!parent) return '답글';
  if (parent.deleted) return '삭제된 글에 단 답글';
  const who = parent.userId !== p.userId ? `<b>${esc(persona(parent.userId, parent.au).displayName)}</b>의 ` : '';
  const sp = splitCw(parent);
  let t = sp.cw ? 'CW: ' + goneText(sp.cw) : plainText(sp.body).replace(/\s+/g, ' ').trim();
  if (!t && parent.media && parent.media.length) t = '이미지';
  if (t.length > 24) t = t.slice(0, 24) + '…';
  return `${who}‘<span class="reply-snip">${esc(t)}</span>’에 단 답글`;
}
