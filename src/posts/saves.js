// 보관함: 타래 보관, 한꺼번에 보관, 제목·메모, 기기에 받아 두기(오프라인)
import { q, all, batch, marks, first } from '../db.js';
import { auth } from '../accounts.js';
import { hiddenFor, VISIBLE_SQL } from '../npcs.js';
import { decoratePosts } from '../plugins.js';
import { ARCHIVE_BASE, cleanText, cleanLine } from '../util.js';
import { dec, enc } from '../crypto.js';
import { rowsToPosts } from './row.js';
import { isAuArg } from './page.js';

const SAVE_MAX = 5000;
// 시험용(.dev.vars의 DEV_ALLOW_LOCAL과 DEV_SAVE_MAX): 한도를 작게
const saveMax = env => (env.DEV_ALLOW_LOCAL && Number(env.DEV_SAVE_MAX) > 0 ? Number(env.DEV_SAVE_MAX) : SAVE_MAX);
const SAVE_PAGE = 30;
/** 내가 보관한 타래의 지금 첫 글 번호(가져온 기록이 이어져 첫 글이 바뀌었어도 지금 것으로) */
export const SAVED_ROOTS_SQL = 'SELECT DISTINCT p.root_id AS r FROM sessions s JOIN thread_saves t ON t.user_id = s.user_id JOIN posts p ON p.id = t.root_id WHERE s.token_hash = ?';
/** 사람(?)이 보관한 타래의 지금 첫 글 번호들(하위 질의) */
const SAVED_ROOTS_OF = 'SELECT DISTINCT sp.root_id FROM thread_saves st JOIN posts sp ON sp.id = st.root_id WHERE st.user_id = ?';

/** 글이 속한 타래를 보관(on) 또는 보관 해제 */
export async function apiSaveThread(c, token, postId, on) {
  postId = Number(postId) || 0;
  const env = c.env;
  const me = await auth(c, token, th => [
    q(env, 'SELECT id, root_id, deleted, imported, visibility, mentions, npc_to, priv_to, user_id FROM posts WHERE id = ?', postId),
    q(env, 'SELECT COUNT(*) AS n FROM sessions s JOIN thread_saves t ON t.user_id = s.user_id WHERE s.token_hash = ?', th),
  ]);
  const r = c.extra[0][0];
  if (!r || (on && hiddenFor(r, me.id))) throw new Error('타래를 찾을 수 없습니다.');
  const root = Number(r.root_id) || Number(r.id);
  // 예전 첫 글 번호로 보관해 둔 것도 함께 지웁니다
  await q(env, 'DELETE FROM thread_saves WHERE user_id = ? AND (root_id = ? OR root_id IN (SELECT id FROM posts WHERE root_id = ?))', me.id, root, root).run();
  if (!on) return { rootId: root, on: false };
  if (Number(c.extra[1][0].n) >= saveMax(env)) throw new Error(`타래는 ${saveMax(env).toLocaleString('ko-KR')}개까지 보관할 수 있습니다. 보관함에서 오래된 타래를 정리해 주세요.`);
  await q(env, 'INSERT OR REPLACE INTO thread_saves (user_id, root_id, created_at) VALUES (?, ?, ?)', me.id, root, Date.now()).run();
  return { rootId: root, on: true };
}

