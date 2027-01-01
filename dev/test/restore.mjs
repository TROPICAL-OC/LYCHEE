// 통째 백업 → 빈 데이터베이스에 되살리기(tools/restore.mjs) → 새 서버에서 읽기·검색·타래·답글 확인
// BKPART=4000 ./reset.sh && node restore.mjs   (되살린 사이트는 8788번에 따로 띄웁니다)
import fs from 'fs';
import http from 'http';
import path from 'path';
import zlib from 'zlib';
import { spawn, spawnSync } from 'child_process';
import { webcrypto as wc } from 'crypto';

const A = 'http://127.0.0.1:8787', B = 'http://127.0.0.1:8788';
const W = '/home/claude/rp-cf/worker';
const TMP = fs.mkdtempSync('/tmp/restore-');
const STATE = path.join(TMP, 'state'), BK = path.join(TMP, 'backup');
fs.mkdirSync(BK);
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 900) : '')); };
const b64 = u => Buffer.from(u).toString('base64');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let BASE = A;
async function call(fn, ...args) { const r = await fetch(BASE + '/api', { method: 'POST', body: JSON.stringify({ fn, args }) }); const j = await r.json(); if (!j.ok) throw new Error(fn + ': ' + j.error); return j.value; }
async function pbkdf2(pw, s, it) { const k = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']); return b64(new Uint8Array(await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(s, 'base64'), iterations: it }, k, 256))); }
async function signup(h, pw) { const salt = b64(wc.getRandomValues(new Uint8Array(16))); return call('apiSignup', { handle: h, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: await pbkdf2(pw, salt, 600000) }); }
async function login(handle, pw) { const s = await call('apiLoginSalt', { handle }); return (await call('apiLogin', { handle, proof: await pbkdf2(pw, s.salt, s.it) })).token; }

let during = null; // 백업 파일을 저장하는 사이에 할 일
// ── 구글 도우미 흉내(ping과 파일 저장만) ──
const helper = http.createServer((req, res) => {
  const ch = [];
  req.on('data', c => ch.push(c));
  req.on('end', async () => {
    const b = JSON.parse(Buffer.concat(ch)), d = JSON.parse(b.data);
    let value = { v: 2 };
    if (b.kind === 'file' && during) await during();
    if (b.kind === 'file') { fs.writeFileSync(path.join(BK, d.name), Buffer.from(d.content, 'base64')); value = { name: d.name, url: 'https://drive.test/' + encodeURIComponent(d.name) }; }
    res.end(JSON.stringify({ ok: true, value }));
  });
}).listen(9911, '127.0.0.1');

// ── 1. 원래 사이트에 자료 ──
const tA = (await signup('johndoe', 'pw-johndoe-1')).token;
const tB = (await signup('janedoe', 'pw-janedoe-1')).token;
const au = (await call('apiSaveAu', tA, { name: "따옴표'와 \"큰따옴표\"" })).id;
const root = await call('apiCreatePost', tA, '타래의 첫 글; -- 주석 모양', 0, au, '');
const r1 = await call('apiCreatePost', tB, '@johndoe 첫 답글\n둘째 줄 🙂', root.id, 0, '경고 문구');
const r2 = await call('apiCreatePost', tA, "답글의 답글 '인용'", r1.id, 0, '');
const long = await call('apiCreatePost', tB, '긴글' + '가나다라마'.repeat(900) + '끝', 0, 0, '');
const gone = await call('apiCreatePost', tA, '지울 글', root.id, 0, '');
await call('apiDeletePost', tA, gone.id);
await call('apiEditPost', tA, r2.id, "고친 답글 '인용' 찾을낱말", '');
const npc = await call('apiSaveNpc', tA, { name: '상점 주인', handle: 'shop' });
await call('apiLike', tB, root.id, true);
await call('apiBookmark', tA, r1.id, true);
await call('apiPinPost', tB, long.id, true);
await call('apiSaveThread', tA, root.id, true);
await call('apiSaveThreadNote', tA, root.id, '보관 제목', '메모');
await call('apiSchedulePost', tA, Date.now() + 86400e3, '내일의 글', 0, 0, '');
const X = 'https://rp.social/users/johndoe';
await call('apiImportMastodon', tA, { actorUri: X }, [
  { uri: X + '/statuses/1', createdAt: 1700000000000, content: '가져온 첫 글', replyUri: '', mentions: [], visibility: 'public' },
  { uri: X + '/statuses/2', createdAt: 1700000100000, content: '가져온 답글', replyUri: X + '/statuses/1', mentions: [], visibility: 'public' }]);
await call('apiImportFinish', tA);
// 암호화하는 칸을 되도록 모두 채웁니다(checkKey의 SEALED에 빠진 칸이 있으면 되살리기가 멈춤)
await call('apiUpdateProfile', tA, { displayName: '존', bio: '소개', avatarUrl: 'https://img.test/a.png', headerUrl: 'https://img.test/h.png', color: '#8456c2', fields: [{ name: '항목', value: '내용' }] });
await call('apiSaveAuProfile', tA, au, { name: '구분 이름' });
await call('apiCreatePost', tA, '장소가 있는 글', 0, 0, '', [{ u: 'https://lh3.googleusercontent.com/d/testimage1', w: 10, h: 10 }], { name: '이번만', color: '#333333' }, { title: '사건', place: '장소', year: 2020, month: 1, day: 2 });
await call('apiSaveNotify', tA, {});
{
  const k = await wc.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  await call('apiSavePush', tA, { endpoint: 'http://127.0.0.1:9/push', keys: { p256dh: Buffer.from(await wc.subtle.exportKey('raw', k.publicKey)).toString('base64url'), auth: Buffer.from(wc.getRandomValues(new Uint8Array(16))).toString('base64url') } }, '시험');
}
await call('apiSaveBot', tA, { handle: 'robot', name: '봇', color: '#333333', lists: [] });
await call('apiSetGone', tA, 'someone@rp.social', true);
for (let i = 0; i < 12; i++) await call('apiCreatePost', i % 2 ? tA : tB, '이어 쓴 글 ' + i, r2.id, 0, '');
// D1 문장 하나의 한도(100KB)를 넘는 값
const bigText = "긴 값 'BEGIN TRANSACTION' 🙂;\n".repeat(9000);
const sql = (state, q) => JSON.parse(spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '-c', '.wrangler-test.toml', ...(state ? ['--persist-to', state] : []), '--json', ...(q.length > 50000 ? ['--file', (fs.writeFileSync(TMP + '/q.sql', q), TMP + '/q.sql')] : ['--command', q])], { cwd: W, encoding: 'utf8', maxBuffer: 1e9 }).stdout)[0].results;
const key = (await call('apiShowKey', tA, await pbkdf2('pw-johndoe-1', (await call('apiLoginSalt', { handle: 'johndoe' })).salt, 600000))).key;
await call('apiSetHelper', tA, 'http://127.0.0.1:9911/exec', 'h'.repeat(40));
// 파일을 나눠 저장하는 사이에 바뀐 것도 백업에 들어가야 합니다: 예약 글이 올라감, 글 고침·지움, 북마크, 보관함 메모
const S0 = await call('apiSchedulePost', tA, Date.now() + 86400e3, '백업하는 사이에 올라간 글', 0, 0, '');
const sid = S0.item.id;
const mid = await call('apiCreatePost', tA, '백업하는 사이에 지울 글', root.id, 0, '');
let moved;
during = async () => {
  during = null;
  moved = (await call('apiPublishScheduled', tA, sid)).post;
  await call('apiDeletePost', tA, mid.id);
  await call('apiEditPost', tB, long.id, '백업하는 사이에 고친 글', '');
  await call('apiBookmark', tB, root.id, true);
  await call('apiSaveThreadNote', tA, root.id, '백업하는 사이에 바꾼 제목', '메모');
};
const bk = await call('apiDriveBackup', tA);
const load = f => JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(BK, f))));
const files = fs.readdirSync(BK).sort((a, b) => load(a).part - load(b).part);
const save = (dir, f, j) => { fs.mkdirSync(path.join(TMP, dir), { recursive: true }); fs.writeFileSync(path.join(TMP, dir, f), zlib.gzipSync(JSON.stringify(j))); };
check('백업: 여러 파일, 본체 버전과 표 번호가 적힘', bk.parts > 2 && files.length === bk.parts && files.every(f => load(f).schema >= 1 && /^\d{4}\./.test(load(f).app)), [bk, files]);
// 큰 값은 백업 파일에 직접 넣습니다(글꼴·플러그인 자료처럼 긴 값)
const metaFile = files.filter(f => (load(f).tables.meta || []).length).pop();
check('백업하는 사이에 바뀐 것은 뒤에 더함', load(files.at(-1)).fix === 1 && load(files.at(-1)).v === 3 && !load(files.at(-1)).changed && load(files[0]).v === 2 && !load(files[0]).fix, files.map(f => [load(f).v, load(f).fix, load(f).changed, Object.keys(load(f).tables)]));
{ const j = load(metaFile); j.tables.meta.push({ k: 'test_big', v: bigText }, { k: 'site_url', v: 'https://old.test/' }); save('backup', metaFile, j); }
const want = {
  thread: await call('apiThread', tB, r2.id), home: await call('apiTimeline', tA, 0), saved: await call('apiSavedThreads', tA, 0, 'desc', 'all'),
  marks: await call('apiBookmarks', tA, null), sched: await call('apiScheduled', tA), notif: await call('apiNotifications', tA, 0),
};

