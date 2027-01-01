// 보던 자리: 화면마다 적어 두고 돌아오면 되찾기
import { fastStartOn, tokenTag } from '../app/snapshot.js';
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { viewKey } from './router.js';

// 화면마다 '맨 위에 걸친 글과 그 글의 위치'로 적어 둡니다. 다녀오는 사이 위에 새 글이 늘어도 보던 글이 그대로 보입니다
export const NEAR_TOP = 120;
export const posKey = (name, params) => (name === 'home' ? 'home:' + S.homeAu : name === 'thread' ? 'thread:' + params.id : viewKey({ name, params }));
export function posNow() {
  const y = Math.round(window.scrollY);
  if (y <= NEAR_TOP) return { y };
  const bar = $('.topbar');
  const line = bar ? bar.getBoundingClientRect().bottom : 0;
  const el = $$('#view .feed > .post[data-id], #thread-list .msg[data-id]').find(x => x.offsetHeight && x.getBoundingClientRect().bottom > line + 4);
  return el ? { y, id: +el.dataset.id, top: Math.round(el.getBoundingClientRect().top) } : { y };
}
/** 적어 둔 자리로. 그 글이 아직 화면에 없으면 false(가까운 높이로만 옮김) */
export function applyPos(pos) {
  if (!pos || !pos.id) { window.scrollTo(0, (pos && pos.y) || 0); return !pos || Math.abs(window.scrollY - pos.y) < 2; }
  const el = $(`#view .feed > .post[data-id="${pos.id}"], #thread-list .msg[data-id="${pos.id}"]`);
  if (!el || !el.offsetHeight) { window.scrollTo(0, pos.y); return false; }
  window.scrollBy(0, el.getBoundingClientRect().top - pos.top);
  return true;
}
/** 목록을 다시 그려도 보던 자리 그대로. 되찾을 자리가 남아 있으면 그 자리로 */
export function keepPos(fn) {
  const w = S.want && S.want.view === S.view ? S.want.pos : null;
  const pos = w || posNow();
  fn();
  applyPos(pos);
  S.want = null;
}
/** 앱을 닫았다 열어도 이어 보도록 홈의 자리(와 새로 고침용으로 지금 화면의 자리)를 이 기기에 적어 둡니다 */
let posTimer = 0;
export function savePos() {
  clearTimeout(posTimer);
  if (!fastStartOn() || !S.token || !S.me || !S.view || !S.view.pk || $('#shell').hidden) return;
  const cur = S.want ? S.want.pos : posNow();
  const hk = 'home:' + S.homeAu;
  store.set(K.pos, JSON.stringify({ tag: tokenTag(S.token), hk, home: S.view.pk === hk ? cur : S.scroll[hk] || null, k: S.view.pk, cur }));
}
/** 화면을 움직이는 동안은 멈춘 뒤에 한 번만 적습니다 */
export function savePosSoon() {
  clearTimeout(posTimer);
  posTimer = setTimeout(savePos, 500);
}
export function loadPos() {
  if (!fastStartOn() || !S.token) return;
  try {
    const p = JSON.parse(store.get(K.pos) || 'null');
    if (!p || p.tag !== tokenTag(S.token)) return;
    if (p.k && p.cur) S.scroll[p.k] = p.cur;
    if (p.home) S.scroll[p.hk] = p.home;
  } catch (e) { /* 깨졌으면 맨 위부터 */ }
}
