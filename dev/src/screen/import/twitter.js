// 트위터(X) 데이터 보관 파일 읽기
import { TD } from './model.js';

// 원래 주소는 두 사람의 기록을 잇는 열쇠라 누가 가져와도 같은 모양이어야 합니다:
// 계정 https://x.com/i/user/<계정 번호>, 트윗 https://x.com/i/status/<트윗 번호>(둘 다 실제로 열리는 주소)
const X_USER = 'https://x.com/i/user/', X_STATUS = 'https://x.com/i/status/';
/** data/*.js(window.YTD.이름.partN = [...]) → 배열. 여러 파일이면 이어 붙임 */
function ytdItems(list) {
  const out = [];
  [].concat(list || []).forEach(bytes => {
    if (!bytes) return;
    const text = TD.decode(bytes).replace(/^\uFEFF/, '');
    const i = text.indexOf('=');
    if (!/^\s*window\.YTD\.[\w.]+\s*$/.test(text.slice(0, Math.max(0, i)))) return;
    try { const a = JSON.parse(text.slice(i + 1).trim().replace(/;\s*$/, '')); if (Array.isArray(a)) a.forEach(x => out.push(x)); } catch (e) { /* 손상된 파일은 건너뜀 */ }
  });
  return out;
}
/** "Wed Oct 10 20:19:24 +0000 2018" → ms(사파리의 Date.parse는 이 모양을 못 읽음) */
function twDate(v) {
  const m = /^\w{3} (\w{3}) (\d{1,2}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2}) (\d{4})$/.exec(String(v || '').trim());
  if (!m) { const t = Date.parse(v); return t > 0 ? t : 0; }
  const mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]);
  if (mon < 0 || mon % 3) return 0;
  const off = (m[6] === '-' ? -1 : 1) * (Number(m[7]) * 60 + Number(m[8])) * 60000;
  return Date.UTC(+m[9], mon / 3, +m[2], +m[3], +m[4], +m[5]) - off;
}
const twUnescape = t => String(t || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const twBase = u => { const b = String(u || '').split('?')[0].split('/').pop() || ''; try { return decodeURIComponent(b); } catch (e) { return b; } };

export function parseTwitter(found) {
  const acc = (ytdItems(found.account)[0] || {}).account || {};
  const accId = String(acc.accountId || '');
  if (!/^\d+$/.test(accId)) throw new Error('어느 계정의 아카이브인지 알 수 없습니다. 압축을 풀었다면 account.js도 함께 선택해 주세요.');
  const actorUri = X_USER + accId;
  const pf = (ytdItems(found.profile)[0] || {}).profile || {};
  const tally = new Map();
  let boosts = 0;
  // 트윗 모으기: 일반·커뮤니티는 공개, 서클 트윗은 ‘서클’(private)
  const raw = new Map();
  const take = (items, vis) => items.forEach(it => {
    const tw = (it && (it.tweet || it)) || {};
    const id = String(tw.id_str || tw.id || '');
    if (!/^\d+$/.test(id)) return;
    if (!raw.has(id) || vis === 'private') raw.set(id, { tw, vis });
  });
  take(ytdItems(found.tweets), 'public');
  take(ytdItems(found.community), 'public');
  take(ytdItems(found.circle), 'private');
  // 수정한 트윗: 판마다 따로 들어 있음 → 마지막 판의 글과 번호, 처음 판의 시각으로 하나만
  const alias = new Map(); // 예전 판 번호 → 남길 번호
  const firstAt = new Map();
  raw.forEach(({ tw }, id) => {
    const ei = tw.edit_info || {};
    const ids = ((ei.initial && ei.initial.editTweetIds) || (ei.edit && ei.edit.editControlInitial && ei.edit.editControlInitial.editTweetIds) || []).map(String).filter(x => /^\d+$/.test(x));
    if (ids.length < 2) return;
    const have = ids.filter(x => raw.has(x));
    const keep = have.sort((a, b) => (BigInt(a) < BigInt(b) ? -1 : 1)).pop();
    ids.forEach(x => { if (x !== keep) alias.set(x, keep); });
    const t0 = Math.min(...have.map(x => twDate(raw.get(x).tw.created_at)).filter(t => t > 0));
    if (Number.isFinite(t0) && t0 > 0) firstAt.set(keep, t0);
  });
  // 긴 트윗(note-tweet.js): 같은 시각의 트윗 본문을 이어진 전체 글로
  const notes = ytdItems(found.notes).map(it => (it && it.noteTweet) || {}).map(n => {
    const core = n.core || {};
    let text = String(core.text || '');
    [].concat(core.urls || []).forEach(u => { if (u && u.shortUrl && u.expandedUrl) text = text.split(u.shortUrl).join(u.expandedUrl); });
    return { at: Date.parse(n.createdAt || '') || 0, text: twUnescape(text) };
  }).filter(n => n.at && n.text);
  const posts = [];
  raw.forEach(({ tw, vis }, id) => {
    if (alias.has(id)) return;
    let text = String(tw.full_text || tw.text || '');
    if (/^RT @\w+:/.test(text)) { boosts++; return; }
    const createdAt = firstAt.get(id) || twDate(tw.created_at);
    if (!(createdAt > 0)) return;
    const ent = tw.entities || {}, media = ((tw.extended_entities && tw.extended_entities.media) || ent.media || []);
    [].concat(ent.urls || []).forEach(u => { if (u && u.url && u.expanded_url) text = text.split(u.url).join(u.expanded_url); });
    media.forEach(m => { if (m && m.url) text = text.split(m.url).join(''); });
    text = twUnescape(text).replace(/[ \t]+$/gm, '').trim();
    const at = twDate(tw.created_at);
    const note = notes.find(n => Math.abs(n.at - at) <= 3000 && n.text.slice(0, 20) === text.replace(/^(?:@\w+\s+)+/, '').slice(0, 20))
      || notes.find(n => Math.abs(n.at - at) <= 3000 && text.indexOf(n.text.slice(0, 20)) >= 0);
    if (note) {
      const lead = (text.match(/^(?:@\w+\s+)+/) || [''])[0]; // 답글 앞의 자동 멘션은 그대로 두고 본문만 바꿈
      text = (note.text.indexOf(lead.trim()) === 0 ? '' : lead) + note.text;
    }
    const mentions = [];
    [].concat(ent.user_mentions || []).forEach(m => {
      const uid = String((m && (m.id_str || m.id)) || '');
      if (!/^\d+$/.test(uid) || uid === accId || mentions.some(x => x.href === X_USER + uid)) return;
      mentions.push({ href: X_USER + uid, name: '@' + String(m.screen_name || uid) });
    });
    const ruid = String(tw.in_reply_to_user_id_str || '');
    let rid = String(tw.in_reply_to_status_id_str || '');
    if (rid && ruid === accId && alias.has(rid)) rid = alias.get(rid);
    const replyActor = /^\d+$/.test(ruid) ? X_USER + ruid : '';
    const who = mentions.slice();
    if (replyActor && ruid !== accId && !who.some(x => x.href === replyActor)) who.push({ href: replyActor, name: '@' + String(tw.in_reply_to_screen_name || ruid) });
    who.forEach(m => { const c = tally.get(m.href) || { href: m.href, acct: m.name, n: 0 }; c.n++; tally.set(m.href, c); });
    const extra = [], pics = [];
    media.forEach(m => {
      if (!m) return;
      const alt = m.ext_alt_text ? String(m.ext_alt_text).replace(/\s+/g, ' ').slice(0, 300) : '';
      if (m.type === 'photo' && m.media_url_https && pics.length < 4) {
        pics.push({ key: id + '-' + twBase(m.media_url_https), alt, label: '[이미지' + (alt ? ': ' + alt : '') + ']' });
      } else extra.push('[' + (m.type === 'animated_gif' ? '움직이는 이미지' : m.type === 'video' ? '영상' : '첨부') + (alt ? ': ' + alt : '') + ']');
    });
    posts.push({
      uri: X_STATUS + id, createdAt, vis, mentions: who, replyUri: /^\d+$/.test(rid) ? X_STATUS + rid : '', replyActor,
      body: text, cw: '', extra: extra.join('\n'), pics,
    });
  });
  posts.sort((a, b) => a.createdAt - b.createdAt);
  // 프로필 사진·헤더: profile_media/<계정 번호>-<원래 파일 이름>
  const pm = found.media || [];
  const pickMedia = u => {
    const want = twBase(u).replace(/\.[^.]+$/, '');
    return want ? pm.find(f => twBase(f.name).replace(/\.[^.]+$/, '').endsWith(want)) || null : null;
  };
  const desc = pf.description || {};
  const likes = Array.from(new Set(ytdItems(found.likes).map(it => String(((it && it.like) || {}).tweetId || '')).filter(x => /^\d+$/.test(x)))).map(x => X_STATUS + x);
  return {
    kind: 'x', actorUri, posts, boosts, host: 'x.com', likes,
    prof: { name: String(acc.accountDisplayName || acc.username || ''), handle: String(acc.username || ''), bio: twUnescape(desc.bio || ''), fields: [] },
    avatar: pickMedia(pf.avatarMediaUrl), header: pickMedia(pf.headerMediaUrl),
    partners: Array.from(tally.values()).sort((a, b) => b.n - a.n).slice(0, 12),
  };
}
