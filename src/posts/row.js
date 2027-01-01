// @ts-check
// 글 한 행(posts 표)을 화면용으로 바꾸기, 목록에 보이는 글을 고르는 조건. 다른 글 기능이 모두 가져다 쓰는 바탕이라 여기서는 다른 기능(목록·플러그인·예약 등)을 부르지 않습니다
import { ARCHIVE_BASE, parseMentions } from '../util.js';
import { dec, pubKey } from '../crypto.js';
import { decMedia } from '../media.js';
import { npcPost, hiddenRecipients, hiddenSource } from '../npcs.js';
import { decEvent } from '../events.js';

/** 응답을 보낸 뒤 할 일(드라이브 사진 정리처럼 오래 걸리는 것) */
export const later = c => (c.ctx && typeof c.ctx.waitUntil === 'function' ? p => c.ctx.waitUntil(p) : null);
export const MAX_SITE_ID = "SELECT IFNULL(MAX(id), 0) AS n FROM posts WHERE id < " + ARCHIVE_BASE;
/**
 * 홈·구분·프로필 목록에 보이는 글: 사이트에서 쓴 글, 그리고 마스토돈에서 가져온 글 중
 * '멘션한 사람만'(DM)이 아닌 글과 상대와 주고받은 멘션(mentions에 사이트 계정이 있음. 공개 범위와 상관없이)
 */
// 홈·프로필에 보이는 글: 사이트 글과 가져온 글. 가져온 DM은 당사자(가져온 사람, 멘션된 멤버)에게만,
// 바깥 계정하고만 나눈 DM은 목록에 넣지 않음(NPC로 가져온 DM은 가져온 사람의 목록에). 둘만 보는 글(priv_to)도 당사자에게만. ? 두 개는 보는 사람의 로그인 표시(token_hash)
const VIEWER_SQL = '(SELECT user_id FROM sessions WHERE token_hash = ?)';
export const FEED_SQL = `((priv_to = '' AND (id < ${ARCHIVE_BASE} OR (imported = 1 AND IFNULL(visibility, '') != 'direct')))
  OR ((priv_to != '' OR (imported = 1 AND IFNULL(visibility, '') = 'direct' AND (npc != 0 OR mentions || npc_to != '')))
    AND (user_id = ${VIEWER_SQL} OR instr(CASE WHEN priv_to != '' THEN priv_to ELSE mentions || npc_to END, ',' || ${VIEWER_SQL} || ',') > 0)))`;
// 홈·구분 목록에서만 빼는 글(프로필·타래·알림·검색에는 그대로): 원글을 가져오지 않은 답글(화면의 '미확인 게시물의 답글', rowToPost의 orphan)과,
// 거기에 같은 사람이 이어 쓴 가져온 글. 다른 멤버가 답한 뒤의 글과 사이트에서 쓴 글은 보입니다
export const OFF_HOME_SQL = `(imported = 1 AND EXISTS (SELECT 1 FROM posts o WHERE o.id = posts.root_id AND o.imported = 1 AND o.reply_to = 0 AND IFNULL(o.source_reply, '') != '')
  AND NOT EXISTS (SELECT 1 FROM posts e WHERE e.root_id = posts.root_id AND e.deleted = 0 AND e.user_id != posts.user_id AND (e.created_at, e.id) < (posts.created_at, posts.id)))`;
/** 목록 순서는 쓴 시각(같으면 번호). 이어 받을 때는 마지막으로 받은 글 번호를 받아 그 글 다음부터 */
export function afterCursor(beforeId) {
  const b = Number(beforeId) || 0;
  // 없는 번호(예전 화면이 보내는 '마지막 번호 + 1')면 처음부터
  return b > 0 ? { sql: ' AND (created_at, id) < (IFNULL((SELECT created_at FROM posts WHERE id = ?), 9007199254740991), ?)', args: [b, b] } : { sql: '', args: [] };
}

// ───── 글 행 → 화면용 ─────
/**
 * @param {any} env
 * @param {import('../../types/post').PostRow} r
 * @returns {Promise<import('../../types/post').Post>}
 */
export async function rowToPost(env, r) {
  const id = Number(r.id);
  const deleted = !!Number(r.deleted);
  const pub = Number(r.pub) > 0 && !deleted; // 공개 링크
  const [content, cw, media] = deleted ? ['', '', []] : await Promise.all([dec(env, r.content, 'post:' + id), dec(env, r.cw, 'post:' + id + ':cw'), decMedia(env, r.media, id)]);
  /** @type {import('../../types/post').Post} */
  const p = {
    id, userId: Number(r.user_id), content, createdAt: Number(r.created_at) || 0,
    replyToId: Number(r.reply_to) || 0, rootId: Number(r.root_id) || id, mentions: parseMentions(r.mentions),
    editedAt: Number(r.edited_at) || 0, deleted, au: Number(r.au) || 0, cw, pub, pubKey: pub ? await pubKey(env, id, Number(r.pub)) : '',
  };
  if (media.length) p.media = media; // 사진이 있을 때만(대부분의 글은 없음)
  if (r.likes && !deleted) { const lk = parseMentions(r.likes); if (lk.length) p.likes = lk; } // 마음을 찍은 멤버(있을 때만)
  if (Number(r.npc)) await npcPost(env, r, p); // NPC 글: 글쓴이를 NPC로(쓴 멤버는 보내지 않음)
  if (r.npc_to && !deleted) hiddenRecipients(p, parseMentions(r.npc_to)); // NPC 때문에 알림을 받는 멤버(그 멤버에게만 mentions로)
  if (r.event && !deleted && p.rootId === id) { const ev = await decEvent(env, r.event, id); if (ev) p.event = ev; } // 타래 첫 글의 장소·날짜
  if (r.priv_to) p.priv = true; // 둘만 보는 글(당사자에게만 보냄)
  if (r.plug && !deleted) { // 플러그인이 올린 글에 딸린 자료
    try { const x = JSON.parse(await dec(env, r.plug, 'post:' + id + ':plug')); if (x && x.id) { p.ext = { [x.id]: x.data }; p.sentBy = x.id; } } catch (e) { /* 풀 수 없으면 자료 없이 */ }
  }
  if (Number(r.imported)) {
    p.imported = true;
    const legacy = String(r.source_uri || '');
    const src = (await dec(env, r.source_enc, 'post:' + id + ':uri')) || (/^https?:\/\//.test(legacy) ? legacy : '');
    if (p.npc) hiddenSource(p, src); else p.sourceUri = src;
    if (!p.replyToId && r.source_reply) p.orphan = true;
    p.inFeed = String(r.visibility || '') !== 'direct' || p.mentions.length > 0 || !!p.npc || !!r.npc_to; // 홈·프로필에 보이는 글(FEED_SQL과 같은 기준)
    if (Number(r.off_home)) p.offHome = true; // 동기화와 타래로 받을 때만: 홈에 넣지 않는 글(OFF_HOME_SQL)
    if (String(r.visibility || '') === 'direct') p.direct = true; // 마스토돈 DM(프로필에 고정할 수 없음)
  }
  return p;
}
/** @returns {Promise<import('../../types/post').Post[]>} */
export function rowsToPosts(env, rows) { return Promise.all(rows.map(r => rowToPost(env, r))); }
