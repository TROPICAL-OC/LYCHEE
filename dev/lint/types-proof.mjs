// 타입 검사가 정말로 잡는지 확인합니다. 실행: npm --prefix dev/lint run types:proof
// 코드를 일부러 틀리게 바꾼 사본(메모리에서만)을 하나씩 검사해서, 하나라도 통과하면 실패로 끝납니다. 실제 파일은 고치지 않습니다.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '../..');
const ROW = 'src/posts/row.js', WRITE = 'src/posts/write.js', FEED = 'src/posts/feed.js', SRV = 'src/plugins.js';
const SEND = 'dev/src/screen/compose/send.js', ACT = 'dev/src/screen/post/actions.js', API = 'dev/src/screen/plugins/api.js';
// [설명, 파일, 원래 코드, 틀린 코드]
const WRONG = [
  ['ctx 함수 이름을 바꿈', SRV, '    isMember(', '    isMembers('],
  ['ctx 함수의 반환값을 바꿈', SRV, '    now: () => Date.now(),', '    now: () => new Date(),'],
  ['ctx.kv 함수를 뺌', SRV, '    async getMany(', '    async getAll('],
  ['서버 훅 이름을 틀림', SRV, "runHook(p, 'daily',", "runHook(p, 'everyday',"],
  ['서버 훅에 인자를 빼고 부름', SRV, "runHook(p, 'sharePreview', pluginCtx(c, p.manifest.id), info)", "runHook(p, 'sharePreview', pluginCtx(c, p.manifest.id))"],
  ['서버 훅의 인자 순서를 바꿈', SRV, "runHook(p, 'decoratePosts', pluginCtx(c, id), copies.slice())", "runHook(p, 'decoratePosts', copies.slice(), pluginCtx(c, id))"],
  ['화면 api 함수 이름을 바꿈', API, '    setPostEvent: async', '    setEvent: async'],
  ['화면 api 함수가 아무것도 돌려주지 않음', API, 'applyChanges([], [p]); return p; }', 'applyChanges([], [p]); }'],
  ['글에서 au를 뺌', ROW, ' au: Number(r.au) || 0,', ''],
  ['글의 rootId 이름을 바꿈', ROW, 'rootId:', 'root:'],
  ['글의 createdAt을 글자로 보냄', ROW, /createdAt: Number\(([^)]*)\)/, 'createdAt: String($1)'],
  ['글 쓰기: 답글 대상과 구분을 바꿔 보냄', SEND, '[temp.content, replyTo, replyTo ? 0 : temp.au, temp.cw,', '[temp.content, temp.au, replyTo, temp.cw,'],
  ['글 쓰기: 구분과 CW를 바꿔 보냄', SEND, 'replyTo ? 0 : temp.au, temp.cw,', 'temp.cw, replyTo ? 0 : temp.au,'],
  ['글 쓰기: 로그인 표를 빼고 보냄', SEND, "call('apiCreatePost', S.token, ...args)", "call('apiCreatePost', ...args)"],
  ['글 고치기: 본문과 CW 사이에 사진을 보냄', SEND, 'ctx.editId, text, cw, media === undefined ? null : media', 'ctx.editId, text, media === undefined ? null : media, cw'],
  ['글 고치기: 본문을 빼고 보냄', SEND, "call('apiEditPost', S.token, ctx.editId, text, cw,", "call('apiEditPost', S.token, text, cw,"],
  ['글 지우기: 인자 순서를 바꿈', ACT, "call('apiDeletePost', S.token, id)", "call('apiDeletePost', id, S.token)"],
  ['글 지우기: 번호를 빼고 보냄', ACT, "call('apiDeletePost', S.token, id)", "call('apiDeletePost', S.token)"],
  ['서버 글 고치기: 번호와 본문 순서를 바꿈', WRITE, 'apiEditPost(c, token, postId, content, cw,', 'apiEditPost(c, token, content, postId, cw,'],
  ['서버 글 지우기: 꼭 받아야 하는 인자를 더함', WRITE, 'apiDeletePost(c, token, postId)', 'apiDeletePost(c, token, postId, why)'],
  ['타래 읽기가 글 목록 이름을 바꿔 돌려줌', FEED, 'focusId: postId, posts,', 'focusId: postId, list: posts,'],
];

const cfg = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(HERE, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, HERE);
const cache = new Map();
const base = ts.createCompilerHost(cfg.options);
let prev;
function errors(file, text) {
  const target = file && path.join(ROOT, file);
  const host = {
    ...base,
    getSourceFile(name, opt) {
      if (target && path.resolve(name) === target) return ts.createSourceFile(name, text, opt, true);
      if (!cache.has(name)) cache.set(name, base.getSourceFile(name, opt));
      return cache.get(name);
    },
  };
  prev = ts.createProgram(cfg.fileNames, cfg.options, host, prev);
  return ts.getPreEmitDiagnostics(prev);
}

const clean = errors();
if (clean.length) {
  console.error('지금 코드에 타입 오류가 있습니다. 먼저 npm --prefix dev/lint run types를 확인해 주세요.');
  process.exit(1);
}
let bad = 0;
for (const [what, file, from, to] of WRONG) {
  const src = ts.sys.readFile(path.join(ROOT, file));
  const text = src.replace(from, to);
  if (text === src) { bad++; console.log(`FAIL ${what}: ${file}에서 바꿀 코드를 찾지 못했습니다. 이 목록도 함께 고쳐 주세요.`); continue; }
  const got = errors(file, text);
  const syntax = got.some(d => d.code < 2000);
  if (!got.length || syntax) bad++;
  console.log(`${got.length && !syntax ? 'ok  ' : 'FAIL'} ${what}${syntax ? ' (문법 오류라 시험이 되지 않음)' : got.length ? '' : ' → 검사가 알아채지 못함'}`);
}
console.log(bad ? `\n${bad}개 실패` : `\n틀린 코드 ${WRONG.length}개를 모두 잡음`);
process.exit(bad ? 1 : 0);
