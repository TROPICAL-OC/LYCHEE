// 되돌리기 확인: 새 버전이 쓰던 데이터베이스를 바로 전 버전의 코드로 열어 읽고 쓰고, 다시 새 버전으로 엽니다
// ./reset.sh && node prev-version.mjs   (바로 전 버전: git의 HEAD^1. PREV_GIT·PREV_REF로 바꿀 수 있음)
import fs from 'fs';
import path from 'path';
import { spawn, execSync, spawnSync } from 'child_process';
import { webcrypto as wc } from 'crypto';

const W = '/home/claude/rp-cf/worker';
const GIT = process.env.PREV_GIT || W, REF = process.env.PREV_REF || 'HEAD^1';
const BASE = 'http://127.0.0.1:8787';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 900) : '')); };
const b64 = u => Buffer.from(u).toString('base64');
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(fn, ...args) { const r = await fetch(BASE + '/api', { method: 'POST', body: JSON.stringify({ fn, args }) }); const j = await r.json(); if (!j.ok) throw new Error(fn + ': ' + j.error); return j.value; }
async function pbkdf2(pw, s, it) { const k = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']); return b64(new Uint8Array(await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(s, 'base64'), iterations: it }, k, 256))); }
async function signup(h, pw) { const salt = b64(wc.getRandomValues(new Uint8Array(16))); return (await call('apiSignup', { handle: h, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: await pbkdf2(pw, salt, 600000) })).token; }
async function login(handle, pw) { const s = await call('apiLoginSalt', { handle }); return (await call('apiLogin', { handle, proof: await pbkdf2(pw, s.salt, s.it) })).token; }

/** 지금 도는 서버를 끄고, dir의 코드로 같은 데이터베이스를 엽니다 */
async function open(dir) {
  try { execSync('pkill -f "wrangler dev"'); } catch (e) { /* 꺼져 있음 */ }
  for (let i = 0; i < 30; i++) { if (!(await fetch(BASE + '/').then(() => true, () => false))) break; await sleep(500); }
  spawn('npx', ['wrangler', 'dev', '-c', '.wrangler-test.toml', '--port', '8787', '--local', '--ip', '127.0.0.1', '--persist-to', W + '/.wrangler/state'], { cwd: dir, stdio: 'ignore', detached: true }).unref();
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await fetch(BASE + '/').then(() => true, () => false)) return; }
  throw new Error('wrangler dev가 뜨지 않았습니다: ' + dir);
}
const ver = dir => /VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(dir, 'src/version.js'), 'utf8'))[1];

// ── 바로 전 버전의 코드 ──
// 저장소의 첫 커밋에는 바로 전 버전이 없으므로 건너뜁니다
if (!process.env.PREV_REF && spawnSync('git', ['-C', GIT, 'rev-parse', '--verify', '-q', REF + '^{commit}']).status !== 0) {
  console.log('바로 전 버전이 없어 건너뜁니다(첫 커밋).');
  process.exit(0);
}
const OLD = fs.mkdtempSync('/tmp/prev-');
execSync(`git -C "${GIT}" archive ${REF} | tar -x -C "${OLD}"`);
fs.symlinkSync(W + '/node_modules', OLD + '/node_modules');
fs.copyFileSync(W + '/.dev.vars', OLD + '/.dev.vars');
fs.writeFileSync(OLD + '/.wrangler-test.toml', fs.readFileSync(OLD + '/wrangler.toml', 'utf8').replace(/^PLUGIN_CATALOG = /m, '# PLUGIN_CATALOG = '));
console.log('새 버전 ' + ver(W) + ', 바로 전 버전 ' + ver(OLD));

// ── 1. 새 버전으로 씀 ──
const tA = await signup('johndoe', 'pw-johndoe-1'), tB = await signup('janedoe', 'pw-janedoe-1');
const au = (await call('apiSaveAu', tA, { name: '다른 구분' })).id;
const root = await call('apiCreatePost', tA, '새 버전의 첫 글', 0, au, '');
const rep = await call('apiCreatePost', tB, '새 버전의 답글', root.id, 0, '경고');
await call('apiEditPost', tB, rep.id, '새 버전에서 고친 답글', '경고');
await call('apiSaveNpc', tA, { name: '상점 주인', handle: 'shop' });
await call('apiLike', tB, root.id, true);
await call('apiBookmark', tA, rep.id, true);
await call('apiSaveThread', tA, root.id, true);
await call('apiSchedulePost', tA, Date.now() + 86400e3, '내일의 글', 0, 0, '');
await call('apiSearch', tA, '고친', {}, 0);
const thread = async t => (await call('apiThread', t, root.id)).posts.map(p => [p.id, p.userId, p.content, p.cw, p.replyToId, p.rootId, p.au, p.likes]);
const before = await thread(tA);

// ── 2. 바로 전 버전으로 읽고 씀 ──
await open(OLD);
check('바로 전 버전: 로그인이 이어지고 같은 타래가 보임', JSON.stringify(await thread(tA)) === JSON.stringify(before), { got: await thread(tA), want: before });
check('바로 전 버전: 새로 로그인', !!(await login('janedoe', 'pw-janedoe-1')));
const boot = await call('apiBootstrap', tA, {});
check('바로 전 버전: 홈·구분·NPC·예약 글', boot.aus.some(a => a.id === au) && boot.npcs.length === 1 && boot.sched.wait === 1, [boot.aus, boot.npcs, boot.sched]);
check('바로 전 버전: 북마크·보관함·검색', (await call('apiBookmarks', tA, null)).posts.length === 1 && (await call('apiSavedThreads', tA, 0, 'desc', 'all')).threads.length === 1 && (await call('apiSearch', tA, '고친', {}, 0)).posts.length === 1);
const p3 = await call('apiCreatePost', tA, '바로 전 버전의 답글', rep.id, 0, '');
await call('apiEditPost', tA, root.id, '바로 전 버전에서 고친 첫 글', '');
check('바로 전 버전: 글쓰기·고치기', p3.id === rep.id + 1 && p3.rootId === root.id, p3);

// ── 3. 다시 새 버전 ──
await open(W);
const after = await thread(tB);
check('다시 새 버전: 바로 전 버전에서 쓴 것까지 보임', after.length === 3 && after[0][2] === '바로 전 버전에서 고친 첫 글' && after[2][2] === '바로 전 버전의 답글' && after[1][2] === '새 버전에서 고친 답글', after);

fs.rmSync(OLD, { recursive: true, force: true });
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} 통과`);
process.exit(ok === results.length ? 0 : 1);
