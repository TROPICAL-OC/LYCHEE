// 타래 화면을 다시 그릴 때 바뀌지 않은 글은 그대로 두는지(dev/src/screen/feed/keep.js). 긴 타래에서 답글 하나에 멈추지 않게 하려는 것입니다
// 빈 DB로 띄운 서버(./reset.sh)에 대고 돌립니다: node ui-thread-keep.js
const { chromium } = require(process.env.PW || '/opt/npm-tools/node_modules/playwright');
const nodeCrypto = require('crypto');
const BASE = process.env.BASE || 'http://127.0.0.1:8787/';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? '통과 ' : '실패 ') + name + (!cond && extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 400) : '')); };
const api = (fn, ...args) => fetch(BASE + 'api', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json()).then(j => { if (!j.ok) throw new Error(j.error); return j.value; });
const signup = async (handle, pw) => { const salt = nodeCrypto.randomBytes(16).toString('base64'); return (await api('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: nodeCrypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('base64') })).token; };
const N = 40;

(async () => {
  const tA = await signup('keep_a', 'pw-keep-a1'), tB = await signup('keep_b', 'pw-keep-b1');
  const ids = [(await api('apiCreatePost', tA, '첫 글', 0, 0, '')).id];
  for (let i = 1; i < N; i++) ids.push((await api('apiCreatePost', i % 2 ? tB : tA, '이어진 글 ' + i, ids[i - 1], 0, '')).id);

  const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const errors = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(t => localStorage.setItem('rp.token', t), tA);
  const P = await ctx.newPage();
  P.on('pageerror', e => errors.push(String(e)));
  P.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await P.goto(BASE);
  await P.waitForSelector('#feed .post');
  await P.evaluate(id => { location.hash = '#/post/' + id; }, ids[N - 1]);
  await P.waitForFunction(n => document.querySelectorAll('#thread-list > .post').length === n, N);
  await P.waitForTimeout(500);

  // 지금 있는 칸에 표를 달아 두고, 다시 그린 뒤 표가 남은 칸을 셉니다
  const tag = () => P.evaluate(() => document.querySelectorAll('#thread-list > .post').forEach(el => { el.tagged = true; }));
  const state = () => P.evaluate(() => Array.from(document.querySelectorAll('#thread-list > .post')).map(el => ({ id: +el.dataset.id, kept: !!el.tagged, text: el.querySelector('.post-main').textContent })));
  const waitText = (id, t) => P.waitForFunction(([i, s]) => { const el = document.querySelector(`#thread-list > .post[data-id="${i}"]`); return el && el.textContent.includes(s); }, [id, t]);
  const inOrder = s => s.every((x, i) => !i || x.id > s[i - 1].id);

  await tag();
  const r1 = await api('apiCreatePost', tB, '상대의 새 답글', ids[N - 1], 0, '');
  await waitText(r1.id, '상대의 새 답글');
  let s = await state();
  check('새 답글: 나머지 글은 모두 그대로', s.length === N + 1 && s.filter(x => x.kept).length === N, s.filter(x => !x.kept));
  check('새 답글은 맨 아래', s[N].id === r1.id && inOrder(s));

  await tag();
  await api('apiEditPost', tB, ids[5], '고친 글', '');
  await waitText(ids[5], '고친 글');
  s = await state();
  check('고친 글만 새로 그림', s.filter(x => !x.kept).map(x => x.id).join() === String(ids[5]) && inOrder(s), s.filter(x => !x.kept).map(x => x.id));

  await tag();
  await api('apiDeletePost', tB, r1.id);
  await P.waitForFunction(id => !document.querySelector(`#thread-list > .post[data-id="${id}"]`), r1.id);
  s = await state();
  check('지운 글만 빠짐', s.length === N && s.every(x => x.kept) && inOrder(s), s.filter(x => !x.kept).map(x => x.id));

  // 화면에서 바로 바뀐 칸(북마크)은 다음에 새로 그려 자료와 어긋나지 않게
  await P.evaluate(id => document.querySelector(`#thread-list > .post[data-id="${id}"] [data-act="bookmark"]`).click(), ids[7]);
  await P.waitForFunction(id => document.querySelector(`#thread-list > .post[data-id="${id}"] [data-act="bookmark"]`).getAttribute('aria-pressed') === 'true', ids[7]);
  await P.evaluate(id => { document.querySelector(`#thread-list > .post[data-id="${id}"] .post-main`).insertAdjacentHTML('beforeend', '<i class="stray">밖에서 넣은 것</i>'); }, ids[9]);
  await tag();
  await api('apiEditPost', tB, ids[5], '또 고친 글', '');
  await waitText(ids[5], '또 고친 글');
  const bm = await P.evaluate(([i, j]) => [document.querySelector(`#thread-list > .post[data-id="${i}"] [data-act="bookmark"]`).getAttribute('aria-pressed'), document.querySelectorAll(`#thread-list > .post[data-id="${j}"] .stray`).length], [ids[7], ids[9]]);
  check('북마크한 글은 다시 그려도 북마크한 모양', bm[0] === 'true', bm);
  check('그린 뒤 안쪽이 바뀐 글은 새로 그림', bm[1] === 0, bm);

  // 바로 위 글과 잇는 선도 그대로
  const lines = await P.evaluate(() => { const a = Array.from(document.querySelectorAll('#thread-list > .post')); return [a.slice(1).every(x => x.classList.contains('ln-top')), a.slice(0, -1).every(x => x.classList.contains('ln-bottom')), a[0].classList.contains('ln-top'), a[a.length - 1].classList.contains('ln-bottom')]; });
  check('잇는 선', lines.join() === 'true,true,false,false', lines);
  check('화면 오류 없음', !errors.length, errors);
  await b.close();
  const bad = results.filter(x => !x).length;
  console.log(`\n${results.length}개 중 ${results.length - bad}개 통과`);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
