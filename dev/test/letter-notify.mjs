// 편지 형식의 메신저 알림: 홈에서 보낸 것과 타래의 입력칸에서 쓴 것 모두 글마다 앱 알림이 가는지. 보통 글의 멘션도 글마다.
// 플러그인을 plugins/에 넣어 묶고 빈 DB로 띄운 뒤 돌리고, 끝나면 다시 비웁니다: node letter-notify.mjs
// 가짜 푸시 서비스(127.0.0.1:9912)를 이 프로세스에서 띄웁니다.
import fs from 'fs';
import http from 'http';
import path from 'path';
import nodeCrypto, { webcrypto as wc } from 'crypto';
import { execSync } from 'child_process';

const BASE = process.argv[2] || 'http://127.0.0.1:8787';
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? '통과 ' : '실패 ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 400) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = u => Buffer.from(u).toString('base64');
const b64u = u => Buffer.from(u).toString('base64url');
async function call(fn, ...args) {
  const r = await fetch(BASE + '/api', { method: 'POST', body: JSON.stringify({ fn, args }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.value;
}
async function signup(handle, pw) {
  const salt = b64(wc.getRandomValues(new Uint8Array(16)));
  const key = await wc.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const proof = b64(new Uint8Array(await wc.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: Buffer.from(salt, 'base64'), iterations: 600000 }, key, 256)));
  return (await call('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof })).token;
}

const got = { push: [] };
const readBody = req => new Promise(res => { const ch = []; req.on('data', c => ch.push(c)); req.on('end', () => res(Buffer.concat(ch))); });
const svc = http.createServer(async (req, res) => {
  const body = await readBody(req);
  if (req.url.startsWith('/push/')) got.push.push({ path: req.url, body });
  res.writeHead(201); res.end();
}).listen(9912, '127.0.0.1');

function device(name) {
  const ecdh = nodeCrypto.createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = nodeCrypto.randomBytes(16);
  return { name, ecdh, auth, sub: { endpoint: 'http://127.0.0.1:9912/push/' + name, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(auth) } } };
}
const hm = (k, d) => nodeCrypto.createHmac('sha256', k).update(d).digest();
function decryptPush(dev, body) {
  const salt = body.subarray(0, 16), idlen = body[20], asPub = body.subarray(21, 21 + idlen), ct = body.subarray(21 + idlen);
  const shared = dev.ecdh.computeSecret(asPub);
  const ikm = hm(hm(dev.auth, shared), Buffer.concat([Buffer.from('WebPush: info\0'), dev.ecdh.getPublicKey(), asPub, Buffer.from([1])]));
  const prk = hm(salt, ikm);
  const cek = hm(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hm(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);
  const d = nodeCrypto.createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(ct.subarray(ct.length - 16));
  const pt = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  let end = pt.length - 1;
  while (end >= 0 && pt[end] === 0) end--;
  return JSON.parse(pt.subarray(0, end).toString());
}
const pushTo = dev => got.push.filter(p => p.path === '/push/' + dev.name).map(p => decryptPush(dev, p.body));

const SRC = '/home/claude/lychee-plugins/plugins/letter', WORKER = '/home/claude/rp-cf/worker', PDIR = path.join(WORKER, 'plugins');
const cleanPlugins = () => { for (const d of fs.readdirSync(PDIR)) if (d !== 'README.md') fs.rmSync(path.join(PDIR, d), { recursive: true, force: true }); };
const build = () => execSync('node tools/build-plugins.mjs', { cwd: WORKER, stdio: 'ignore' });
async function look(token) {
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/ws');
  await new Promise(res => { ws.onopen = () => ws.send(JSON.stringify({ t: 'auth', token, vis: true })); ws.onmessage = e => { if (JSON.parse(e.data).t === 'ok') res(); }; });
  return ws;
}
/** fn을 하고 나서 두 기기가 받은 알림 문구 */
async function after(fn) {
  got.push = [];
  const value = await fn();
  for (let i = 0; i < 40 && !got.push.length; i++) await sleep(50);
  await sleep(500);
  return { value, a: pushTo(devA).map(x => x.body), b: pushTo(devB).map(x => x.body) };
}
const devA = device('a'), devB = device('b');

try {
  cleanPlugins();
  fs.cpSync(SRC, path.join(PDIR, 'letter'), { recursive: true });
  build();
  execSync('./reset.sh', { cwd: '/home/claude/rp-cf/test', stdio: 'ignore' });
  const tA = await signup('aaa', 'pw-aaaaa-1'), tB = await signup('bbb', 'pw-bbbbb-1');
  const AU = (await call('apiSaveAu', tA, { name: '편지', view: 'skin:letter.mail' })).id;
  await call('apiSavePush', tA, devA.sub, 'A');
  await call('apiSavePush', tB, devB.sub, 'B');
  const msg = (tok, to, text) => call('apiPluginCall', tok, 'letter', 'send', [{ kind: 'msg', au: AU, to, text }]);

  const r1 = await after(() => msg(tA, 2, '하나'));
  check('홈에서 보낸 첫 메신저', r1.b.length === 1 && /메시지가 도착했습니다/.test(r1.b[0]) && !r1.a.length, r1);
  const r2 = await after(() => msg(tA, 2, '둘'));
  check('알림창에 글마다 쌓이게 tag가 글마다 다름(앞은 타래 번호)', pushTo(devB)[0].tag === `rp-${r2.value.post.rootId}-${r2.value.post.id}`, pushTo(devB));
  check('5분 안에 이어 보낸 메신저도', r2.b.length === 1 && !/놓친 글/.test(r2.b[0]), r2);
  const r3 = await after(() => call('apiCreatePost', tB, '셋', r2.value.post.id, AU, ''));
  const r4 = await after(() => call('apiCreatePost', tA, '넷', r3.value.id, AU, ''));
  const r5 = await after(() => call('apiCreatePost', tB, '다섯', r4.value.id, AU, ''));
  check('타래의 입력칸에서 주고받은 것도 글마다 상대에게만', [r3, r5].every(r => r.a.length === 1 && !r.b.length) && r4.b.length === 1 && !r4.a.length, [r3, r4, r5]);

  const ws = await look(tB);
  const r6 = await after(() => msg(tA, 2, '보는 중'));
  check('사이트를 보고 있으면 보내지 않음', !r6.b.length, r6);
  ws.send(JSON.stringify({ t: 'vis', v: false }));
  await sleep(300);
  const r7 = await after(() => msg(tA, 2, '떠난 직후'));
  check('화면을 떠난 직후에 온 메신저는 보냄', r7.b.length === 1, r7);
  const r8 = await after(() => call('apiCreatePost', tA, '@bbb 떠난 직후 보통 글', 0, 0, ''));
  check('보통 글도 떠난 직후면 보냄', r8.b.length === 1, r8);
  ws.close();

  const r9 = await after(() => call('apiCreatePost', tB, '@aaa 보통 글', 0, 0, ''));
  const r10 = await after(() => call('apiCreatePost', tB, '@aaa 보통 글 둘', 0, 0, ''));
  check('보통 글의 멘션도 5분 안에 이어 쓰면 글마다', r9.a.length === 1 && r10.a.length === 1 && !/놓친 글/.test(r10.a[0]), [r9, r10]);
  const r11 = await after(() => msg(tB, 1, '보통 글 뒤'));
  check('보통 글 바로 뒤의 메신저도', r11.a.length === 1, r11);

  const inbox = (await call('apiNotifications', tB, 0)).posts.map(p => p.content);
  check('[알림] 목록에도 모두', ['하나', '둘', '넷', '보는 중', '떠난 직후'].every(t => inbox.includes(t)), inbox);
} finally {
  cleanPlugins();
  build();
}
svc.close();
execSync('pkill -f "wrangler[ ]dev" || true');
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} 통과`);
process.exit(ok === results.length ? 0 : 1);
