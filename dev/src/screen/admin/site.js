// 관리 화면: 사이트 설정, 계정, 잠금
import { admFail, admRender } from './admin.js';
import { admLoadPosts } from './posts.js';
import { refreshPublic } from '../app/pwa.js';
import { lastBackupHTML } from '../backup/view.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg } from '../core/rpc.js';
import { ADM, S } from '../core/state.js';
import { esc } from '../core/text.js';
import { fmtDate, fullTime, relTime } from '../core/time.js';
import { handleErr, toast } from '../core/ui.js';
import { avatar } from '../post/avatar.js';
import { bindSiteForm, siteFormHTML } from '../settings/site-url.js';
import { bindMediaForm, mediaFormHTML } from '../settings/storage.js';
import { applyTheme } from '../theme/apply.js';
import { renderThemeEditor } from '../theme/editor.js';
import { shownTheme } from '../theme/mine.js';
import { SAFE_URL } from '../theme/presets.js';
import { confirmBox } from '../ui/modal.js';

// 서버는 관리 토큰을 확인한 뒤 같은 기능을 '관리 계정'으로 부릅니다(rpc의 ADMIN_SITE_FNS → apiAdminSite)
export function admSampleUid() { const u = ADM.st && (ADM.st.users || [])[0]; return u ? u.id : 1; }
export function admSiteHTML() {
  return `<section class="adm-sec adm-site" id="adm-site" aria-labelledby="adm-site-h">
      <h2 id="adm-site-h">사이트 설정</h2>
      <p class="hint-line">두 사람이 [사이트 관리]·[설정 → 사이트]·[플러그인]에서 바꾸는 사이트 전체 설정입니다. 사이트를 잠가 두어도 바꿀 수 있습니다.</p>
      <div id="adm-site-body"><div class="loading">불러오는 중…</div></div>
    </section>`;
}
function admBrandHTML() {
  const t = S.theme || {};
  const logo = t.logoUrl && SAFE_URL.test(t.logoUrl) ? `<img class="adm-logo" src="${esc(t.logoUrl)}" alt="" referrerpolicy="no-referrer">` : '';
  return `<div class="adm-brand">${logo}<div><b>${esc(t.siteTitle || CFG.title)}</b><small>${t.siteTitle ? '' : '사이트 이름을 정하지 않아 기본 이름이 보입니다. '}${logo ? '로고 있음' : '로고 없음'} · 기본 꾸미기 ${t.preset === 'auto' || !t.preset ? '자동' : '지정함'}</small></div></div>`;
}
function admPluginsHTML(r) {
  const rows = [].concat(
    (r.code || []).map(p => ({ id: p.id, name: p.name, version: p.version, on: p.on, kind: '코드형' })),
    (r.data || []).map(p => ({ id: p.id, name: p.name, version: p.version, on: p.on, kind: '설정형' })));
  if (!rows.length) return '<p class="hint-line">설치한 플러그인이 없습니다.</p>';
  return `<ul class="adm-plugins">${rows.map(p => `<li><label class="check"><input type="checkbox" data-adm-plugin="${esc(p.id)}"${p.on ? ' checked' : ''}><span>${esc(p.name)} <small>${p.kind}${p.version ? ' · ' + esc(p.version) : ''}</small></span></label></li>`).join('')}</ul>`;
}
export async function admLoadSite() {
  const box = $('#adm-site-body');
  if (!box) return;
  let backup, plugins;
  try {
    await refreshPublic();
    [backup, plugins, S.media] = await Promise.all([call('apiBackupInfo', ADM.token), call('apiPlugins', ADM.token), call('apiMediaInfo', ADM.token).catch(() => null)]);
  } catch (e) {
    if (!admFail(e) && $('#adm-site-body')) $('#adm-site-body').innerHTML = `<p class="form-err">${esc(errMsg(e))}</p>`;
    return;
  }
  if (!box.isConnected) return;
  box.innerHTML = `<h3>사이트 이름·로고·기본 꾸미기</h3>
      <div id="adm-brand">${admBrandHTML()}</div>
      <p class="hint-line">로그인 화면과, 꾸미기를 따로 정하지 않은 사람에게 보이는 기본 꾸미기입니다. 추가한 글꼴도 이곳에서 관리합니다.</p>
      <div class="row"><button type="button" class="btn" data-adm="site-theme">사이트 꾸미기 열기</button></div>
    <h3>사이트 주소와 공유 링크</h3>
      <p class="lead">글의 ‘공유’ 링크와 알림이 이 주소로 열립니다.</p>
      ${siteFormHTML()}
    ${S.media ? mediaFormHTML() : ''}
    <h3>자동 백업</h3>
      <label class="check"><input type="checkbox" id="adm-auto-backup"><span>매일 자동 백업 <small>매일 새벽 3시쯤 드라이브의 ‘역극 백업’ 폴더에 저장됩니다</small></span></label>
      <p class="hint-line" id="adm-backup-last"></p>
    <h3>플러그인</h3>
      <p class="hint-line">끄면 두 사람 모두에게서 바로 멈춥니다. 설치·삭제·업데이트는 두 사람의 [플러그인] 화면(코드형은 GitHub 저장소의 Actions)에서 합니다.</p>
      <div id="adm-plugins">${admPluginsHTML(plugins)}</div>`;
  bindSiteForm($('#site-form', box));
  const mf = $('#media-form', box);
  if (mf) bindMediaForm(mf);
  const auto = $('#adm-auto-backup', box);
  const showBackup = b => {
    auto.checked = !!b.auto;
    auto.disabled = !b.helper;
    $('#adm-backup-last', box).innerHTML = !b.helper ? '자동 백업은 구글 도우미를 연결한 뒤에 켤 수 있습니다(두 사람의 설정 → 사이트).'
      : b.last ? lastBackupHTML(b.last) : '아직 드라이브에 백업한 적이 없습니다.';
  };
  showBackup(backup);
  auto.addEventListener('change', async () => {
    auto.disabled = true;
    try {
      showBackup(await call('apiSetAutoBackup', ADM.token, auto.checked));
      toast(auto.checked ? '매일 자동 백업을 켰습니다.' : '매일 자동 백업을 껐습니다.');
    } catch (e) { auto.checked = !auto.checked; auto.disabled = false; handleErr(e); }
  });
  $('#adm-plugins', box).addEventListener('change', async e => {
    const cb = e.target.closest('[data-adm-plugin]');
    if (!cb) return;
    const name = cb.closest('label').querySelector('span').firstChild.textContent.trim();
    cb.disabled = true;
    try {
      $('#adm-plugins', box).innerHTML = admPluginsHTML(await call('apiPluginSet', ADM.token, cb.dataset.admPlugin, cb.checked));
      toast(`‘${name}’ 플러그인을 ${cb.checked ? '켰습니다' : '껐습니다'}.`);
    } catch (ex) { cb.checked = !cb.checked; cb.disabled = false; handleErr(ex); }
  });
}
/** 사이트 꾸미기: 두 사람의 [사이트 관리]와 같은 편집기를 관리 화면 안에 띄움 */
export function admThemeView() {
  ADM.themeOpen = true;
  (ADM.st.users || []).forEach(u => { if (!S.users.has(u.id)) S.users.set(u.id, u); }); // 미리 보기 글의 이름·이미지
  $('#admin-body').innerHTML = `<div class="adm-theme">
      <div class="row adm-thread-head"><button type="button" class="btn" data-adm="theme-back">관리 화면으로</button><h2 class="adm-theme-h">사이트 꾸미기</h2></div>
      <div id="adm-theme-box"></div>
    </div>`;
  renderThemeEditor($('#adm-theme-box'), 'site');
  window.scrollTo(0, 0);
}
export async function admThemeBack() {
  if (S.themeDirty && !(await confirmBox('저장하지 않은 변경 사항이 있습니다. 저장하지 않고 관리 화면으로 돌아가시겠습니까?', '돌아가기'))) return;
  ADM.themeOpen = false;
  S.themeDraft = null;
  S.themeDirty = false;
  S.themeMode = '';
  applyTheme(shownTheme());
  admRender();
  admLoadPosts(true);
}
export function admCountLine() {
  const c = ADM.st.counts || {};
  const el = $('#adm-count');
  if (el) el.textContent = `보이는 글 ${(c.posts || 0).toLocaleString('ko-KR')}개${c.hidden ? `, 숨긴 글 ${c.hidden.toLocaleString('ko-KR')}개` : ''}`;
}
export function admLockHTML() {
  const at = ADM.st.locked;
  return `<section class="adm-sec adm-lock${at ? ' is-locked' : ''}" id="adm-lock" aria-labelledby="adm-lock-h">
      <h2 id="adm-lock-h">사이트 잠금</h2>
      <p class="adm-state">${at ? `<b>잠겨 있습니다.</b> ${esc(fullTime(at))}부터` : '<b>열려 있습니다.</b>'}</p>
      <p class="hint-line">잠그면 두 사람 모두 글을 읽을 수만 있습니다. 새 글·수정·삭제·가입·설정 변경이 막히고, 두 사람의 화면 위에 잠금 안내가 나옵니다.</p>
      <div class="row"><button type="button" class="btn${at ? ' btn-primary' : ' btn-danger'}" data-adm="lock">${at ? '잠금 풀기' : '사이트 잠그기'}</button></div>
    </section>`;
}
export function admUsersHTML() {
  const list = ADM.st.users || [];
  if (!list.length) return '<li class="adm-empty">아직 만든 계정이 없습니다.</li>';
  return list.map(u => `<li class="adm-user" style="--c:${esc(u.color)}">
      ${avatar(u)}
      <div class="adm-u-main"><p class="adm-u-name"><strong>${esc(u.displayName)}</strong> <span class="handle">@${esc(u.handle)}</span>${u.pwTemp ? ' <span class="adm-tag">임시 비밀번호 사용 중</span>' : ''}</p>
        <p class="adm-u-meta"><span>가입 ${esc(fmtDate(u.createdAt))}</span><span>${u.sessions ? `로그인한 기기 ${u.sessions}곳(마지막 로그인 ${esc(relTime(u.lastLogin))})` : '로그인한 기기 없음'}</span></p></div>
      <div class="row adm-u-acts">
        <button type="button" class="btn" data-adm="temp-pw" data-uid="${u.id}">임시 비밀번호 만들기</button>
        <button type="button" class="btn" data-adm="logout-user" data-uid="${u.id}"${u.sessions ? '' : ' disabled'}>모든 기기에서 로그아웃</button>
      </div></li>`).join('');
}
