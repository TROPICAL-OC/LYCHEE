// 백업 화면
import { expired } from '../app/auth.js';
import { exportRows } from './export.js';
import { CF } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';

export function renderBackup(el) {
  if (CF) return renderBackupCf(el);
  el.innerHTML = `<div class="page">
    <p class="lead">모든 글은 사이트 관리자의 구글 시트에 암호화하여 저장되어 있습니다. 이곳에서 따로 파일로 받아 두거나 드라이브에 사본을 만들 수 있습니다.</p>
    <h3>파일로 받기</h3>
    <table class="backup-table"><tbody>
      ${exportRows()}
    </tbody></table>
    <p class="result" id="export-result">이곳에서 받는 파일은 바로 읽을 수 있는 형태라 <b>암호화되어 있지 않습니다.</b> 보관할 곳에 주의하세요. 내려받기가 되지 않는 환경이면 ‘드라이브에 저장’을 이용하세요(사이트 관리자의 드라이브 ‘역극 백업’ 폴더).</p>
    <h3>시트 전체 복사</h3>
    <p class="lead">현재 상태의 시트를 ‘역극 백업’ 폴더에 복사합니다. 글은 암호문 그대로 복사되며 암호화 키는 포함되지 않습니다. 이 사본으로 복원할 때는 사이트 관리자가 따로 보관한 키(시트 메뉴 ‘역극 관리 → 암호화 키 보기’)가 필요합니다.</p>
    <button type="button" class="btn btn-primary" data-act="sheet-backup">사본 만들기</button>
    <p class="result" id="sheet-result"></p>
    <h3>마스토돈·트위터 기록 가져오기</h3>
    <p class="lead">마스토돈이나 트위터(X)에서 받은 아카이브 파일로 각자의 지난 역극을 보관함으로 가져올 수 있습니다.</p>
    <button type="button" class="btn" data-act="open-import">가져오기 화면 열기</button>
    <h3>매일 자동 백업</h3>
    <p class="lead">사이트 관리자가 시트를 열고 상단 메뉴 ‘역극 관리 → 매일 자동 백업 켜기’를 한 번 누르면 매일 새벽 사본이 저장됩니다.</p>
  </div>`;
}

/** Cloudflare 서버: 데이터베이스 통째 백업·매일 자동 백업·암호화 키 보기 */
function renderBackupCf(el) {
  el.innerHTML = `<div class="page">
    <p class="lead">모든 글은 Cloudflare 데이터베이스에 암호화하여 저장되어 있습니다. 이곳에서 따로 파일로 받아 두거나 구글 드라이브에 백업할 수 있습니다.</p>
    <h3>파일로 받기</h3>
    <table class="backup-table"><tbody>
      ${exportRows()}
    </tbody></table>
    <p class="result" id="export-result">이곳에서 받는 파일은 바로 읽을 수 있는 형태라 <b>암호화되어 있지 않습니다.</b> 보관할 곳에 주의하세요.</p>
    <h3>데이터베이스 전체 백업</h3>
    <p class="lead">현재 상태 전체를 드라이브의 ‘역극 백업’ 폴더에 저장합니다. 글은 암호화되므로, 복원할 때는 아래 ‘암호화 키’가 필요합니다. 별도 기록해 두세요.</p>
    <button type="button" class="btn btn-primary" data-act="sheet-backup">지금 백업하기</button>
    <p class="result" id="sheet-result"></p>
    <label class="check"><input type="checkbox" id="auto-backup" disabled><span>매일 자동 백업 <small>매일 새벽 3시쯤 드라이브에 저장됩니다</small></span></label>
    <p class="hint-line" id="backup-last"></p>
    <h3>암호화 키</h3>
    <p class="lead">글을 해독할 수 있는 유일한 키입니다. 사이트를 다른 곳으로 옮기거나 백업에서 복원할 때 필요합니다. 비밀번호를 한 번 더 입력하면 표시합니다.</p>
    <form id="key-form" class="row nowrap" novalidate>
      <input name="pw" type="password" autocomplete="current-password" placeholder="내 비밀번호" aria-label="내 비밀번호">
      <button type="submit" class="btn">키 보기</button>
    </form>
    <p class="form-err" id="key-err" role="alert"></p>
    <div id="key-box" hidden><p class="key-text"><code id="key-text"></code></p>
      <button type="button" class="btn" data-act="key-copy">복사</button>
      <p class="hint-line">이 키를 아는 사람은 백업 파일을 읽을 수 있습니다. 비밀번호 관리 앱처럼 안전한 곳에 보관하세요.</p></div>
    <h3>마스토돈·트위터 기록 가져오기</h3>
    <p class="lead">마스토돈이나 트위터(X)에서 받은 아카이브 파일로 각자의 지난 역극을 가져와 홈과 프로필에 원래 쓴 날짜 순서대로 넣을 수 있습니다.</p>
    <button type="button" class="btn" data-act="open-import">가져오기 화면 열기</button>
  </div>`;
  const myView = S.view;
  const auto = $('#auto-backup', el);
  const showInfo = b => {
    auto.checked = !!b.auto;
    auto.disabled = !b.helper;
    const last = $('#backup-last', el);
    last.innerHTML = !b.helper ? '자동 백업은 구글 도우미를 연결한 뒤에 켤 수 있습니다.'
      : b.last ? lastBackupHTML(b.last) : '아직 드라이브에 백업한 적이 없습니다.';
  };
  call('apiBackupInfo', S.token).then(b => { if (S.view === myView) showInfo(b); }).catch(e => handleErr(e, true));
  auto.addEventListener('change', async () => {
    auto.disabled = true;
    try {
      showInfo(await call('apiSetAutoBackup', S.token, auto.checked));
      toast(auto.checked ? '매일 자동 백업을 켰습니다.' : '매일 자동 백업을 껐습니다.');
    } catch (e) { auto.checked = !auto.checked; auto.disabled = false; handleErr(e); }
  });
  $('#key-form', el).addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target.elements;
    const err = $('#key-err', el);
    err.textContent = '';
    try {
      const r = await call('apiShowKey', S.token, f.pw.value);
      f.pw.value = '';
      $('#key-text', el).textContent = r.key;
      $('#key-box', el).hidden = false;
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    }
  });
}

/** 큰 백업은 여러 파일로 나뉩니다(첫 파일 주소만 보여 줌) */
function partsNote(n) { return Number(n) > 1 ? ` 외 ${Number(n) - 1}개 파일(‘역극 백업’ 폴더)` : ''; }
export function lastBackupHTML(l) {
  return `마지막 백업: ${esc(new Date(l.at).toLocaleString('ko-KR'))} — <a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>${partsNote(l.parts)}`;
}
export async function sheetBackup(btn) {
  const out = $('#sheet-result');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = CF ? '백업 중…' : '복사 중…';
  try {
    const r = await call('apiDriveBackup', S.token);
    out.innerHTML = `${CF ? '드라이브에 백업했습니다' : '사본을 만들었습니다'}: <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a>${partsNote(r.parts)}`;
    if (CF) call('apiBackupInfo', S.token).then(b => { const l = $('#backup-last'); if (l && b.last) l.innerHTML = lastBackupHTML(b.last); }).catch(() => {});
  } catch (e) {
    handleErr(e);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}
