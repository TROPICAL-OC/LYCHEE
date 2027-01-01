// 휴대폰 화면 키보드와 타래 입력창(받침)의 높이
import { $ } from '../core/dom.js';

// 키보드 높이(--kb)·보이는 높이(--vvh)·받침 높이(--dock-h)는 이 값을 쓰는 작은 요소(타래 끝 #thread-tail, 알림 #toast)에만 둡니다.
// 페이지 맨 위(html)에 두면 값이 바뀔 때마다 화면 전체의 스타일을 다시 계산해서, 키보드가 올라오는 동안
// 프레임마다 긴 타래 기준 20ms 가까이 걸려(휴대폰 기준 한 프레임은 16ms) 입력창이 버벅거렸습니다
const VP = { kb: 0, vvh: 0, dock: 0, later: null };
function applyVp() {
  for (const el of [$('#thread-tail'), $('#toast')]) {
    if (!el) continue;
    el.style.setProperty('--kb', VP.kb + 'px');
    if (VP.vvh) el.style.setProperty('--vvh', VP.vvh + 'px');
    if (VP.dock) el.style.setProperty('--dock-h', VP.dock + 'px');
  }
}
// 받침 높이를 --dock-h 로 알려 줘서 글 목록 끝이 받침에 가리지 않게 합니다
let dockObs = null;
export function watchDock(dock) {
  if (dockObs) dockObs.disconnect();
  applyVp(); // 새로 그린 타래 끝에도 지금 값을
  if (VP.later) VP.later(); // 앞 화면에서 잰 값일 수 있어 다시 잼
  if (!dock || !window.ResizeObserver) return;
  const tools = $('.foot-tools', dock);
  dockObs = new ResizeObserver(() => {
    const h = Math.ceil(dock.getBoundingClientRect().height);
    if (h !== VP.dock) { VP.dock = h; applyVp(); }
    toolsFade(tools);
  });
  dockObs.observe(dock);
  if (tools) { dockObs.observe(tools); tools.addEventListener('scroll', () => toolsFade(tools), { passive: true }); }
}
/** 받침의 도구 줄: 한 줄로 두고, 넘치면 옆으로 밀어 보게. 오른쪽에 더 있으면 끝을 흐리게 */
function toolsFade(tools) {
  if (!tools) return;
  const more = tools.scrollWidth - tools.clientWidth - tools.scrollLeft > 2;
  tools.classList.toggle('is-more', more);
}
// 화면 키보드 높이(--kb)와 실제로 보이는 높이(--vvh). 아이폰·안드로이드 모두 키보드가 열려도
// 페이지 크기는 그대로라서, 보이는 영역(visualViewport) 기준으로 받침을 키보드 바로 위에 올립니다
export function trackViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const typing = () => { const e = document.activeElement; return !!e && (e.isContentEditable || e.matches('textarea, input, iframe')); };
  const set = () => {
    // 키보드는 글을 입력하는 칸에 있을 때만 열림. 화면이 옆으로 넘치거나 두 손가락으로 확대했을 때도
    // 보이는 높이가 작게 나오므로, 그때를 키보드로 잘못 알고 받침을 띄우지 않게 함
    const raw = typing() && Math.abs(vv.scale - 1) < 0.02 ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    const kb = raw > 40 ? raw : 0, h = Math.round(vv.height); // 주소창이 접히고 펴지는 작은 차이는 무시
    if (kb === VP.kb && h === VP.vvh) return; // 스크롤할 때마다 오는 같은 값은 건너뜀
    VP.kb = kb; VP.vvh = h;
    applyVp();
    root.classList.toggle('kb-open', kb > 0);
  };
  // 키보드가 여닫히는 도중의 값이 남지 않게, 다 움직인 뒤에 다시 잼(누르던 단추가 달아나지 않게 바로 재지는 않음)
  let timers = [];
  const later = () => { timers.forEach(clearTimeout); timers = [300, 900].map(ms => setTimeout(set, ms)); };
  VP.later = later;
  vv.addEventListener('resize', () => { set(); later(); });
  vv.addEventListener('scroll', set);
  window.addEventListener('resize', later);
  document.addEventListener('focusin', later);
  document.addEventListener('focusout', later);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(); });
  set();
}