/** 제목·메모가 바뀌면 달라지는 표(암호문의 끝자락) */
function noteMark(n) { return n ? '.' + String(n.title).slice(-6) + '.' + String(n.memo).slice(-6) : ''; }
/** 내가 보관한 타래마다 글 수·기간·쓴 사람·구분·표(fp), 그리고 제목·메모(암호문) */
async function savedInfo(c, token) {
  const env = c.env;
  const me = await auth(c, token, th => [q(env, `SELECT t.root_id AS saved, t.created_at AS at, t.title, t.memo, p.root_id AS root FROM sessions s
    JOIN thread_saves t ON t.user_id = s.user_id LEFT JOIN posts p ON p.id = t.root_id WHERE s.token_hash = ?`, th)]);
  const savedAt = new Map();
  const noteOf = new Map(); // 타래 → 제목·메모(암호문)
  const fix = [];
  c.extra[0].forEach(r => {
    const root = Number(r.root) || 0;
    const at = Number(r.at) || 0;
    if (!root) { fix.push(q(env, 'DELETE FROM thread_saves WHERE user_id = ? AND root_id = ?', me.id, Number(r.saved))); return; } // 글이 없어짐
    if ((savedAt.get(root) || 0) < at) savedAt.set(root, at);
    if ((r.title || r.memo) && !noteOf.has(root)) noteOf.set(root, { title: r.title || '', memo: r.memo || '' });
    if (root !== Number(r.saved)) {
      // 제목·메모도 함께 옮깁니다
      fix.push(q(env, 'INSERT OR IGNORE INTO thread_saves (user_id, root_id, created_at, title, memo) VALUES (?, ?, ?, ?, ?)', me.id, root, at, r.title || '', r.memo || ''));
      fix.push(q(env, 'DELETE FROM thread_saves WHERE user_id = ? AND root_id = ?', me.id, Number(r.saved)));
    }
  });
  if (fix.length) await batch(env, fix);
  const info = new Map();
  if (savedAt.size) {
    // 타래마다 글 수·기간·쓴 사람·구분(첫 글 기준)을 한 번에. 쓴 사람: NPC로 쓴 글은 빼고(쓴 멤버가 드러나지 않게), 바깥 계정하고만 나눈 남의 DM도 빼고
    const st = await all(env, `SELECT p.root_id, COUNT(*) AS n, MAX(p.rev) AS rv, MIN(p.created_at) AS a, MAX(p.created_at) AS b,
        GROUP_CONCAT(DISTINCT CASE WHEN p.npc = 0 THEN p.user_id END) AS u, (SELECT h.au FROM posts h WHERE h.id = p.root_id) AS au
      FROM posts p WHERE p.root_id IN (${SAVED_ROOTS_OF}) AND p.deleted = 0 AND ${VISIBLE_SQL('p.')} GROUP BY p.root_id`, me.id, me.id, me.id);
    st.forEach(x => {
      const root = Number(x.root_id);
      if (!savedAt.has(root)) return;
      info.set(root, {
        rootId: root, count: Number(x.n) || 0, firstAt: Number(x.a) || 0, lastAt: Number(x.b) || 0,
        userIds: String(x.u || '').split(',').filter(Boolean).map(Number).sort((a, b) => a - b),
        au: Number(x.au) || 0, savedAt: savedAt.get(root) || 0,
        fp: Number(x.rv) + '.' + Number(x.n) + noteMark(noteOf.get(root)), // 타래의 글이 바뀌면 달라지는 표(오프라인 저장이 다시 받을 타래를 고를 때)
      });
    });
  }
  return { me, info, noteOf }; // 남은 글이 하나도 없는 타래는 빠짐
}
/**
 * 보관함 목록. order: 'saved'(최근 보관한 순) | 'desc'(최근에 시작한 타래부터) | 'asc'(오래된 타래부터). 둘 다 타래 첫 글의 날짜 기준. au: 구분(타래 첫 글 기준)
 * 타래마다 첫 글(지워졌으면 남은 글 중 가장 먼저 쓴 글)과 글 수·기간·쓴 사람
 */
