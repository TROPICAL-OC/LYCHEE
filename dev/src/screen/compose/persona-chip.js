// 글쓰기 상자의 모습 줄과 구분 고르기
import { auList, auName, auViewName } from '../core/aus.js';
import { $, $$, narrow } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { persona } from '../core/users.js';
import { dropLayer, pushLayer } from '../nav/history.js';
import { go, navTo } from '../nav/router.js';
import { avatar } from '../post/avatar.js';
import { closeModal } from '../ui/modal.js';
import { openPersona } from '../view/aus.js';

const CHEVRON = '<svg class="pc-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** 구분의 이름(기본 포함) */
export function auLabel(au) { return (au && auName(au)) || '기본'; }
/** au에서 내 글이 올라갈 모습: '이름 @아이디 [구분]'. pick이면 눌러서 구분 목록을 엽니다 */
export function personaChipHTML(au, pick, edit) {
  const me = persona(S.me.id, au);
  const line = `<span class="pc-main"><span class="pc-line"><strong>${esc(me.displayName)}</strong><span class="handle">@${esc(S.me.handle)}</span><span class="au-tag">${esc(auLabel(au))}</span></span>` +
    (pick ? '<span class="pc-sub">눌러서 구분 바꾸기</span>' : '') + '</span>';
  if (pick) {
    return `<button type="button" class="persona-chip" data-au-chip aria-haspopup="listbox" aria-expanded="false" style="--c:${esc(me.color)}"
      aria-label="${esc(`${me.displayName}(으)로 ${auLabel(au)}에 올립니다. 구분 바꾸기`)}">${avatar(me, 'sm')}${line}${CHEVRON}</button>`;
  }
  return `<div class="persona-chip is-static" style="--c:${esc(me.color)}">${avatar(me, 'sm')}${line}` +
    (edit ? '<button type="button" class="link-btn" data-au-edit="' + au + '">프로필 수정</button>' : '') + '</div>';
}
/** 구분 목록 한 줄의 설명: 그 구분에서 따로 정한 것 */
function auSub(au) {
  if (!au) return '기본 구분 · 기본 프로필';
  const a = S.aus.get(au);
  const p = (a && a.profiles && a.profiles[S.me.id]) || {};
  const set = [p.name ? '이름' : '', p.avatarUrl ? '이미지' : '', p.color ? '색' : ''].filter(Boolean);
  const parts = [auLabel(au)];
  if (!set.length) parts.push('기본 프로필 사용');
  else if (set.length < 3) parts.push(set.join('·') + '만 따로 정함');
  if (auViewName(au)) parts.push(auViewName(au));
  return parts.join(' · ');
}
function auMenuHTML(cur) {
  const ids = [0].concat(auList().map(a => a.id));
  const check = '<svg class="ao-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const pen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  const globe = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  return `<div class="au-menu-head" id="au-menu-title"><b>어느 구분에 올리시겠습니까?</b><span>고른 구분의 이름·이미지로 올라갑니다.</span></div>
    <div role="listbox" aria-labelledby="au-menu-title">${ids.map(id => {
    const me = persona(S.me.id, id);
    return `<button type="button" class="au-opt" role="option" data-au-opt="${id}" aria-selected="${id === cur}" style="--c:${esc(me.color)}">${avatar(me)}<span class="ao-main"><strong>${esc(me.displayName)}</strong><span>${esc(auSub(id))}</span></span>${check}</button>`;
  }).join('')}</div>
    <div class="au-menu-acts">
      <button type="button" data-au-edit="${cur}">${pen}${cur ? `‘${esc(auLabel(cur))}’ 프로필 수정` : '기본 프로필 편집'}</button>
      <button type="button" data-au-manage>${globe}구분 관리</button>
    </div>`;
}
/** 구분의 내 프로필 고치기(기본이면 설정의 프로필) */
export function editAuProfile(au) {
  closeAuMenu();
  closeModal();
  if (au && S.aus.has(au)) { openPersona(au); return; }
  go('settings', { section: 'profile' });
}
export let auMenu = null; // { el, back, chip, onPick }
export function closeAuMenu(focusChip) {
  if (!auMenu) return;
  const m = auMenu;
  auMenu = null;
  dropLayer(m.layer);
  m.el.remove();
  if (m.back) m.back.remove();
  document.removeEventListener('mousedown', m.outside, true);
  window.removeEventListener('resize', m.place);
  m.chip.setAttribute('aria-expanded', 'false');
  if (focusChip) m.chip.focus();
}
export function openAuMenu(chip, cur, onPick) {
  openChipMenu(chip, auMenuHTML(cur), 'au-menu-title', (e, el) => {
    const o = e.target.closest('[data-au-opt]');
    if (o) { closeAuMenu(true); onPick(Number(o.dataset.auOpt) || 0); return; }
    const ed = e.target.closest('[data-au-edit]');
    if (ed) { editAuProfile(Number(ed.dataset.auEdit) || 0); return; }
    if (e.target.closest('[data-au-manage]')) { closeAuMenu(); closeModal(); navTo('aus'); }
  });
}
/** 작성창의 작은 목록 창(구분 고르기·NPC 고르기). 휴대폰은 아래에서 올라오는 목록 */
export function openChipMenu(chip, html, titleId, onClick, extraClass) {
  closeAuMenu();
  const el = document.createElement('div');
  el.className = 'au-menu' + (extraClass ? ' ' + extraClass : '');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', titleId);
  el.innerHTML = html;
  let back = null;
  if (narrow()) {
    back = document.createElement('div');
    back.className = 'au-menu-back';
    back.addEventListener('click', () => closeAuMenu(true));
    document.body.appendChild(back);
    el.classList.add('is-sheet');
  }
  document.body.appendChild(el);
  const place = () => {
    if (el.classList.contains('is-sheet')) return;
    const r = chip.getBoundingClientRect();
    const w = el.offsetWidth;
    el.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    const below = r.bottom + 4;
    const h = el.offsetHeight;
    el.style.top = (below + h > window.innerHeight - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : below) + 'px';
  };
  const outside = e => { if (!el.contains(e.target) && !chip.contains(e.target)) closeAuMenu(); };
  const layer = () => closeAuMenu(true);
  auMenu = { el, back, chip, outside, place, layer };
  pushLayer(layer); // 휴대폰의 뒤로 가기로 닫힘
  place();
  window.addEventListener('resize', place);
  document.addEventListener('mousedown', outside, true);
  chip.setAttribute('aria-expanded', 'true');
  const opts = () => $$('.au-opt, .au-menu-acts button', el);
  el.addEventListener('click', e => onClick(e, el));
  el.addEventListener('keydown', e => {
    const list = opts();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAuMenu(true); return; }
    if (el.querySelector('form')) return; // 안에 입력 칸이 있으면 Tab·화살표는 그대로
    if (e.key === 'Tab') { closeAuMenu(); return; }
    if (!list.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      list[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      list[e.key === 'Home' ? 0 : list.length - 1].focus();
    }
  });
  const sel = $(`.au-opt[aria-selected="true"]`, el) || $('.au-opt', el);
  if (sel) sel.focus({ preventScroll: true });
  return el;
}
