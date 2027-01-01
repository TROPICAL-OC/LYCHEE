// 타래의 구분 바꾸기
import { expired } from '../app/auth.js';
import { forgetArchive } from '../archive/imported.js';
import { auList, auName, auViewName } from '../core/aus.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, ro } from '../core/text.js';
import { toast } from '../core/ui.js';
import { feedCtx, linkLines } from '../feed/list.js';
import { applyChanges } from '../live/poll.js';
import { postHTML } from '../post/card.js';
import { closeModal, modalHead, openModal } from '../ui/modal.js';
import { renderThreadAu, renderThreadList, threadPosts } from './thread.js';
import { renderThreadComposer } from './thread-composer.js';

/** 목록의 글에서 바로 [구분 변경]: 타래를 시작한 글(답글 없는 글 포함)에만. 타래 화면은 위의 [변경], 보관함 목록은 타래를 열어서 */
export function auMoveBtnHTML(p, ctx, kids) {
  if (!S.me || !p.id || p.replyToId || (p.rootId || p.id) !== p.id || ctx.inThread || ctx.compact || ctx.metaLine || (!S.aus.size && !p.au)) return '';
  return `<button type="button" class="link-btn" data-act="post-au" data-id="${p.id}">${kids > 0 ? '타래 구분 변경' : '구분 변경'}</button>`;
}
/** 구분 옮기기 창: 글 하나든 타래든 첫 글과 답글이 모두 함께 옮겨 갑니다 */
export function openAuMove(rootId) {
  const inThread = !!(S.view && S.view.name === 'thread' && S.thread && S.thread.rootId === rootId);
  const root = S.posts.get(rootId);
  if (!inThread && !root) return;
  const cur = (inThread ? S.thread.au : root.au) || 0;
  const single = inThread ? threadPosts().length < 2 : !S.kids.get(rootId);
  const opts = [{ id: 0, name: '기본' }].concat(auList());
  openModal(modalHead(single ? '이 글의 구분' : '이 타래의 구분') + `<form class="stack au-choose" id="au-choose" data-keep>
      <p class="lead">${single ? '글이' : '타래의 글 모두(가져온 글 포함)가'} 선택한 구분으로 옮겨 가고, 그 구분에서 정한 이름·이미지로 보입니다.</p>
      <div class="checks">${opts.map(a => `<label class="check"><input type="radio" name="au" value="${a.id}"${a.id === cur ? ' checked' : ''}><span>${esc(a.name)}${a.id && auViewName(a.id) ? ` <small>${esc(auViewName(a.id))}</small>` : ''}</span></label>`).join('')}</div>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">옮기기</button><button type="button" class="btn" data-act="close">취소</button></div>
    </form>`, card => {
    const form = $('#au-choose', card);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const v = Number((form.querySelector('input[name=au]:checked') || {}).value || 0);
      const btn = $('[type=submit]', form);
      if (v === cur) { closeModal(); return; }
      btn.disabled = true;
      try {
        await call('apiSetThreadAu', S.token, rootId, v);
        forgetArchive();
        closeModal();
        paintAuMoved(rootId, v);
        const nm = auName(v) || '기본';
        toast(`‘${nm}’${ro(nm)} 이동했습니다.`);
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        $('.form-err', form).textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
  });
}
/** 옮긴 글을 보고 있는 화면에 바로 반영합니다(받아 두지 않은 답글은 곧이어 오는 확인에서 받습니다) */
function paintAuMoved(rootId, au) {
  const moved = [];
  S.posts.forEach(p => { if ((p.rootId || p.id) === rootId && !p.pending) { p.au = au; moved.push(p); } });
  if (S.view && S.view.name === 'thread' && S.thread && S.thread.rootId === rootId) {
    S.thread.au = au;
    Object.keys(S.lists).forEach(k => { S.lists[k].loaded = false; });
    renderThreadAu();
    renderThreadList();
    renderThreadComposer();
    return;
  }
  applyChanges([], moved);
  // 검색 결과처럼 고친 글을 따로 다시 그리지 않는 목록
  if (S.view && ['home', 'profile', 'thread'].indexOf(S.view.name) < 0) {
    moved.forEach(p => $$(`#view .feed > .post[data-id="${p.id}"]`).forEach(el => { el.outerHTML = postHTML(p, feedCtx(el.parentElement)); }));
    $$('#view .feed').forEach(linkLines);
  }
}
