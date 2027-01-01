// 저장하지 않은 내용이 있는지 확인
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { applyTheme } from '../theme/apply.js';
import { isThemeEditor, shownTheme } from '../theme/mine.js';
import { confirmBox } from './modal.js';

// 폼에 입력하면 data-dirty를 붙이고, 창을 닫거나 화면을 옮기기 전에 확인합니다. 저장하면 formSaved로 뗍니다.
// 내용을 스스로 기기에 남기는 폼은 data-keep을 붙입니다(새 글·답글은 본문과 CW를 남기므로 그 두 칸은 세지 않음).
export function markDirty(form) { if (form && !form.closest('[data-keep]')) form.dataset.dirty = '1'; }
export function formSaved(form) { delete form.dataset.dirty; }
export function onFormInput(e) {
  const form = e.target.closest && e.target.closest('form');
  if (!form || e.target.closest('[data-instant]')) return; // data-instant: 바꾸면 바로 저장되는 칸
  if (form.matches('.composer') && !/^(edit\.|share$)/.test(form.dataset.key) && /^(content|cw|au)$/.test(e.target.name)) return;
  markDirty(form);
}
export function modalDirty() { return !$('#modal').hidden && !!$('.modal-card form[data-dirty]', $('#modal')); }
function themeUnsaved() { return !!(S.view && isThemeEditor(S.view.name) && S.themeDirty); }
export function pageDirty() { return !!$('#view form[data-guard][data-dirty]') || themeUnsaved(); }
function dropPageEdits() {
  $$('#view form[data-dirty]').forEach(formSaved);
  if (themeUnsaved()) { S.themeDirty = false; S.followSite = false; applyTheme(shownTheme()); }
}
export const askLeave = verb => confirmBox(`저장하지 않은 내용이 있습니다. 저장하지 않고 ${verb}?`, verb === '닫으시겠습니까' ? '닫기' : '이동', { cancel: '계속 작성' });
let leaveRuns = null;
/** 저장하지 않은 화면에서 나가려 하면 확인하고 true. 나가기로 하면 run을 이어서 합니다 */
export function holdPage(run) {
  if (leaveRuns) { leaveRuns.push(run); return true; } // 한 번에 두 화면을 여는 경우(설정 목록 → 분류)
  if (!pageDirty()) return false;
  const runs = leaveRuns = [run];
  askLeave('이동하시겠습니까').then(ok => {
    leaveRuns = null;
    if (!ok) return;
    dropPageEdits();
    runs.forEach(f => f());
  });
  return true;
}
