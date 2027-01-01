// 계정·자동봇·NPC·삭제된 계정
import { CFG } from './config.js';
import { S } from './state.js';

// 자동봇: 로그인하는 계정이 아니라 글쓴이 번호 -1로 남는 목소리(Cloudflare 판에서만)
export const BOT_ID = -1;
export function botUser() {
  return S.bot || { id: BOT_ID, handle: 'bot', displayName: '봇', color: '#6f7486', avatarUrl: '', headerUrl: '', bio: '', bot: true };
}
export function setBot(b) {
  if (!b) return false;
  const sig = JSON.stringify(b);
  if (sig === S.botSig) return false;
  S.botSig = sig;
  S.bot = b;
  return true;
}
// 삭제된 계정 반영하기(GitHub판): 설정에 적어 둔 아이디의 멘션을 화면에서만 바꿔 보여 줍니다. 저장된 글은 그대로입니다
export const GONE_LABEL = '@알 수 없는 사용자';
export function setGone(list) {
  const sig = JSON.stringify(list || []);
  if (sig === (S.goneSig || '[]')) return false;
  S.goneSig = sig;
  S.gone = list || [];
  return true;
}
/** 등록한 아이디의 멘션을 바꾼 글(src/gone.js와 같은 규칙). 지금 있는 멤버·NPC·자동봇의 아이디는 그대로 둡니다 */
export function goneText(text) {
  text = String(text || '');
  if (!S.gone || !S.gone.length || text.indexOf('@') < 0) return text;
  const list = S.gone.filter(x => !byHandle(x));
  if (!list.length) return text;
  const names = list.sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (/[A-Za-z0-9_]$/.test(x) ? '(?!\\.?[A-Za-z0-9_])' : ''));
  const re = new RegExp('https?:\\/\\/[^\\s<>"]+|(^|[^A-Za-z0-9_])@(?:' + names.join('|') + ')(?:@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)+)?', 'gi');
  return text.replace(re, (all, pre) => (pre === undefined ? all : pre + GONE_LABEL));
}
// NPC(GitHub판): 회원이 아닌 이름으로 올린 글. 글쓴이 번호는 함께 쓰는 NPC n이면 -1000-n, 이번 글만 쓴 이름이면 -10억-글 번호
export const NPC_BASE = -1000, ONEOFF_BASE = -1e9;
export const npcOn = () => !!CFG.npc;
export const NPC_COLOR = '#7a7f8c';
export function npcUser(id) {
  const blank = { id, handle: '', displayName: 'NPC', color: NPC_COLOR, avatarUrl: '', headerUrl: '', bio: '', npc: true };
  if (id <= ONEOFF_BASE) return S.oneOff.get(id) || blank;
  const n = S.npcs.get(NPC_BASE - id);
  return n ? { id, handle: n.handle, displayName: n.name, color: n.color || NPC_COLOR, avatarUrl: n.avatarUrl, headerUrl: '', bio: n.bio || '', npc: true, npcId: n.id, npcAu: n.au || 0, gone: !!n.deleted } : blank;
}
export function setNpcs(list) {
  const sig = JSON.stringify(list || []);
  if (sig === S.npcsSig) return false;
  S.npcsSig = sig;
  S.npcs = new Map((list || []).map(n => [n.id, n]));
  return true;
}
/** 이 구분의 글에 쓸 수 있는 NPC(지우지 않은 것, 모든 구분용이거나 그 구분용) */
export function npcsFor(au) { return Array.from(S.npcs.values()).filter(n => !n.deleted && (!n.au || n.au === (Number(au) || 0))); }
/** 내가 쓴 글(NPC로 올린 글 포함): 수정·삭제는 쓴 사람만 */
export function isMine(p) { return !!(S.me && p && (p.userId === S.me.id || (p.npc && p.npc.mine))); }
export function npcTagHTML(u) { return u && u.npc ? '<span class="bot-tag npc-tag" title="멤버가 NPC로 올린 글">NPC</span>' : ''; }
export function user(id) {
  if (id === BOT_ID) return botUser();
  if (id <= NPC_BASE) return npcUser(id);
  return S.users.get(id) || { id, handle: 'unknown', displayName: '알 수 없음', color: '#8a879c', avatarUrl: '', bio: '' };
}
export function byHandle(h) {
  h = h.toLowerCase();
  for (const u of S.users.values()) if (u.handle.toLowerCase() === h) return u;
  if (CFG.bot && S.bot && S.bot.handle.toLowerCase() === h) return S.bot;
  for (const n of S.npcs.values()) if (!n.deleted && n.handle && n.handle.toLowerCase() === h) return npcUser(NPC_BASE - n.id);
  return null;
}
/** 내가 부른 봇의 답글(내가 지울 수 있음) */
export function isMyBot(p) {
  if (p.userId !== BOT_ID || !S.me) return false;
  const parent = S.posts.get(p.replyToId);
  return !!parent && isMine(parent);
}
export function others() { return Array.from(S.users.values()).filter(u => S.me && u.id !== S.me.id); }

/** 세계관 안에서의 모습(이름·사진·색). 그 세계관에서 정해 두지 않은 칸은 기본 프로필 */
export function persona(uid, au) {
  const u = user(uid);
  const a = au ? S.aus.get(au) : null;
  const p = a && a.profiles ? a.profiles[uid] : null;
  if (!p) return u;
  return Object.assign({}, u, {
    displayName: p.name || u.displayName, avatarUrl: p.avatarUrl || u.avatarUrl, color: p.color || u.color, inAu: au,
  });
}
