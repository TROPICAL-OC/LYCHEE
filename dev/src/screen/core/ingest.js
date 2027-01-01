// @ts-check
// 서버에서 받은 글·계정을 상태에 넣기
import { CFG } from './config.js';
import { S } from './state.js';
import { NPC_COLOR, ONEOFF_BASE, others } from './users.js';

export function ingest(posts) {
  (posts || []).forEach(p => {
    if (p.npc && !p.npc.id && p.userId <= ONEOFF_BASE) {
      S.oneOff.set(p.userId, { id: p.userId, handle: '', displayName: p.npc.name || 'NPC', color: p.npc.color || NPC_COLOR, avatarUrl: p.npc.avatarUrl || '', headerUrl: '', bio: '', npc: true, oneOff: true });
    }
    const old = S.posts.get(p.id);
    S.posts.set(p.id, p);
    if (!old && p.replyToId && !p.deleted) S.kids.set(p.replyToId, (S.kids.get(p.replyToId) || 0) + 1);
    if (old && !old.deleted && p.deleted && p.replyToId) S.kids.set(p.replyToId, Math.max(0, (S.kids.get(p.replyToId) || 1) - 1));
  });
}

export function setUsers(list) {
  const sig = JSON.stringify(list);
  if (sig === S.usersSig) return false;
  S.usersSig = sig;
  S.users = new Map(list.map(u => [u.id, u]));
  if (S.me) S.me = S.users.get(S.me.id) || S.me;
  setStrands();
  return true;
}

export function setStrands() {
  const root = document.documentElement.style;
  const mine = S.me ? S.me.color : CFG.colors[0];
  const other = others()[0];
  root.setProperty('--s1', mine || CFG.colors[0]);
  root.setProperty('--s2', other ? other.color : (mine === CFG.colors[1] ? CFG.colors[0] : CFG.colors[1]));
}
