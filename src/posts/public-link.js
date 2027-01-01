// 공개 링크: 켜고 끄기, 로그인하지 않은 사람에게 보여 줄 타래
import { q, batch, BUMP_REV, REV_NOW, all } from '../db.js';
import { auth, publicUser, rowToUser } from '../accounts.js';
import { pubKey } from '../crypto.js';
import { publicAu, rowToAu } from '../aus.js';
import { GONE_SQL, goneTextFor } from '../gone.js';
import { publicNpcs } from '../npcs.js';
import { parseTheme } from '../theme.js';
import { rowToPost } from './row.js';
import { counterMap, metaMap, publicConfig } from './config.js';
import { auNameOf } from './write.js';

// 글쓴이가 글마다 켜고 끕니다. 켜면 '번호-열쇠' 링크로 로그인 없이 그 글 하나만 볼 수 있습니다.
// 열쇠는 HMAC(번호, 버전)이라 DB에는 버전 숫자만 남고, 끄면 바로 막히며, 다시 켜면 새 열쇠가 됩니다.
export async function apiSetPublic(c, token, postId, on) {
  postId = Number(postId) || 0;
  const me = await auth(c, token, [q(c.env, 'SELECT * FROM posts WHERE id = ?', postId)]);
  const r = c.extra[0][0];
  if (!r || Number(r.deleted)) throw new Error('글을 찾을 수 없습니다.');
  if (Number(r.user_id) !== me.id) throw new Error('공개 링크는 글쓴이만 켜고 끌 수 있습니다.');
  if (on && r.priv_to) throw new Error('받는 사람만 볼 수 있는 글은 공개 링크를 켤 수 없습니다.');
  const v = Number(r.pub) || 0;
  const nv = on ? (v > 0 ? v : Math.abs(v) + 1) : (v > 0 ? -v : v);
  if (nv !== v) {
    const res = await batch(c.env, [q(c.env, BUMP_REV), q(c.env, `UPDATE posts SET pub = ?, rev = ${REV_NOW} WHERE id = ?`, nv, postId)]);
    c.changed(Number(res[0][0].n));
  }
  return rowToPost(c.env, Object.assign({}, r, { pub: nv }));
}

/** 공개 링크 '번호-열쇠' 모양 */
export const PUB_REF_RE = /^(\d{1,9})-([A-Za-z0-9_-]{16,40})$/;
/**
 * 공개 링크로 글 하나 읽기(apiPublicPost와 /p/ 주소가 함께 씀). 없거나 공개가 꺼졌으면 null.
 * 돌려주는 것: { p(글), author(그 구분의 이름·사진·색), auName, M(theme·site_url), themeV }
 */
export async function loadPublic(c, ref) {
  const m = String(ref || '').match(PUB_REF_RE);
  if (!m) return null;
  const env = c.env;
  const id = Number(m[1]);
  const [rows, cnt, meta, goneRows] = await batch(env, [
    q(env, 'SELECT * FROM posts WHERE id = ?', id),
    q(env, "SELECT k, n FROM counters WHERE k = 'theme_v'"),
    q(env, "SELECT k, v FROM meta WHERE k IN ('theme', 'site_url')"),
    q(env, GONE_SQL),
  ]);
  const r = rows[0];
  const v = r ? Number(r.pub) || 0 : 0;
  if (!r || !(v > 0) || Number(r.deleted) || r.priv_to) return null;
  const want = await pubKey(env, id, v);
  let diff = want.length ^ m[2].length;
  for (let i = 0; i < Math.min(want.length, m[2].length); i++) diff |= want.charCodeAt(i) ^ m[2].charCodeAt(i);
  if (diff) return null;
  const p = await rowToPost(env, r);
  const gone = await goneTextFor(env, goneRows);
  p.content = gone(p.content);
  p.cw = gone(p.cw);
  if (p.npc) return { p, author: await npcAuthor(env, p), auName: p.au ? await auNameOf(env, p.au) : '', M: metaMap(meta), themeV: counterMap(cnt).theme_v || 0 };
  const [urow, arow] = await batch(env, [
    q(env, 'SELECT * FROM users WHERE id = ?', p.userId),
    q(env, 'SELECT * FROM aus WHERE id = ? AND deleted = 0', p.au || 0),
  ]);
  const base = urow[0] ? await publicUser(env, rowToUser(urow[0])) : { handle: 'unknown', displayName: '알 수 없음', avatarUrl: '', color: '#8a879c' };
  const author = { handle: base.handle, displayName: base.displayName, avatarUrl: base.avatarUrl, color: base.color };
  let auName = '';
  if (p.au && arow[0]) {
    const pa = await publicAu(env, rowToAu(arow[0]));
    auName = pa.name;
    const pr = pa.profiles[p.userId];
    if (pr) {
      if (pr.name) author.displayName = pr.name;
      if (pr.avatarUrl) author.avatarUrl = pr.avatarUrl;
      if (pr.color) author.color = pr.color;
    }
  }
  return { p, author, auName, M: metaMap(meta), themeV: counterMap(cnt).theme_v || 0 };
}

/** 공개 링크의 NPC 글쓴이(쓴 멤버는 드러내지 않음) */
async function npcAuthor(env, p) {
  if (!p.npc.id) return { handle: '', displayName: p.npc.name, avatarUrl: p.npc.avatarUrl, color: p.npc.color };
  const n = (await publicNpcs(env, await all(env, 'SELECT * FROM npcs WHERE id = ?', p.npc.id)))[0] || { name: 'NPC', handle: '', avatarUrl: '', color: '#7a7f8c' };
  return { handle: n.handle, displayName: n.name, avatarUrl: n.avatarUrl, color: n.color };
}

/** 로그인 없이: 공개 링크로 글 하나 */
export async function apiPublicPost(c, ref) {
  const r = await loadPublic(c, ref);
  if (!r) throw new Error('존재하지 않는 글이거나 공개가 꺼진 글입니다.');
  const { p, author, auName, M } = r;
  return {
    post: { id: p.id, content: p.content, cw: p.cw, createdAt: p.createdAt, editedAt: p.editedAt, imported: !!p.imported, media: p.media || [] },
    author, auName,
    cfg: publicConfig(c, M.site_url), theme: parseTheme(M.theme), themeV: r.themeV,
  };
}
