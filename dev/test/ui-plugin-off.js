// 끈 코드 플러그인의 꾸밈(CSS)과 화면 코드가 빠지는지(리치): 본체를 가리는 꾸밈, 시작 코드, 다시 켜기
// 시험용 플러그인을 plugins/에 넣고 빈 DB로 띄운 뒤 돌리고, 끝나면 다시 비웁니다: node ui-plugin-off.js
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const nodeCrypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execSync, execFileSync, spawnSync } = require('child_process');
const BASE = 'http://127.0.0.1:8787/';
const WORKER = '/home/claude/rp-cf/worker';
const PDIR = path.join(WORKER, 'plugins');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? '통과 ' : '실패 ') + name + (!cond && extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 300) : '')); };
const api = (fn, ...args) => fetch(BASE + 'api', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json()).then(j => { if (!j.ok) throw new Error(j.error); return j.value; });
const signup = async (handle, pw) => { const salt = nodeCrypto.randomBytes(16).toString('base64'); return (await api('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: nodeCrypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('base64') })).token; };
const cleanPlugins = () => { for (const d of fs.readdirSync(PDIR)) if (d !== 'README.md') fs.rmSync(path.join(PDIR, d), { recursive: true, force: true }); };
const put = (id, client, style) => {
  fs.mkdirSync(path.join(PDIR, id));
  fs.writeFileSync(path.join(PDIR, id, 'plugin.json'), JSON.stringify({ lychee: 1, id, name: id, version: '1', kind: 'code', client: 'client.js', style: 'style.css' }));
  fs.writeFileSync(path.join(PDIR, id, 'client.js'), client);
  fs.writeFileSync(path.join(PDIR, id, 'style.css'), style);
};
const extra = (id, cls) => `lychee.plugin('${id}', api => { (window.ran = window.ran || []).push('${id}'); return { postExtra: () => '<i class="${cls}">자료</i>' }; });`;

(async () => {
  cleanPlugins();
  put('aa-hide', extra('aa-hide', 'aa-x'), 'form.composer { display: none; }\n');
  put('zz-ok', extra('zz-ok', 'zz-x'), '.zz-x { letter-spacing: 3px; }\n@media (min-width: 1px) { .zz-x { word-spacing: 5px; } }\n');
  const bld = spawnSync('node', ['tools/build-plugins.mjs'], { cwd: WORKER, encoding: 'utf8' });
  if (bld.status !== 0) { console.log(bld.stderr); process.exit(1); }
  execFileSync('bash', [__dirname + '/reset.sh'], { stdio: 'ignore' });
  const tA = await signup('johndoe', 'pw-johndoe-1');
  await api('apiCreatePost', tA, '글 하나', 0, 0, '');

  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const P = await b.newPage({ viewport: { width: 1200, height: 900 } });
  const errors = [];
  P.on('pageerror', e => errors.push(String(e)));
  P.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await P.goto(BASE);
  await P.evaluate(t => localStorage.setItem('rp.token', t), tA);
  const open = async () => { await P.reload(); await P.waitForSelector('article.post .zz-x'); };
  const look = () => P.evaluate(() => {
    const seen = s => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; };
    const z = getComputedStyle(document.querySelector('.zz-x'));
    return { composer: seen('form.composer'), hideExtra: !!document.querySelector('.aa-x'), ran: (window.ran || []).slice().sort(), zz: z.letterSpacing + ' ' + z.wordSpacing };
  });
  const until = async f => { for (let i = 0; i < 60; i++) { const v = await look(); if (f(v)) return v; await P.waitForTimeout(250); } return look(); };

  await open();
  let v = await look();
  check('켜져 있을 때: 두 플러그인의 꾸밈과 화면 코드가 모두 동작', !v.composer && v.hideExtra && v.ran.join() === 'aa-hide,zz-ok' && v.zz === '3px 5px', v);
  await api('apiPluginSet', tA, 'aa-hide', false);
  v = await until(x => x.composer && !x.hideExtra);
  check('끄면 열려 있는 화면에서 바로 꾸밈이 빠져 글쓰기 칸이 다시 보임', v.composer && !v.hideExtra && v.zz === '3px 5px', v);
  await open();
  v = await look();
  check('끈 채 다시 열면 화면 코드를 시작하지 않음', v.composer && v.ran.join() === 'zz-ok', v);
  check('켜 둔 플러그인의 꾸밈은 그대로(안쪽 @media 포함)', v.zz === '3px 5px', v);
  await api('apiPluginSet', tA, 'aa-hide', true);
  v = await until(x => !x.composer && x.hideExtra);
  check('다시 켜면 새로 고치지 않아도 꾸밈과 화면 코드가 돌아옴', !v.composer && v.hideExtra && v.ran.join() === 'aa-hide,zz-ok', v);
  check('화면 오류 없음', errors.length === 0, errors);
  await b.close();
})().catch(e => { console.error(e); results.push(false); }).finally(() => {
  cleanPlugins();
  spawnSync('node', ['tools/build-plugins.mjs'], { cwd: WORKER });
  try { execSync('pkill -f "wrangler[ ]dev"'); } catch (e) { /* 이미 꺼짐 */ }
  const pass = results.filter(Boolean).length;
  console.log(`\n${pass}/${results.length} 통과`);
  process.exit(pass === results.length ? 0 : 1);
});