// 백업하는 내내 글이 올라오면 몇 번까지만 맞추고, 맞지 않을 수 있다고 적음
{
  const keep = new Map(files.map(f => [f, fs.readFileSync(path.join(BK, f))]));
  files.forEach(f => fs.unlinkSync(path.join(BK, f)));
  spawnSync('npx', ['wrangler', 'd1', 'execute', 'DB', '--local', '-c', '.wrangler-test.toml', '--command', 'DELETE FROM rate'], { cwd: W });
  // 긴 글 둘이면 바로잡는 파일도 나뉘어, 읽는 도중에 또 바뀝니다
  during = async () => { for (let i = 0; i < 2; i++) await call('apiCreatePost', tB, '계속 쓰는 글'.repeat(600), 0, 0, ''); };
  await call('apiDriveBackup', tA);
  during = null;
  const now = fs.readdirSync(BK).sort().map(load).sort((a, b) => a.part - b.part);
  check('계속 바뀌면 세 번까지 맞추고 표시함', now.at(-1).fix === 3 && now.at(-1).changed === true && now.at(-1).last === true && now.slice(0, -1).every(j => !j.last && !j.changed) && now.every((j, i) => j.part === i + 1), now.map(j => [j.part, j.fix, j.changed, j.last]));
  fs.readdirSync(BK).forEach(f => fs.unlinkSync(path.join(BK, f)));
  keep.forEach((v, f) => fs.writeFileSync(path.join(BK, f), v));
}

