// 저장하지 않은 내용 지키기와 확인 창: 창 닫기(바깥·Esc·✕·뒤로 가기), 글자 끌어 고르기, 화면 이동, 확인 창 초점, 창 안의 초점, 안내 문구, 휴대폰 단추 크기
// TRPG 시트·연표·일기장 플러그인을 넣어 묶고 빈 DB로 띄운 뒤 돌리고, 끝나면 다시 비웁니다: node ui-unsaved.js
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const nodeCrypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const BASE = 'http://127.0.0.1:8787/';
const WORKER = '/home/claude/rp-cf/worker';
const PDIR = path.join(WORKER, 'plugins');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? '통과 ' : '실패 ') + name + (!cond && extra !== undefined ? '  ' + JSON.stringify(extra).slice(0, 400) : '')); };
const clean = () => { for (const d of fs.readdirSync(PDIR)) if (d !== 'README.md') fs.rmSync(path.join(PDIR, d), { recursive: true, force: true }); };
const api = (fn, ...args) => fetch(BASE + 'api', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json()).then(j => { if (!j.ok) throw new Error(fn + ': ' + j.error); return j.value; });
const signup = async (handle, pw) => { const salt = nodeCrypto.randomBytes(16).toString('base64'); return (await api('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: nodeCrypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('base64') })).token; };

(async () => {
  let b, exit = 1;
  try {
    clean();
    for (const p of ['trpg-sheet', 'timeline', 'diary']) fs.cpSync('/home/claude/lychee-plugins/plugins/' + p, path.join(PDIR, p), { recursive: true });
    execSync('node tools/build-plugins.mjs', { cwd: WORKER, stdio: 'ignore' });
    execSync('./reset.sh', { cwd: '/home/claude/rp-cf/test', stdio: 'ignore' });
    const tA = await signup('johndoe', 'pw-johndoe-1');
    const au = (await api('apiSaveAu', tA, { name: '구분1' })).id;
    const post = await api('apiCreatePost', tA, '원문', 0, au, '');
    b = await chromium.launch({ args: ['--no-sandbox'] });
    const errors = [];
    const open = async o => {
      const c = await b.newContext(o);
      await c.addInitScript(t => localStorage.setItem('rp.token', t), tA);
      const p = await c.newPage();
      p.setDefaultTimeout(8000);
      p.on('pageerror', e => errors.push(String(e)));
      await p.goto(BASE); await p.waitForSelector('#feed .post');
      return p;
    };
    const D = await open({ viewport: { width: 1200, height: 900 } });
    const EDIT = '#modal textarea[name=content]', ASK = '#modal .confirm';
    const nav = async (p, h) => { await p.evaluate(x => { location.hash = '#/' + x; }, h); await p.waitForTimeout(400); };
    const editText = async p => { await p.click('[data-act=edit]'); await p.fill(EDIT, '고치던 내용'); };
    const yes = p => p.click(ASK + ' [data-c="1"]'), no = p => p.click(ASK + ' [data-c="0"]');

    // ── 글 수정 창 ──
    await nav(D, 'post/' + post.id);
    await D.waitForSelector('[data-act=edit]');
    await D.click('[data-act=edit]');
    await D.keyboard.press('Escape');
    check('고친 것이 없으면 묻지 않고 닫힘', await D.isHidden('#modal'));
    check('닫으면 초점이 [수정] 단추로 돌아감', await D.evaluate(() => document.activeElement.dataset.act === 'edit'));
    await editText(D);
    await D.keyboard.press('Escape');
    check('Esc: 닫기 전에 확인', /저장하지 않은 내용이 있습니다.*닫으시겠습니까\?/.test(await D.textContent(ASK)));
    check('확인 창의 초점은 취소 쪽', await D.evaluate(() => document.activeElement.dataset.c === '0'));
    await no(D);
    check('계속 작성: 내용이 그대로, 확인 창만 닫힘', (await D.inputValue(EDIT)) === '고치던 내용' && !(await D.$(ASK)));
    await D.mouse.click(5, 5);
    check('바깥 누름: 닫기 전에 확인', await D.isVisible(ASK));
    await D.keyboard.press('Escape');
    check('확인 창에서 Esc: 확인 창만 닫힘', !(await D.$(ASK)) && (await D.inputValue(EDIT)) === '고치던 내용');
    const r = await D.locator(EDIT).boundingBox();
    await D.mouse.move(r.x + 60, r.y + 12); await D.mouse.down(); await D.mouse.move(20, r.y + 12, { steps: 5 }); await D.mouse.up();
    check('글자를 끌어 고르다 바깥에서 떼도 창은 그대로', await D.isVisible(EDIT) && !(await D.$(ASK)));
    let out = 0;
    for (let i = 0; i < 25; i++) { await D.keyboard.press('Tab'); if (await D.evaluate(() => !document.activeElement.closest('#modal'))) out++; }
    await D.keyboard.press('Shift+Tab');
    check('Tab은 창 안에서만 돎', out === 0 && await D.evaluate(() => !!document.activeElement.closest('#modal')), out);
    check('창에 이름이 있음', await D.evaluate(() => document.getElementById(document.querySelector('.modal-card').getAttribute('aria-labelledby')).textContent) === '글 수정');
    await D.click('#modal .modal-head [data-act=close]');
    await yes(D);
    check('[닫기]를 고르면 창도 닫힘', await D.isHidden('#modal'));
    await editText(D);
    await D.click('#modal [type=submit]');
    await D.waitForFunction(() => document.querySelector('#modal').hidden);
    check('저장하면 묻지 않음', /수정했습니다/.test(await D.textContent('#toast')));

    // ── 삭제 확인 ──
    await D.focus('[data-act=delete]');
    await D.keyboard.press('Enter');
    await D.waitForSelector(ASK);
    check('삭제 확인: 되돌릴 수 없음을 알리고 위험 모양', /삭제하시겠습니까\? 되돌릴 수 없습니다/.test(await D.textContent(ASK)) && await D.$eval(ASK + ' [data-c="1"]', e => e.classList.contains('btn-danger') && !e.classList.contains('btn-primary')));
    await D.keyboard.press('Enter');
    await D.waitForTimeout(300);
    check('Enter를 두 번 눌러도 지워지지 않음', await D.isHidden('#modal') && await D.isVisible('[data-act=delete]'));

    // ── 새 글: 초안이 남으므로 묻지 않음 ──
    await D.click('.rail-write');
    await D.fill(EDIT, '초안');
    await D.keyboard.press('Escape');
    check('새 글은 묻지 않고 초안을 남김', await D.isHidden('#modal'));
    await D.click('.rail-write');
    check('초안이 그대로', (await D.inputValue(EDIT)) === '초안');
    await D.keyboard.press('Escape');

    // ── 화면 이동 ──
    await nav(D, 'settings/profile');
    await D.fill('#profile-form [name=bio]', '저장 전 소개');
    await D.click('.rail [data-nav=home]');
    check('프로필을 저장하지 않고 옮기면 확인', /이동하시겠습니까\?/.test(await D.textContent(ASK)));
    await no(D);
    check('계속 작성: 화면과 내용이 그대로', (await D.inputValue('#profile-form [name=bio]')) === '저장 전 소개');
    await D.goBack(); await D.waitForSelector(ASK);
    check('브라우저 뒤로 가기도 확인하고 주소는 그대로', /settings\/profile/.test(D.url()));
    await no(D);
    await D.click('#profile-form [type=submit]');
    await D.waitForFunction(() => /프로필을 저장했습니다/.test(document.querySelector('#toast').textContent));
    await D.click('.rail [data-nav=home]');
    check('저장한 뒤에는 묻지 않음', !(await D.$(ASK)) && (await D.textContent('#view-title')) === '홈');
    await nav(D, 'theme');
    await D.waitForSelector('#theme-form');
    await D.locator('#theme-form button', { hasText: '라일락' }).first().click();
    await D.click('.rail [data-nav=home]');
    check('꾸미기도 나가기 전에 확인', await D.isVisible(ASK));
    await yes(D);
    check('이동을 고르면 이동', (await D.textContent('#view-title')) === '홈');

    // ── 플러그인 창 ──
    await nav(D, 'x/trpg-sheet/sheets');
    await D.locator('#view button', { hasText: '시트 만들기' }).first().click();
    await D.fill('[name=items]', '힘 50');
    await D.click('.ts-form [type=submit]');
    await D.locator('#view button', { hasText: '시트 수정' }).first().click();
    await D.fill('[name=palette]', '고치던 팔레트');
    await D.click('[data-ts=delete]');
    await no(D);
    check('시트 삭제를 취소하면 고치던 내용이 남음', (await D.inputValue('[name=palette]')) === '고치던 팔레트');
    await D.locator('.ts-form button', { hasText: '취소' }).click();
    check('시트 [취소]도 확인', await D.isVisible(ASK));
    await yes(D);
    await D.locator('#view button', { hasText: '시트 수정' }).first().click();
    await D.click('[data-ts=delete]'); await yes(D);
    await D.waitForFunction(() => /시트를 삭제했습니다/.test(document.querySelector('#toast').textContent));
    check('시트 삭제를 확인하면 창이 닫히고 지워짐', await D.isHidden('#modal'));
    await nav(D, 'x/timeline/list/' + au);
    await D.locator('#view button', { hasText: '사건 추가' }).click();
    await D.fill('.tl-form [name=title]', '사건1');
    await D.keyboard.press('Escape');
    check('연표: 닫기 전에 확인', await D.isVisible(ASK));
    await yes(D);
    await nav(D, 'x/diary/list/' + au);
    await D.locator('#view button', { hasText: '일기 쓰기' }).click();
    await D.fill('.diary-form [name=title]', '제목1');
    await D.keyboard.press('Escape');
    check('일기는 묻지 않고 기기에 남김', await D.isHidden('#modal') && /쓰던 일기를/.test(await D.textContent('#toast')));

    // ── 휴대폰 ──
    const M = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await M.locator('#feed .post-text').first().tap();
    await M.waitForSelector('.thread-au');
    const openEdit = async () => { await M.locator('.post [data-act=post-menu]').first().tap(); await M.locator('[data-act=edit]:visible').first().tap(); await M.waitForSelector(EDIT); };
    await openEdit();
    await M.fill(EDIT, '휴대폰에서 고치던 내용');
    const url = M.url();
    await M.goBack(); await M.waitForSelector(ASK);
    check('휴대폰 뒤로 가기: 닫기 전에 확인', (await M.inputValue(EDIT)) === '휴대폰에서 고치던 내용' && M.url() === url);
    await M.goBack(); await M.waitForTimeout(400);
    check('확인 창에서 한 번 더 뒤로: 확인 창만 닫힘', !(await M.$(ASK)) && (await M.inputValue(EDIT)) === '휴대폰에서 고치던 내용');
    await M.goBack(); await M.waitForSelector(ASK); await yes(M);
    check('[닫기]를 고르면 창이 닫히고 같은 화면', await M.isHidden('#modal') && await M.isVisible('.thread-au'));
    await M.goBack(); await M.waitForTimeout(500);
    check('그다음 뒤로 가기는 앞 화면으로', (await M.textContent('#view-title')) === '홈');
    await nav(M, 'post/' + post.id);
    const hit = sel => M.$$eval(sel, els => els.filter(e => e.offsetParent).map(e => {
      const q = e.getBoundingClientRect(), x = q.left + q.width / 2, on = y => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
      let t = q.top + q.height / 2, u = t; if (!on(t)) return 0;
      while (on(t - 1)) t--; while (on(u + 1)) u++;
      return Math.round(u - t + 1);
    }));
    const h1 = await hit('.thread-au .link-btn');
    check('타래 위 단추는 누르는 자리가 40px 이상', h1.length > 1 && h1.every(x => x >= 40), h1);
    await nav(M, 'aus');
    const h2 = await hit('.au-card .link-btn');
    check('구분 카드 단추도 40px 이상', h2.length > 2 && h2.every(x => x >= 40), h2);

    // ── 안내 문구 ──
    await nav(M, 'post/' + post.id);
    await M.context().setOffline(true);
    await M.locator('[data-act=like]:visible').first().tap();
    await M.waitForSelector('#toast.is-bad:not([hidden])');
    const tw = await M.$eval('#toast', e => e.getBoundingClientRect().height);
    check('오류 안내는 모양이 다르고 휴대폰에서 두 줄 안', tw < 70, tw);
    const bw = await M.$eval('#toast', e => { const c = getComputedStyle(e); return [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth]; });
    check('오류 안내의 테두리는 네 변이 같은 굵기', new Set(bw).size === 1 && bw[0] !== '0px', bw);
    if (process.env.SHOT) await M.screenshot({ path: process.env.SHOT });
    await M.waitForTimeout(3500);
    check('오류 안내는 3.5초 뒤에도 보임', await M.isVisible('#toast'));
    await M.tap('#toast');
    check('누르면 닫힘', await M.isHidden('#toast'));
    await M.context().setOffline(false);

    // ── 흐린 글자 ──
    const ratio = p => p.evaluate(() => {
      const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
      return Math.min(...['--surface', '--sunk'].map(n => { const a = lum(g('--faint')), c = lum(g(n)); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05); }));
    });
    const N = await open({ viewport: { width: 1000, height: 800 }, colorScheme: 'dark' });
    const c1 = await ratio(D), c2 = await ratio(N);
    check('시각·안내 글자의 명암비 4.5 이상(밝게·어둡게)', c1 >= 4.5 && c2 >= 4.5, [c1, c2]);

    check('화면 오류 없음', errors.length === 0, errors);
    const ok = results.filter(Boolean).length;
    console.log(`${ok}/${results.length} 통과`);
    exit = ok === results.length ? 0 : 1;
  } catch (e) { console.error('CRASH', e); } finally {
    if (b) await b.close();
    clean();
    try { execSync('node tools/build-plugins.mjs', { cwd: WORKER, stdio: 'ignore' }); } catch (e) { /* 다음 시험이 다시 묶음 */ }
  }
  process.exit(exit);
})();
