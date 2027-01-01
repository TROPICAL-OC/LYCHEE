// 북마크
import { q } from '../db.js';
import { auth } from '../accounts.js';
import { hiddenFor } from '../npcs.js';
import { decoratePosts } from '../plugins.js';
import { rowsToPosts } from './row.js';
import { pageSize } from './page.js';

const BOOKMARK_MAX = 5000;
/** on이면 북마크에 추가, 아니면 삭제 */
export async function apiBookmark(c, token, postId, on) {
  postId = Number(postId) || 0;
  const me = await auth(c, token, th => [
    q(c.env, 'SELECT id, deleted, imported, visibility, mentions, npc_to, priv_to, user_id FROM posts WHERE id = ?', postId),
    q(c.env, 'SELECT COUNT(*) AS n FROM sessions s JOIN bookmarks b ON b.user_id = s.user_id WHERE s.token_hash = ?', th),
  ]);
  if (!on) {
    await q(c.env, 'DELETE FROM bookmarks WHERE user_id = ? AND post_id = ?', me.id, postId).run();
    return { id: postId, on: false };
  }
  const r = c.extra[0][0];
  if (!r || Number(r.deleted) || hiddenFor(r, me.id)) throw new Error('글을 찾을 수 없습니다.');
  if (Number(c.extra[1][0].n) >= BOOKMARK_MAX) throw new Error('북마크는 ' + BOOKMARK_MAX.toLocaleString('ko-KR') + '개까지 가능합니다.');
  await q(c.env, 'INSERT OR IGNORE INTO bookmarks (user_id, post_id, created_at) VALUES (?, ?, ?)', me.id, postId, Date.now()).run();
  return { id: postId, on: true };
}
/** 북마크한 글: 최근에 북마크한 것부터. cursor는 북마크한 시각 */
// 북마크 목록 다음 쪽 표시: '북마크한 시각:글 번호'(같은 때 북마크한 글이 쪽 경계에서 빠지지 않게)
function bmCursor(before) {
  const [t, id] = String(before || '').split(':').map(Number);
  return t > 0 ? [t, id > 0 ? id : Number.MAX_SAFE_INTEGER] : [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];
}
export async function apiBookmarks(c, token, before) {
  const [bt, bid] = bmCursor(before);
  await auth(c, token, th => [q(c.env, `SELECT p.*, b.created_at AS bm_at FROM sessions s JOIN bookmarks b ON b.user_id = s.user_id JOIN posts p ON p.id = b.post_id
    WHERE s.token_hash = ? AND (b.created_at < ? OR (b.created_at = ? AND b.post_id < ?)) AND p.deleted = 0
    ORDER BY b.created_at DESC, b.post_id DESC LIMIT ?`, th, bt, bt, bid, pageSize(c) + 1)]);
  const rows = c.extra[0];
  const size = pageSize(c);
  const hasMore = rows.length > size;
  const keep = rows.slice(0, size);
  const posts = await decoratePosts(c, await rowsToPosts(c.env, keep));
  const last = keep[keep.length - 1];
  return { posts, hasMore, cursor: last ? Number(last.bm_at) + ':' + Number(last.id) : '' };
}
