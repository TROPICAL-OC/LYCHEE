// 로고: 기본 리치 그림이 보이는 곳마다 꾸미기의 로고로
import { CFG } from '../core/config.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';

// 로그인 화면·왼쪽 메뉴·공개 글 화면·시작 화면·빈 화면·멤버 목록(.logo-slot), 브라우저 탭 아이콘, 앱 알림 아이콘
export function logoInner(kind, logo, title) {
  const auth = kind === 'auth';
  // 빈 화면·멤버 목록은 옆에 글이 있어서 그림 설명을 비움
  const alt = kind === 'empty' || kind === 'pp' ? '' : title;
  return logo
    ? `<img class="logo-img${auth ? ' auth-mark' : ''}" src="${esc(logo)}" alt="${esc(alt)}" referrerpolicy="no-referrer">`
    : `<svg${auth ? ' class="auth-mark"' : ''} aria-hidden="true"><use href="#mark"/></svg>`;
}
export function logoSlot(kind) {
  const b = S.brand || { logo: '', title: CFG.title };
  return `<span class="logo-slot" data-logo="${kind}" data-cur="${b.logo ? 'img:' + esc(b.logo) : 'mark'}">${logoInner(kind, b.logo, b.title)}</span>`;
}