export async function apiSavedThreads(c, token, offset, order, au) {
  const env = c.env;
  const { me, info, noteOf } = await savedInfo(c, token);
  let list = Array.from(info.values(), t => { const o = Object.assign({}, t); delete o.fp; return o; });
  const res = { threads: [], total: 0, saved: list.length, nextOffset: 0 };
  if (isAuArg(au)) { const want = Number(au) || 0; list = list.filter(t => t.au === want); }
  if (order === 'asc') list.sort((a, b) => a.firstAt - b.firstAt || a.rootId - b.rootId);
  else if (order === 'desc') list.sort((a, b) => b.firstAt - a.firstAt || b.rootId - a.rootId);
  else list.sort((a, b) => b.savedAt - a.savedAt || b.rootId - a.rootId);
  offset = Math.max(0, Number(offset) || 0);
  res.total = list.length;
  const pageList = list.slice(offset, offset + SAVE_PAGE);
  res.nextOffset = offset + SAVE_PAGE < list.length ? offset + SAVE_PAGE : 0;
  if (!pageList.length) return res;
  // 첫 글(지워졌으면 남은 글 중 가장 먼저 쓴 글)
  const ids = pageList.map(t => t.rootId);
  const rows = await all(env, `SELECT * FROM posts WHERE id IN (${marks(ids.length)})`, ...ids);
  const byId = new Map(rows.map(r => [Number(r.id), r]));
  for (const t of pageList) {
    const r = byId.get(t.rootId);
    if (!r || Number(r.deleted) || hiddenFor(r, me.id)) byId.set(t.rootId, await first(env, `SELECT * FROM posts WHERE root_id = ? AND deleted = 0 AND ${VISIBLE_SQL('')} ORDER BY created_at, id LIMIT 1`, t.rootId, me.id, me.id));
  }
  const heads = await decoratePosts(c, await rowsToPosts(env, pageList.map(t => byId.get(t.rootId)).filter(Boolean)));
  const headOf = new Map(heads.map(p => [p.rootId, p]));
  res.threads = await Promise.all(pageList.filter(t => headOf.has(t.rootId)).map(async t => Object.assign({ post: headOf.get(t.rootId) }, t, await openNote(env, me.id, noteOf.get(t.rootId)))));
  return res;
}

// ───── 한꺼번에 보관: 조건에 맞는 타래를 SQL 한 문장으로 넣습니다(타래가 수천 개여도 DB 호출 몇 번) ─────
/**
 * 조건에 맞는 타래(하위 질의). 반환 칸: r(첫 글 번호), b(마지막 글 시각)
 * scope: 'import'(가져온 타래: 첫 글이 가져온 글) | 'all', shared: 멤버 두 사람 이상이 쓴 타래만(기본), au: 구분(첫 글 기준, 없으면 모두)
 */
function bulkThreads(opts, uid) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const scope = o.scope === 'all' ? 'all' : 'import';
  const args = [uid, uid];
  let where = `p.deleted = 0 AND ${VISIBLE_SQL('p.')}`; // 바깥 계정하고만 나눈 남의 DM은 빼고
  if (scope === 'import') { where += ' AND p.root_id > ?'; args.push(ARCHIVE_BASE); }
  let having = 'COUNT(DISTINCT CASE WHEN p.user_id > 0 THEN p.user_id END) >= ?'; // 멤버만 셉니다(봇 답글은 빼고). NPC로 쓴 글은 쓴 멤버로
  args.push(o.shared === false ? 1 : 2);
  if (isAuArg(o.au)) { having += ' AND (SELECT h.au FROM posts h WHERE h.id = p.root_id) = ?'; args.push(Number(o.au) || 0); }
  return { sql: `SELECT p.root_id AS r, MAX(p.created_at) AS b FROM posts p WHERE ${where} GROUP BY p.root_id HAVING ${having}`, args };
}

/**
 * 타래 한꺼번에 보관. go가 아니면 세어 보기만 합니다.
 * 이미 보관한 타래는 그대로 두고(제목·메모도), 한도를 넘으면 최근에 글이 달린 타래부터 넣습니다.
 * 한 번에 넣은 타래는 같은 시각(at)으로 넣어 '되돌리기'로 그만큼만 뺄 수 있습니다.
 * 반환: match(조건에 맞는 타래) had(그중 이미 보관) add(넣을/넣은 수) over(한도 때문에 못 넣는 수) saved(보관한 타래 수) room(남은 자리) max,
 *   imports(사이트에 가져온 글이 있는지) at(넣은 시각) roots(넣은 타래)
 */
