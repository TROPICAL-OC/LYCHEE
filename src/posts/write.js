// @ts-check
// 글 쓰기·고치기·지우기, 타래의 장소·날짜
import { first, q, REV_NOW, nextSeq, batch, BUMP_REV } from '../db.js';
import { publicAu, rowToAu, auId } from '../aus.js';
import { BOT_ID, botFromRows, callsBot, runCommands, BOT_META_SQL } from '../bot.js';
import { hiddenFor, publicNpcs, npcPost, NPCS_SQL, cleanNpcPick, encOneOff, npcMentionUids, npcUseProblem, forViewer } from '../npcs.js';
import { mentionStr, ARCHIVE_BASE, CW_MAX, cleanText, cleanLine, mentionIds, parseMentions, IMPORT_MAX_LENGTH, CW_IMPORT_MAX } from '../util.js';
import { enc } from '../crypto.js';
import { pluginsFromRows, botExtras, botPrepare, botCommit, PLUGINS_SQL } from '../plugins.js';
import { auth, authAs } from '../accounts.js';
import { cleanMedia, trackedKeys, encMedia, checkOwned, attachStmt, decMedia, dropMedia, dropPostMedia } from '../media.js';
import { cleanEvent, encEvent, setEventStmt } from '../events.js';
import { markGone } from '../gone.js';
import { unindexStmt } from '../skey.js';
import { rowToPost, later } from './row.js';

/** 구분 이름(오류 문구용) */
export async function auNameOf(env, au) {
  const r = await first(env, 'SELECT * FROM aus WHERE id = ? AND deleted = 0', au);
  return r ? (await publicAu(env, rowToAu(r))).name : '';
}
/** 멘션 목록에 @NPC로 알림 받을 멤버를 더함(나는 빼고, 번호 순) */
function withNpcMentions(list, extra, selfId) {
  if (!extra || !extra.length) return list;
  const set = new Set(list.concat(extra));
  set.delete(selfId);
  return [...set].sort((a, b) => a - b);
}

/** @type {import('../../types/server').ServerFn<'apiCreatePost'>} */
export async function apiCreatePost(c, token, content, replyToId, auIdArg, cw, mediaArg, npcArg, eventArg, nonce) {
  nonce = /^[A-Za-z0-9_-]{16,64}$/.test(String(nonce || '')) ? String(nonce) : '';
  /** @type {[string, number, number, string, any, any, any]} */
  const args = [content, replyToId, auIdArg, cw, mediaArg, npcArg, eventArg];
  if (!nonce) return createPost(c, { token }, ...args);
  try { return await createPost(c, { token, nonce }, ...args); } catch (e) {
    // 앞의 요청이 아직 처리되는 사이 다시 온 것: 표가 겹쳐 통째로 되돌려졌으니, 한 번 더 부르면 먼저 올라간 글을 돌려줍니다
    if (!/UNIQUE constraint failed: post_nonces/i.test(String((e && e.message) || e))) throw e;
    return createPost(c, { token, nonce }, ...args);
  }
}
/** 이 사람이 이 표(nonce)로 이미 올린 글 */
const SENT_SQL = 'SELECT p.* FROM post_nonces n JOIN posts p ON p.id = n.post_id WHERE n.user_id = (SELECT user_id FROM sessions WHERE token_hash = ?) AND n.nonce = ?';
/** 답글을 달 글. r: 원글의 줄(createPost가 읽은 것) */
function replyParent(r, meId) {
  if (!r || Number(r.deleted) || hiddenFor(r, meId)) throw new Error('답글을 달 글이 없거나 삭제되었습니다.');
  const parent = { id: Number(r.id), userId: Number(r.user_id), rootId: Number(r.root_id) || Number(r.id), au: Number(r.au) || 0, npc: Number(r.npc) || 0, priv: String(r.priv_to || '') };
  // 봇 답글에 이어 쓰면, 봇을 부른 사람에게 답글을 단 것으로 봅니다(알림이 그 사람에게 가도록)
  if (parent.userId === BOT_ID) { parent.userId = Number(r.parent_uid) || 0; parent.npc = Number(r.parent_npc) || 0; }
  return parent;
}
/**
 * 둘만 보는 글의 받는 사람: mentions·npcTo를 그 멤버 하나로 바꿉니다. rootId: 답글이면 타래 첫 글(새 글이면 0)
 * 받는 멤버가 이 타래에서 NPC로만 썼으면 그 멤버에게만 보이는 칸(npcTo)에
 */
