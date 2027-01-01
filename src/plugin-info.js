// 플러그인 제작 정보(plugin.json): 기획자·배포자, 기획·개발 방식, 소스 코드 주소
// 서버(src/plugins.js)와 설치 도구(tools/plugin-get.mjs, tools/build-plugins.mjs)가 함께 씁니다. 리치 lite는 dev/src/Code.gs의 plInfo_·plInfoNeed_가 같은 일을 합니다.
export const MAKING = ['human', 'ai-assisted', 'ai']; // 사람이 직접 / AI 보조 / AI 주도
const SOURCE_RE = /^https:\/\/[^\s"'<>]{1,300}$/;
const clean = v => (typeof v === 'string' ? v : '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 40);

/** 제작 정보만 정리해 돌려줍니다. 없거나 형식이 다른 값은 빈 글자 */
export function pluginInfo(m) {
  const way = v => (MAKING.includes(v) ? v : '');
  return {
    planner: clean(m.planner), publisher: clean(m.publisher), planning: way(m.planning), development: way(m.development),
    source: SOURCE_RE.test(String(m.source || '')) ? String(m.source) : '',
  };
}

/** 새로 설치하거나 업데이트할 때의 검사: 빠졌거나 형식이 다른 항목이 있으면 안내 문구, 없으면 빈 글자 */
export function pluginInfoProblem(m) {
  const i = pluginInfo(m);
  const names = { planner: '기획자(planner)', publisher: '배포자(publisher)', planning: '기획 방식(planning)', development: '개발 방식(development)', source: '소스 코드 주소(source)' };
  const bad = Object.keys(names).filter(k => !i[k]).map(k => names[k]);
  for (const k of ['planner', 'publisher']) if (String(m[k] || '').trim().length > 40) bad.push(names[k] + ' 40자 초과');
  if (!bad.length) return '';
  return `플러그인 설명서(plugin.json)의 제작 정보가 없거나 형식이 맞지 않습니다: ${bad.join(', ')}. 기획·개발 방식은 ${MAKING.join(', ')} 중 하나이고, 소스 코드 주소는 https://로 시작해야 합니다.`;
}
