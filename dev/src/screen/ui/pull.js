// 당겨서 새로 받기(휴대폰)
import { $, narrow } from '../core/dom.js';
import { S } from '../core/state.js';
import { toastBad } from '../core/ui.js';
import { poll } from '../live/poll.js';
import { go } from '../nav/router.js';

const PULL_VIEWS = ['home', 'notifs', 'profile', 'bookmarks', 'thread'];
const PULL_AT = 70;
let pull = null;
function pullEl() {
  let el = $('#pull');
  if (!el) {
    document.body.insertAdjacentHTML('beforeend', '<div id="pull" class="pull" aria-hidden="true"><i></i></div>');
    el = $('#pull');
  }
  return el;
}
async function refreshView() {
  const v = S.view;
  // 바뀐 글 받기. 이미 확인하는 중이면 끝난 뒤 한 번 더 받도록 표시됩니다
  for (let i = 0; i < 20 && S.polling; i++) await new Promise(r => setTimeout(r, 100));
  await poll();
  if (S.pollFails) { toastBad('서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.'); return; }
  if (S.view === v && ['notifs', 'profile', 'bookmarks'].indexOf(v.name) >= 0) go(v.name, v.params, { replace: true, restore: true, noHistory: true });
}
/** 맨 위에서 아래로 당기는 손짓을 받습니다(시작할 때 한 번) */
export function watchPull() {
  document.addEventListener('touchstart', e => {
    pull = null;
    if (!S.me || !S.view || PULL_VIEWS.indexOf(S.view.name) < 0 || window.scrollY > 0 || e.touches.length !== 1 || !narrow()) return;
    if (!e.target.closest('#view, .topbar') || e.target.closest('textarea, input, .thread-dock')) return;
    pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!pull || pull.busy) return;
    const dx = e.touches[0].clientX - pull.x, dy = e.touches[0].clientY - pull.y;
    if (!pull.on) {
      if (Math.hypot(dx, dy) < 8) return;
      if (dy <= Math.abs(dx) || window.scrollY > 0) { pull = null; return; }
      pull.on = true;
    }
    pull.d = Math.max(0, Math.min(110, dy * 0.5));
    const el = pullEl();
    el.classList.remove('is-busy');
    el.classList.toggle('is-ready', pull.d >= PULL_AT);
    el.style.setProperty('--pull', pull.d + 'px');
  }, { passive: true });
  ['touchend', 'touchcancel'].forEach(t => document.addEventListener(t, async e => {
    const p = pull;
    if (!p || !p.on || p.busy) return;
    const el = pullEl();
    if (e.type === 'touchend' && p.d >= PULL_AT) {
      p.busy = true;
      el.classList.add('is-busy');
      el.style.setProperty('--pull', '56px');
      await Promise.all([refreshView(), new Promise(r => setTimeout(r, 450))]);
    }
    if (pull && pull !== p) return; // 그사이 새로 당기는 중
    pull = null;
    el.classList.remove('is-busy', 'is-ready');
    el.style.setProperty('--pull', '0px');
  }, { passive: true }));
}
