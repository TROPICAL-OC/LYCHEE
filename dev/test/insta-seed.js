// 사진SNS 형식 시험용 준비: 플러그인을 plugins/에 넣어 묶고, R2를 켠 빈 DB로 띄운 뒤
// 두 사람·구분(보기 방식 = 사진SNS 형식)·사진 글·댓글을 만듭니다. ui-insta.js와 미리보기 스크립트가 씁니다.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const nodeCrypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const BASE = 'http://127.0.0.1:8787/';
const WORKER = '/home/claude/rp-cf/worker';
const PDIR = path.join(WORKER, 'plugins');
const IMG = '/tmp/insta-test/';

const api = (fn, ...args) => fetch(BASE + 'api', { method: 'POST', body: JSON.stringify({ fn, args }) }).then(r => r.json()).then(j => { if (!j.ok) throw new Error(j.error); return j.value; });
const signup = async (handle, pw) => { const salt = nodeCrypto.randomBytes(16).toString('base64'); return (await api('apiSignup', { handle, invite: 'lychee-test-invite-2026', salt, it: 600000, proof: nodeCrypto.pbkdf2Sync(pw, Buffer.from(salt, 'base64'), 600000, 32, 'sha256').toString('base64') })).token; };
const cleanPlugins = () => { for (const d of fs.readdirSync(PDIR)) if (d !== 'README.md') fs.rmSync(path.join(PDIR, d), { recursive: true, force: true }); };

