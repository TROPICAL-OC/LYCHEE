// 알림 목록, 마음, 답하지 않은 멘션
import { BOT_ID } from '../bot.js';
import { q, batch, BUMP_REV, REV_NOW } from '../db.js';
import { auth } from '../accounts.js';
import { parseMentions } from '../util.js';
import { hiddenFor } from '../npcs.js';
import { pageSize, page } from './page.js';
import { archMentionsReady } from './import-marks.js';

// 알림창은 나를 멘션한 글(답글은 원글 쓴 사람을 멘션한 것으로 침)을 쓴 시각 순으로. 마스토돈에서 가져온 글도 원래 날짜 자리에 들어갑니다
const notifCursor = (beforeId, n) => {
  const b = Number(beforeId) || 0;
  return b > 0 ? { sql: ` AND (p.created_at, p.id) < (IFNULL((SELECT created_at FROM posts WHERE id = ?${n}), 9007199254740991), ?${n})`, args: [b] } : { sql: '', args: [] };
};
const MENTION_FROM = `FROM sessions s JOIN mentions m ON m.user_id = s.user_id JOIN posts p ON p.id = m.post_id
  WHERE s.token_hash = ?1 AND p.deleted = 0 AND p.user_id != s.user_id`;
// 답하지 않은 멘션: 자동봇 글이 아니고, 마음을 찍지 않았고, 직접 빼지 않았고, 같은 타래에 그 뒤로 내가 쓴 글이 없음
const UNANSWERED_WHERE = ` AND p.user_id != ${BOT_ID} AND instr(p.likes, ',' || s.user_id || ',') = 0
  AND NOT EXISTS (SELECT 1 FROM mention_done d WHERE d.user_id = s.user_id AND d.post_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM posts r WHERE r.root_id = p.root_id AND r.created_at > p.created_at AND r.user_id = s.user_id AND r.deleted = 0)`;

export async function apiNotifications(c, token, beforeId) {
  await archMentionsReady(c);
  const cur = notifCursor(beforeId, 3);
  await auth(c, token, th => [q(c.env, `SELECT p.* ${MENTION_FROM}${cur.sql}
      AND NOT EXISTS (SELECT 1 FROM notif_hidden h WHERE h.user_id = m.user_id AND h.post_id = m.post_id) ORDER BY p.created_at DESC, p.id DESC LIMIT ?2`,
  th, pageSize(c) + 1, ...cur.args)]);
  return page(c, c.extra[0]);
}

/** 답하지 않은 멘션(대기열). total: 대기열 전체 수 */
export async function apiUnanswered(c, token, beforeId) {
  await archMentionsReady(c);
  const cur = notifCursor(beforeId, 3);
  await auth(c, token, th => [
    q(c.env, `SELECT p.* ${MENTION_FROM}${UNANSWERED_WHERE}${cur.sql} ORDER BY p.created_at DESC, p.id DESC LIMIT ?2`, th, pageSize(c) + 1, ...cur.args),
    q(c.env, `SELECT COUNT(*) AS n ${MENTION_FROM}${UNANSWERED_WHERE}`, th),
  ]);
  const r = await page(c, c.extra[0]);
  r.total = Number((c.extra[1][0] || {}).n) || 0;
  return r;
}
/** 대기열에서 하나 빼기(알림창의 알림과 글은 그대로) */
export async function apiMentionDone(c, token, postId) {
  postId = Number(postId) || 0;
  const me = await auth(c, token);
  await q(c.env, 'INSERT OR IGNORE INTO mention_done (user_id, post_id) VALUES (?, ?)', me.id, postId).run();
  return { id: postId };
}
/** 대기열 모두 비우기 */
export async function apiMentionDoneAll(c, token) {
  const me = await auth(c, token);
  const r = await q(c.env, `INSERT OR IGNORE INTO mention_done (user_id, post_id) SELECT s.user_id, p.id ${MENTION_FROM}${UNANSWERED_WHERE}`, me.tokenHash).run();
  return { ok: true, n: Number((r.meta && r.meta.changes) || 0) };
}

/** 마음 찍기·취소. 멤버 모두에게 보입니다(글 아래 ♥ 수와 이름) */
export async function apiLike(c, token, postId, on) {
  postId = Number(postId) || 0;
  const me = await auth(c, token, [q(c.env, 'SELECT id, deleted, imported, visibility, mentions, npc_to, priv_to, user_id FROM posts WHERE id = ?', postId)]);
  const row = c.extra[0][0];
  if (!row || Number(row.deleted) || hiddenFor(row, me.id)) throw new Error('글을 찾을 수 없습니다.');
  const tag = ',' + me.id + ',';
  const set = on
    ? `CASE WHEN instr(likes, ?2) > 0 THEN likes WHEN likes = '' THEN ?2 ELSE likes || ?3 END`
    : `CASE WHEN replace(likes, ?2, ',') = ',' THEN '' ELSE replace(likes, ?2, ',') END`;
  const res = await batch(c.env, [
    q(c.env, BUMP_REV),
    q(c.env, `UPDATE posts SET likes = ${set}, rev = ${REV_NOW} WHERE id = ?1 AND deleted = 0 RETURNING likes`, ...(on ? [postId, tag, me.id + ','] : [postId, tag])),
  ]);
  c.changed(Number(res[0][0].n));
  const lk = res[1][0] ? parseMentions(res[1][0].likes) : [];
  return { id: postId, likes: lk };
}

/** 알림창에서 알림 하나 삭제(글은 그대로) */
export async function apiHideNotification(c, token, postId) {
  postId = Number(postId) || 0;
  const me = await auth(c, token);
  await q(c.env, 'INSERT OR IGNORE INTO notif_hidden (user_id, post_id) VALUES (?, ?)', me.id, postId).run();
  return { id: postId };
}
/** 지금까지 받은 알림 모두 삭제(글은 그대로) */
export async function apiClearNotifications(c, token) {
  const me = await auth(c, token);
  await q(c.env, 'INSERT OR IGNORE INTO notif_hidden (user_id, post_id) SELECT user_id, post_id FROM mentions WHERE user_id = ?', me.id).run();
  return { ok: true };
}
