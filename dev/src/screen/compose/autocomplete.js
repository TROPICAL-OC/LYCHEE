// 멘션 자동 완성
import { CFG } from '../core/config.js';
import { $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { NPC_BASE, npcOn, npcsFor, npcUser, persona } from '../core/users.js';
import { avatar } from '../post/avatar.js';

export function acUpdate(ta, box, au) {
  const before = ta.value.slice(0, ta.selectionStart);
  const m = before.match(/(?:^|[^A-Za-z0-9_])@([A-Za-z0-9_]{0,20})$/);
  if (!m) { box.hidden = true; return; }
  const q = m[1].toLowerCase();
  const list = Array.from(S.users.values()).map(u => persona(u.id, au || 0)).concat(CFG.bot && S.bot ? [S.bot] : [])
    .concat(npcOn() ? npcsFor(au).filter(n => n.handle).map(n => npcUser(NPC_BASE - n.id)) : [])
    .filter(u => !q || u.handle.toLowerCase().indexOf(q) === 0 || u.displayName.toLowerCase().indexOf(q) >= 0)
    .slice(0, 6);
  if (!list.length) { box.hidden = true; return; }
  box.dataset.q = m[1];
  box.innerHTML = list.map((u, i) =>
    `<button type="button" role="option" data-handle="${esc(u.handle)}" aria-selected="${i === 0}">${avatar(u, 'xs')}<span>${esc(u.displayName)} <small>@${esc(u.handle)}</small></span></button>`
  ).join('');
  box.hidden = false;
}
export function acPick(ta, box, handle) {
  const pos = ta.selectionStart;
  const before = ta.value.slice(0, pos);
  const after = ta.value.slice(pos);
  const start = before.length - (box.dataset.q || '').length - 1;
  ta.value = before.slice(0, start) + '@' + handle + ' ' + after;
  const caret = start + handle.length + 2;
  ta.focus();
  ta.setSelectionRange(caret, caret);
  box.hidden = true;
  ta.dispatchEvent(new Event('input'));
}
export function acKey(e, ta, box) {
  if (box.hidden || e.isComposing) return false;
  const opts = $$('button', box);
  let i = Math.max(0, opts.findIndex(b => b.getAttribute('aria-selected') === 'true'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    i = (i + (e.key === 'ArrowDown' ? 1 : -1) + opts.length) % opts.length;
    opts.forEach((b, j) => b.setAttribute('aria-selected', String(j === i)));
    return true;
  }
  if ((e.key === 'Enter' || e.key === 'Tab') && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    acPick(ta, box, opts[i].dataset.handle);
    return true;
  }
  if (e.key === 'Escape') { box.hidden = true; e.stopPropagation(); return true; }
  return false;
}