/** 시험용 사진(노을 4:5, 카페 1:1, 산 1.6:1, 밤 도시 4:5) */
async function makeImages() {
  if (fs.existsSync(IMG + 'night.jpg')) return;
  fs.mkdirSync(IMG, { recursive: true });
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  try {
    const p = await b.newPage();
    const out = await p.evaluate(() => {
      const draw = (w, h, top, bottom, paint) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d');
        const g = x.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, top); g.addColorStop(1, bottom);
        x.fillStyle = g; x.fillRect(0, 0, w, h);
        const rect = (color, l, t, r, bt) => { x.fillStyle = color; x.fillRect(l, t, r - l, bt - t); };
        const circle = (color, cx, cy, r) => { x.fillStyle = color; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); };
        const poly = (color, ...pts) => { x.fillStyle = color; x.beginPath(); pts.forEach(q => x.lineTo(q[0], q[1])); x.fill(); };
        paint({ rect, circle, poly });
        return c.toDataURL('image/jpeg', 0.86).split(',')[1];
      };
      return {
        sunset: draw(1080, 1350, '#ffaa78', '#784696', d => {
          d.circle('#ffe2a0', 540, 670, 150); d.rect('#343a6e', 0, 800, 1080, 1350);
          for (let i = 0; i < 12; i++) d.rect('#ffd2a0', 120 + i * 35, 860 + i * 30, 960 - i * 35, 864 + i * 30);
        }),
        cafe: draw(1080, 1080, '#ecdecc', '#d6bea5', d => {
          d.circle('#faf7f2', 540, 540, 240); d.circle('#784e34', 540, 540, 140); d.circle('#a06c48', 540, 540, 90);
          d.rect('#be3c46', 80, 820, 420, 1000); d.rect('#f0f0eb', 80, 820, 420, 850);
        }),
        mount: draw(1600, 1000, '#96c8eb', '#e6f0fa', d => {
          d.poly('#5a6e8c', [0, 1000], [380, 380], [760, 1000]); d.poly('#465a78', [500, 1000], [980, 300], [1460, 1000]);
          d.poly('#f5f8fc', [900, 420], [980, 300], [1060, 420]); d.rect('#46825f', 0, 880, 1600, 1000);
        }),
        night: draw(1080, 1350, '#14183c', '#3c285a', d => {
          for (let i = 0; i < 9; i++) {
            const l = 40 + i * 115, t = 1350 - (400 + (i * 277) % 600);
            d.rect(`rgb(${30 + i * 4}, 32, 70)`, l, t, l + 95, 1350);
            for (let y = t + 20, n = i; y < 1330; y += 46) for (let x = l + 12; x < l + 80; x += 28) if (n++ * 7 % 5 < 2) d.rect('#ffd678', x, y, x + 12, y + 18);
          }
          d.circle('#faf5dc', 870, 170, 50);
        }),
      };
    });
    for (const [name, data] of Object.entries(out)) fs.writeFileSync(IMG + name + '.jpg', Buffer.from(data, 'base64')); // night이 마지막(다 만들었다는 표시)
  } finally { await b.close(); }
}
async function upload(tok, name, w, h, a) {
  const r = await fetch(BASE + 'media/upload?purpose=post', { method: 'POST', headers: { 'X-Token': tok, 'Content-Type': 'image/jpeg' }, body: fs.readFileSync(IMG + name) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return { u: j.value.u, w, h, a: a || '' };
}

/** 준비. 돌려주는 것: { tA, tB, AU, AU2, ids: { trip, cafe, text, cw, c1, c2, c3, r1, other } } */
async function seed(opts) {
  opts = opts || {};
  await makeImages();
  cleanPlugins();
  fs.cpSync('/home/claude/lychee-plugins/plugins/insta', path.join(PDIR, 'insta'), { recursive: true });
  const bld = spawnSync('node', ['tools/build-plugins.mjs'], { cwd: WORKER, encoding: 'utf8' });
  if (bld.status !== 0) throw new Error(bld.stderr);
  execFileSync('bash', [__dirname + '/reset.sh'], { stdio: 'ignore', env: Object.assign({}, process.env, { R2: '1' }) });

  const tA = await signup('johndoe', 'pw-johndoe-1'), tB = await signup('janedoe', 'pw-janedoe-1');
  await api('apiUpdateProfile', tA, { displayName: '존도', bio: '', avatarUrl: '', headerUrl: '', color: '#8456c2' });
  await api('apiUpdateProfile', tB, { displayName: '제인도', bio: '', avatarUrl: '', headerUrl: '', color: '#2f78b7' });
  const AU = (await api('apiSaveAu', tA, { name: '인스타 AU', view: opts.view == null ? 'skin:insta.feed' : opts.view })).id;
  const AU2 = (await api('apiSaveAu', tA, { name: '현대 AU', chat: false })).id;
  await api('apiSaveAuProfile', tA, AU, { name: 'johndoe.vdl' });
  await api('apiSaveAuProfile', tB, AU, { name: 'janedoe_moon' });

  const ids = {};
  const sunset = await upload(tA, 'sunset.jpg', 1080, 1350, '바다 위로 지는 해');
  const mount = await upload(tA, 'mount.jpg', 1600, 1000);
  const night = await upload(tA, 'night.jpg', 1080, 1350);
  const post = (tok, text, reply, au, cw, media) => api('apiCreatePost', tok, text, reply || 0, au, cw || '', media || []).then(r => r.id || (r.post && r.post.id));
  ids.other = await post(tB, '다른 구분의 보통 글입니다.', 0, AU2);
  ids.trip = await post(tA, '바다 보러 왔다. 생각보다 바람이 세서 모자를 세 번이나 잡으러 뛰어감 🌊\n#여행 #휴가', 0, AU, '', [sunset, mount, night]);
  ids.c1 = await post(tB, '사진 진짜 예쁘다… 나도 데려가 주지', ids.trip, AU);
  ids.c2 = await post(tA, '다음엔 같이 가자. 약속', ids.c1, AU);
  ids.c3 = await post(tB, '@johndoe 모자는 결국 잡았어?', ids.trip, AU);
  const cafe = await upload(tB, 'cafe.jpg', 1080, 1080);
  ids.cafe = await post(tB, '오늘의 라떼. 우유 거품이 하트 모양이 안 나와서 속상함', 0, AU, '', [cafe]);
  ids.text = await post(tA, '사진 없는 글도 캡션처럼 보입니다. 오늘은 그냥 생각을 적어 둠.', 0, AU);
  ids.cw = await post(tB, '스포일러가 있는 사진', 0, AU, '드라마 결말 스포일러', [await upload(tB, 'night.jpg', 1080, 1350)]);
  // 좋아요: 제인도가 여행 사진에, 존도가 라떼에, 둘 다 첫 댓글에. 라떼는 글쓴이가 숫자를 정함
  await api('apiPluginCall', tB, 'insta', 'like', [ids.trip, true]);
  await api('apiPluginCall', tA, 'insta', 'like', [ids.cafe, true]);
  await api('apiPluginCall', tA, 'insta', 'like', [ids.c1, true]);
  await api('apiPluginCall', tB, 'insta', 'like', [ids.c1, true]);
  await api('apiPluginCall', tB, 'insta', 'setCount', [ids.cafe, '1.2만']);
  return { tA, tB, AU, AU2, ids };
}
function cleanup() {
  cleanPlugins();
  spawnSync('node', ['tools/build-plugins.mjs'], { cwd: WORKER });
}
module.exports = { seed, cleanup, api, BASE };
