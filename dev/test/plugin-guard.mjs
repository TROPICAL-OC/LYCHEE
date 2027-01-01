// 고장 난 코드 플러그인에도 본체가 버티는지(리치): 끝나지 않는 훅, 보낼 수 없는 자료, 본문 바꾸기, 화면 코드·꾸밈의 문법 오류
// 시험용 플러그인을 plugins/에 넣고 서버를 새로 띄운 뒤, 끝나면 다시 비웁니다: node plugin-guard.mjs
import nodeCrypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execSync, spawnSync } from 'child_process';

const WORKER = '/home/claude/rp-cf/worker';
const PDIR = path.join(WORKER, 'plugins');
const BASE = 'http://127.0.0.1:8787';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 500) : '')); };
async function call(fn, ...args) {
  const j = await (await fetch(BASE + '/api', { method: 'POST', body: JSON.stringify({ fn, args }), signal: AbortSignal.timeout(20000) })).json();
  if (!j.ok) throw new Error(j.error);
  return j.value;
}
const timed = async f => { const t = Date.now(); const value = await f(); return { value, ms: Date.now() - t }; };
const signup = async (handle, pw) => {
  const salt = nodeCrypto.randomBytes(16).toString('base64');
  return (await call('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: nodeCrypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('base64') })).token;
};
const cleanPlugins = () => { for (const d of fs.readdirSync(PDIR)) if (d !== 'README.md') fs.rmSync(path.join(PDIR, d), { recursive: true, force: true }); };
const build = () => spawnSync('node', ['tools/build-plugins.mjs'], { cwd: WORKER, encoding: 'utf8' });
const put = (id, files) => {
  const m = { lychee: 1, id, name: id, version: '1', kind: 'code' };
  for (const [k, f] of [['server', 'server.js'], ['client', 'client.js'], ['style', 'style.css']]) if (files[k] != null) m[k] = f;
  fs.rmSync(path.join(PDIR, id), { recursive: true, force: true });
  fs.mkdirSync(path.join(PDIR, id));
  fs.writeFileSync(path.join(PDIR, id, 'plugin.json'), JSON.stringify(m));
  for (const [k, f] of [['server', 'server.js'], ['client', 'client.js'], ['style', 'style.css']]) if (files[k] != null) fs.writeFileSync(path.join(PDIR, id, f), files[k]);
};

try {
  cleanPlugins();
  // ── 묶기: 배포 전에 멈춤 ──
  const bad = (what, files, re) => {
    put('bad-one', files);
    const r = build();
    check('묶기: ' + what, r.status !== 0 && re.test(r.stderr), r.stderr || r.stdout);
  };
  bad('client.js 문법 오류면 멈추고 줄 번호를 알림', { client: "lychee.plugin('x', api => ({\n  postExtra() { return ''; },\n}) ;; );\n" }, /plugins\/bad-one\/client\.js에 문법 오류가 있습니다\(3번째 줄\)/);
  bad('style.css에 닫지 않은 중괄호', { style: '.a { color: red;\n' }, /style\.css: 닫지 않은 중괄호/);
  bad('style.css에 남는 닫는 중괄호', { style: '.a { color: red; } }\n' }, /여는 중괄호/);
  bad('style.css에 닫지 않은 주석', { style: '.a { color: red; }\n/* 메모\n' }, /닫지 않은 주석/);
  bad('style.css에 닫지 않은 따옴표', { style: '.a::before { content: "가; }\n' }, /닫지 않은 따옴표/);
  bad('botPrepare가 함수가 아니면 멈춤', { server: 'export default { botPrepare: 1 };' }, /botPrepare는 함수여야/);
  put('bad-one', { style: '.a::before { content: "}{ \\" /*"; } /* { */\n.b { background: url(data:image/svg+xml;utf8,<svg%20a=\'}\'>); }\n@media (width > 1px) { .c { color: red; } }\n', client: "// 실행 중 오류는 그 플러그인만 빠짐\nthrow new Error('x');\n" });
  check('묶기: 글자·주석·주소 안의 괄호는 세지 않음', build().status === 0);
  cleanPlugins();

  // ── 서버 ──
  const ext = v => `export default { decoratePosts(ctx, posts) { posts.forEach(p => ctx.setExt(p, ${v})); } };`;
  put('aa-hang', { server: "export default { decoratePosts() { return new Promise(() => {}); }, botPrepare() { return new Promise(() => {}); }, botCommands: [{ pattern: /\\[멈춤\\]/, run: () => '멈춤 → 답' }] };" });
  put('ab-loop', { server: 'export default { decoratePosts(ctx, posts) { posts.forEach(p => { const a = {}; a.a = a; ctx.setExt(p, a); }); } };' });
  put('ac-big', { server: ext('10n') });
  put('ad-edit', { server: "export default { decoratePosts(ctx, posts) { posts.forEach(p => { p.content = '바뀐 본문'; p.mentions.push(99); p.ext = { 'zz-ok': '가로챔', 'ad-edit': 1 }; }); posts.length = 0; } };" });
  put('zz-ok', { server: ext("{ hi: '안녕' }") });
  const r = build();
  check('묶기 성공', r.status === 0, r.stderr);
  execSync('bash /home/claude/rp-cf/test/reset.sh', { stdio: 'ignore' });
  const A = await signup('johndoe', 'pw-a');
  const p1 = await timed(() => call('apiCreatePost', A, '본문 하나', 0, 0, ''));
  check('글쓰기는 기다리지 않음', p1.ms < 2500, p1.ms);
  const boot = await timed(() => call('apiBootstrap', A, {}));
  const post = boot.value.posts.find(p => p.id === p1.value.id);
  check('첫 화면이 시간제한 안에 열림', boot.ms < 6000 && !!post, boot.ms);
  check('본문·멘션은 플러그인이 바꾸지 못함', post.content === '본문 하나' && !post.mentions.includes(99), post);
  check('정상 플러그인의 자료는 붙고, 다른 플러그인이 가로채지 못함', post.ext && post.ext['zz-ok'].hi === '안녕' && post.ext['ad-edit'] === 1, post.ext);
  check('보낼 수 없는 자료만 빠짐', !('ab-loop' in post.ext) && !('ac-big' in post.ext) && !('aa-hang' in post.ext), post.ext);
  const th = await timed(() => call('apiThread', A, post.id));
  check('타래도 열림', th.ms < 6000 && th.value.posts.length === 1, th.ms);
  const bot = await timed(() => call('apiCreatePost', A, '@bot [2d6] [멈춤]', 0, 0, ''));
  check('botPrepare가 끝나지 않아도 글과 봇 답글이 올라감', bot.ms < 9000 && /^2d6 → /.test(bot.value.bot && bot.value.bot.content), bot);
  await call('apiPluginSet', A, 'aa-hang', false);
  const fast = await timed(() => call('apiBootstrap', A, {}));
  check('끄면 바로 빨라짐', fast.ms < 2500, fast.ms);
} finally {
  cleanPlugins();
  build();
  try { execSync('pkill -f "wrangler[ ]dev"'); } catch (e) { /* 이미 꺼짐 */ }
}
const pass = results.filter(Boolean).length;
console.log(`\n${pass}/${results.length} 통과`);
process.exit(pass === results.length ? 0 : 1);
