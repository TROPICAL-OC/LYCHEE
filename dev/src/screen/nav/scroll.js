// 화면을 움직일 때 하는 일
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { autoMore } from '../feed/more.js';
import { savePosSoon } from './position.js';

let moreFrame = 0;
/** 화면을 움직일 때: 이전 글 이어 받기, 보던 자리 적기(시작할 때 한 번) */
export function watchScroll() {
  // 사람이 화면을 움직이기 시작하면 되찾던 자리는 잊습니다
  ['touchstart', 'wheel', 'keydown'].forEach(t => window.addEventListener(t, () => { S.want = null; }, { passive: true, capture: true }));
  window.addEventListener('scroll', () => {
    if (!moreFrame) moreFrame = requestAnimationFrame(() => { moreFrame = 0; autoMore(); });
    savePosSoon();
    if (window.scrollY < 80 && S.newCount) {
      S.newCount = 0;
      const pill = $('.new-pill');
      if (pill) pill.hidden = true;
    }
  }, { passive: true });
}
