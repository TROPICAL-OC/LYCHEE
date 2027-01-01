// 휴대폰의 뒤로 가기(브라우저 뒤로·앞으로)
import { STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { go, routeHash, VIEWS } from './router.js';
import { asking, closeModal, dismissModal } from '../ui/modal.js';
import { holdPage, modalDirty, pageDirty } from '../ui/unsaved.js';

// 따로 올린 사이트·설치한 앱에서는 눌러서 옮긴 화면(하단 탭 포함)마다, 눌러서 연 창(이미지 크게 보기·타래 읽기·목록 창·글쓰기 같은 창)마다
// 주소 기록을 한 칸씩 쌓습니다. 뒤로 가기는 창을 먼저 닫고, 그다음 앞 화면으로 갑니다. 첫 화면에서 누르면 앱을 닫습니다.
// 뒤로 가기는 이미 쌓인 칸을 되짚기만 하므로, 사용자 조작 없이 쌓은 칸을 건너뛰는 브라우저 규칙(크롬의 기록 조작 방지)에 걸리지 않습니다.
// 창을 단추로 닫으면 그 칸은 지금 화면 칸으로 남고, 뒤로 가기로 같은 화면 칸에 오면 한 칸 더 갑니다
const layers = [];
let popping = false;
/** 같은 화면인지: 주소(#/…)로 비교(타래 화면은 열린 뒤 params에 rootId 등을 더하므로 params 그대로는 비교하지 않음) */
export function sameScreen(n1, p1, n2, p2) { return n1 === n2 && routeHash(n1, p1 || {}) === routeHash(n2, p2 || {}); }
export function navState(l, below) {
  const st = { rp: 1, n: S.view.name, p: S.view.params || {}, d: S.navD || 0, b: below != null ? below : (history.state && history.state.b) || '' };
  if (l) st.l = l;
  return st;
}
export function pushLayer(close) {
  layers.push(close);
  // 사용자가 눌러서 연 창만 기록에 남깁니다(저절로 뜬 창까지 쌓으면 브라우저가 건너뛸 수 있음)
  const ua = navigator.userActivation;
  if (!STATIC || popping || !S.view || (ua && !ua.isActive)) return;
  try { S.navD = (S.navD || 0) + 1; history.pushState(navState(layers.length), '', location.href); } catch (e) { /* noop */ }
}
export function dropLayer(close) {
  const i = layers.lastIndexOf(close);
  if (i < 0) return;
  layers.splice(i, 1);
  if (!STATIC || popping) return;
  const st = history.state;
  if (st && st.rp && (st.l || 0) > layers.length) { try { history.replaceState(Object.assign({}, st, { l: layers.length }), '', location.href); } catch (e) { /* noop */ } }
}
/** 주소 기록의 한 칸(화면)으로: 뒤로면 앱이 기억하는 앞 화면(스크롤 그대로), 앞으로면 새로 */
function openNavState(st, isBack) {
  const p = st.p || {};
  if (!VIEWS[st.n] || (st.n === 'profile' && !S.users.has(p.uid))) { go('home', {}, { root: true, noHistory: true }); return; }
  if (isBack) {
    const prev = S.stack[S.stack.length - 1];
    if (prev && sameScreen(prev.name, prev.params, st.n, p)) { S.stack.pop(); go(prev.name, prev.params, { replace: true, restore: true, noHistory: true }); }
    else go(st.n, p, { root: true, noHistory: true });
  } else go(st.n, p, { noHistory: true });
}
let navHold = null; // 뒤로 가기를 되돌리는 중이면 되돌린 뒤 할 일
/** 뒤로·앞으로 가기로 저장하지 않은 내용이 사라질 참이면, 주소 기록을 제자리로 돌린 뒤 확인하고 true */
function holdPop(st, isBack) {
  const i = layers.indexOf(closeModal);
  const inModal = i >= (st.l || 0) && i >= 0 && modalDirty();
  const inPage = !inModal && pageDirty() && !(S.view && sameScreen(st.n, st.p, S.view.name, S.view.params));
  if (!inModal && !inPage) return false;
  const step = () => { if (isBack) history.back(); else history.forward(); };
  const again = !!asking; // 확인 창이 떠 있을 때 또 누르면 확인 창만 닫음
  navHold = () => {
    if (again) { if (asking) asking.finish(false); } else if (inModal) dismissModal(); else holdPage(step);
  };
  if (isBack) history.forward(); else history.back();
  return true;
}
/** 열린 창을 모두 닫습니다(주소 기록은 건드리지 않음) */
export function closeLayers() {
  popping = true;
  try {
    while (layers.length) {
      const c = layers[layers.length - 1];
      try { c(); } catch (e) { /* noop */ }
      if (layers[layers.length - 1] === c) layers.pop();
    }
    closeModal();
  } finally { popping = false; }
}
export function onNavPop(st) {
  if (navHold) { const f = navHold; navHold = null; f(); return; }
  const isBack = (st.d || 0) < (S.navD || 0);
  if ((st.d || 0) !== (S.navD || 0) && holdPop(st, isBack)) return;
  S.navD = st.d || 0;
  popping = true;
  let closed = false;
  try {
    const want = st.l || 0;
    while (layers.length > want) {
      const c = layers[layers.length - 1];
      try { c(); } catch (e) { /* 이미 닫힘 */ }
      if (layers[layers.length - 1] === c) layers.pop();
      closed = true;
    }
    if (!want && !$('#modal').hidden) { closeModal(); closed = true; }
  } finally { popping = false; }
  if (S.view && sameScreen(st.n, st.p, S.view.name, S.view.params)) {
    // 창을 단추로 닫고 남은 같은 화면 칸: 그 방향으로 한 칸 더
    if (!closed) { if (isBack) history.back(); else history.forward(); }
    return;
  }
  openNavState(st, isBack);
}
export function doBack() {
  const prev = S.stack.pop();
  if (!prev) return go('home', {}, { root: true });
  go(prev.name, prev.params, { replace: true, restore: true }); // 주소(#/…)도 앞 화면으로
}