export async function apiSaveThreadsBulk(c, token, opts, go) {
  const me = await auth(c, token);
  const env = c.env;
  const t = bulkThreads(opts, me.id);
  const [cnt, have, imp] = await batch(env, [
    q(env, `SELECT COUNT(*) AS n, SUM(CASE WHEN g.r IN (${SAVED_ROOTS_OF}) THEN 1 ELSE 0 END) AS had FROM (${t.sql}) g`, me.id, ...t.args),
    q(env, 'SELECT COUNT(*) AS n FROM thread_saves WHERE user_id = ?', me.id),
    q(env, 'SELECT EXISTS (SELECT 1 FROM posts WHERE id > ? AND deleted = 0) AS x', ARCHIVE_BASE),
  ]);
  const match = Number(cnt[0].n) || 0;
  const had = Number(cnt[0].had) || 0;
  const saved = Number(have[0].n) || 0;
  const max = saveMax(env);
  const room = Math.max(0, max - saved);
  const want = match - had;
  const res = { match, had, add: Math.min(want, room), over: Math.max(0, want - room), saved, room, max, imports: !!Number(imp[0].x) };
  if (!go || !res.add) return Object.assign(res, { at: 0, roots: [] });
  const at = Date.now();
  const rows = await all(env, `INSERT OR IGNORE INTO thread_saves (user_id, root_id, created_at)
    SELECT ?, g.r, ? FROM (${t.sql}) g WHERE g.r NOT IN (${SAVED_ROOTS_OF}) ORDER BY g.b DESC, g.r DESC LIMIT ? RETURNING root_id`,
  me.id, at, ...t.args, me.id, res.add);
  const roots = rows.map(r => Number(r.root_id));
  return Object.assign(res, { add: roots.length, saved: saved + roots.length, room: Math.max(0, room - roots.length), at, roots });
}

/** 한꺼번에 보관한 것 되돌리기: 그때(at) 넣은 타래 중 아직 제목·메모를 넣지 않은 것만 뺍니다 */
export async function apiUndoSaveThreadsBulk(c, token, at) {
  const me = await auth(c, token);
  at = Number(at);
  if (!Number.isSafeInteger(at) || at <= 0) throw new Error('되돌릴 보관 기록이 없습니다.');
  const rows = await all(c.env, `DELETE FROM thread_saves WHERE user_id = ? AND created_at = ? AND title = '' AND memo = '' RETURNING root_id`, me.id, at);
  return { removed: rows.length, roots: rows.map(r => Number(r.root_id)) };
}

// 보관한 타래의 제목·메모: 보관한 사람만 봅니다. 글처럼 암호화하고, 타래 첫 글이 바뀌어도(가져온 기록이 이어짐) 따라가도록 사람 기준으로 묶습니다
const NOTE_TITLE_MAX = 60;
const NOTE_MEMO_MAX = 1000;
async function openNote(env, uid, n) {
  if (!n) return { title: '', memo: '' };
  const [title, memo] = await Promise.all([n.title ? dec(env, n.title, 'tsave:' + uid) : '', n.memo ? dec(env, n.memo, 'tsave:' + uid + ':memo') : '']);
  return { title: String(title || ''), memo: String(memo || '') };
}
/** 타래 화면에 붙일 내 제목·메모(보관한 타래만) */
export async function threadNote(env, uid, rootId) {
  const r = await first(env, 'SELECT title, memo FROM thread_saves WHERE user_id = ? AND root_id = ?', uid, rootId);
  return r ? openNote(env, uid, r) : null;
}
/** 보관한 타래에 제목·메모 넣기(보관하지 않은 타래면 함께 보관). 둘 다 비우면 지움 */
export async function apiSaveThreadNote(c, token, postId, title, memo) {
  postId = Number(postId) || 0;
  const env = c.env;
  title = cleanLine(title, NOTE_TITLE_MAX, '제목').trim();
  memo = cleanText(memo, NOTE_MEMO_MAX, '메모').trim();
  const me = await auth(c, token, th => [
    q(env, 'SELECT id, root_id, deleted, imported, visibility, mentions, npc_to, priv_to, user_id FROM posts WHERE id = ?', postId),
    q(env, 'SELECT COUNT(*) AS n FROM sessions s JOIN thread_saves t ON t.user_id = s.user_id WHERE s.token_hash = ?', th),
  ]);
  const r = c.extra[0][0];
  if (!r || hiddenFor(r, me.id)) throw new Error('타래를 찾을 수 없습니다.');
  const root = Number(r.root_id) || Number(r.id);
  const [encT, encM] = await Promise.all([title ? enc(env, title, 'tsave:' + me.id) : '', memo ? enc(env, memo, 'tsave:' + me.id + ':memo') : '']);
  const had = await first(env, 'SELECT 1 AS x FROM thread_saves WHERE user_id = ? AND root_id = ?', me.id, root);
  if (!had && Number(c.extra[1][0].n) >= saveMax(env)) throw new Error(`타래는 ${saveMax(env).toLocaleString('ko-KR')}개까지 보관할 수 있습니다. 보관함에서 오래된 타래를 정리해 주세요.`);
  await batch(env, [
    q(env, 'INSERT OR IGNORE INTO thread_saves (user_id, root_id, created_at) VALUES (?, ?, ?)', me.id, root, Date.now()),
    q(env, 'UPDATE thread_saves SET title = ?, memo = ? WHERE user_id = ? AND root_id = ?', encT, encM, me.id, root),
  ]);
  return { rootId: root, on: true, title, memo };
}

