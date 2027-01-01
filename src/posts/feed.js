// @ts-check
// 첫 화면, 타임라인, 타래, 바뀐 것 받기(동기화)
// 동기화 방식: 글이 바뀔 때마다 counters.rev를 1 올리고 그 글의 rev 칸에 적습니다(만든 때는 crev에도).
// 브라우저는 마지막으로 받은 rev만 보내고, 서버는 그보다 큰 rev의 글만 돌려줍니다(색인으로 바로 찾음).
import { q, marks, first, all, batch } from '../db.js';
import { decoratePosts, PLUGINS_SQL, pluginsFromRows, publicPlugins, publicCode } from '../plugins.js';
import { helperReady } from '../helper.js';
import { adminOn } from '../admin.js';
import { auth, publicUser, publicUsers } from '../accounts.js';
import { liveAusStmt, publicAus } from '../aus.js';
import { GONE_SQL, GONE_READY_SQL, goneFromRows } from '../gone.js';
import { jobStub } from '../job-stub.js';
import { BOT_META_SQL, botFromRows, publicBot } from '../bot.js';
import { parseTheme, parseLook, MY_THEME_SQL } from '../theme.js';
import { mediaInfo } from '../media.js';
import { NPCS_SQL, publicNpcs, hiddenFor } from '../npcs.js';
import { schedCounts } from '../sched.js';
import { ARCHIVE_BASE } from '../util.js';
import { FEED_SQL, OFF_HOME_SQL, afterCursor, rowsToPosts, later, MAX_SITE_ID } from './row.js';
import { pageSize, isAuArg, page } from './page.js';
import { publicConfig, rememberSiteStmt, plugRevs, counterMap, metaMap } from './config.js';
import { MY_PINS_SQL } from './profile.js';
import { SAVED_ROOTS_SQL, threadNote, threadRows } from './saves.js';

const POLL_MAX_ROWS = 150; // 한 번에 받을 바뀐 글 수. 넘으면 처음부터 다시 받게 합니다

function timelineStmt(c, th, beforeId, au) {
  const cur = afterCursor(beforeId);
  const lim = pageSize(c) + 1;
  const auSql = isAuArg(au) ? 'au = ? AND ' : '';
  const auArgs = isAuArg(au) ? [Number(au) || 0] : [];
  return q(c.env, `SELECT * FROM posts WHERE ${auSql}deleted = 0 AND ${FEED_SQL} AND NOT ${OFF_HOME_SQL}${cur.sql} ORDER BY created_at DESC, id DESC LIMIT ?`, ...auArgs, th, th, ...cur.args, lim);
}

/**
 * 홈에서 타래를 늘 첫 글부터 보여 주기: 목록에 첫 글이 없는 타래마다 { post: 홈에 보이는 첫 글, n: 홈에 보이는 글 수 }.
 * all이면(동기화) 첫 글이 posts에 있는 타래도 답니다(나머지 글을 받아 두었는지 모르므로)
 */
async function threadHeads(c, posts, all) {
  const live = posts.filter(p => !p.deleted);
  const have = new Set(live.map(p => p.id));
  const roots = [...new Set(live.filter(p => p.rootId && p.rootId !== p.id && (all || !have.has(p.rootId))).map(p => p.rootId))].slice(0, 90); // D1은 한 번에 값 100개까지
  if (!roots.length) return [];
  const th = c.me.tokenHash;
  // MIN이 하나뿐인 묶음에서 id는 가장 먼저 쓴 글의 것(SQLite)
  const res = await q(c.env, `SELECT p.*, x.n AS head_n FROM (SELECT id, COUNT(*) AS n, MIN(created_at) FROM posts
      WHERE root_id IN (${marks(roots.length)}) AND deleted = 0 AND ${FEED_SQL} AND NOT ${OFF_HOME_SQL} GROUP BY root_id) x JOIN posts p ON p.id = x.id`, ...roots, th, th).all();
  const rows = res.results || [];
  const heads = await decoratePosts(c, await rowsToPosts(c.env, rows));
  return heads.map((post, i) => ({ post, n: Number(rows[i].head_n) || 0 }));
}