// ── 2. 잘못된 것은 쓰기 전에 멈춤 ──
const restore = (args, k) => { const r = spawnSync(process.execPath, ['tools/restore.mjs', ...args, '--local', '-c', '.wrangler-test.toml', '--persist-to', STATE], { cwd: W, encoding: 'utf8', env: Object.assign({}, process.env, { ENC_KEY: k === undefined ? key : k }) }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
const all = [BK];
const without = n => files.filter((_, i) => i !== n).map(f => path.join(BK, f));
let r = restore(all);
check('표가 없는 데이터베이스면 멈춤', !r.ok && /표가 없습니다/.test(r.out), r);
spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'DB', '--local', '-c', '.wrangler-test.toml', '--persist-to', STATE], { cwd: W });
r = restore(all, b64(wc.getRandomValues(new Uint8Array(32))));
check('키가 틀리면 멈춤', !r.ok && /풀 수 없습니다/.test(r.out), r);
r = restore(all, 'abc');
check('키 모양이 틀리면 멈춤', !r.ok && /모양이/.test(r.out), r);
r = restore(without(1));
check('가운데 파일이 빠지면 멈춤', !r.ok && /2번 파일이 없습니다/.test(r.out), r);
r = restore(without(files.length - 1));
check('마지막 파일이 빠지면 멈춤', !r.ok && /마지막 파일이 없습니다/.test(r.out), r);
fs.mkdirSync(TMP + '/cut'); fs.writeFileSync(TMP + '/cut/a.json.gz', fs.readFileSync(path.join(BK, files[0])).subarray(0, 300));
r = restore([TMP + '/cut']);
check('파일이 잘렸으면 멈춤', !r.ok && /잘렸거나/.test(r.out), r);
const variant = (dir, edit) => { files.forEach((f, i) => { const j = load(f); edit(j, i); save(dir, f, j); }); return restore([path.join(TMP, dir)]); };
r = variant('mixed', (j, i) => { if (i) j.at += 60000; });
check('다른 날의 백업이 섞이면 멈춤', !r.ok && /섞여/.test(r.out), r);
r = variant('newer', j => { j.schema = 9999; });
check('더 새 버전의 백업이면 멈춤', !r.ok && /새 버전에서/.test(r.out), r);
r = variant('cols', j => { (j.tables.users || []).forEach(u => { u.later = 1; }); });
check('모르는 칸이 있으면 멈춤', !r.ok && /모르는 칸/.test(r.out), r);
check('멈춘 동안 아무것도 쓰지 않음', sql(STATE, 'SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM posts) + (SELECT count(*) FROM meta) AS n')[0].n === 0);
// 글 하나의 CW만 손상됨: 어느 글인지 알려 주고 멈춤
const hurt = (j, t, id, c) => (j.tables[t] || []).forEach(x => { if (x.id === id) x[c] = x[c].slice(0, 20) + (x[c][20] === 'A' ? 'B' : 'A') + x[c].slice(21); });
r = variant('hurt', j => { hurt(j, 'posts', r1.id, 'cw'); hurt(j, 'aus', au, 'name'); });
check('암호화한 칸이 하나라도 손상되면 어디인지 알려 주고 멈춤', !r.ok && /2곳이/.test(r.out) && r.out.includes(r1.id + '번 글(CW)') && r.out.includes(au + '번 구분(이름)') && /--allow-partial/.test(r.out), r);
r = restore([path.join(TMP, 'hurt'), '--check']);
check('--check도 손상을 알려 줌', !r.ok && /2곳이/.test(r.out), r);
check('손상된 백업도 쓰지 않음', sql(STATE, 'SELECT (SELECT count(*) FROM users) + (SELECT count(*) FROM posts) AS n')[0].n === 0);
r = restore([path.join(TMP, 'hurt'), '--check', '--allow-partial']);
check('--allow-partial이면 알리고 진행', r.ok && /2곳이/.test(r.out) && r.out.includes(r1.id + '번 글(CW)'), r);
r = restore([...all, '--check']);
check('확인만 하기(--check)', r.ok && sql(STATE, 'SELECT count(*) AS n FROM users')[0].n === 0, r);

