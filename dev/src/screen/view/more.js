// 더 보기 메뉴
import { schedBadgeHTML } from '../compose/schedule.js';
import { CFG } from '../core/config.js';
import { S } from '../core/state.js';
import { badgeHTML, pluginMenus } from '../plugins/pages.js';

export function renderMore(el) {
  el.innerHTML = `<div class="menu-list">
    <button type="button" data-nav="bookmarks"><svg><use href="#i-bookmark"/></svg>북마크</button>
    ${CFG.schedule ? `<button type="button" data-nav="scheduled"><svg><use href="#i-clock"/></svg>예약된 글${schedBadgeHTML()}</button>` : ''}
    <button type="button" data-nav="aus"><svg><use href="#i-globe"/></svg>구분</button>
    ${pluginMenus().length ? `<button type="button" data-nav="extras"><svg><use href="#i-grid"/></svg>기타 기능${badgeHTML(Math.min(99, pluginMenus().reduce((a, m) => a + m.badge, 0)))}</button>` : ''}
    <button type="button" data-nav="archive"><svg><use href="#i-books"/></svg>보관함</button>
    <button type="button" data-nav="backup"><svg><use href="#i-box"/></svg>백업</button>
    <button type="button" data-nav="theme"><svg><use href="#i-palette"/></svg>꾸미기</button>
    ${CFG.plugins ? '<button type="button" data-nav="plugins"><svg><use href="#i-puzzle"/></svg>플러그인</button>' : ''}
    <button type="button" data-act="${S.installEvt ? 'install-now' : 'install-help'}"><svg><use href="#i-home"/></svg>${S.installEvt ? '앱 설치' : '홈 화면에 추가'}</button>
    <button type="button" data-nav="settings"><svg><use href="#i-gear"/></svg>설정</button>
    <button type="button" data-act="logout" class="btn-danger"><svg><use href="#i-logout"/></svg>로그아웃</button>
  </div>`;
}