async function privateTo(c, meId, privIds, rootId, mentions, npcTo) {
  const other = privIds.find(uid => uid !== meId);
  if (!other || !c.users.some(u => u.id === other)) throw new Error('받는 멤버를 찾을 수 없습니다.');
  const st = rootId ? await first(c.env, 'SELECT SUM(npc = 0) AS plain, SUM(npc != 0) AS masked FROM posts WHERE root_id = ? AND user_id = ? AND deleted = 0', rootId, other) : null;
  const masked = !!st && Number(st.masked) > 0 && !Number(st.plain);
  mentions.splice(0, mentions.length, ...(masked ? [] : [other]));
  npcTo.splice(0, npcTo.length, ...(masked ? [other] : []));
}
/**
 * 이 글이 봇을 불렀으면 봇의 답글을 만듭니다.
 * p: { id, meId, content, cw, au, rootId, replyToId, mentions, npcTo, asNpc(NPC로 쓴 글인지), now }
 * 돌려주는 것: { stmts: 글과 같은 묶음에 넣을 문장, post: 화면에 줄 봇의 답글(없으면 null), after: 글이 들어간 뒤 저장할 플러그인 자료(없으면 null) }
 */
async function botReply(c, p) {
  const env = c.env;
  const { id, meId, content, cw, au, rootId, replyToId, mentions, npcTo, now } = p;
  const stmts = [];
  let after = null; // 자동봇 명령이 바꾼 플러그인 자료(글이 들어간 뒤 저장)
  const b = await botFromRows(env, c.extra[1]);
  let lines = [];
  if (callsBot(content, b, c.users)) {
    const P = pluginsFromRows(c.extra[2]);
    const ex = botExtras(P);
    // postId: 이 글, rootId: 타래 첫 글(새 타래면 이 글), replyToId: 답글을 단 글(새 타래면 0) — 게임팩처럼 타래마다 상태를 두는 플러그인용
    ex.states = ex.commands.length ? await botPrepare(c, P, { userId: meId, au, text: content, postId: id, rootId, replyToId: replyToId || 0 }) : new Map();
    lines = runCommands(content, b, ex);
    if (ex.states.size) after = () => botCommit(c, P, ex.states);
  }
  if (!lines.length) return { stmts, post: null, after };
  const bid = await nextSeq(env, 'post_seq');
  const text = lines.join('\n').slice(0, c.conf.maxPost);
  // 봇의 답글은 봇을 부른 사람과 그 글에서 멘션된 사람의 알림창에 들어갑니다(앱 알림·이메일은 보내지 않음)
  // NPC로 부른 봇이면 부른 사람은 그 사람에게만 보이게(npc_to)
  const botPub = (p.asNpc ? [] : [meId]).concat(mentions.filter(uid => uid !== meId && uid > 0)).sort((a, b) => a - b);
  const botHid = (p.asNpc ? [meId] : []).concat(npcTo).filter(uid => botPub.indexOf(uid) < 0).sort((a, b) => a - b);
  const notify = botPub.concat(botHid);
  const [encB, encBcw] = await Promise.all([enc(env, text, 'post:' + bid), enc(env, cw, 'post:' + bid + ':cw')]);
  stmts.push(q(env, `INSERT INTO posts (id, user_id, content, created_at, reply_to, root_id, mentions, au, cw, rev, crev, npc_to)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ${REV_NOW}, ${REV_NOW}, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ? AND deleted = 0)`,
  bid, BOT_ID, encB, now + 1, id, rootId, mentionStr(botPub), au, encBcw, mentionStr(botHid), id));
  notify.forEach(uid => stmts.push(q(env, 'INSERT OR IGNORE INTO mentions (user_id, post_id) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?)', uid, bid, bid)));
  // 화면에는 보는 사람(나) 기준으로: 다른 멤버에게만 보이는 받는 사람(npc_to)은 보내지 않음
  const post = { id: bid, userId: BOT_ID, content: text, createdAt: now + 1, replyToId: id, rootId, mentions: botPub.concat(p.asNpc ? [meId] : []).sort((a, b) => a - b), editedAt: 0, deleted: false, au, cw, pub: false, pubKey: '' };
  return { stmts, post, after };
}
/** NPC로 쓴 글: 화면에 줄 NPC와, 앱 알림에 쓸 이름·얼굴(npcName·npcFace)을 붙입니다 */
async function npcFace(env, post, npcPick, npcRows, row) {
  await npcPost(env, row, post);
  post.npc.mine = true;
  const nr = npcPick.id ? npcRows.find(x => Number(x.id) === npcPick.id) : null;
  const np = npcPick.id ? ((await publicNpcs(env, nr ? [nr] : []))[0] || {}) : npcPick;
  post.npcName = npcPick.id ? np.name || 'NPC' : npcPick.name;
  post.npcFace = { icon: /^https:\/\//.test(String(np.avatarUrl || '')) ? String(np.avatarUrl) : '', color: String(np.color || '') }; // 앱 알림의 프로필 사진
}
/**
 * 글 올리기. who: { token(, nonce) } 또는 예약 글을 올릴 때 { uid, mediaFrom }(mediaFrom: 예약 글에 붙여 둔 사진의 번호 -예약번호)
 * 플러그인이 올릴 때(sched.js의 pluginSend): { uid, to, plug: { id, data }, notice }
 *   to: 받는 멤버. 쓴 사람과 이 멤버만 보는 글이 됩니다. 둘만 보는 글에 단 답글은 to가 없어도 그 두 사람만 봅니다
 * @param {import('../../types/server').Ctx} c
 * @param {import('../../types/server').PostAuthor} who
 * @param {string} content
 * @param {import('../../types/post').PostId} replyToId 새 글이면 0
 * @param {import('../../types/post').AuId} auIdArg
 * @param {string} cw
 * @param {import('../../types/post').Media[] | null} [mediaArg]
 * @param {import('../../types/server').NpcPick | null} [npcArg]
 * @param {import('../../types/server').EventArg} [eventArg]
 * @returns {Promise<import('../../types/post').Post>}
 */
export async function createPost(c, who, content, replyToId, auIdArg, cw, mediaArg, npcArg, eventArg) {
  const env = c.env;
  const event = Number(replyToId) ? null : cleanEvent(eventArg) || null; // 장소·날짜는 타래 첫 글에만
  content = cleanText(content, c.conf.maxPost, '글');
  const media = cleanMedia(mediaArg);
  const npcPick = cleanNpcPick(npcArg); // NPC로 올리기(함께 쓰는 NPC 또는 이번 글만 쓴 이름)
  const needNpcs = !!(npcPick && npcPick.id) || content.indexOf('@') >= 0;
  if (!content.trim() && !media.length) throw new Error('내용을 입력해 주세요.');
  cw = cleanLine(cw, CW_MAX, 'CW 문구');
  replyToId = Number(replyToId) || 0;
  // 명령([ ])이 있을 때만 봇 설정을 함께 읽습니다
  // 봇 명령이 있을 수 있는 글: [명령], 또는 줄 앞·띄어쓰기 뒤의 :이름±값(TRPG 시트의 스테이터스 바꾸기)
  const maybeBot = content.indexOf('[') >= 0 || /(^|\s)[:：][^\s:：]/.test(content);
  const stmts0 = [
    q(env, 'SELECT id, user_id, root_id, au, deleted, npc, imported, visibility, mentions, npc_to, priv_to, (SELECT user_id FROM posts WHERE id = p.reply_to) AS parent_uid, (SELECT npc FROM posts WHERE id = p.reply_to) AS parent_npc FROM posts p WHERE id = ?', replyToId),
    ...(maybeBot ? [q(env, BOT_META_SQL), q(env, PLUGINS_SQL)] : []),
    ...(needNpcs ? [q(env, NPCS_SQL), q(env, "SELECT v FROM meta WHERE k = 'bot_handle'")] : []),
  ];
  const me = who.uid ? await authAs(c, who.uid, stmts0) : await auth(c, who.token, who.nonce ? th => stmts0.concat(q(env, SENT_SQL, th, who.nonce)) : stmts0);
  if (who.nonce) {
    const sent = c.extra[stmts0.length][0];
    if (sent) return forViewer(c, [await rowToPost(env, sent)])[0]; // 답을 못 받은 브라우저가 다시 보낸 것
  }
  const mediaFrom = Number(who.mediaFrom) || 0;
  const npcRows = needNpcs ? c.extra[maybeBot ? 3 : 1] : [];
  const botHandle = needNpcs ? ((c.extra[maybeBot ? 4 : 2][0] || {}).v || 'bot') : '';
  const keys = await trackedKeys(env, media);
  if (keys.length) await checkOwned(env, keys, me.id, mediaFrom);
  let parent = null;
  let au = 0;
  if (replyToId) {
    parent = replyParent(c.extra[0][0], me.id);
    au = parent.au;
  } else {
    au = await auId(env, auIdArg);
  }
  const id = await nextSeq(env, 'post_seq');
  if (id >= ARCHIVE_BASE) throw new Error('글 번호가 가득 찼습니다.');
  const rootId = parent ? parent.rootId : id;
  const npcBad = npcUseProblem(npcPick, npcRows, au);
  if (npcBad) throw new Error(`이 NPC는 ‘${(await auNameOf(env, npcBad.au)) || '다른 구분'}’ 구분의 글에서만 쓸 수 있습니다.`);
  // 알림 받는 멤버: mentions(모두에게 보임)와, NPC 때문에 받는 멤버(npcTo: 그 멤버에게만 보임)를 나눕니다.
  // NPC 글에 단 답글의 원글 쓴 멤버, @NPC로 부른 멤버가 npcTo라서 NPC를 쓴 사람이 드러나지 않습니다
  const mentions = mentionIds(content, c.users, me.id, parent && !parent.npc ? parent : null);
  const npcTo = withNpcMentions(parent && parent.npc && parent.userId > 0 ? [parent.userId] : [], await npcMentionUids(env, content, npcRows, parent ? rootId : 0, c.users, botHandle), me.id)
    .filter(uid => mentions.indexOf(uid) < 0);
  // 둘만 보는 글: 볼 수 있는 멤버는 타래의 두 사람(답글) 또는 나와 받는 멤버(새 글)
  const privIds = parent && parent.priv ? parseMentions(parent.priv) : (Number(who.to) ? [me.id, Number(who.to)].sort((a, b) => a - b) : []);
  if (privIds.length) await privateTo(c, me.id, privIds, replyToId ? rootId : 0, mentions, npcTo);
  const privTo = mentionStr(privIds);
  const notifyAll = mentions.concat(npcTo).sort((a, b) => a - b);
  const now = Date.now();
  const encPlug = who.plug ? await enc(env, JSON.stringify(who.plug), 'post:' + id + ':plug') : '';
  const [encContent, encCw, encM, encNpc, encEv] = await Promise.all([enc(env, content, 'post:' + id), enc(env, cw, 'post:' + id + ':cw'), encMedia(env, media, id),
    npcPick && !npcPick.id ? encOneOff(env, npcPick, id) : null, encEvent(env, event, id)]);
  const npcCol = npcPick ? (npcPick.id || -1) : 0;
  const stmts = [
    q(env, BUMP_REV),
    // 답글이면 넣는 순간 원글이 아직 있는지 한 번 더 확인합니다
    q(env, `INSERT INTO posts (id, user_id, content, created_at, reply_to, root_id, mentions, au, cw, rev, crev, media, npc, npc_enc, event, npc_to, priv_to, plug)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ${REV_NOW}, ${REV_NOW}, ?, ?, ?, ?, ?, ?, ?
      WHERE ? = 0 OR EXISTS (SELECT 1 FROM posts WHERE id = ? AND deleted = 0) RETURNING rev`,
    id, me.id, encContent, now, replyToId, rootId, mentionStr(mentions), au, encCw, encM, npcCol, encNpc, encEv, mentionStr(npcTo), privTo, encPlug, replyToId, replyToId),
    ...notifyAll.map(uid => q(env, 'INSERT OR IGNORE INTO mentions (user_id, post_id) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?)', uid, id, id)),
  ];
  if (keys.length) stmts.push(attachStmt(env, keys, me.id, id, mediaFrom));
  // 자동봇: 이 글이 봇을 불렀고 명령이 있으면, 결과를 서버에서 뽑아 바로 답글로 붙입니다(같은 묶음이라 글이 들어갈 때만 들어감)
  // 둘만 보는 글에서는 봇이 답하지 않음
  const bot = maybeBot && !privTo ? await botReply(c, { id, meId: me.id, content, cw, au, rootId, replyToId, mentions, npcTo, asNpc: !!npcPick, now }) : null;
  if (bot) stmts.push(...bot.stmts);
  if (who.nonce) stmts.push(q(env, 'INSERT INTO post_nonces (user_id, nonce, post_id, created_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ?)', me.id, who.nonce, id, now, id));
  const res = await batch(env, stmts);
  if (!res[1].length) throw new Error('답글을 달 글이 없거나 삭제되었습니다.');
  if (bot && bot.after) await bot.after();
  const post = {
    id, userId: me.id, content, createdAt: now, replyToId, rootId, mentions,
    editedAt: 0, deleted: false, au, cw, pub: false, pubKey: '',
  };
  if (media.length) post.media = media;
  if (event) post.event = event;
  if (privTo) post.priv = true;
  if (who.plug) { post.ext = { [who.plug.id]: who.plug.data }; post.sentBy = who.plug.id; }
  if (npcPick) await npcFace(env, post, npcPick, npcRows, { npc: npcCol, npc_enc: encNpc, user_id: me.id });
  // 앱 알림은 숨은 받는 사람(npcTo)까지
  c.changed(Number(res[0][0].n), { newPost: Object.assign({}, post, { mentions: notifyAll, only: privTo ? privIds : null, notice: who.notice || '' }) }); // 알림은 사람이 쓴 글로만
  delete post.npcName;
  delete post.npcFace;
  if (bot && bot.post) post.bot = bot.post;
  return post;
}

const POST_AND_PARENT = 'SELECT p.*, (SELECT user_id FROM posts WHERE id = p.reply_to) AS parent_uid, (SELECT npc FROM posts WHERE id = p.reply_to) AS parent_npc, ' +
  '(SELECT user_id FROM posts WHERE id = (SELECT reply_to FROM posts WHERE id = p.reply_to)) AS gparent_uid, ' +
  '(SELECT npc FROM posts WHERE id = (SELECT reply_to FROM posts WHERE id = p.reply_to)) AS gparent_npc FROM posts p WHERE p.id = ?';

/** @type {import('../../types/server').ServerFn<'apiEditPost'>} */
export async function apiEditPost(c, token, postId, content, cw, mediaArg, eventArg) {
  const env = c.env;
  postId = Number(postId) || 0;
  const archived = postId > ARCHIVE_BASE;
  content = cleanText(content, archived ? IMPORT_MAX_LENGTH : c.conf.maxPost, '글');
  cw = cleanLine(cw, archived ? CW_IMPORT_MAX : CW_MAX, 'CW 문구');
  const keep = mediaArg === undefined || mediaArg === null; // 사진 목록을 보내지 않으면 그대로 둡니다
  const asked = keep ? [] : cleanMedia(mediaArg);
  const me = await auth(c, token, [q(env, POST_AND_PARENT, postId)]);
  const r = c.extra[0][0];
  if (!r || Number(r.deleted)) throw new Error('글을 찾을 수 없습니다.');
  if (Number(r.user_id) !== me.id) throw new Error('내 글만 수정할 수 있습니다.');
  if (r.plug) throw new Error('플러그인으로 보낸 글은 수정할 수 없습니다.');
  const before = await decMedia(env, r.media, postId);
  const media = keep ? before : asked;
  if (!content.trim() && !media.length) throw new Error('내용을 입력해 주세요.');
  const oldKeys = await trackedKeys(env, before);
  const newKeys = keep ? oldKeys : await trackedKeys(env, media);
  const added = newKeys.filter(k => oldKeys.indexOf(k) < 0);
  const removed = oldKeys.filter(k => newKeys.indexOf(k) < 0);
  if (added.length) await checkOwned(env, added, me.id, postId);
  const viaBot = Number(r.parent_uid) === BOT_ID;
  const parent = r.parent_uid != null ? { userId: viaBot ? Number(r.gparent_uid) || 0 : Number(r.parent_uid), npc: Number(viaBot ? r.gparent_npc : r.parent_npc) || 0 } : null;
  let npcMent = [];
  if (!archived && content.indexOf('@') >= 0) {
    const [npcRows, bh] = await batch(env, [q(env, NPCS_SQL), q(env, "SELECT v FROM meta WHERE k = 'bot_handle'")]);
    npcMent = await npcMentionUids(env, content, npcRows, Number(r.root_id) || postId, c.users, (bh[0] || {}).v || 'bot');
  }
  const mentions = mentionIds(content, c.users, me.id, parent && !parent.npc ? parent : null);
  const npcTo = withNpcMentions(parent && parent.npc && parent.userId > 0 ? [parent.userId] : [], npcMent, me.id).filter(uid => mentions.indexOf(uid) < 0);
  if (r.priv_to) { // 둘만 보는 글: 받는 멤버는 처음 그대로
    mentions.splice(0, mentions.length, ...parseMentions(r.mentions));
    npcTo.splice(0, npcTo.length, ...parseMentions(r.npc_to));
  }
  const notifyAll = mentions.concat(npcTo);
  const now = Date.now();
  const [encContent, encCw, encM] = await Promise.all([enc(env, content, 'post:' + postId), enc(env, cw, 'post:' + postId + ':cw'), keep ? '' : encMedia(env, media, postId)]);
  const stmts = [
    q(env, BUMP_REV),
    keep
      ? q(env, `UPDATE posts SET content = ?, cw = ?, mentions = ?, npc_to = ?, edited_at = ?, rev = ${REV_NOW} WHERE id = ? AND user_id = ? AND deleted = 0 RETURNING id`,
        encContent, encCw, mentionStr(mentions), archived ? String(r.npc_to || '') : mentionStr(npcTo), now, postId, me.id)
      : q(env, `UPDATE posts SET content = ?, cw = ?, mentions = ?, npc_to = ?, edited_at = ?, media = ?, rev = ${REV_NOW} WHERE id = ? AND user_id = ? AND deleted = 0 RETURNING id`,
        encContent, encCw, mentionStr(mentions), archived ? String(r.npc_to || '') : mentionStr(npcTo), now, encM, postId, me.id),
  ];
  if (!archived) {
    stmts.push(q(env, 'DELETE FROM mentions WHERE post_id = ?', postId));
    notifyAll.forEach(uid => stmts.push(q(env, 'INSERT OR IGNORE INTO mentions (user_id, post_id) SELECT ?, ? WHERE EXISTS (SELECT 1 FROM posts WHERE id = ? AND deleted = 0)', uid, postId, postId)));
  }
  if (added.length) stmts.push(attachStmt(env, added, me.id, postId));
  // 장소·날짜(타래 첫 글): 보내지 않으면 그대로, false면 지움
  const isRoot = (Number(r.root_id) || postId) === postId;
  const ev = isRoot ? cleanEvent(eventArg) : undefined;
  if (ev !== undefined) stmts.push(q(env, 'UPDATE posts SET event = ? WHERE id = ?', await encEvent(env, ev, postId), postId));
  stmts.push(unindexStmt(env, postId, me.id)); // 검색 색인: 빼 두면 다음 색인 때 고친 내용으로(search.js)
  const res = await batch(env, stmts);
  if (!res[1].length) throw new Error('글을 찾을 수 없습니다.');
  if (removed.length) await dropMedia(env, removed, later(c));
  c.changed(Number(res[0][0].n));
  const p = await rowToPost(env, r);
  Object.assign(p, { content, cw, mentions, editedAt: now });
  if (archived && await markGone(c, postId)) { if (p.orphan) delete p.orphan; else p.orphan = true; }
  if (media.length) p.media = media; else delete p.media;
  if (ev !== undefined) { if (ev) p.event = ev; else delete p.event; }
  return forViewer(c, [p])[0];
}

/** 타래 첫 글의 장소·날짜만 바꾸기(멤버 누구나, 연표에서). event가 false나 빈 값이면 지움 */
/** @type {import('../../types/server').ServerFn<'apiSetPostEvent'>} */
export async function apiSetPostEvent(c, token, postId, eventArg) {
  const env = c.env;
  postId = Number(postId) || 0;
  const ev = cleanEvent(eventArg === undefined || eventArg === null ? false : eventArg);
  const me = await auth(c, token, [q(env, 'SELECT * FROM posts WHERE id = ?', postId)]);
  const r = c.extra[0][0];
  if (!r || Number(r.deleted) || hiddenFor(r, me.id)) throw new Error('글을 찾을 수 없습니다.');
  if ((Number(r.root_id) || postId) !== postId) throw new Error('장소·날짜는 타래의 첫 글에만 넣을 수 있습니다.');
  const res = await batch(env, [q(env, BUMP_REV), setEventStmt(env, postId, await encEvent(env, ev, postId), REV_NOW)]);
  if (!res[1].length) throw new Error('글을 찾을 수 없습니다.');
  c.changed(Number(res[0][0].n));
  const p = await rowToPost(env, Object.assign({}, r, { event: await encEvent(env, ev, postId) }));
  if (!ev) delete p.event;
  return forViewer(c, [p])[0];
}

/** 글 지우기(내용·CW·멘션·사진 목록 비우기, 공개 링크 끄기, 알림·북마크에서 빼기). BUMP_REV 뒤에 이어 붙입니다. 관리 계정도 씀 */
export function clearPostStmts(env, postId, hadMedia) {
  return [
    q(env, `UPDATE posts SET deleted = 1, content = '', cw = '', mentions = ''${hadMedia ? ", media = ''" : ''},
        plug = '', pub = CASE WHEN pub > 0 THEN -pub ELSE pub END,
        source_enc = CASE WHEN imported = 1 THEN '' ELSE source_enc END,
        visibility = CASE WHEN imported = 1 THEN 'removed' ELSE visibility END,
        rev = ${REV_NOW}
      WHERE id = ?`, postId),
    q(env, 'DELETE FROM mentions WHERE post_id = ?', postId),
    q(env, 'DELETE FROM notif_hidden WHERE post_id = ?', postId),
    q(env, 'DELETE FROM bookmarks WHERE post_id = ?', postId),
    q(env, 'DELETE FROM pins WHERE post_id = ?', postId),
  ];
}

/** 글 번호는 남기고 내용·CW·멘션을 바로 비웁니다. 답글이 달린 글이면 타래에 '삭제된 글' 자리만 남습니다 */
/** @type {import('../../types/server').ServerFn<'apiDeletePost'>} */
export async function apiDeletePost(c, token, postId) {
  const env = c.env;
  postId = Number(postId) || 0;
  const me = await auth(c, token, [q(env, POST_AND_PARENT, postId)]);
  const r = c.extra[0][0];
  if (!r || Number(r.deleted)) return { id: postId, deleted: true };
  const owner = Number(r.user_id);
  const botOfMine = owner === BOT_ID && Number(r.parent_uid) === me.id; // 내가 부른 봇의 답글
  if (owner !== me.id && !botOfMine) throw new Error('내 글만 삭제할 수 있습니다.');
  const hadMedia = !!r.media;
  const res = await batch(env, [q(env, BUMP_REV), ...clearPostStmts(env, postId, hadMedia)]);
  // R2에 둔 사진은 파일까지 지우고, 기록된 드라이브 사진은 링크 공개를 끈 뒤 휴지통으로(응답을 보낸 뒤)
  if (hadMedia) await dropPostMedia(env, [postId], later(c));
  c.changed(Number(res[0][0].n));
  const p = await rowToPost(env, Object.assign({}, r, { deleted: 1 }));
  return p;
}
