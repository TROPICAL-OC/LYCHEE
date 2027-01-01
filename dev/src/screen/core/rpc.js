// @ts-check
// 서버 호출과 오류 문구
import { API_BASE, API_HINT, CF, GAS, SITE, STATIC } from './config.js';
import { PW_PREP } from './password.js';
import { ADM } from './state.js';

/** @type {import('../../../../types/server').Call} */
export async function call(fn, ...args) {
  /** @type {any[]} */
  let send = args;
  if (CF && CF_DO[fn]) return CF_DO[fn](...send);
  if (CF && PW_PREP[fn]) send = await PW_PREP[fn](...send);
  return rpc(fn, ...send);
}
/** 관리 계정 화면에서 쓰는 사이트 설정 기능(서버 index.js의 ADMIN_SITE_FNS와 같음): 관리 토큰으로 apiAdminSite를 거쳐 부름 */
const ADMIN_SITE_FNS = new Set(['apiSaveTheme', 'apiFontPut', 'apiFontAdd', 'apiFontRemove', 'apiLogoImage', 'apiSetBrandIcons', 'apiHelperTicket', 'apiSaveSiteUrl', 'apiMediaInfo', 'apiSetMediaStore', 'apiBackupInfo', 'apiSetAutoBackup', 'apiPlugins', 'apiPluginSet']);
export function rpc(fn, ...args) {
  if (CF && ADM.on && ADM.token && ADMIN_SITE_FNS.has(fn)) { args = [ADM.token, fn, args.slice(1)]; fn = 'apiAdminSite'; }
  if (GAS) {
    return new Promise((resolve, reject) => {
      // @ts-ignore Apps Script가 주는 전역
      google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[fn](...args);
    });
  }
  if (!STATIC) return Promise.reject(new Error('config.js에 서버 주소(api)를 입력해 주세요.'));
  // text/plain으로 보내야 브라우저가 사전 확인(OPTIONS) 없이 바로 보냅니다(Apps Script는 OPTIONS에 답하지 않음)
  return fetch(CF ? API_BASE + '/api' : SITE.api, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ fn, args }), redirect: 'follow', credentials: 'omit', cache: 'no-store',
  }).catch(() => { throw new Error('NetworkError: Failed to fetch'); })
    .then(r => {
      if (!r.ok) throw new Error('NetworkError: HTTP ' + r.status);
      return r.json().catch(() => { throw new Error(CF ? '서버 응답을 읽지 못했습니다. ' + API_HINT + '.' : '서버 응답을 읽지 못했습니다. Apps Script를 웹 앱(모든 사용자)으로 배포했는지 확인하세요.'); });
    })
    .then(r => {
      if (r && r.ok) return r.value;
      throw new Error((r && r.error) || '알 수 없는 오류가 발생했습니다.');
    });
}
export function rawMsg(e) { return (e && e.message) || String(e || ''); }
/** 서버에 닿지 못했거나(끊김·시간 초과·서버 장애) 다른 화면(와이파이 로그인 등)이 답한 것: 나중에 다시 하면 됨 */
export function isNetErr(e) { return /NetworkError|HTTP 0|Failed to fetch|서버 응답을 읽지 못했습니다/i.test(rawMsg(e)); }
export function isAuthErr(e) { return rawMsg(e).indexOf('AUTH|') >= 0; }
export function errMsg(e) {
  const m = rawMsg(e);
  if (/NetworkError|HTTP 0|Connection failure|Failed to fetch/i.test(m)) return '서버에 연결하지 못했습니다. 잠시 후 다시 시도하세요.';
  return m.replace(/^(?:(?:Exception|Error|ScriptError|TypeError)\s*:\s*)+/i, '').replace(/^AUTH\|/, '') || '알 수 없는 오류가 발생했습니다.';
}

// ───────────── Cloudflare 서버에서 방식이 다른 호출 ─────────────
// 사진·백업 파일은 서버를 거치지 않고 구글 도우미로 바로(서버는 서명한 허가증만 줌), 내보내기는 나눠 받기
/** full: 도우미의 답 전체({ value, receipt … }). 아니면 value만 */
export async function helperPost(t, extra, full) {
  const r = await fetch(t.url, {
    method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, redirect: 'follow', credentials: 'omit', cache: 'no-store',
    body: JSON.stringify(Object.assign({ kind: t.kind, ts: t.ts, data: t.data, sig: t.sig }, extra)),
  }).catch(() => { throw new Error('구글 도우미에 연결하지 못했습니다. 잠시 후 다시 시도하세요.'); });
  const j = await r.json().catch(() => null);
  if (!j) throw new Error('구글 도우미의 응답을 읽지 못했습니다. 도우미를 웹 앱(모든 사용자)으로 배포했는지 확인하세요.');
  if (!j.ok) throw new Error(j.error || '구글 도우미에서 오류가 발생했습니다.');
  return full ? j : j.value;
}
/** @type {Record<string, (...args: any[]) => Promise<any>>} */
const CF_DO = {
  async apiUploadImage(token, dataUrl, kind) {
    const t = await rpc('apiHelperTicket', token, 'image', { kind });
    return helperPost(t, { image: dataUrl });
  },
  async apiSaveBackupFile(token, name, content, mime) {
    const t = await rpc('apiHelperTicket', token, 'file', {});
    return helperPost(t, { name, content, mime });
  },
  async apiExport(token) {
    let out = null, cursor = null;
    for (let i = 0; i < 1000; i++) {
      const pg = await rpc('apiExportPage', token, cursor);
      if (!out) out = { site: pg.site, exportedAt: pg.exportedAt, users: pg.users, aus: pg.aus, posts: [] };
      out.posts = out.posts.concat(pg.posts);
      cursor = pg.next;
      if (!cursor) break;
    }
    return out;
  },
};
