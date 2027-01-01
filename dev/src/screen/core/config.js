// 설정값과 서버 종류: 이 화면이 어디에서 열렸고 어느 서버(Cloudflare Worker·Apps Script)와 통신하는지

export const CFG = Object.assign({
  title: '리치 lite', maxPost: 5000, pageSize: 40, pollMs: 2000, pollHiddenMs: 0,
  needInvite: true, maxAccounts: 2, colors: ['#c8456b', '#2f78b7'], maxAus: 30, importMax: 10000,
}, window.APP_CONFIG || {});

// 화면이 열린 곳: 구글 주소(Apps Script가 화면까지 보여 줌) 또는 따로 올린 사이트(Cloudflare Pages 등, config.js)
export const SITE = window.RP_SITE || null;
export const GAS = !!(window.google && google.script && google.script.run);
export const STATIC = !GAS && !!(SITE && SITE.api);
// 서버 종류: Cloudflare Worker(backend: 'cf') 또는 Apps Script(…/exec)
export const CF = STATIC && (SITE.backend === 'cf' || (SITE.backend !== 'gas' && !/\/exec\/?$/.test(String(SITE.api)) && !/^https:\/\/script\.google\.com\//.test(String(SITE.api))));
// api: '/' 이면 화면과 서버가 같은 주소(Cloudflare Worker 하나로 설치한 경우)
export const API_BASE = CF ? (SITE.api === '/' ? location.origin : String(SITE.api).replace(/\/+$/, '')) : '';
export const API_OK = STATIC && !/여기에/.test(String(SITE.api)) && (CF ? /^(?:https:\/\/[^\s/?#]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)(?:\/[^\s?#]*)?$/.test(API_BASE)
  : (/^https:\/\/script\.google\.com\/(?:a\/[^/]+\/)?macros\/s\/[\w-]{20,}\/exec\/?$/.test(SITE.api) ||
  /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(SITE.api)));
export const API_HINT = CF ? 'config.js의 서버 주소(api)와 Worker 배포를 확인하세요' : 'config.js의 Apps Script 주소와 배포 설정을 확인하세요';