// ── 3. 되살리기 ──
r = variant('old', j => { delete j.schema; delete j.app; }); // 표 번호를 적기 전의 백업
check('되살림(표 번호가 없는 예전 백업도)', r.ok && /되살렸습니다/.test(r.out), r);
check('긴 값도 그대로, 사이트 주소는 빠짐', sql(STATE, "SELECT v FROM meta WHERE k = 'test_big'")[0].v === bigText && !sql(STATE, "SELECT v FROM meta WHERE k = 'site_url'").length);
r = restore(all);
check('글이 있는 데이터베이스에는 덮어쓰지 않음', !r.ok && /비어 있지 않은/.test(r.out), r);

// ── 4. 되살린 사이트를 새로 띄워 확인 ──
const dev = spawn('npx', ['wrangler', 'dev', '-c', '.wrangler-test.toml', '--port', '8788', '--local', '--ip', '127.0.0.1', '--persist-to', STATE, '--var', 'ENC_KEY:' + key], { cwd: W, stdio: 'ignore', detached: true });
try {
  for (let i = 0; i < 60; i++) { await sleep(1000); if (await fetch(B + '/').then(() => true, () => false)) break; }
  BASE = B;
  check('예전 로그인은 이어지지 않음', await call('apiTimeline', tA, 0).then(() => false, () => true));
  const nA = await login('johndoe', 'pw-johndoe-1'), nB = await login('janedoe', 'pw-janedoe-1');
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const got = {
    thread: await call('apiThread', nB, r2.id), home: await call('apiTimeline', nA, 0), saved: await call('apiSavedThreads', nA, 0, 'desc', 'all'),
    marks: await call('apiBookmarks', nA, null), sched: await call('apiScheduled', nA), notif: await call('apiNotifications', nA, 0),
  };
  for (const [k, n] of [['thread', '타래(번호·답글 연결·고친 글·CW·마음)'], ['home', '홈 목록'], ['saved', '보관함'], ['marks', '북마크'], ['sched', '예약 글'], ['notif', '알림']]) check('원래 사이트와 같음: ' + n, same(got[k], want[k]), { got: got[k], want: want[k] });
  const im = got.home.posts.find(p => p.content === '가져온 답글') || (await call('apiThread', nA, 1000002)).posts.find(p => p.id === 1000002);
  check('가져온 글의 타래', im && im.replyToId === 1000001 && im.rootId === 1000001, im);
  const mv = await call('apiThread', nA, moved.id).catch(() => null);
  check('백업하는 사이에 올라간 예약 글이 빠지지 않음', mv && mv.posts[0].content === '백업하는 사이에 올라간 글' && !got.sched.items.some(x => x.id === sid), mv);
  check('백업하는 사이에 고친 글·지운 글·북마크·보관함 메모', (await call('apiThread', nA, long.id)).posts[0].content === '백업하는 사이에 고친 글' && !got.thread.posts.some(p => p.id === mid.id)
    && (await call('apiBookmarks', nB, null)).posts.some(p => p.id === root.id) && (await call('apiThread', nA, root.id)).note.title === '백업하는 사이에 바꾼 제목');
  const bs = await call('apiBootstrap', nA, {});
  check('NPC와 구분', bs.npcs.some(n => n.id === (npc.id || npc.npc.id) && n.name === '상점 주인') && bs.aus.some(x => x.id === au && x.name.includes("따옴표'와")), [bs.npcs, bs.aus]);
  let s;
  for (let i = 0; i < 20; i++) { s = await call('apiSearch', nA, '찾을낱말', {}, 0); if (s.posts.length) break; await sleep(500); }
  check('검색: 색인을 새로 만들어 찾음', s.posts.length === 1 && s.posts[0].id === r2.id, s);
  const next = await call('apiCreatePost', nB, '되살린 뒤의 답글', r2.id, 0, '');
  check('새 글의 번호가 이어지고 같은 타래에 붙음', next.id === Math.max(...files.flatMap(f => (load(f).tables.posts || []).map(p => p.id)).filter(n => n < 1000000)) + 1 && next.rootId === root.id && next.replyToId === r2.id, next);
  check('새 글을 상대가 받음', (await call('apiPoll', nA, 0, bs.rev)).posts.some(p => p.id === next.id));
} finally { try { process.kill(-dev.pid); } catch (e) { /* 이미 꺼짐 */ } }
helper.close();
fs.rmSync(TMP, { recursive: true, force: true });
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} 통과`);
process.exit(ok === results.length ? 0 : 1);
