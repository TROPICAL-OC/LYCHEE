// 리치 본체의 새 버전 알림(GitHub판)
import { CF } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { keepPos } from '../nav/position.js';

export const UPD = { at: 0, v: null };
const UPD_EVERY = 6 * 3600e3;
const updHow = v => (v.how ? `<a class="link-btn" href="${esc(v.how)}" target="_blank" rel="noopener noreferrer">업데이트 방법</a>` : '');
export function updateTipHTML() {
  const v = UPD.v;
  if (!v || !v.newer || store.get(K.updClosed) === v.latest) return '';
  return `<div class="install-tip update-tip" role="status"><span>리치 새 버전(${esc(v.latest)})이 있습니다. 업데이트를 권장합니다.</span>
      ${updHow(v)}
      <button type="button" class="icon-btn" data-act="update-tip-close" aria-label="안내 닫기">✕</button></div>`;
}
function paintUpdate() {
  if (S.view && S.view.name === 'home') {
    const old = $('.update-tip');
    const html = updateTipHTML();
    if (old) old.outerHTML = html;
    else if (html) keepPos(() => $('#view').insertAdjacentHTML('afterbegin', html));
  }
  const st = $('#version-state');
  if (!st || !UPD.at) return;
  const v = UPD.v;
  st.innerHTML = !v ? '버전을 확인하지 못했습니다.'
    : `현재 버전 ${esc(v.current)} · ` + (v.newer ? `새 버전 ${esc(v.latest)} 있음. 업데이트를 권장합니다. ${updHow(v)}` : v.latest ? '최신 버전입니다.' : '원본 저장소의 버전을 확인하지 못했습니다.');
}
export async function checkUpdate() {
  if (!CF || !S.me || (UPD.at && Date.now() - UPD.at < UPD_EVERY)) { paintUpdate(); return; }
  try { UPD.v = await call('apiVersion', S.token); } catch (e) { /* 다음에 다시 확인 */ }
  UPD.at = Date.now();
  if (S.me) paintUpdate();
}