export async function apiBootstrap(c, token, client) {
  const env = c.env;
  await auth(c, token, th => [
    q(env, "SELECT k, n FROM counters WHERE k IN ('rev', 'theme_v', 'site_lock') OR k LIKE 'pl:%'"),
    q(env, "SELECT k, v FROM meta WHERE k IN ('theme', 'site_url', 'media_store') OR k = 'pw_temp:' || (SELECT user_id FROM sessions WHERE token_hash = ?)", th),
    liveAusStmt(env),
    timelineStmt(c, th, 0),
    q(env, MAX_SITE_ID),
    q(env, BOT_META_SQL),
    q(env, PLUGINS_SQL),
    q(env, 'SELECT b.post_id FROM sessions s JOIN bookmarks b ON b.user_id = s.user_id WHERE s.token_hash = ?', th),
    q(env, MY_THEME_SQL, th),
    q(env, SAVED_ROOTS_SQL, th),
    q(env, NPCS_SQL),
    q(env, MY_PINS_SQL, th),
    q(env, GONE_SQL),
    q(env, GONE_READY_SQL),
  ]);
  const [cnt, meta, aus, rows, last, botRows, plugRows, bmRows, myRows, savedRows, npcRows, pinRows, goneRows, goneReady] = c.extra;
  const C = counterMap(cnt);
  const M = metaMap(meta);
  const remember = rememberSiteStmt(c, client, M.site_url);
  if (remember) { await remember.run(); M.site_url = (await first(env, "SELECT v FROM meta WHERE k = 'site_url'") || {}).v; }
  const [me, users, ausOut, pg, bot, media, npcs] = await Promise.all([publicUser(env, c.me), publicUsers(env, c.users), publicAus(env, aus), page(c, rows), botFromRows(env, botRows), mediaInfo(env, M.media_store),
    publicNpcs(env, npcRows)]);
  const [sched, heads] = await Promise.all([schedCounts(env, c.me.id).catch(() => ({ wait: 0, fail: 0 })), threadHeads(c, pg.posts)]);
  const wait = later(c);
  if (!goneReady.length && wait) wait(jobStub(env).goneOnce().catch(e => console.error('삭제된 계정 반영', e)));
  const theme = parseTheme(M.theme);
  return {
    me, users, aus: ausOut, npcs, sched, bot: publicBot(bot), gone: await goneFromRows(env, goneRows), media, plugins: publicPlugins(pluginsFromRows(plugRows)), code: publicCode(pluginsFromRows(plugRows)), rev: C.rev || 0,
    posts: pg.posts, heads, lastId: Number(last[0].n) || 0, hasMore: pg.hasMore,
    now: Date.now(), cfg: Object.assign(publicConfig(c, M.site_url), { admin: adminOn(env), forgot: await helperReady(env) }), theme, themeV: C.theme_v || 0,
    myTheme: parseLook(myRows[0] && myRows[0].v, theme.fonts),
    locked: C.site_lock || 0, // 관리 계정이 사이트를 잠근 때(0이면 열림)
    pwTemp: M['pw_temp:' + c.me.id] !== undefined, // 임시 비밀번호(관리 계정이 만들었거나 메일로 받은 것)로 들어옴
    plugRev: plugRevs(cnt),
    bookmarks: bmRows.map(r => Number(r.post_id)),
    savedThreads: savedRows.map(r => Number(r.r)),
    pins: pinRows.map(r => Number(r.post_id)),
  };
}

/** @type {import('../../types/server').ServerFn<'apiTimeline'>} */
export async function apiTimeline(c, token, beforeId, au) {
  await auth(c, token, th => [timelineStmt(c, th, beforeId, au), q(c.env, MAX_SITE_ID)]);
  const [rows, last] = c.extra;
  const pg = await page(c, rows);
  const out = { posts: pg.posts, heads: await threadHeads(c, pg.posts), lastId: Number(last[0].n) || 0, hasMore: pg.hasMore };
  if (isAuArg(au)) out.au = Number(au) || 0;
  return out;
}

