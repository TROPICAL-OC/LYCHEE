// 글 본문 표시: 멘션·주소·굵게·기울임·취소선, 내용 경고, 긴 글 접기
import { $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { byHandle, goneText } from '../core/users.js';
import { pluginExtrasHTML } from '../plugins/runtime.js';
import { mediaHTML } from './media.js';

// 링크(** 앞에서 끊김, 표시 기호는 포함하지 않음)와 @멘션
const TOKEN_RE = /https?:\/\/(?:[^\s<>"'*\uE000-\uE005]|\*(?!\*))+|@[A-Za-z0-9_]{2,20}/g;

// ───── 굵게 **글자**, 기울임 __글자__, 취소선 --글자-- (그 밖의 마크다운은 쓰지 않습니다) ─────
// 표시할 자리를 먼저 글에 나올 일 없는 기호(사용자 영역 문자 E000~E005)로 바꿔 두고,
// 링크·멘션·이스케이프를 마친 뒤 <strong>·<em>·<s>로 바꿉니다. 그래서 링크나 멘션을 감싸도 깨지지 않습니다.
// - 여는 기호 바로 뒤, 닫는 기호 바로 앞은 빈칸이 아니어야 합니다(** 이렇게 ** 는 그대로 보임)
// - 빈 줄을 넘어서지는 않습니다
// - __ 는 영문·숫자·_ / @ 등 바로 뒤에서는 열리지 않습니다(아이디 a__b__, 주소 /__init__ 보호).
//   닫는 __ 뒤에 한글 조사가 붙는 건 괜찮습니다: __정말__이야
// - -- 는 줄표로도 쓰는 기호라 더 좁게 봅니다: 줄 처음·빈칸·여는 괄호나 따옴표(또는 ** __) 뒤에서만 열리고, 한 줄 안에서 닫혀야 합니다.
//   구분선(---), 낱말에 붙은 줄표(그는--그래서--), 화살표(-->), 명령 옵션(--a --b)은 그대로 보입니다
//   (서버의 src/marks.js, Code.gs의 plainEm_도 같은 조건)
const EM = { b1: '\uE000', b2: '\uE001', i1: '\uE002', i2: '\uE003', s1: '\uE004', s2: '\uE005' };
export const STRIKE_RE = /(^|[\s([{"'“‘「『《〈（*_])--(?=[^\s-])((?:[^\n-]|-(?!-))*?[^\s-])--(?![A-Za-z0-9>-])/g;
const BOLD_RE = /\*\*(?=\S)((?:[^\n*\uE004\uE005]|\*(?!\*)|\n(?![ \t]*\n)|\uE004[^\uE005]*\uE005)*?(?:[^\s*\uE004\uE005]|\uE004[^\uE005]*\uE005))\*\*/g;
const ITAL_RE = /(^|[^A-Za-z0-9_/@.=?&#:%~-])__(?=\S)((?:[^\n_\uE000\uE001\uE004\uE005]|_(?!_)|\n(?![ \t]*\n)|\uE000[^\uE001]*\uE001|\uE004[^\uE005]*\uE005)*?(?:[^\s_\uE000\uE001\uE004\uE005]|\uE000[^\uE001]*\uE001|\uE004[^\uE005]*\uE005))__(?![A-Za-z0-9_])/g;
function markEmphasis(text) {
  return String(text || '').replace(/[\uE000-\uE005]/g, '')
    .replace(STRIKE_RE, '$1' + EM.s1 + '$2' + EM.s2)
    .replace(BOLD_RE, EM.b1 + '$1' + EM.b2)
    .replace(ITAL_RE, '$1' + EM.i1 + '$2' + EM.i2);
}
const emTags = html => html.replace(/\uE000/g, '<strong>').replace(/\uE001/g, '</strong>').replace(/\uE002/g, '<em>').replace(/\uE003/g, '</em>').replace(/\uE004/g, '<s>').replace(/\uE005/g, '</s>');
/** 링크·멘션 없이 굵게·기울임·취소선만 HTML로(내보내기 파일용) */
export function emHTML(text) {
  return emTags(esc(markEmphasis(text)));
}
/** 미리보기·알림처럼 글자만 쓸 때: 굵게·기울임·취소선 기호를 뺀 글 */
export function plainText(text) {
  return markEmphasis(goneText(text)).replace(/[\uE000-\uE005]/g, '');
}
export function renderText(text) {
  text = markEmphasis(goneText(text));
  let out = '', last = 0, m;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(text))) {
    const i = m.index;
    let tok = m[0];
    if (tok[0] === '@') {
      if (i > 0 && /[A-Za-z0-9_]/.test(text[i - 1])) continue;
      const u = byHandle(tok.slice(1));
      if (!u) continue;
      out += esc(text.slice(last, i)) +
        `<button type="button" class="mention" data-act="profile" data-uid="${u.id}" style="--mc:${esc(u.color)}">@${esc(u.handle)}</button>`;
      last = i + tok.length;
    } else {
      tok = tok.replace(/[.,!?;:)\]}'"」』>]+$/, '');
      const shown = tok.replace(/^https?:\/\//, '');
      out += esc(text.slice(last, i)) +
        `<a href="${esc(tok)}" target="_blank" rel="noopener noreferrer">${esc(shown.length > 42 ? shown.slice(0, 40) + '…' : shown)}</a>`;
      last = i + tok.length;
      TOKEN_RE.lastIndex = last;
    }
  }
  out += esc(text.slice(last));
  return emTags(out);
}

/** 내용 경고. 예전에 가져온 글은 본문 첫 줄의 '[CW] …'를 경고로 봅니다 */
export function splitCw(p) {
  if (p.cw) return { cw: p.cw, body: p.content || '' };
  const m = p.imported && String(p.content || '').match(/^\[CW\] ([^\n]*)\n+([\s\S]*)$/);
  return m ? { cw: m[1], body: m[2] } : { cw: '', body: p.content || '' };
}
const LONG_CHARS = 700, LONG_LINES = 14;
function isLong(text) { return text.length > LONG_CHARS || text.split('\n').length > LONG_LINES; }
function textHTML(body, fold, hidden, id) {
  const long = fold && isLong(body) && !S.textOpen.has(id);
  return `<div class="post-text${long ? ' is-long' : ''}"${hidden ? ' hidden' : ''}>${renderText(body)}</div>` +
    (long ? `<button type="button" class="more-text" data-act="more-text"${hidden ? ' hidden' : ''}>글 전체 보기 (${body.length.toLocaleString('ko-KR')}자)</button>` : '');
}
export function postBodyHTML(p, ctx) {
  const sp = splitCw(p);
  const fold = !(ctx && ctx.inThread);
  const pics = p.media ? p.media.length : 0;
  // 이미지만 있는 글은 빈 글 칸을 그리지 않습니다
  const text = hidden => (pics && !sp.body.trim() ? '' : textHTML(sp.body, fold, hidden, p.id));
  if (!sp.cw) return text(false) + mediaHTML(p, false) + pluginExtrasHTML(p, false);
  const open = S.cwOpenAll || S.cwOpen.has(p.id);
  return `<div class="cw-box"><p class="cw-text"><span class="cw-label">CW</span>${esc(goneText(sp.cw))}${pics ? `<span class="cw-pics">이미지 ${pics}장</span>` : ''}</p>` +
    `<button type="button" class="cw-toggle" data-act="cw-toggle" data-id="${p.id}" aria-expanded="${open}">${open ? '접기' : '펼치기'}</button></div>` +
    text(!open) + mediaHTML(p, !open) + pluginExtrasHTML(p, !open);
}
export function expandText(el) {
  const text = el.previousElementSibling;
  if (text && text.classList.contains('post-text')) text.classList.remove('is-long');
  const post = el.closest('.post[data-id]');
  if (post && +post.dataset.id) S.textOpen.add(+post.dataset.id); // 다른 화면에 다녀와도 펼친 채로
  el.remove();
}
export function toggleCw(el) {
  const post = el.closest('.post, .msg');
  // 글·‘글 전체 보기’·이미지·플러그인 덧붙임을 함께 접고 펼칩니다(이미지만 있는 글도)
  const parts = post ? $$('.post-text, .more-text, .post-media, .pl-extras', post) : [];
  if (!parts.length) return;
  const open = parts[0].hidden;
  parts.forEach(x => { x.hidden = !open; });
  el.setAttribute('aria-expanded', String(open));
  el.textContent = open ? '접기' : '펼치기';
  const id = +el.dataset.id;
  if (id) { if (open) S.cwOpen.add(id); else S.cwOpen.delete(id); }
}
