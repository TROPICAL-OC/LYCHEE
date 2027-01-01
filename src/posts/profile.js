// 프로필의 글 목록(글·답글·이미지·링크 탭)과 고정한 글(메인트)
import { q } from '../db.js';
import { auth } from '../accounts.js';
import { decoratePosts } from '../plugins.js';
import { FEED_SQL, afterCursor, rowsToPosts } from './row.js';
import { pageSize, isAuArg, page } from './page.js';

// 글 안의 주소(화면에서 링크가 되는 것과 같은 기준)
const LINK_RE = /https?:\/\/[^\s<>"']/i;
// 프로필 탭의 조건. 원글을 가져오지 않은 답글(source_reply만 있는 글)도 답글로 칩니다
const KIND_SQL = {
  first: " AND reply_to = 0 AND IFNULL(source_reply, '') = ''",
  reply: " AND (reply_to != 0 OR IFNULL(source_reply, '') != '')",
  media: " AND media != ''",
};
const LINK_SCAN = 120; // 링크 탭: 한 번에 풀어 보는 글 수(요청 하나가 가볍게)

/** 프로필의 글. kind: ''(전체) · 'first'(타래를 시작한 글) · 'reply'(답글) · 'media'(이미지를 첨부한 글) · 'links'(본문에 링크가 있는 글) */
export async function apiUserPosts(c, token, userId, beforeId, au, kind) {
  userId = Number(userId) || 0;
  const cur = afterCursor(beforeId);
  const lim = pageSize(c) + 1;
  const auSql = isAuArg(au) ? ' AND au = ?' : '';
  const auArgs = isAuArg(au) ? [Number(au) || 0] : [];
  if (kind === 'links') return userLinkPosts(c, token, userId, cur, auSql, auArgs);
  const kindSql = KIND_SQL[kind] || '';
  // 글 탭 첫 쪽이면 고정한 글도 같이(고정한 순서: 최근에 고정한 것부터). 구분을 골랐으면 그 구분의 것만
  const pinned = (!kind || kind === 'first') && !Number(beforeId);
  await auth(c, token, th => [
    q(c.env, `SELECT * FROM posts WHERE user_id = ?${auSql}${kindSql} AND deleted = 0 AND npc = 0 AND ${FEED_SQL}${cur.sql} ORDER BY created_at DESC, id DESC LIMIT ?`, userId, ...auArgs, th, th, ...cur.args, lim),
    pinned ? q(c.env, `SELECT * FROM posts WHERE id IN (SELECT post_id FROM pins WHERE user_id = ?) AND user_id = ?${auSql} AND deleted = 0 AND npc = 0 AND ${FEED_SQL}
      ORDER BY (SELECT created_at FROM pins WHERE post_id = posts.id) DESC LIMIT ${PIN_MAX}`, userId, userId, ...auArgs, th, th) : null,
  ].filter(Boolean));
  const out = await page(c, c.extra[0]);
  if (pinned) out.pinned = await decoratePosts(c, await rowsToPosts(c.env, c.extra[1]));
  return out;
}

// ───── 프로필에 고정한 글(메인트) ─────
const PIN_MAX = 5;
export const MY_PINS_SQL = 'SELECT n.post_id FROM sessions s JOIN pins n ON n.user_id = s.user_id JOIN posts p ON p.id = n.post_id WHERE s.token_hash = ? AND p.deleted = 0 ORDER BY n.created_at DESC';
/** 내 글을 프로필 맨 위에 고정(on) / 해제. 내가 쓴 글만(NPC로 쓴 글·DM은 빼고), 한 사람에 PIN_MAX개까지 */
export async function apiPinPost(c, token, postId, on) {
  postId = Number(postId) || 0;
  const env = c.env;
  const me = await auth(c, token, th => [
    q(env, 'SELECT id, user_id, deleted, npc, imported, visibility FROM posts WHERE id = ?', postId),
    q(env, MY_PINS_SQL, th),
  ]);
  if (!on) {
    await q(env, 'DELETE FROM pins WHERE post_id = ? AND user_id = ?', postId, me.id).run();
    return { id: postId, on: false };
  }
  const r = c.extra[0][0];
  if (!r || r.deleted) throw new Error('글을 찾을 수 없습니다.');
  if (Number(r.user_id) !== me.id) throw new Error('내가 쓴 글만 프로필에 고정할 수 있습니다.');
  if (Number(r.npc)) throw new Error('NPC로 쓴 글은 프로필에 고정할 수 없습니다.');
  if (Number(r.imported) && String(r.visibility || '') === 'direct') throw new Error('다이렉트 메시지는 프로필에 고정할 수 없습니다.');
  const mine = c.extra[1].map(x => Number(x.post_id));
  if (mine.indexOf(postId) >= 0) return { id: postId, on: true };
  if (mine.length >= PIN_MAX) throw new Error(`프로필에는 글을 ${PIN_MAX}개까지 고정할 수 있습니다. 고정한 글 하나를 해제한 뒤 다시 시도해 주세요.`);
  await q(env, 'INSERT OR IGNORE INTO pins (post_id, user_id, created_at) VALUES (?, ?, ?)', postId, me.id, Date.now()).run();
  return { id: postId, on: true };
}
/** 본문은 암호문이라 데이터베이스가 찾을 수 없어, 최근 글부터 조금씩 풀어 보며 고릅니다.
 *  다 못 채우면 어디까지 봤는지(cursor)와 함께 돌려주고, 화면이 이어서 부릅니다 */
async function userLinkPosts(c, token, userId, cur, auSql, auArgs) {
  await auth(c, token, th => [q(c.env, `SELECT * FROM posts WHERE user_id = ?${auSql} AND deleted = 0 AND npc = 0 AND ${FEED_SQL}${cur.sql} ORDER BY created_at DESC, id DESC LIMIT ?`, userId, ...auArgs, th, th, ...cur.args, LINK_SCAN + 1)]);
  const rows = c.extra[0];
  const size = pageSize(c);
  const scan = rows.slice(0, LINK_SCAN);
  const scanned = await rowsToPosts(c.env, scan);
  const hits = [];
  let cursor = 0;
  let seen = 0; // 훑어본 글 수(목록 순서대로)
  for (const p of scanned) {
    if (hits.length === size) break;
    cursor = p.id;
    seen++;
    if (LINK_RE.test(p.content || '')) hits.push(p);
  }
  const more = seen < scanned.length || rows.length > LINK_SCAN;
  return { posts: await decoratePosts(c, hits), hasMore: more, cursor: more ? cursor : 0 };
}
