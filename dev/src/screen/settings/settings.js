// 설정 화면
import { offCan, offOn, offPaint, offPicsOn, offSet, offSync, offTx } from '../app/offline.js';
import { clearSnap, fastStartOn, saveSnap } from '../app/snapshot.js';
import { checkUpdate } from '../app/update.js';
import { CF, CFG, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { toast } from '../core/ui.js';
import { botUser, GONE_LABEL } from '../core/users.js';
import { bindNotifyForm } from '../notify/settings.js';
import { avatar } from '../post/avatar.js';
import { mediaOn } from '../post/media.js';
import { bindPasswordForm, bindRecoverForm } from './account.js';
import { bindBotForm, botHelpHTML } from './bot.js';
import { bindGoneForm } from './gone.js';
import { bindProfileForm } from './profile-form.js';
import { bindSiteForm, siteFormHTML } from './site-url.js';
import { bindHelperForm, bindMediaForm, mediaFormHTML } from './storage.js';
import { FIELDS_MAX } from '../view/profile.js';

// 설정: 분류 목록 → 분류를 누르면 그 설정만. 사이트 관리·구분·플러그인은 각자의 화면으로 바로 갑니다
export const SETTINGS_SECS = [
  { id: 'profile', title: '프로필', icon: 'i-user', sub: () => '이름, 소개, 프로필 항목, 캐릭터 색, 이미지' },
  { id: 'notify', title: '알림', icon: 'i-bell', sub: () => (STATIC ? '앱 알림, 이메일, 알림 조건' : '이메일, 알림 조건') },
  { id: 'device', title: '이 기기', icon: 'i-device', sub: () => offCan() ? 'CW 펼치기, 빠른 시작, 오프라인 저장, 홈 화면에 추가' : 'CW 펼치기, 빠른 시작, 홈 화면에 추가' },
  { id: 'site', title: '사이트', icon: 'i-link', sub: () => ['사이트 주소', CF ? '구글 도우미' : '', mediaOn() ? '이미지 저장 위치' : '', CF ? '버전' : ''].filter(Boolean).join(', ') },
  { id: 'siteadmin', title: '사이트 관리', icon: 'i-sliders', nav: 'siteadmin', sub: () => '사이트 이름·로고, 글꼴 추가, 기본 꾸미기' },
  { id: 'bot', title: '자동봇', icon: 'i-dice', show: () => !!CFG.bot, sub: () => '봇 아이디와 이름, 문구 목록' },
  { id: 'gone', title: '삭제된 계정 반영하기', icon: 'i-trash', show: () => !!CFG.gone, sub: () => '입력한 아이디의 멘션을 알 수 없는 사용자로 표시' },
  { id: 'aus', title: '구분', icon: 'i-globe', nav: 'aus', sub: () => '구분별 이름·이미지·색, 홈에서 처음 보일 구분' },
  { id: 'plugins', title: '플러그인', icon: 'i-puzzle', nav: 'plugins', show: () => !!CFG.plugins, sub: () => '자동봇 명령, 꾸미기 테마 추가' },
  { id: 'account', title: '계정', icon: 'i-key', sub: () => '비밀번호 변경, ' + (CF ? '비밀번호 찾기 이메일, ' : '') + '로그아웃' + (CFG.admin ? ', 관리 계정 안내' : '') },
];
export function settingsSec(id) {
  const sec = SETTINGS_SECS.find(x => x.id === id && !x.nav);
  return sec && (!sec.show || sec.show()) ? sec : null;
}
function settingsListHTML() {
  return `<div class="set-list">${SETTINGS_SECS.filter(x => !x.show || x.show()).map(x =>
    `<button type="button" data-set="${x.id}"><svg><use href="#${x.icon}"/></svg>
      <span class="set-text"><b>${esc(x.title)}</b><small>${esc(x.sub())}</small></span><svg class="set-go"><use href="#i-back"/></svg></button>`).join('')}</div>`;
}
function settingsProfileHTML(u, ob) {
  const colors = CFG.colors.slice();
  const custom = colors.indexOf(u.color) < 0;
  return `    <form id="profile-form" class="stack" data-guard data-color="${esc(u.color)}" novalidate>
      <div class="compact" id="pf-preview"></div>
      <label>이름 <small>타임라인에 표시되는 이름(최대 30자)</small>
        <input name="displayName" maxlength="30" value="${esc(u.displayName)}" required></label>
      <label>아이디 <small>변경할 수 없습니다</small><input value="@${esc(u.handle)}" disabled></label>
      <label>소개 <small>300자까지</small><textarea class="field" name="bio" rows="4" maxlength="300">${esc(u.bio)}</textarea></label>
      <fieldset class="fs"><legend>프로필 항목 <small>라벨과 내용, ${FIELDS_MAX}개까지</small></legend>
        <div class="pf-fields">
          ${Array.from({ length: FIELDS_MAX }, (_, i) => {
            const f = (u.fields || [])[i] || {};
            return `<div class="pf-field">
              <input name="fieldName${i}" maxlength="20" placeholder="라벨" aria-label="${i + 1}번째 항목의 라벨" value="${esc(f.name || '')}">
              <input name="fieldValue${i}" maxlength="100" placeholder="내용" aria-label="${i + 1}번째 항목의 내용" value="${esc(f.value || '')}">
            </div>`;
          }).join('')}
        </div>
      </fieldset>
      <fieldset class="fs"><legend>캐릭터 색 <small>이름과 타래 선에 사용됩니다</small></legend>
        <div class="swatches">
          ${colors.map(c => `<button type="button" class="swatch" style="--sw:${c}" data-color="${c}" aria-label="${c}" aria-pressed="${c === u.color}"></button>`).join('')}
          <label class="swatch swatch-custom" aria-label="직접 선택" ${custom ? `style="--sw:${esc(u.color)}"` : ''} aria-pressed="${custom}"><input type="color" value="${esc(u.color)}" data-custom-color></label>
        </div>
      </fieldset>
      <fieldset class="fs"><legend>프로필 이미지</legend>
        <div class="img-field">
          <span id="pf-av" class="pf-av">${avatar(u)}</span>
          <div class="controls">
            <div class="row"><span class="btn file-btn">이미지 업로드<input type="file" accept="image/*" data-upload="avatar"></span>
              <button type="button" class="link-btn" data-clear="avatarUrl">삭제</button></div>
            <input name="avatarUrl" placeholder="또는 이미지 주소 (https://…)" value="${esc(u.avatarUrl)}" spellcheck="false">
          </div>
        </div>
      </fieldset>
      <fieldset class="fs"><legend>헤더 이미지</legend>
        <div class="img-field">
          <span class="prev-header" id="pf-hd" style="${u.headerUrl ? `background-image:url('${esc(u.headerUrl)}')` : ''}"></span>
          <div class="controls">
            <div class="row"><span class="btn file-btn">이미지 업로드<input type="file" accept="image/*" data-upload="header"></span>
              <button type="button" class="link-btn" data-clear="headerUrl">삭제</button></div>
            <input name="headerUrl" placeholder="또는 이미지 주소 (https://…)" value="${esc(u.headerUrl)}" spellcheck="false">
          </div>
        </div>
      </fieldset>
      <p class="form-err" role="alert"></p>
      <div><button class="btn btn-primary" type="submit">${ob ? '시작하기' : '프로필 저장'}</button></div>
    </form>`;
}
function settingsBodyHTML(id) {
  if (id === 'notify') return `    <p class="lead">사이트를 닫아 두었을 때 앱 알림이나 이메일 알림이 활성화됩니다. ${STATIC ? '앱 알림은 기기별로, 이메일은 계정별로 적용됩니다.' : '설정은 계정별로 적용됩니다.'}</p>
    <form id="notify-form" class="stack" data-guard novalidate>
      ${STATIC ? `<div class="push-box" id="push-box">
        <p class="push-title"><b>이 기기로 바로 받기</b> <small>별도의 앱을 설치하지 않아도 이 사이트 이름으로 알림을 받습니다.</small></p>
        <p class="push-state" id="push-state">확인 중…</p>
        <div class="row"><button type="button" class="btn btn-primary" data-act="push-on" hidden>이 기기에서 켜기</button>
          <button type="button" class="btn" data-act="install-help" data-push-install hidden>홈 화면에 추가하는 방법</button>
          <button type="button" class="link-btn" data-act="push-off" hidden>이 기기에서 끄기</button></div>
        <fieldset class="fs push-prefs" id="push-prefs" data-instant hidden><legend>이 기기 알림 조건 <small>바꾸면 바로 저장됩니다</small></legend>
          <label class="check"><input type="radio" name="pEvents" value="mentions"><span>나를 멘션하거나 내 글에 답글이 달렸을 때</span></label>
          <label class="check"><input type="radio" name="pEvents" value="all"><span>상대가 글을 올릴 때마다</span></label>
          <label class="check"><input type="checkbox" name="pOnlyAway"><span>사이트 화면을 보고 있을 때는 이 기기로 보내지 않기 <small>어느 기기에서든 사이트를 보고 있으면 보내지 않습니다</small></span></label>
          <label class="check"><input type="checkbox" name="pPreview"><span>알림에 글 앞부분 표시 <small>이 기기에서만 해독되도록 암호화하여 전달됩니다</small></span></label>
          <p class="hint-line" id="push-prefs-state" role="status"></p>
        </fieldset>
        <p class="hint-line" id="push-devices"></p>
      </div>
      <h3>이메일 알림</h3>
      <p class="hint-line">앱 알림과 별도로 이메일로도 받을 수 있습니다.</p>` : ''}
      <label>이메일 <small>사이트 관리자의 Gmail 계정에서 발송됩니다. <span id="mail-quota"></span></small>
        <input name="email" type="email" autocomplete="email" spellcheck="false" placeholder="you@example.com"></label>
      <fieldset class="fs"><legend>${STATIC ? '이메일 알림 조건' : '알림 조건'}</legend>
        <label class="check"><input type="radio" name="events" value="mentions"><span>나를 멘션하거나 내 글에 답글이 달렸을 때</span></label>
        <label class="check"><input type="radio" name="events" value="all"><span>상대가 글을 올릴 때마다</span></label>
      </fieldset>
      <label class="check"><input type="checkbox" name="onlyAway"><span>사이트 화면을 보고 있을 때는 보내지 않기 <small>다른 탭이나 앱으로 이동하면 1분 이내로 재발송합니다.</small></span></label>
      <label class="check"><input type="checkbox" name="preview"><span>알림에 글 앞부분 표시 <small>이메일은 평문 상태의 내용이 메일 서버로 전달됩니다</small></span></label>
      <p class="hint-line">${CF ? '이메일은 같은 사람에게 5분에 한 번만 발송하며, 그 사이 올라온 글 수는 다음 이메일에 함께 표시됩니다. 앱 알림은 글마다 발송합니다.' : '같은 사람에게는 5분에 한 번만 발송하며, 그 사이 올라온 글 수는 다음 알림에 함께 표시됩니다.'}</p>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">${STATIC ? '이메일 알림 저장' : '알림 설정 저장'}</button><button type="button" class="btn" data-act="notify-test">시험 알림 보내기</button></div>
      <p class="result" id="notify-result" role="status"></p>
    </form>`;
  if (id === 'device') return `    <h3>읽기</h3>
    <label class="check"><input type="checkbox" id="cw-open-all"${S.cwOpenAll ? ' checked' : ''}><span>CW(내용 경고) 글 항상 펼치기 <small>이 기기에만 적용됩니다</small></span></label>
    <label class="check"><input type="checkbox" id="fast-start"${fastStartOn() ? ' checked' : ''}><span>빠른 시작 <small>마지막으로 본 타임라인을 이 기기에 저장해 둡니다. 로그아웃하거나 기능을 끄면 삭제됩니다.</small></span></label>
    ${offCan() ? `<h3>오프라인 저장</h3>
    <label class="check"><input type="checkbox" id="offline-on"${offOn() ? ' checked' : ''}><span>보관한 타래를 이 기기에 저장 <small>인터넷이 끊겨도 보관함과 타래 읽기를 볼 수 있습니다. 로그아웃하거나 끄면 이 기기에서 삭제되고, 보관함에는 그대로 남습니다.</small></span></label>
    <label class="check"><input type="checkbox" id="offline-pics"${offPicsOn() ? ' checked' : ''}${offOn() ? '' : ' disabled'}><span>이미지도 함께 저장 <small>데이터와 저장 공간을 더 씁니다</small></span></label>
    <p class="hint-line" id="off-state" role="status"></p>` : ''}
    <h3>앱처럼 쓰기</h3>
    <p class="lead">휴대폰 홈 화면에 추가하면 아이콘을 눌러 주소창 없이 바로 열 수 있습니다.</p>
    <button type="button" class="btn" data-act="${S.installEvt ? 'install-now' : 'install-help'}">${S.installEvt ? '앱 설치' : '홈 화면에 추가하는 방법'}</button>`;
  if (id === 'site') return `    <h3>사이트 주소와 공유 링크</h3>
    <p class="lead">글의 ‘공유’ 링크와 알림이 이 주소로 열립니다. Cloudflare에 연결한 도메인을 입력하세요. 링크를 받은 사람도 로그인해야 글을 열람할 수 있습니다.</p>
    ${siteFormHTML()}
    ${CF ? `<h3>구글 도우미 <small>선택</small></h3>
    <p class="lead">이미지 업로드, 이메일 알림, 드라이브 백업은 구글 계정으로 처리합니다. 설치 안내의 ‘구글 도우미’에 따라 만든 뒤, 웹 앱 URL과 도우미 비밀값을 입력하고 연결하세요.</p>
    <form id="helper-form" class="stack" data-guard novalidate>
      <p class="hint-line" id="helper-state">연결 상태 확인 중…</p>
      <label>웹 앱 URL <small>…/exec 로 끝나는 주소</small><input name="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://script.google.com/macros/s/…/exec"></label>
      <label>도우미 비밀값 <small>도우미의 setup 실행 기록에 나온 값</small><input name="secret" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn">연결</button><button type="button" class="btn" data-act="helper-off" hidden>연결 해제</button></div>
    </form>` : ''}
    ${mediaOn() ? mediaFormHTML() : ''}
    ${CF ? '<h3>버전</h3>\n    <p class="hint-line" id="version-state">버전 확인 중…</p>' : ''}`;
  if (id === 'bot') return `    <p class="lead">글에서 봇을 호출하고 명령을 작성하면 봇이 결과를 답글 멘션합니다. 글을 수정해도 결과는 바뀌지 않습니다.</p>
    <div class="bot-help" id="bot-help">${botHelpHTML(botUser().handle)}</div>
    <form id="bot-form" class="stack" data-guard novalidate>
      <label>봇 아이디 <small>영문·숫자·_ 2~20자. 글에서 @아이디로 호출합니다</small><input name="handle" maxlength="20" autocapitalize="off" spellcheck="false" value="${esc(botUser().handle)}"></label>
      <label>봇 이름 <small>답글에 표시되는 이름, 30자까지</small><input name="name" maxlength="30" value="${esc(botUser().displayName)}"></label>
      <label class="check"><input type="checkbox" name="auto"><span>호출하지 않아도 응답 <small>글에 [2d6] 같은 명령만 작성해도 봇이 응답합니다</small></span></label>
      <fieldset class="fs"><legend>문구 목록 <small>[목록 이름]으로 호출하면 그 목록에서 한 줄을 선택합니다</small></legend>
        <div class="bot-lists" id="bot-lists"></div>
        <button type="button" class="btn" data-bot-add>목록 추가</button>
      </fieldset>
      <p class="form-err" role="alert"></p>
      <div><button class="btn btn-primary" type="submit">자동봇 저장</button></div>
    </form>`;
  if (id === 'gone') return `    <p class="lead">입력한 아이디의 멘션이 글에서 ‘${GONE_LABEL}’로 보입니다. 이 멘션으로 시작하는 가져온 글은 답글로 처리하여 프로필의 [답글] 탭에 표시하고 홈에서는 뺍니다. 글 내용은 바뀌지 않으며, 목록에서 삭제하면 원래대로 보입니다. 멤버 모두에게 적용됩니다.</p>
    <form id="gone-form" class="stack" novalidate>
      <label>삭제된 계정의 아이디 <small>글에 보이는 @ 뒤의 이름</small><input name="name" maxlength="61" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <p class="form-err" role="alert"></p>
      <div><button class="btn btn-primary" type="submit">추가</button></div>
    </form>
    <h3>등록한 아이디</h3>
    <div id="gone-list"></div>`;
  if (id === 'account') return `    ${S.pwTemp ? '<p class="notice-inline" id="pw-temp-note">임시 비밀번호로 로그인했습니다. 현재 비밀번호에 임시 비밀번호를 입력하고 새 비밀번호로 바꿔 주세요.</p>' : ''}
    <h3>비밀번호 변경</h3>
    <form id="pw-form" class="stack" novalidate>
      <label>현재 비밀번호<input name="old" type="password" autocomplete="current-password"></label>
      <label>새 비밀번호 <small>6자 이상</small><input name="pw1" type="password" autocomplete="new-password"></label>
      <label>새 비밀번호 확인<input name="pw2" type="password" autocomplete="new-password"></label>
      <p class="form-err" role="alert"></p>
      <div><button class="btn" type="submit">비밀번호 변경</button></div>
    </form>
    ${CF ? `<h3>비밀번호 찾기 이메일</h3>
    <p class="lead">등록해 두면 로그인 화면의 [비밀번호 찾기]로 임시 비밀번호를 받을 수 있습니다. 알림 이메일과는 별도입니다.</p>
    <form id="recover-form" class="stack" novalidate>
      <p class="hint-line" id="recover-state">등록 상태 확인 중…</p>
      <label>이메일 <small>비워 두고 저장하면 삭제됩니다</small><input name="email" type="email" autocomplete="email" spellcheck="false" placeholder="you@example.com"></label>
      <label>현재 비밀번호<input name="pw" type="password" autocomplete="current-password"></label>
      <p class="form-err" role="alert"></p>
      <div><button class="btn" type="submit">이메일 저장</button></div>
    </form>` : ''}
    <h3>로그아웃</h3>
    <p class="lead">이 기기에서만 로그아웃합니다.</p>
    <button type="button" class="btn btn-danger" data-act="logout">로그아웃</button>
    ${CFG.admin ? `<h3>관리 계정</h3>
    <p class="lead">이 사이트에는 긴급 조치용 관리 계정이 있습니다. 관리 계정은 배포 설정에 넣은 관리 키로만 들어갈 수 있고, 모든 글을 읽고 글을 숨기거나 삭제하며, 비밀번호를 초기화하고 사이트를 잠그며, 사이트 이름·로고·꾸미기와 사이트 설정·플러그인 켜기를 바꿀 수 있습니다. 글을 쓰지는 못합니다.</p>` : ''}`;
  return '';
}
export function renderSettings(el, params) {
  const u = S.me;
  const ob = !!params.onboarding;
  const sec = ob ? null : settingsSec(params.section);
  if (!ob && !sec) {
    el.innerHTML = `<div class="page page-flush">${settingsListHTML()}</div>`;
    return;
  }
  el.innerHTML = `<div class="page">
    ${ob ? '<p class="lead">타임라인에 표시될 이름과 프로필을 설정해 주세요. 설정에서 언제든 변경할 수 있습니다.</p>' : ''}
    ${ob || sec.id === 'profile' ? settingsProfileHTML(u, ob) : settingsBodyHTML(sec.id)}
  </div>`;
  const pf = $('#profile-form', el);
  if (pf) bindProfileForm(pf, ob);
  const pw = $('#pw-form', el);
  if (pw) bindPasswordForm(pw);
  const recoverForm = $('#recover-form', el);
  if (recoverForm) bindRecoverForm(recoverForm);
  const notifyForm = $('#notify-form', el);
  if (notifyForm) bindNotifyForm(notifyForm);
  const siteForm = $('#site-form', el);
  if (siteForm) bindSiteForm(siteForm);
  if ($('#version-state', el)) checkUpdate();
  const helperForm = $('#helper-form', el);
  if (helperForm) bindHelperForm(helperForm);
  const mediaForm = $('#media-form', el);
  if (mediaForm) bindMediaForm(mediaForm);
  const botForm = $('#bot-form', el);
  if (botForm) bindBotForm(botForm);
  const goneForm = $('#gone-form', el);
  if (goneForm) bindGoneForm(goneForm);
  const fast = $('#fast-start', el);
  if (fast) fast.addEventListener('change', () => {
    if (fast.checked) { store.del(K.fastStart); saveSnap(); toast('다음에 열 때 저장된 화면부터 바로 표시합니다.'); }
    else { store.set(K.fastStart, '0'); clearSnap(); toast('빠른 시작을 끄고 이 기기에 저장된 화면을 삭제했습니다.'); }
  });
  const offBox = $('#offline-on', el);
  if (offBox) {
    offPaint();
    offBox.addEventListener('change', () => { offSet(offBox.checked); offPaint(); if (!offBox.checked) toast('오프라인 저장을 끄고 이 기기에 저장한 타래를 삭제했습니다.'); });
    $('#offline-pics', el).addEventListener('change', e => {
      if (e.target.checked) { store.set(K.offlinePics, '1'); offSync(true); toast('저장한 타래의 이미지를 받습니다.'); }
      else { store.del(K.offlinePics); offTx(['pics'], 'readwrite', o => o('pics').clear()).then(offPaint, () => {}); }
    });
  }
  const cwAll = $('#cw-open-all', el);
  if (cwAll) cwAll.addEventListener('change', () => {
    S.cwOpenAll = cwAll.checked;
    if (S.cwOpenAll) store.set(K.cwOpenAll, '1'); else store.del(K.cwOpenAll);
    toast(S.cwOpenAll ? 'CW 글을 펼친 상태로 표시합니다.' : 'CW 글을 접힌 상태로 표시합니다.');
  });
}
