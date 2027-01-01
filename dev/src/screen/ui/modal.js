// 창(모달)과 확인 창
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { dropLayer, pushLayer } from '../nav/history.js';
import { askLeave, modalDirty } from './unsaved.js';

let modalFrom = null; // 창을 연 단추(닫으면 초점을 되돌림)
export let asking = null;    // 열려 있는 확인 창 { card, finish }
/** 창을 닫은 뒤 창을 연 단추로 초점을 되돌립니다. 그 사이 다시 그려졌으면 같은 단추를 찾습니다 */
function focusBack(from) {
  if (!from || !from.el) return;
  if (document.activeElement && document.activeElement !== document.body) return;
  const el = from.el.isConnected ? from.el : from.sel && document.querySelector(from.sel);
  if (el && !el.matches('input, textarea, select')) el.focus({ preventScroll: true });
}
function focusFrom() {
  const el = document.activeElement;
  if (!el || el === document.body) return null;
  const d = el.dataset || {};
  const sel = ['act', 'id', 'au', 'nav'].filter(k => d[k] != null).map(k => `[data-${k}="${CSS.escape(d[k])}"]`).join('');
  return { el, sel };
}
export function openModal(html, onOpen, onClose) {
  const m = $('#modal');
  const card = $('.modal-card', m);
  if (asking) asking.finish(false);
  if (m.hidden) { modalFrom = focusFrom(); pushLayer(closeModal); } // 휴대폰의 뒤로 가기로 닫힘(창 안 내용만 바뀌면 그대로)
  card.innerHTML = html;
  const h = $('.modal-head h3', card);
  if (h) { h.id = 'modal-title'; card.setAttribute('aria-labelledby', 'modal-title'); } else card.removeAttribute('aria-labelledby');
  card.hidden = false;
  m.hidden = false;
  document.body.style.overflow = 'hidden';
  S.onModalClose = onClose || null;
  if (onOpen) onOpen(card);
  if (!m.contains(document.activeElement)) { card.tabIndex = -1; card.focus({ preventScroll: true }); }
}
/** 창을 바로 닫습니다(저장한 뒤 등). 사용자가 닫을 때는 dismissModal */
export function closeModal() {
  const m = $('#modal');
  if (asking) asking.finish(false);
  if (m.hidden) return;
  dropLayer(closeModal);
  m.hidden = true;
  $('.modal-card', m).innerHTML = '';
  document.body.style.overflow = '';
  const cb = S.onModalClose;
  S.onModalClose = null;
  const from = modalFrom;
  modalFrom = null;
  if (cb) cb();
  if (m.hidden) focusBack(from);
}
/**
 * 확인 창. 열려 있는 창 위에 겹쳐 띄우므로 취소하면 아래 창과 입력한 내용이 그대로 남습니다.
 * 확인하면 아래 창도 닫습니다. 처음 초점은 취소 단추에 둡니다. o: { cancel: 취소 단추 글자, plain: 삭제·해제가 아닌 확인 }
 */
export function confirmBox(msg, okLabel, o) {
  o = o || {};
  return new Promise(resolve => {
    const m = $('#modal');
    if (asking) asking.finish(false);
    const alone = m.hidden;
    const from = focusFrom();
    const card = document.createElement('div');
    card.className = 'modal-ask';
    card.innerHTML = `<div class="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-msg"><p id="confirm-msg">${esc(msg)}</p><div class="row">
        <button type="button" class="btn" data-c="0">${esc(o.cancel || '취소')}</button>
        <button type="button" class="btn ${o.plain ? 'btn-primary' : 'btn-danger'}" data-c="1">${esc(okLabel)}</button></div></div>`;
    const close = () => finish(false);
    const finish = v => {
      if (!asking || asking.card !== card) return;
      asking = null;
      dropLayer(close);
      card.remove();
      if (alone) { m.hidden = true; document.body.style.overflow = ''; }
      resolve(v);
      if (v && !alone) closeModal();
      else focusBack(from);
    };
    asking = { card, finish };
    if (alone) { $('.modal-card', m).hidden = true; m.hidden = false; document.body.style.overflow = 'hidden'; }
    m.appendChild(card);
    pushLayer(close);
    card.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (b) finish(b.dataset.c === '1');
      else if (e.target === card) finish(false);
    });
    $('[data-c="0"]', card).focus();
  });
}
/** 사용자가 창을 닫을 때(바깥 누름·Esc·✕·취소·뒤로 가기): 입력한 내용이 있으면 먼저 확인 */
export function dismissModal() {
  if (asking) { asking.finish(false); return; }
  if (modalDirty()) askLeave('닫으시겠습니까'); // 확인하면 아래 창도 닫힘
  else closeModal();
}
/** Tab이 창 밖으로 나가지 않게 합니다 */
export function trapTab(e) {
  const m = $('#modal');
  if (e.key !== 'Tab' || m.hidden || e.defaultPrevented) return;
  const box = asking ? asking.card : $('.modal-card', m);
  const cur = document.activeElement;
  if (!asking && cur && cur !== document.body && !m.contains(cur) && cur.closest('[role="dialog"], [role="listbox"], .au-menu')) return; // 창 위에 뜬 목록은 스스로 다룸
  const list = $$('a[href], button, input, select, textarea, summary, [contenteditable="true"], [tabindex="0"]', box)
    .filter(x => !x.disabled && x.tabIndex >= 0 && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden');
  if (!list.length) { e.preventDefault(); return; }
  const first = list[0], last = list[list.length - 1];
  if (!box.contains(cur) || (e.shiftKey ? cur === first || cur === box : cur === last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
}
export function modalHead(title) {
  return `<div class="modal-head"><h3>${esc(title)}</h3><button type="button" class="icon-btn" data-act="close" aria-label="닫기">✕</button></div>`;
}
