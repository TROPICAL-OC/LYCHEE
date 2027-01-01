// 휴대폰 웹 앱: 글 아래 ⋯ 메뉴, 사진 손동작, 당겨서 새로 받기, 보던 자리, 타래 읽기에서 이미지로 공유,
// 끊긴 채 쓴 글(보관 → 다시 열기 → 한 번만 올라감), 공유받기. 사용: ./reset.sh && node ui-phone.js
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const nodeCrypto = require('crypto');
const { execFileSync } = require('child_process');
const BASE = 'http://127.0.0.1:8787';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? '통과 ' : '실패 ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 300) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(fn, ...args) {
  const j = await (await fetch(BASE + '/api', { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }) })).json();
  if (!j.ok) throw new Error(fn + ': ' + j.error);
  return j.value;
}
async function signup(handle) {
  const salt = nodeCrypto.randomBytes(16);
  const proof = nodeCrypto.pbkdf2Sync('pw-' + handle, salt, 600000, 32, 'sha256').toString('base64');
  return (await api('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt: salt.toString('base64'), it: 600000, proof })).token;
}
const timeline = async t => (await api('apiTimeline', t, null, null)).posts;

(async () => {
  const A = await signup('johndoe'), B = await signup('janedoe');

  // 서버: 같은 표(nonce)로 다시 보낸 글
  const nonce = nodeCrypto.randomBytes(16).toString('hex');
  const send = (t, text) => api('apiCreatePost', t, text, 0, 0, '', null, null, null, nonce);
  const p1 = await send(A, '한 번만'), p2 = await send(A, '한 번만');
  check('같은 표로 다시 보내면 먼저 올라간 글', p1.id === p2.id && p2.content === '한 번만');
  const nonce2 = nodeCrypto.randomBytes(16).toString('hex');
  const many = await Promise.all([1, 2, 3, 4].map(() => api('apiCreatePost', A, '동시에', 0, 0, '', null, null, null, nonce2)));
  check('동시에 여러 번 와도 한 글', new Set(many.map(x => x.id)).size === 1 && (await timeline(A)).filter(x => x.content === '동시에').length === 1);
  check('다른 사람의 표와는 따로', (await send(B, '다른 사람')).id !== p1.id);

  // 쓴 시간을 옮겨 둠(목록의 시간 표시 확인용)
  const ago3h = Date.now() - 3 * 3600e3 - 60e3, old = new Date(2020, 11, 3, 9, 5).getTime();
  const sql = `UPDATE posts SET created_at = CASE id WHEN ${Number(p1.id)} THEN ${ago3h} ELSE ${old} END WHERE id IN (${Number(p1.id)}, ${Number(many[0].id)})`;
  execFileSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '-c', '.wrangler-test.toml', '--command', sql], { cwd: '/home/claude/rp-cf/worker', stdio: 'ignore' });

  for (let i = 0; i < 60; i++) await api('apiCreatePost', i % 2 ? A : B, `글 ${i}\n둘째 줄`, 0, 0, '');
  const root = await api('apiCreatePost', A, '“오늘은 여기까지 하죠.” 목소리가 낮게 깔렸다.\n**대답은 없었다.**', 0, 0, '');
  await api('apiCreatePost', B, '그는 찻잔을 내려놓았다.\n' + '창밖으로 비가 내리고 있었다.\n'.repeat(160), root.id, 0, '');

  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'allow' });
  await cx.addInitScript(t => { try { if (!localStorage.getItem('rp.token')) localStorage.setItem('rp.token', t); } catch (e) { /* 빈 화면 */ } navigator.canShare = () => true; window.shared = []; navigator.share = async d => { window.shared.push(d.files.map(f => [f.type, f.size])); }; }, A);
  let page = await cx.newPage();
  const errors = [];
  page.on('pageerror', e => { if (!/localStorage/.test(e.message)) errors.push(e.message); });
  await page.goto(BASE);
  await page.waitForSelector('#feed .post');
  await sleep(1500);
  const cdp = await cx.newCDPSession(page);
  const touch = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const drag = async (x, y, X, Y) => { await touch('touchStart', [x, y]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [x + (X - x) * i / 8, y + (Y - y) * i / 8]); await sleep(16); } await touch('touchEnd'); };
  const tap = async (x, y) => { await touch('touchStart', [x, y]); await touch('touchEnd'); };

  // ⋯ 메뉴
  const sizes = await page.$$eval('#feed > .post:nth-child(-n+4) .post-actions button', a => a.filter(b => b.offsetHeight).map(b => b.offsetHeight));
  check('글 아래 단추 높이 44px 이상', sizes.length && sizes.every(h => h >= 44), sizes);
  await page.tap(`#feed > .post[data-id="${root.id}"] [data-act="post-menu"]`);
  await sleep(300);
  check('⋯에 글 복사·공유·수정·삭제', (await page.$$eval('.post-menu .au-menu-acts button', a => a.map(b => b.innerText.trim()))).join() === '글 복사,공유,수정,삭제');
  await page.goBack();
  await sleep(300);
  check('뒤로 가기로 메뉴만 닫힘', !await page.$('.au-menu') && !!await page.$('#feed'));

  // 당겨서 새로 받기, 보던 자리
  let polls = 0;
  page.on('request', r => { if (/apiPoll/.test(r.postData() || '')) polls++; });
  await drag(200, 200, 205, 430);
  await sleep(900);
  check('맨 위에서 당기면 새로 받음', polls >= 1, polls);
  const top = () => page.evaluate(() => { const y = document.querySelector('.topbar').getBoundingClientRect().bottom; const e = [...document.querySelectorAll('#feed > .post')].find(x => x.offsetHeight && x.getBoundingClientRect().bottom > y + 4); return e && [e.dataset.id, Math.round(e.getBoundingClientRect().top)]; });
  await page.evaluate(() => scrollTo(0, 2200));
  await sleep(700);
  const at = await top();
  await page.evaluate(() => document.querySelector('.tabbar [data-nav="notifs"]').click());
  await sleep(500);
  await page.evaluate(() => document.querySelector('.tabbar [data-nav="home"]').click());
  await sleep(500);
  const now = await top();
  check('다른 탭에 다녀와도 보던 자리', now[0] === at[0] && Math.abs(now[1] - at[1]) <= 3, [at, now]);

  // 타래 읽기: 고른 글을 이미지로
  await page.evaluate(id => { location.hash = '#/post/' + id; }, root.id);
  await sleep(1000);
  await page.evaluate(() => document.querySelector('[data-act="read-book"]').click());
  await page.waitForSelector('.reader .rd-post');
  await sleep(500);
  const pick = (a, z) => page.evaluate(([a, z]) => { const p = [...document.querySelectorAll('.rd-p:not(.rd-gap)')]; const r = document.createRange(); r.setStart(p[a], 0); const e = p[z < 0 ? p.length + z : z]; r.setEnd(e, e.childNodes.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, [a, z]);
  const pages = () => page.$$eval('.oxs-stage canvas', a => a.map(c => [c.width, c.height]));
  const sig = () => page.$$eval('.oxs-stage canvas', a => a.map(c => c.toDataURL().length + c.toDataURL().slice(-400)).join());
  const changed = async f => { const was = await sig(); await f(); for (let i = 0; i < 60 && (await sig()) === was; i++) await sleep(100); return (await sig()) !== was; };
  await pick(0, 1);
  await sleep(300);
  check('글자를 고르면 [이미지로 공유]', await page.$eval('.rd-pick', e => !e.hidden));
  await page.tap('[data-rd="pick-share"]');
  await page.waitForSelector('.oxs-stage canvas');
  check('타래 읽기 위에 이미지로 공유 창이 열림', await page.evaluate(() => { const r = document.querySelector('.oxs-stage').getBoundingClientRect(); return !!document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.oxs'); }));
  let shots = await pages();
  check('짧은 글은 한 장(1080×1080)', shots.length === 1 && shots[0].join() === '1080,1080', shots);
  await page.tap('.oxs-tab[data-tab="frame"]');
  check('날짜·시간은 처음에 꺼짐', await page.$$eval('[data-show="date"], [data-show="time"]', a => a.length === 2 && a.every(i => !i.checked)));
  check('날짜와 시간을 따로 넣음', await changed(() => page.check('[data-show="time"]')) && await changed(() => page.check('[data-show="date"]')) && await changed(() => page.uncheck('[data-show="time"]')));
  check('사이트 표시: 로고·없음', await changed(() => page.tap('[data-site="logo"]')) && await page.$eval('.oxs-note', e => e.hidden) && await changed(() => page.tap('[data-site="none"]')));
  await page.tap('[data-x="share"]');
  await page.waitForFunction(() => window.shared.length, null, { timeout: 15000 });
  const shared = await page.evaluate(() => window.shared);
  check('공유 창에 PNG', shared.length === 1 && shared[0][0][0] === 'image/png' && shared[0][0][1] > 3000, shared);
  await page.goBack();
  await sleep(300);
  check('닫으면 읽던 화면으로', await page.evaluate(() => document.querySelector('#modal').hidden && !!document.querySelector('.reader')));
  await pick(0, -1);
  await sleep(300);
  await page.tap('[data-rd="pick-share"]');
  await page.waitForSelector('.oxs-stage canvas');
  shots = await pages();
  check('여러 글·긴 글은 여러 장으로', shots.length > 1 && shots.length <= 10 && /장으로/.test(await page.textContent('.oxs-note')), [shots, await page.textContent('.oxs-note')]);
  await page.tap('.oxs-tab[data-tab="frame"]');
  check('고른 모양을 기억', await page.$eval('[data-show="date"]', e => e.checked) && await page.$eval('[data-show="time"]', e => !e.checked) && await page.$eval('[data-site="none"]', e => e.getAttribute('aria-pressed') === 'true'));
  await page.goBack();
  await sleep(200);
  await page.goBack();
  await sleep(300);

  // 플러그인 없이도 글에서 이미지로 공유: 본문에서 고르면 뜨는 단추, 공유 창의 칸
  await page.evaluate(id => { const t = document.querySelector(`.post[data-id="${id}"] .post-text`); const r = document.createRange(); r.selectNodeContents(t); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }, root.id);
  await page.waitForSelector('.share-fab:not([hidden])');
  await page.tap('.share-fab');
  await page.waitForSelector('.oxs-stage canvas');
  check('본문에서 고르면 그 부분으로 이미지로 공유', /대답은 없었다/.test(await page.$eval('.oxs-src .oxs-mark', e => e.textContent)) && await page.$eval('.share-fab', e => e.hidden));
  await page.goBack();
  await sleep(300);
  await page.$eval(`[data-act="share"][data-id="${root.id}"]`, e => e.click());
  await page.tap('[data-share-image]');
  await page.waitForSelector('.oxs-stage canvas');
  check('공유 창에서 이미지로 공유(더한 단추 없음)', await page.$$eval('[data-act-i]', a => a.length === 0));
  await page.goBack();
  await sleep(300);

  // 큰 따옴표: 글이 괄호나 따옴표로 시작해도 늘 나옴
  const mark = async text => { // 왼쪽 위 따옴표 자리에 그려진 점의 수
    const p = await api('apiCreatePost', A, text, 0, 0, '');
    await page.evaluate(id => { location.hash = '#/post/' + id; }, p.id);
    await page.waitForSelector(`.post[data-id="${p.id}"] .post-text`);
    await page.$eval(`[data-act="share"][data-id="${p.id}"]`, e => e.click());
    await page.tap('[data-share-image]');
    await page.waitForSelector('.oxs-stage canvas');
    const n = await page.$eval('.oxs-stage canvas', c => { const k = c.width / 1080, d = c.getContext('2d').getImageData(100 * k, 80 * k, 120 * k, 95 * k).data; let m = 0; for (let i = 4; i < d.length; i += 4) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 20) m++; return m; });
    await page.goBack();
    await sleep(300);
    return n;
  };
  const marks = [await mark('(문이 닫혔다.) 그는 걸음을 멈췄다.'), await mark('“문을 닫아 주세요.” 그가 말했다.'), await mark('「문을 닫아 주세요.」 그가 말했다.')];
  check('큰 따옴표는 괄호나 따옴표로 시작하는 글에도 나옴', marks.every(n => n > 300), marks);

  // 글의 작성 시간
  const timeOf = async id => { await page.evaluate(x => { location.hash = '#/post/' + x; }, id); await page.waitForSelector(`.post[data-id="${id}"] .post-head time`); return page.$eval(`.post[data-id="${id}"] .post-head time`, e => e.textContent); };
  const d3 = new Date(ago3h), hm = [d3.getHours(), d3.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
  const times = [await timeOf(p1.id), await timeOf(many[0].id)];
  check('글에 작성 시간(시:분)', times[0] === `3시간 전 · ${hm}` && times[1] === '2020. 12. 3. 09:05', times);

  // 끊긴 채 쓴 글
  await page.evaluate(() => { location.hash = '#/'; });
  await sleep(500);
  const write = async text => {
    await page.evaluate(() => document.querySelector('.tabbar [data-act="compose"], [data-act="compose"]').click());
    await sleep(350);
    await page.fill('#modal textarea', text);
    await page.evaluate(() => document.querySelector('#modal .composer').requestSubmit());
    await sleep(500);
  };
  const waiting = () => page.$$eval('#feed .post.is-pending', a => a.map(e => e.innerText).filter(t => /연결되면 보냅니다/.test(t)).length);
  await cx.setOffline(true);
  await write('끊긴 글 하나');
  await write('끊긴 글 둘');
  check('끊기면 기다리는 글로 남음', await waiting() === 2);
  await page.close();
  page = await cx.newPage();
  await page.goto(BASE);
  await sleep(2000);
  check('껐다 켜도 남음', await waiting() === 2);
  await cx.setOffline(false);
  await sleep(5000);
  let tl = (await timeline(B)).filter(x => /^끊긴 글/.test(x.content)).map(x => x.content);
  check('연결되면 쓴 순서대로 한 번씩', tl.join() === '끊긴 글 둘,끊긴 글 하나', tl);
  let cut = true;
  await cx.route('**/api', async r => { if (cut && /apiCreatePost/.test(r.request().postData() || '')) { cut = false; await r.fetch(); await r.abort(); } else await r.continue(); });
  await write('답을 못 받은 글');
  await sleep(5000);
  tl = (await timeline(B)).filter(x => x.content === '답을 못 받은 글');
  check('답을 못 받아 다시 보내도 한 번만', !cut && tl.length === 1, tl.length);
  await cx.unroute('**/api');

  // 다른 앱에서 공유받기
  await page.evaluate(() => {
    const f = document.createElement('form');
    f.method = 'POST'; f.action = './share'; f.enctype = 'multipart/form-data';
    [['title', '기사'], ['text', 'https://example.com/a'], ['url', 'https://example.com/a']].forEach(([k, v]) => { const i = document.createElement('input'); i.name = k; i.value = v; f.append(i); });
    document.body.append(f);
    setTimeout(() => f.submit());
  });
  await sleep(3500);
  check('공유받은 내용으로 새 글 창', await page.evaluate(() => { const t = document.querySelector('#modal textarea'); return !!t && t.value === '기사\nhttps://example.com/a' && !/share/.test(location.href); }));

  // 단추가 많은 글도 화면보다 넓어지지 않음(넓어지면 맨 아래 탭 줄까지 따라 길어짐)
  await api('apiSaveThread', A, root.id, true);
  await api('apiSaveThreadNote', A, root.id, '긴 제목 ' + '가나다라'.repeat(12), '메모');
  await page.goto(BASE + '/#/archive');
  await page.reload();
  await page.waitForSelector('#alist .post');
  for (const w of [320, 360, 390]) {
    await page.setViewportSize({ width: w, height: 844 });
    await sleep(300);
    const r = await page.evaluate(() => [document.documentElement.scrollWidth, Math.round(document.querySelector('.tabbar').getBoundingClientRect().width), Math.max(...Array.from(document.querySelectorAll('#alist .post-actions button'), b => Math.round(b.getBoundingClientRect().right)))]);
    check(`보관함이 화면(${w})보다 넓지 않음`, r.every(x => x <= w), r);
  }

  check('화면 오류 없음', !errors.length, errors);
  await browser.close();
  console.log(`${results.filter(Boolean).length}/${results.length}`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
