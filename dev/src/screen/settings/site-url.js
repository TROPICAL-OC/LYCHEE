// 사이트 주소 저장
import { expired } from '../app/auth.js';
import { CF, CFG, SITE, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { toast } from '../core/ui.js';
import { formSaved } from '../ui/unsaved.js';

export function siteFormHTML() {
  const fixedBy = CFG.siteFixed ? (CF ? '서버 설정(wrangler.toml)의 SITE_URL' : 'Code.gs의 CONFIG.SITE_URL') : (STATIC && SITE.siteUrl ? 'site/config.js의 siteUrl' : '');
  const off = fixedBy ? ' disabled' : '';
  const hint = fixedBy
    ? `${fixedBy}로 지정되어 있어 이곳에서는 변경할 수 없습니다.`
    : (CFG.siteUrl ? '' : '아직 저장된 주소가 없어 현재 열린 주소로 링크를 만듭니다. ') + '저장하면 그 주소에 이 사이트가 올라가 있는지 먼저 확인합니다. 비워 두고 저장하면 삭제됩니다.';
  return `<form id="site-form" class="row nowrap" data-guard novalidate>
      <input name="url" value="${esc(CFG.siteUrl || '')}" placeholder="https://rp.example.com" spellcheck="false" autocapitalize="off" inputmode="url" aria-label="사이트 주소"${off}>
      <button type="submit" class="btn"${off}>저장</button>
    </form>
    <p class="form-err" role="alert" id="site-err"></p>
    <p class="hint-line">${esc(hint)}</p>`;
}
export function bindSiteForm(form) {
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#site-err');
    const btn = $('[type=submit]', form);
    err.textContent = '';
    btn.disabled = true;
    btn.textContent = '확인 중…';
    try {
      const cfg = await call('apiSaveSiteUrl', S.token, form.elements.url.value);
      Object.assign(CFG, cfg);
      form.elements.url.value = CFG.siteUrl || '';
      formSaved(form);
      toast(CFG.siteUrl ? '사이트 주소를 저장했습니다. 공유 링크와 알림이 이 주소로 열립니다.' : '사이트 주소를 삭제했습니다.');
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    } finally {
      btn.disabled = false;
      btn.textContent = '저장';
    }
  });
}
