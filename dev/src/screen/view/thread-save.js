// 타래 보관(GitHub판 보관함)과 메모
import { offTouch } from '../app/offline.js';
import { forgetArchive } from '../archive/imported.js';
import { renderSavedList } from '../archive/saved.js';
import { isTemp } from '../compose/send.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';
import { renderThreadAu } from './thread.js';

export function threadSaveBtnHTML() {
  if (!CFG.threadSaves || !S.thread || isTemp(S.thread.rootId)) return '';
  const on = !!(S.saved && S.saved.has(S.thread.rootId));
  return `<button type="button" class="link-btn thread-keep" data-act="thread-save" aria-pressed="${on}">${on ? '보관 해제' : '타래 보관'}</button>`;
}
export async function setThreadSaved(rootId, on) {
  if (!S.saved) S.saved = new Set();
  const was = S.saved.has(rootId);
  if (on) S.saved.add(rootId); else S.saved.delete(rootId);
  renderThreadAu();
  try {
    const r = await call('apiSaveThread', S.token, rootId, on);
    if (r.rootId !== rootId) { S.saved.delete(rootId); if (r.on) S.saved.add(r.rootId); }
    forgetArchive();
    offTouch([rootId, r.rootId]);
    toast(on ? '타래를 보관함에 보관했습니다.' : '타래를 보관함에서 뺐습니다.');
    return true;
  } catch (e) {
    if (was) S.saved.add(rootId); else S.saved.delete(rootId);
    renderThreadAu();
    handleErr(e);
    return false;
  }
}
export async function toggleThreadSave() {
  if (!S.thread) return;
  const on = !(S.saved && S.saved.has(S.thread.rootId));
  const n = S.thread.note;
  if (!on && n && (n.title || n.memo) && !(await confirmBox('보관을 해제하면 이 타래에 넣은 제목·메모도 지워집니다. 해제하시겠습니까?', '보관 해제'))) return;
  if (await setThreadSaved(S.thread.rootId, on)) { if (!on) S.thread.note = null; renderThreadAu(); }
}
/** 보관한 타래의 제목·메모(나만 봄). 보관하지 않은 타래면 함께 보관합니다 */
function noteOf(rootId) {
  if (S.thread && S.thread.rootId === rootId && S.thread.note) return S.thread.note;
  const t = S.sv && S.sv.threads.find(x => x.rootId === rootId);
  return t ? { title: t.title || '', memo: t.memo || '' } : { title: '', memo: '' };
}
export function openThreadNote(rootId) {
  const n = noteOf(rootId);
  openModal(modalHead('제목·메모') + `<form class="stack modal-body" id="note-form" novalidate>
      <p class="hint-line">보관한 타래에 붙이는 제목과 메모입니다. 나에게만 보입니다.</p>
      <label>제목 <input name="title" maxlength="60" value="${esc(n.title)}" placeholder="60자까지" autocomplete="off"></label>
      <label>메모 <textarea class="field" name="memo" rows="5" maxlength="1000" placeholder="1000자까지">${esc(n.memo)}</textarea></label>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">저장</button></div>
    </form>`, card => {
    const f = $('#note-form', card);
    f.elements.title.focus();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', f);
      btn.disabled = true;
      try {
        const r = await call('apiSaveThreadNote', S.token, rootId, f.elements.title.value, f.elements.memo.value);
        if (!S.saved) S.saved = new Set();
        S.saved.add(r.rootId);
        const note = { title: r.title, memo: r.memo };
        offTouch([r.rootId]);
        if (S.thread && (S.thread.rootId === rootId || S.thread.rootId === r.rootId)) { S.thread.note = note; renderThreadAu(); }
        if (S.sv) { const t = S.sv.threads.find(x => x.rootId === rootId || x.rootId === r.rootId); if (t) { Object.assign(t, note); renderSavedList(); } }
        closeModal();
        toast('제목·메모를 저장했습니다.');
      } catch (ex) { $('.form-err', f).textContent = errMsg(ex); } finally { btn.disabled = false; }
    });
  });
}