/** 가져온 글 수(전체·내 것). 가져오기 화면에 보여 줌 */
export async function apiImportCount(c, token) {
  await auth(c, token, th => [q(c.env, `SELECT COUNT(*) AS n, SUM(CASE WHEN user_id = (SELECT user_id FROM sessions WHERE token_hash = ?) THEN 1 ELSE 0 END) AS mine
    FROM posts WHERE id > ? AND deleted = 0`, th, ARCHIVE_BASE)]);
  const r = c.extra[0][0] || {};
  return { posts: Number(r.n) || 0, mine: Number(r.mine) || 0 };
}

/** 타래 화면에 보낼 글(한 타래의 줄, 쓴 순서) */
export function threadRows(rows) {
  // 지운 글은 그 아래에 아직 남은 답글이 있을 때만 '삭제된 글' 자리로 남깁니다(타래가 끊기지 않게)
  const parentOf = new Map(rows.map(r => [Number(r.id), Number(r.reply_to) || 0]));
  const needed = new Set();
  rows.forEach(r => {
    if (Number(r.deleted)) return;
    for (let up = parentOf.get(Number(r.id)), guard = 0; up && !needed.has(up) && guard < 10000; up = parentOf.get(up), guard++) needed.add(up);
  });
  return rows.filter(r => !Number(r.deleted) || needed.has(Number(r.id)));
}
// ───── 오프라인 저장: 브라우저가 보관한 타래를 기기에 받아 둡니다 ─────
const OFF_ROOTS = 20, OFF_POSTS = 150; // 한 번에 보낼 타래·글 수(첫 타래는 길어도 통째로)
/** 보관한 타래마다 지금의 표(fp). 기기에 있는 것과 다르거나 없는 타래만 apiSavedCopy로 받습니다 */
export async function apiSavedIndex(c, token) {
  const { info } = await savedInfo(c, token);
  return { threads: Array.from(info.values(), t => [t.rootId, t.fp, t.count, t.savedAt]) };
}
/** 고른 타래(보관한 것만)의 글 전부와 목록 정보. 다 담지 못한 타래는 rest로 돌려주므로 이어서 부릅니다 */
export async function apiSavedCopy(c, token, roots) {
  const env = c.env;
  const want = [...new Set((Array.isArray(roots) ? roots : []).map(Number).filter(n => Number.isSafeInteger(n) && n > 0))].slice(0, 200);
  const { me, info, noteOf } = await savedInfo(c, token);
  const list = want.filter(r => info.has(r));
  const pick = [];
  let n = 0;
  for (const r of list) {
    const k = info.get(r).count;
    if (pick.length && (pick.length >= OFF_ROOTS || n + k > OFF_POSTS)) break;
    pick.push(r);
    n += k;
  }
  const out = { threads: [], gone: want.filter(r => !info.has(r)), rest: list.slice(pick.length) };
  if (!pick.length) return out;
  const rows = (await all(env, `SELECT * FROM posts WHERE root_id IN (${marks(pick.length)}) ORDER BY created_at, id`, ...pick)).filter(r => !hiddenFor(r, me.id));
  const of = new Map(pick.map(r => [r, []]));
  rows.forEach(r => of.get(Number(r.root_id)).push(r));
  const posts = await decoratePosts(c, await rowsToPosts(env, pick.flatMap(r => threadRows(of.get(r)))));
  for (const r of pick) {
    out.threads.push(Object.assign({}, info.get(r), await openNote(env, me.id, noteOf.get(r)), { posts: posts.filter(p => (p.rootId || p.id) === r) }));
  }
  return out;
}
