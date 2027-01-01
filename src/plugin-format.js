// @ts-check
// 플러그인 형식(plugin.json)의 공통 규칙. 서버(src/plugins.js)와 설치·묶기 도구(tools/)가 함께 씁니다.

// 플러그인 형식 번호(plugin.json의 lychee). 플러그인이 쓰는 공통 함수가 늘면 여기서 하나 올립니다. 예전 형식도 그대로 받습니다.
// 2: ctx.line·text·imageUrl·auArg·newId, api.pickAu·auOptions·onSubmit·formError·onUpload·postId (2026년 12월)
// 3: ctx.lastPost, 스킨 write.inline (2026년 12월)
// 4: api.shareImage·shareImageCard (2027년 1월)
// 5: share.imageAction. 공유 창의 [이미지로 공유] 칸과 드래그 단추는 본체가 넣음 (2027년 1월)
export const PLUGIN_FORMAT = 5;
export const formatOk = n => Number.isInteger(n) && n >= 1 && n <= PLUGIN_FORMAT;

/** 플러그인 id(폴더 이름) */
export const ID_RE = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
/** server·client·style에 적는 파일 이름 */
export const FILE_RE = /^[A-Za-z0-9._-]{1,60}\.(m?js|css)$/;
/** server.js가 내보낼 수 있는 훅(함수). api(함수 묶음)와 botCommands(목록)는 따로 */
/** @type {(keyof import('../types/plugin').ServerHooks)[]} */
export const SERVER_HOOKS = ['decoratePosts', 'sharePreview', 'daily', 'botPrepare', 'botCommit'];
