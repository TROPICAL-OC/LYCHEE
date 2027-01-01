// 마스토돈 아카이브(outbox.json) 읽기
import { AS_PUBLIC, mediaArchKey } from './model.js';
import { FIELDS_MAX } from '../view/profile.js';

function htmlToText(html) {
  if (!html) return '';
  const prepped = String(html).replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>\s*<p[^>]*>/gi, '\n\n');
  const doc = new DOMParser().parseFromString('<!DOCTYPE html><body>' + prepped, 'text/html');
  return (doc.body.textContent || '').replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
function mediaLabel(t) {
  return /^image\//.test(t) ? '이미지' : /^video\//.test(t) ? '영상' : /^audio\//.test(t) ? '오디오' : '첨부';
}
function hostOf(u) { try { return new URL(u).host; } catch (e) { return ''; } }
function acctOf(m) {
  const name = String(m.name || '').trim();
  if (/^@[^@\s]+@[^@\s]+$/.test(name)) return name;
  if (/^@[^@\s]+$/.test(name)) return name + '@' + hostOf(m.href);
  return m.href;
}

export function parseOutbox(outbox, actor) {
  const items = Array.isArray(outbox && outbox.orderedItems) ? outbox.orderedItems : [];
  const firstWithActor = items.find(i => i && typeof i.actor === 'string');
  const actorUri = (actor && typeof actor.id === 'string' && actor.id) || (firstWithActor && firstWithActor.actor) || '';
  const posts = [];
  const tally = new Map();
  let boosts = 0;
  items.forEach(it => {
    if (!it) return;
    if (it.type === 'Announce') { boosts++; return; }
    const o = it.object;
    if (it.type !== 'Create' || !o || typeof o !== 'object' || !/^(Note|Question|Article|Page)$/.test(o.type)) return;
    const uri = typeof o.id === 'string' ? o.id : '';
    const createdAt = Date.parse(o.published || it.published || '');
    if (!uri || !(createdAt > 0)) return;
    const to = [].concat(o.to || it.to || []).map(String);
    const cc = [].concat(o.cc || it.cc || []).map(String);
    const vis = to.some(x => AS_PUBLIC.test(x)) ? 'public'
      : cc.some(x => AS_PUBLIC.test(x)) ? 'unlisted'
      : to.some(x => /\/followers$/.test(x)) ? 'private' : 'direct';
    const mentions = [].concat(o.tag || [])
      .filter(t => t && t.type === 'Mention' && typeof t.href === 'string')
      .map(t => ({ href: t.href, name: String(t.name || '') }));
    mentions.forEach(m => {
      if (m.href === actorUri) return;
      const c = tally.get(m.href) || { href: m.href, acct: acctOf(m), n: 0 };
      c.n++;
      tally.set(m.href, c);
    });
    let html = typeof o.content === 'string' ? o.content : '';
    if (!html && o.contentMap && typeof o.contentMap === 'object') html = String(Object.values(o.contentMap)[0] || '');
    const extra = [];
    if (o.type === 'Question') {
      const opts = [].concat(o.oneOf || o.anyOf || []).map(x => x && x.name).filter(Boolean);
      if (opts.length) extra.push('[투표] ' + opts.join(' / '));
    }
    const pics = [];
    [].concat(o.attachment || []).forEach(a => {
      if (!a || a.type === 'PropertyValue') return;
      const mt = String(a.mediaType || '');
      const altText = a.name ? String(a.name).replace(/\s+/g, ' ').slice(0, 300) : '';
      const label = '[' + mediaLabel(mt) + (altText ? ': ' + altText : '') + ']';
      const url = typeof a.url === 'string' ? a.url : (a.url && typeof a.url.href === 'string' ? a.url.href : '');
      // 이미지는 아카이브 안의 파일을 찾아 함께 가져올 수 있게 경로를 기억해 둡니다(못 가져오면 [이미지] 표시로 남김)
      if (/^image\/(jpeg|png|gif|webp)$/i.test(mt) && url && pics.length < 4) { pics.push({ key: mediaArchKey(url), alt: altText, label }); return; }
      extra.push(label);
    });
    const reply = typeof o.inReplyTo === 'string' ? o.inReplyTo : (o.inReplyTo && typeof o.inReplyTo.id === 'string' ? o.inReplyTo.id : '');
    posts.push({
      uri, createdAt, vis, mentions, replyUri: reply,
      body: htmlToText(html),
      cw: typeof o.summary === 'string' ? htmlToText(o.summary) : '',
      extra: extra.join('\n'), pics,
    });
  });
  posts.sort((a, b) => a.createdAt - b.createdAt);
  const prof = actor ? {
    name: String(actor.name || actor.preferredUsername || ''),
    handle: String(actor.preferredUsername || ''),
    bio: htmlToText(typeof actor.summary === 'string' ? actor.summary : ''),
    // 프로필 메타데이터(라벨·내용)는 앞에서 3개까지
    fields: (Array.isArray(actor.attachment) ? actor.attachment : [])
      .filter(a => a && a.type === 'PropertyValue' && typeof a.name === 'string')
      .map(a => ({
        name: htmlToText(a.name).replace(/\s+/g, ' ').trim().slice(0, 20),
        value: htmlToText(typeof a.value === 'string' ? a.value : '').replace(/\s+/g, ' ').trim().slice(0, 100),
      }))
      .filter(f => f.name && f.value).slice(0, FIELDS_MAX),
  } : null;
  return {
    actorUri, posts, boosts, prof, host: hostOf(actorUri),
    partners: Array.from(tally.values()).sort((a, b) => b.n - a.n).slice(0, 12),
  };
}
