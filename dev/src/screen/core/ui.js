// 안내 문구·빈 화면·폼 보내기
import { admFail } from '../admin/admin.js';
import { expired } from '../app/auth.js';
import { $ } from './dom.js';
import { errMsg, isAuthErr } from './rpc.js';
import { ADM } from './state.js';
import { esc } from './text.js';
import { logoSlot } from '../theme/logo.js';

let toastTimer = null;
/** 아래쪽 안내 문구. 글이 길수록 오래 보여 주고, 누르면 바로 닫힙니다. bad: 실패·오류(모양이 다르고 더 오래) */
export function toast(msg, bad) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('is-bad', !!bad);
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, Math.min(12000, Math.max(bad ? 5000 : 2800, 1200 + String(msg).length * (bad ? 110 : 80))));
}
export function toastBad(msg) { toast(msg, true); }
export function handleErr(e, quiet) {
  if (isAuthErr(e)) return ADM.on ? admFail(e) : expired();
  console.error(e);
  if (!quiet) toastBad(errMsg(e));
}
export function emptyHTML(title, sub) {
  return `<div class="empty">${logoSlot('empty')}<p>${esc(title)}</p>${sub ? `<p class="end">${esc(sub)}</p>` : ''}</div>`;
}
export function submitForm(form) {
  if (form.requestSubmit) form.requestSubmit();
  else form.dispatchEvent(new Event('submit', { cancelable: true }));
}
