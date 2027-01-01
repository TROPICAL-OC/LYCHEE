// 가져오기의 상태와 가져올 글 고르기
import { CFG } from '../core/config.js';
import { pad } from '../core/text.js';

// 아카이브는 브라우저 안에서만 읽습니다. 서버로는 고른 글의 본문·시각·답글 대상 주소만 보냅니다.
export const IMP = { model: null, files: null, selected: null, opt: null };
export const TD = new TextDecoder();
export const VIS_LABEL = { public: '공개', unlisted: '조용한 공개', private: '팔로워 전용', direct: '멘션한 사람만' };
export const VIS_LABEL_X = { public: '공개', private: '서클' };
export const AS_PUBLIC = /^(https:\/\/www\.w3\.org\/ns\/activitystreams#Public|as:Public|Public)$/;

export function isoDay(ts) { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

/**
 * 상대를 고르면: 다른 계정과만 나눈 대화(상대와는 상관없는 묶음)를 뺍니다.
 * 혼자 쓴 글, 상대와 주고받은 글은 남깁니다. 묶음 = 내 글끼리 답글로 이어진 덩어리
 */
export function keepForPartner(m, href) {
  const own = new Map(m.posts.map(p => [p.uri, p]));
  const memo = new Map();
  const keyOf = p => {
    const path = [];
    const seen = new Set();
    let cur = p, k = null;
    for (;;) {
      if (memo.has(cur.uri)) { k = memo.get(cur.uri); break; }
      if (seen.has(cur.uri)) { k = cur.uri; break; }
      seen.add(cur.uri);
      path.push(cur);
      if (cur.replyUri && own.has(cur.replyUri)) cur = own.get(cur.replyUri);
      else { k = cur.replyUri || cur.uri; break; }
    }
    path.forEach(x => memo.set(x.uri, k));
    return k;
  };
  const partner = href.replace(/\/$/, '') + '/';
  const self = m.actorUri.replace(/\/$/, '') + '/';
  const withPartner = new Set(), withOthers = new Set();
  m.posts.forEach(p => {
    const k = keyOf(p);
    p.mentions.forEach(x => {
      if (x.href === href) withPartner.add(k);
      else if (x.href !== m.actorUri) withOthers.add(k);
    });
    if (p.replyUri && !own.has(p.replyUri)) {
      // 트윗 주소에는 계정이 없어서 답글 대상 계정(replyActor)으로 봅니다
      const toPartner = p.replyActor ? p.replyActor === href : p.replyUri.indexOf(partner) === 0;
      const toSelf = p.replyActor ? p.replyActor === m.actorUri : p.replyUri.indexOf(self) === 0;
      if (toPartner) withPartner.add(k);
      else if (!toSelf) withOthers.add(k);
    }
  });
  const keep = new Set();
  m.posts.forEach(p => {
    const k = keyOf(p);
    if (withPartner.has(k) || !withOthers.has(k)) keep.add(p.uri);
  });
  return keep;
}

/** done: 가져온 이미지의 경로 모음. 가져온 이미지는 [이미지] 표시를 빼고, 못 가져온 것은 표시로 남깁니다 */
export function composeImported(p, opt, done) {
  let body = p.body;
  const extra = [p.extra].concat((p.pics || []).filter(x => !(done && done.has(x.key))).map(x => x.label)).filter(Boolean).join('\n');
  const pics = (p.pics || []).filter(x => done && done.has(x.key)).length;
  if (opt.strip && p.replyUri) {
    const cut = body.replace(/^(?:@[\w.-]+(?:@[\w.-]+)?(?:[\s ]+|$))+/, '');
    if (cut.trim() || extra || pics) body = cut;
  }
  const parts = [];
  if (body.trim()) parts.push(body.trim());
  if (extra) parts.push(extra);
  return parts.join('\n\n').slice(0, CFG.importMax || 10000);
}
/** 아카이브 안 파일 경로와 outbox의 첨부 주소를 같은 모양으로: media_attachments/… 부터, 없으면 파일 이름 */
export function mediaArchKey(u) {
  let path = String(u || '');
  try { path = new URL(path, 'https://x/').pathname; } catch (e) { /* 그대로 */ }
  try { path = decodeURIComponent(path); } catch (e) { /* 그대로 */ }
  path = path.replace(/^\.?\/+/, '');
  const i = path.indexOf('media_attachments/');
  return i >= 0 ? path.slice(i) : path.split('/').pop();
}
