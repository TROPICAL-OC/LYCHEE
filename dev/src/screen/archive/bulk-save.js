// 한꺼번에 보관(GitHub판): 조건에 맞는 타래를 보관함에 한 번에
import { expired } from '../app/auth.js';
import { offTouch } from '../app/offline.js';
import { forgetArchive } from './imported.js';
import { loadSaved } from './saved.js';
import { auOptions } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { nf } from '../core/text.js';
import { toast } from '../core/ui.js';
import { go } from '../nav/router.js';
import { closeModal, modalHead, openModal } from '../ui/modal.js';
import { renderThreadAu } from '../view/thread.js';

function bulkSaveText(r) {
  if (!r.match) return '조건에 맞는 타래가 없습니다.';
  if (r.had === r.match) return `조건에 맞는 타래 ${nf(r.match)}개를 모두 이미 보관했습니다.`;
  if (!r.add) return `보관함이 가득 찼습니다(타래 ${nf(r.max)}개까지). 보관함에서 타래를 정리한 뒤 다시 시도해 주세요.`;
  return (r.had ? `조건에 맞는 타래 ${nf(r.match)}개 중 이미 보관한 ${nf(r.had)}개를 빼고 ${nf(r.add + r.over)}개를 보관합니다.` : `조건에 맞는 타래 ${nf(r.match)}개를 보관합니다.`) +
    (r.over ? ` 보관함에는 타래를 ${nf(r.max)}개까지 넣을 수 있어, 최근에 글이 달린 타래부터 ${nf(r.add)}개만 넣습니다.` : '');
}
/** 보관한 타래가 바뀌면 보관함 목록·타래 화면을 맞춥니다 */
function afterSavedChange() {
  forgetArchive();
  if (S.view && S.view.name === 'archive' && CFG.threadSaves) loadSaved(true);
  if (S.thread) renderThreadAu();
}
export function openBulkSave() {
  let seq = 0, first = true, last = null;
  openModal(modalHead('타래 한꺼번에 보관') + `<form class="stack modal-body" id="bulk-form" data-keep novalidate>
      <p class="hint-line">조건에 맞는 타래를 보관함에 한 번에 넣습니다. 이미 보관한 타래와 넣어 둔 제목·메모는 그대로 둡니다. 보관함은 나에게만 보입니다.</p>
      <fieldset class="fs"><legend>대상</legend><div class="checks">
        <label class="check"><input type="radio" name="scope" value="import" checked><span>다른 곳에서 가져온 타래</span></label>
        <label class="check"><input type="radio" name="scope" value="all"><span>사이트의 모든 타래</span></label></div>
      </fieldset>
      <label class="check"><input type="checkbox" name="shared" checked><span>두 사람이 함께 쓴 타래만 <small>혼자 쓴 글만 있는 타래는 빼고 넣습니다</small></span></label>
      ${S.aus.size ? `<label>구분 <select name="au">${auOptions('all', true)}</select></label>` : ''}
      <p class="hint-line" id="bulk-sum" role="status">세는 중…</p>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary" disabled>보관</button><button type="button" class="btn" data-act="close">취소</button></div>
    </form>`, card => {
    const f = $('#bulk-form', card);
    const sum = $('#bulk-sum', f);
    const btn = $('[type=submit]', f);
    const err = $('.form-err', f);
    const optsOf = () => ({ scope: f.elements.scope.value, shared: f.elements.shared.checked, au: f.elements.au && f.elements.au.value !== 'all' ? Number(f.elements.au.value) : null });
    const count = async () => {
      const my = ++seq;
      last = null;
      sum.textContent = '세는 중…';
      err.textContent = '';
      btn.disabled = true;
      btn.textContent = '보관';
      try {
        const r = await call('apiSaveThreadsBulk', S.token, optsOf(), false);
        if (my !== seq || !f.isConnected) return;
        if (first) {
          first = false;
          // 가져온 글이 없으면 '사이트의 모든 타래'로
          if (!r.imports) { const imp = f.querySelector('input[value=import]'); imp.disabled = true; if (imp.checked) { f.elements.scope.value = 'all'; return count(); } }
        }
        last = r;
        sum.textContent = bulkSaveText(r);
        btn.disabled = !r.add;
        if (r.add) btn.textContent = `타래 ${nf(r.add)}개 보관`;
      } catch (e) {
        if (my !== seq) return;
        if (isAuthErr(e)) { closeModal(); expired(); return; }
        sum.textContent = '';
        err.textContent = errMsg(e);
      }
    };
    f.addEventListener('change', count);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      if (!last || !last.add) return;
      btn.disabled = true;
      btn.textContent = '보관하는 중…';
      try {
        const r = await call('apiSaveThreadsBulk', S.token, optsOf(), true);
        if (!S.saved) S.saved = new Set();
        r.roots.forEach(id => S.saved.add(id));
        offTouch(r.roots);
        afterSavedChange();
        if (f.isConnected) bulkSaveDone(card, r);
        else toast(`타래 ${nf(r.add)}개를 보관함에 넣었습니다.`);
      } catch (ex) {
        if (isAuthErr(ex)) { closeModal(); expired(); return; }
        err.textContent = errMsg(ex);
        btn.disabled = false;
        btn.textContent = `타래 ${nf(last.add)}개 보관`;
      }
    });
    count();
  });
}
function bulkSaveDone(card, r) {
  const left = r.over ? ` 한도(${nf(r.max)}개) 때문에 ${nf(r.over)}개는 넣지 못했습니다.` : '';
  card.innerHTML = modalHead('타래 한꺼번에 보관') + `<div class="stack modal-body" id="bulk-done">
      <p role="status">${r.add ? `타래 ${nf(r.add)}개를 보관함에 넣었습니다.` : '새로 넣은 타래가 없습니다.'}${left}</p>
      ${r.add ? '<p class="hint-line">잘못 넣었다면 지금 되돌릴 수 있습니다. 그사이 제목·메모를 넣은 타래는 그대로 둡니다.</p>' : ''}
      <p class="form-err" role="alert"></p>
      <div class="row">${S.view && S.view.name === 'archive' ? '<button type="button" class="btn btn-primary" data-act="close">닫기</button>' : '<button type="button" class="btn btn-primary" data-bulk="view">보관함 보기</button>'}
        ${r.add ? '<button type="button" class="btn" data-bulk="undo">되돌리기</button>' : ''}</div>
    </div>`;
  const box = $('#bulk-done', card);
  box.addEventListener('click', async e => {
    const b = e.target.closest('[data-bulk]');
    if (!b) return;
    if (b.dataset.bulk === 'view') { closeModal(); go('archive'); return; }
    b.disabled = true;
    b.textContent = '되돌리는 중…';
    try {
      const u = await call('apiUndoSaveThreadsBulk', S.token, r.at);
      if (S.saved) u.roots.forEach(id => S.saved.delete(id));
      offTouch(u.roots);
      afterSavedChange();
      if (!box.isConnected) return;
      box.innerHTML = `<p role="status">보관을 되돌렸습니다. 타래 ${nf(u.removed)}개를 보관함에서 뺐습니다.${u.removed < r.add ? ` 제목·메모를 넣은 ${nf(r.add - u.removed)}개는 그대로 두었습니다.` : ''}</p>
        <div class="row"><button type="button" class="btn btn-primary" data-act="close">닫기</button></div>`;
    } catch (ex) {
      if (isAuthErr(ex)) { closeModal(); expired(); return; }
      $('.form-err', box).textContent = errMsg(ex);
      b.disabled = false;
      b.textContent = '되돌리기';
    }
  });
}