/** @type {import('../../types/server').ServerFn<'apiThread'>} */
export async function apiThread(c, token, postId) {
  postId = Number(postId) || 0;
  await auth(c, token, [q(c.env, `SELECT *, ${OFF_HOME_SQL} AS off_home FROM posts WHERE root_id = (SELECT root_id FROM posts WHERE id = ?) ORDER BY created_at, id`, postId)]);
  const rows = c.extra[0].filter(r => !hiddenFor(r, c.me.id)); // 바깥 계정하고만 나눈 남의 DM은 빼고
  const focus = rows.find(r => Number(r.id) === postId);
  if (!focus) throw new Error('글을 찾을 수 없습니다.');
  const rootId = Number(focus.root_id) || postId;
  const posts = await decoratePosts(c, await rowsToPosts(c.env, threadRows(rows)));
  const root = posts.find(p => p.id === rootId);
  const out = { rootId, focusId: postId, posts, au: root ? root.au : Number(focus.au) || 0 };
  const note = await threadNote(c.env, c.me.id, rootId); // 내가 보관한 타래면 내 제목·메모
  if (note) out.note = note;
  return out;
}

// ───── 바뀐 것 받기 ─────
export async function apiPoll(c, token, sinceId, sinceRev, _typing, themeV, _visible) {
  const env = c.env;
  sinceRev = Number(sinceRev);
  sinceId = Number(sinceId) || 0;
  const valid = Number.isFinite(sinceRev) && sinceRev >= 0;
  await auth(c, token, [
    q(env, "SELECT k, n FROM counters WHERE k IN ('rev', 'theme_v', 'site_lock') OR k LIKE 'pl:%'"),
    q(env, `SELECT *, ${OFF_HOME_SQL} AS off_home FROM posts WHERE rev > ? ORDER BY rev, id LIMIT ?`, valid ? sinceRev : Number.MAX_SAFE_INTEGER, POLL_MAX_ROWS + 1),
    q(env, BOT_META_SQL),
    q(env, PLUGINS_SQL),
    q(env, GONE_SQL),
  ]);
  const [cnt, rows, botRows, plugRows, goneRows] = c.extra;
  const C = counterMap(cnt);
  const out = { rev: C.rev || 0, now: Date.now(), themeV: C.theme_v || 0, plugRev: plugRevs(cnt), locked: C.site_lock || 0 };
  if (Number(themeV) !== out.themeV) {
    const [site, mine] = await batch(env, [q(env, "SELECT v FROM meta WHERE k = 'theme'"), q(env, "SELECT v FROM settings WHERE user_id = ? AND k = 'theme'", c.me.id)]);
    out.theme = parseTheme(site[0] && site[0].v);
    out.myTheme = parseLook(mine[0] && mine[0].v, out.theme.fonts);
  }
  if (valid && out.rev === sinceRev) return out;
  // 처음 보는 번호(데이터를 옮겼거나 오래 쉬었음)이거나 바뀐 글이 너무 많으면 처음부터 다시 받게 합니다
  if (!valid || sinceRev > out.rev || rows.length > POLL_MAX_ROWS) {
    out.resync = true;
    return out;
  }
  // 새 글: 브라우저가 마지막으로 받은 뒤에 만들어진 글(crev). 나머지는 고친·지운 글
  const seen = rows.filter(r => !hiddenFor(r, c.me.id)); // 바깥 계정하고만 나눈 남의 DM은 보내지 않음
  const fresh = seen.filter(r => Number(r.crev) > sinceRev && Number(r.id) < ARCHIVE_BASE);
  const upd = seen.filter(r => !(Number(r.crev) > sinceRev && Number(r.id) < ARCHIVE_BASE));
  const [posts, updated, users, aus, bot, npcs] = await Promise.all([
    rowsToPosts(env, fresh.sort((a, b) => a.id - b.id)), rowsToPosts(env, upd),
    publicUsers(env, c.users), (async () => publicAus(env, (await liveAusStmt(env).all()).results || []))(),
    botFromRows(env, botRows), (async () => publicNpcs(env, await all(env, NPCS_SQL)))(),
  ]);
  out.sched = await schedCounts(env, c.me.id).catch(() => ({ wait: 0, fail: 0 }));
  await decoratePosts(c, posts.concat(updated));
  out.posts = posts;
  out.updated = updated;
  out.heads = await threadHeads(c, posts.concat(updated), true);
  out.lastId = posts.reduce((m, p) => Math.max(m, p.id), sinceId);
  out.users = users;
  out.aus = aus;
  out.npcs = npcs;
  out.bot = publicBot(bot);
  out.gone = await goneFromRows(env, goneRows);
  out.plugins = publicPlugins(pluginsFromRows(plugRows));
  out.code = publicCode(pluginsFromRows(plugRows));
  return out;
}
