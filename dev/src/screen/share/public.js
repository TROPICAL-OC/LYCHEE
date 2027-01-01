// 공개 링크로 연 글(로그인 없이)
import { showAuth } from '../app/auth.js';
import { bootOrAuth } from '../app/boot.js';
import { CFG, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { fullTime } from '../core/time.js';
import { emptyHTML } from '../core/ui.js';
import { avatar } from '../post/avatar.js';
import { postBodyHTML } from '../post/text.js';
import { receiveTheme } from '../theme/mine.js';

export function publicRef() {
  if (STATIC) { const m = location.hash.match(/^#\/p\/(\d{1,9}-[A-Za-z0-9_-]{16,40})$/); return m ? m[1] : ''; }
  return CFG.publicRef || '';
}
export async function showPublic(ref) {
  $('#boot').hidden = true;
  $('#auth').hidden = true;
  $('#shell').hidden = true;
  $('#public').hidden = false;
  const body = $('#public-body');
  const foot = $('#public-foot');
  body.innerHTML = '<div class="loading">불러오는 중…</div>';
  foot.innerHTML = '';
  try {
    const r = await call('apiPublicPost', ref);
    if (r.cfg) Object.assign(CFG, r.cfg);
    receiveTheme(r.theme, r.themeV);
    const u = Object.assign({ id: -1 }, r.author);
    const p = Object.assign({ userId: -1, replyToId: 0, rootId: r.post.id, mentions: [], au: 0, deleted: false }, r.post);
    S.publicPost = p.id;
    body.innerHTML = `<div class="public-post">
        ${r.auName ? `<p class="public-au">구분 <b>${esc(r.auName)}</b></p>` : ''}
        <article class="post" data-id="${p.id}" style="--c:${esc(u.color)}">
          <div class="post-av">${avatar(u)}</div>
          <div class="post-main">
            <header class="post-head"><span class="name"><strong>${esc(u.displayName)}</strong><span class="handle">@${esc(u.handle)}</span></span>
              <time title="${fullTime(p.createdAt)}">${fullTime(p.createdAt)}</time></header>
            ${postBodyHTML(p)}
            ${p.editedAt ? `<footer class="post-actions"><span class="edited" title="${fullTime(p.editedAt)}">수정됨</span></footer>` : ''}
          </div>
        </article></div>`;
    foot.innerHTML = `<button type="button" class="btn" data-act="public-open">${S.token ? '타래에서 보기' : '로그인하고 타래 보기'}</button>`;
  } catch (e) {
    body.innerHTML = emptyHTML(errMsg(e), '링크가 꺼졌거나 글이 삭제되었을 수 있습니다.');
    foot.innerHTML = `<button type="button" class="btn" data-act="public-open">${S.token ? '사이트로 가기' : '로그인하기'}</button>`;
  }
}
export function leavePublic() {
  const id = S.publicPost || 0;
  $('#public').hidden = true;
  CFG.publicRef = '';
  if (STATIC) { try { history.replaceState(null, '', id ? '#/post/' + id : location.pathname); } catch (e) { /* noop */ } }
  else if (id) CFG.openPost = id;
  if (S.token) { $('#boot').hidden = false; bootOrAuth(); } else showAuth();
}
