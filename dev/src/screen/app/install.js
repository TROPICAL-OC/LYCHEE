// 홈 화면에 추가(설치) 안내
import { CFG, STATIC } from '../core/config.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { esc } from '../core/text.js';
import { modalHead, openModal } from '../ui/modal.js';

export function installTipHTML() {
  const pf = platform();
  if (isStandalone() || store.get('rp.installTipClosed') || !(pf.mobile || S.installEvt)) return '';
  return `<div class="install-tip"><span>${S.installEvt ? '앱으로 설치 시 아이콘을 눌러 바로 접속할 수 있습니다.' : '홈 화면에 추가하면 앱처럼 바로 열 수 있습니다.'}</span>
      ${S.installEvt ? '<button type="button" class="link-btn" data-act="install-now">설치</button>' : '<button type="button" class="link-btn" data-act="install-help">방법 보기</button>'}
      <button type="button" class="icon-btn" data-act="install-tip-close" aria-label="안내 닫기">✕</button></div>`;
}

export function platform() {
  const ua = navigator.userAgent || '';
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  return {
    ios, android, mobile: ios || android,
    samsung: /SamsungBrowser/i.test(ua),
    inapp: /KAKAOTALK|Instagram|FBAN|FBAV|Line\/|NAVER\(inapp|DaumApps|everytimeApp|Twitter|Threads/i.test(ua),
  };
}
export function isStandalone() {
  // navigator.standalone: 예전 아이폰 홈 화면 앱 표시(사파리 전용)
  try { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true; } catch (e) { return false; }
}

const INSTALL_STEPS = {
  ios: { name: '아이폰·아이패드 (Safari)', steps: [
    'Safari 아래쪽(아이패드는 위쪽)에 있는 공유 버튼을 누르세요. 네모에서 화살표가 위로 나온 모양입니다.',
    '목록을 내려 ‘홈 화면에 추가’를 누르세요.',
    '오른쪽 위 ‘추가’를 누르면 홈 화면에 아이콘이 생성됩니다.',
  ] },
  android: { name: '안드로이드 (Chrome)', steps: [
    'Chrome 오른쪽 위의 ⋮ 메뉴를 누르세요.',
    '‘홈 화면에 추가’를 누르세요. ‘앱 설치’로 표시될 수도 있습니다.',
    '‘추가’를 누르면 홈 화면에 아이콘이 생성됩니다.',
  ] },
  samsung: { name: '안드로이드 (삼성 인터넷)', steps: [
    '아래쪽의 ≡ 메뉴를 누르세요.',
    '‘현재 페이지 추가’(또는 ‘페이지 추가’)를 누르세요.',
    '‘홈 화면’을 선택하면 아이콘이 생성됩니다.',
  ] },
  pc: { name: '컴퓨터 (Chrome·Edge)', steps: [
    '브라우저 오른쪽 위 메뉴(⋮ 또는 …)를 여세요.',
    '‘저장 및 공유’ 등의 항목에서 ‘바로가기 만들기’를 누르세요. Edge는 ‘앱’ → ‘이 사이트를 앱으로 설치’입니다.',
    '‘창으로 열기’를 켜고 만들면 바탕화면·작업 표시줄에서 따로 열 수 있습니다.',
  ] },
};

export function openInstallHelp() {
  const pf = platform();
  const mine = pf.ios ? 'ios' : pf.samsung ? 'samsung' : pf.android ? 'android' : 'pc';
  const stepsHTML = key => `<ol class="steps">${INSTALL_STEPS[key].steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
  const others = Object.keys(INSTALL_STEPS).filter(k => k !== mine);
  const url = STATIC ? location.origin + '/' : CFG.appUrl;
  openModal(modalHead('홈 화면에 추가') + `<div class="install">
    ${S.installEvt ? '<div class="install-now"><p>이 브라우저에서는 바로 설치할 수 있습니다.</p><button type="button" class="btn btn-primary" data-act="install-now">앱 설치</button></div>' : ''}
    ${pf.inapp ? `<p class="install-warn">지금은 다른 앱(카카오톡 등) 안의 브라우저로 열려 있습니다. 화면 메뉴에서 ‘다른 브라우저로 열기’를 눌러 ${pf.ios ? 'Safari' : 'Chrome'}로 연 다음 아래 순서대로 진행하세요.</p>` : ''}
    <h4>${esc(INSTALL_STEPS[mine].name)}</h4>
    ${stepsHTML(mine)}
    ${url ? `<div class="url-row"><input id="install-url" readonly value="${esc(url)}" aria-label="사이트 주소"><button type="button" class="btn" data-act="copy-url">주소 복사</button></div>` : ''}
    <p class="hint-line">${STATIC ? '홈 화면 아이콘으로 열면 앱처럼 따로 열리며, 아이폰은 그 아이콘에서만 앱 알림을 켤 수 있습니다(iOS 16.4 이상). 처음 열 때 다시 로그인해야 할 수 있습니다.'
      : '홈 화면 아이콘으로 처음 열 때 다시 로그인해야 할 수 있습니다. 아이콘은 기기에 따라 로고 대신 화면 모습이나 글자로 표시될 수 있습니다.'}</p>
    <details class="install-more"><summary>다른 기기에서는</summary>
      ${others.map(k => `<h4>${esc(INSTALL_STEPS[k].name)}</h4>${stepsHTML(k)}`).join('')}
    </details>
  </div>`);
}
