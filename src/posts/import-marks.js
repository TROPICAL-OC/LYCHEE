// 가져온 글의 멘션·좋아요를 사이트의 알림·마음에 맞추기
import { ARCHIVE_BASE, parseMentions, mentionStr } from '../util.js';
import { q, batch, setMetaStmt, first, all, BUMP_REV, REV_NOW } from '../db.js';

/**
 * 가져온 글의 멘션 기록 맞추기: 가져온 글은 멘션을 글에만 적어 두었으므로(posts.mentions) 알림용 표(mentions)에도 채웁니다.
 * 타래를 다시 이을 때(relinkArchive)마다, 그리고 예전 판에서 올라온 사이트는 알림창을 처음 열 때 한 번
 */
let ARCH_SYNCED = false;
export async function syncArchiveMentions(c) {
  const env = c.env;
  const [rows, have] = await batch(env, [
    q(env, "SELECT id, mentions || npc_to AS mentions FROM posts WHERE id > ? AND mentions || npc_to != '' AND deleted = 0", ARCHIVE_BASE),
    q(env, 'SELECT user_id, post_id FROM mentions WHERE post_id > ?', ARCHIVE_BASE),
  ]);
  const want = new Set();
  rows.forEach(r => parseMentions(r.mentions).forEach(uid => want.add(uid + ':' + r.id)));
  const got = new Set(have.map(r => r.user_id + ':' + r.post_id));
  const add = [...want].filter(k => !got.has(k)).map(k => k.split(':').map(Number));
  const del = [...got].filter(k => !want.has(k)).map(k => k.split(':').map(Number));
  const stmts = [];
  for (let i = 0; i < add.length; i += 45) {
    const part = add.slice(i, i + 45);
    stmts.push(q(env, 'INSERT OR IGNORE INTO mentions (user_id, post_id) VALUES ' + part.map(() => '(?, ?)').join(', '), ...part.flat()));
  }
  del.forEach(([u, pid]) => stmts.push(q(env, 'DELETE FROM mentions WHERE user_id = ? AND post_id = ?', u, pid)));
  for (let i = 0; i < stmts.length; i += 200) await batch(env, stmts.slice(i, i + 200));
  await setMetaStmt(env, 'arch_mentions', '1').run();
  ARCH_SYNCED = true;
  return { added: add.length, removed: del.length };
}
export async function archMentionsReady(c) {
  if (ARCH_SYNCED) return;
  const row = await first(c.env, "SELECT v FROM meta WHERE k = 'arch_mentions'");
  if (row) { ARCH_SYNCED = true; return; }
  await syncArchiveMentions(c);
}

/**
 * 마스토돈 아카이브의 좋아요(import_likes) → 가져온 글의 마음. 들어간 것은 지워서, 나중에 마음을 취소해도 다시 생기지 않게 합니다.
 * 아직 가져오지 않은 글(상대가 나중에 가져올 글)의 좋아요는 남겨 둡니다
 */
export async function applyImportLikes(c) {
  const env = c.env;
  const rows = await all(env, 'SELECT l.user_id AS uid, l.source_uri AS su, p.id, p.likes FROM import_likes l JOIN posts p ON p.source_uri = l.source_uri WHERE p.deleted = 0');
  if (!rows.length) return 0;
  const byPost = new Map();
  rows.forEach(r => {
    const id = Number(r.id);
    if (!byPost.has(id)) byPost.set(id, { set: new Set(parseMentions(r.likes)), before: String(r.likes || '') });
    byPost.get(id).set.add(Number(r.uid));
  });
  const stmts = [];
  byPost.forEach((v, id) => {
    const next = mentionStr([...v.set].sort((a, b) => a - b));
    if (next !== v.before) stmts.push(q(env, `UPDATE posts SET likes = ?, rev = ${REV_NOW} WHERE id = ?`, next, id));
  });
  const done = rows.map(r => [Number(r.uid), r.su]);
  for (let i = 0; i < done.length; i += 45) {
    const part = done.slice(i, i + 45);
    stmts.push(q(env, 'DELETE FROM import_likes WHERE ' + part.map(() => '(user_id = ? AND source_uri = ?)').join(' OR '), ...part.flat()));
  }
  let rev = 0;
  for (let i = 0; i < stmts.length; i += 200) rev = Number((await batch(env, [q(env, BUMP_REV), ...stmts.slice(i, i + 200)]))[0][0].n);
  if (rev) c.changed(rev);
  return byPost.size;
}
