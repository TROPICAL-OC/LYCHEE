// 채팅 형식으로 보는 타래
import { sendingHTML } from '../compose/send.js';
import { CFG } from '../core/config.js';
import { S } from '../core/state.js';
import { esc, pad } from '../core/text.js';
import { fullTime } from '../core/time.js';
import { goneText, isMine, isMyBot, npcTagHTML, persona } from '../core/users.js';
import { jumpTo } from '../feed/list.js';
import { bookmarkBtnHTML } from '../post/actions.js';
import { avatar } from '../post/avatar.js';
import { importedFrom } from '../post/card.js';
import { postEventHTML } from '../post/event.js';
import { plainText, postBodyHTML, splitCw } from '../post/text.js';

// 같은 사람이 5분 안에 이어 보낸 메시지는 한 덩어리로 묶고, 날짜가 바뀌면 구분선을 넣습니다.
// 내 메시지는 오른쪽, 상대는 왼쪽. 바로 앞 메시지가 아닌 글에 단 답글은 원래 글을 짧게 인용합니다.
const CHAT_GROUP_MS = 5 * 60 * 1000;
function dayLabel(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
}
function clockLabel(ts) {
  const d = new Date(ts);
  const h = d.getHours();
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(d.getMinutes())}`;
}
export function quoteText(p) {
  if (!p) return '이 타래에 없는 글';
  if (p.deleted) return '삭제된 메시지';
  const sp = splitCw(p);
  if (sp.cw) return 'CW: ' + goneText(sp.cw);
  const t = plainText(sp.body).replace(/\s+/g, ' ').trim() || (p.media && p.media.length ? '이미지' : '');
  return t.length > 60 ? t.slice(0, 60) + '…' : t;
}
/** 봇 표시. 이름이 이미 '봇'이면 겹치니 붙이지 않습니다 */
export function botTag(u) { return u && u.bot && String(u.displayName || '').trim() !== '봇' ? '<span class="bot-tag">봇</span>' : ''; }
/** 칸(날짜 줄, 같은 사람이 이어 쓴 묶음)마다 HTML */
export function chatParts(posts) {
  const out = [];
  let lastDay = '', group = null;
  const flush = () => { if (group) out.push(chatGroupHTML(group)); group = null; };
  posts.forEach((p, i) => {
    const day = new Date(p.createdAt).toDateString();
    if (day !== lastDay) { flush(); out.push(`<div class="chat-day"><span>${dayLabel(p.createdAt)}</span></div>`); lastDay = day; }
    if (!group || group.uid !== p.userId || p.createdAt - group.last > CHAT_GROUP_MS) { flush(); group = { uid: p.userId, items: [], last: 0 }; }
    group.items.push({ p, prevId: i ? posts[i - 1].id : 0 });
    group.last = p.createdAt;
  });
  flush();
  return out;
}
function chatGroupHTML(g) {
  const au = S.thread.au || 0;
  const u = persona(g.uid, au);
  const mine = !!(S.me && g.uid === S.me.id);
  const auAttr = au && S.aus.has(au) ? ` data-au="${au}"` : '';
  const msgs = g.items.map((it, i) => msgHTML(it.p, it.prevId, i === g.items.length - 1, mine)).join('');
  return `<div class="msg-group ${mine ? 'mine' : 'theirs'}" style="--c:${esc(u.color)}">
    ${mine ? '' : `<button type="button" class="msg-av" data-act="profile" data-uid="${u.id}"${auAttr} aria-label="${esc(u.displayName)} 프로필">${avatar(u, 'sm')}</button>`}
    <div class="msg-col">${mine ? '' : `<div class="msg-name">${esc(u.displayName)}${botTag(u) ? ' ' + botTag(u) : ''}${npcTagHTML(u) ? ' ' + npcTagHTML(u) : ''}</div>`}${msgs}</div>
  </div>`;
}
function msgHTML(p, prevId, last, mine) {
  const cls = ['msg'];
  if (p.id === S.thread.focusId && p.id !== S.thread.rootId) cls.push('is-focus');
  const time = `<time title="${fullTime(p.createdAt)}">${clockLabel(p.createdAt)}</time>`;
  if (p.deleted) {
    return `<div class="${cls.join(' ')} is-deleted" data-id="${p.id}"><div class="bubble"><p class="gone">삭제된 메시지입니다.</p></div>${last ? `<div class="msg-meta">${time}</div>` : ''}</div>`;
  }
  // 바로 앞 메시지가 아닌 글에 단 답장: 말풍선 위에 한 줄 글자로만 알려 줍니다(누르면 원래 메시지로)
  let quote = '';
  if (p.replyToId && p.replyToId !== prevId) {
    const parent = S.posts.get(p.replyToId);
    const who = parent && parent.rootId === p.rootId ? persona(parent.userId, parent.au).displayName : '';
    quote = `<button type="button" class="msg-reply" data-act="chat-jump" data-id="${p.replyToId}"><span class="msg-reply-who">${who ? `<b>${esc(who)}</b>에게 답장` : '답장'}</span><span class="msg-reply-text">${esc(quoteText(parent))}</span></button>`;
  } else if (p.orphan) {
    quote = '<span class="msg-reply">가져오지 않은 글에 단 답장</span>';
  }
  if (p.pending) {
    cls.push('is-pending');
    return `<div class="${cls.join(' ')}" data-id="${p.id}" aria-busy="true">${quote}<div class="bubble">${postBodyHTML(p, { inThread: true })}</div><div class="msg-meta"><span class="sending">${sendingHTML(p)}</span></div></div>`;
  }
  const meta = [];
  if (p.editedAt) meta.push(`<span class="edited" title="${fullTime(p.editedAt)}">수정됨</span>`);
  if (p.pub) meta.push('<span class="pub-badge" title="로그인 없이 열람 가능한 게시물입니다.">공개</span>');
  if (p.imported && !CFG.importFeed) meta.push(`<span class="edited" title="${esc(p.sourceUri || '')}">${importedFrom(p)}</span>`);
  if (last) meta.push(time);
  return `<div class="${cls.join(' ')}" data-id="${p.id}">
    ${quote}
    ${p.event && (p.rootId || p.id) === p.id ? postEventHTML(p.event) : ''}
    <div class="bubble">${postBodyHTML(p, { inThread: true })}</div>
    ${meta.length ? `<div class="msg-meta">${meta.join('')}</div>` : ''}
    <div class="msg-acts">
      <button type="button" class="link-btn" data-act="reply" data-id="${p.id}">답글</button>
      ${bookmarkBtnHTML(p)}
      <button type="button" class="link-btn" data-act="share" data-id="${p.id}">공유</button>
      ${isMine(p) ? `${p.sentBy ? '' : `<button type="button" class="link-btn" data-act="edit" data-id="${p.id}">수정</button>`}<button type="button" class="link-btn" data-act="delete" data-id="${p.id}">삭제</button>` : ''}
      ${isMyBot(p) ? `<button type="button" class="link-btn" data-act="delete" data-id="${p.id}">삭제</button>` : ''}
    </div>
  </div>`;
}
/** 인용을 누르면 원래 메시지로 */
export function chatJump(id) { jumpTo(id); }
