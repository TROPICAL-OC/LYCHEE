// 본체를 새 버전으로 바꾸거나, 마지막 업데이트를 되돌립니다(GitHub Actions의 '업데이트 받기'가 씁니다).
// 쓰는 법: node tools/update.mjs           새 버전 받기: 원본 저장소에서 자동 검사를 통과한 가장 새 버전
//         node tools/update.mjs --unchecked  원본에 자동 검사가 없을 때: 검사 없이 main의 최신 버전 받기
//         node tools/update.mjs --back    되돌리기: 마지막으로 받은 업데이트 하나를 취소(다시 실행하면 그 전 것)
// 커밋까지만 하고, 올리는 일(push)은 작업 파일(.github/workflows/update.yml)이 합니다.
// 작업 파일은 업데이트로 바뀌지 않으므로 동작은 여기에 둡니다. 내 설정(wrangler.toml)과 작업 파일(.github)은 건드리지 않습니다.
// 되돌리는 것은 코드뿐입니다. 데이터베이스의 글은 그대로입니다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const KEEP = ['.github', 'wrangler.toml', 'UPSTREAM', '.git']; // 덮어쓰지 않는 것
// 새 버전과 똑같이 맞추는 폴더: 새 버전에서 없어진 파일은 여기서도 지웁니다. plugins/는 설치한 플러그인이 있어 넣지 않습니다
const OWNED = ['src', 'public', 'migrations', 'tools', 'types', 'dev', 'docs', 'google'];
// 자동 검사가 늘 있는 원본. 2027년 1월에 저장소를 옮겨, 그 전에 설치한 사이트의 UPSTREAM에는 뒤의 주소가 적혀 있습니다(GitHub가 새 주소로 이어 줌)
const OFFICIAL = ['https://github.com/tropical-oc/lychee', 'https://github.com/dong-su-kim/lychee'];
const SUBJECT = '새 버전으로 업데이트';
const CHECK = 'check.yml'; // 원본 저장소의 자동 검사
// 시험용: 흉내 서버의 주소
const TEST = process.env.LYCHEE_ALLOW_LOCAL === '1' ? process.env.LYCHEE_TEST_ORIGIN || '' : '';

const stop = msg => { console.error(msg); process.exit(1); };
function run(cmd, args, quiet) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 && !quiet) stop(cmd + ' ' + args[0] + ' 실패: ' + (r.stderr || r.stdout || r.error));
  return { ok: r.status === 0, out: String(r.stdout || '').trim() };
}
const git = (...a) => run('git', ['-c', 'user.name=lychee-update', '-c', 'user.email=lychee-update@users.noreply.github.com', ...a]).out;
const versionIn = dir => { try { return (/^export const VERSION = '([\d.]+)';/m.exec(fs.readFileSync(path.join(dir, 'src', 'version.js'), 'utf8')) || [])[1] || ''; } catch (e) { return ''; } };
function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

/** UPSTREAM 파일의 원본 주소 → { api(자동 검사 기록), tar(커밋이나 브랜치의 압축 파일), site } */
function upstream() {
  const src = fs.readFileSync(path.join(ROOT, 'UPSTREAM'), 'utf8').split('\n')[0].trim().replace(/\/+$/, '').replace(/\.git$/, '');
  const m = /^https:\/\/(github|gitlab)\.com\/([^\s/]+)\/([^\s]+)$/.exec(src);
  if (!m) stop('UPSTREAM 파일에 원본 저장소 주소(https://github.com/…)가 없습니다.');
  const base = TEST || src;
  return {
    src,
    api: m[1] === 'github' ? (TEST || 'https://api.github.com') + `/repos/${m[2]}/${m[3]}/actions/workflows/${CHECK}/runs?branch=main&event=push&status=success&per_page=1` : '',
    tar: ref => (m[1] === 'github' ? base + '/archive/' + ref + '.tar.gz' : base + '/-/archive/' + ref + '/' + m[3].split('/').pop() + '-' + ref + '.tar.gz'),
  };
}

/** 자동 검사를 통과한 가장 새 커밋. 검사 기록이 없는 원본이면 --unchecked일 때만 main */
async function passedCommit(up) {
  const unchecked = process.argv.includes('--unchecked');
  const official = OFFICIAL.includes(up.src.toLowerCase());
  if (unchecked && !official) return 'main';
  if (unchecked) console.log('이 원본에는 자동 검사가 있어 검사를 통과한 버전을 받습니다.');
  const none = '원본 저장소에 자동 검사 기록이 없어 검사를 통과한 버전인지 알 수 없습니다: ' + up.src + '\n' + (official
    ? '원본의 문제이므로 바꾸지 않았습니다. 잠시 후 다시 실행하세요.'
    : '그래도 받으려면 [할 일]에서 [검사 없이 새 버전 받기]를 고르세요(README 6.1).');
  if (!up.api) stop(none);
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'lychee-update' };
  if (process.env.GITHUB_TOKEN && !TEST) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const r = await fetch(up.api, { headers, signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (r && r.status === 404) stop(none);
  if (!r || !r.ok) stop('원본 저장소의 자동 검사 결과를 확인하지 못했습니다' + (r ? '(HTTP ' + r.status + ')' : '') + '. 잠시 후 다시 실행하세요.');
  const sha = (((await r.json()).workflow_runs || [])[0] || {}).head_sha;
  if (!/^[0-9a-f]{40,64}$/.test(String(sha))) stop('원본 저장소에 자동 검사를 통과한 버전이 아직 없습니다. 잠시 후 다시 실행하세요.');
  return sha;
}

/**
 * 새 버전에서 없어진 본체 파일을 지웁니다. 설치할 때나 업데이트로 들어온 파일만 지우고,
 * 내가 따로 넣은 파일(예: public/의 사이트 인증 파일)은 남깁니다. 돌려주는 것: 지운 파일
 */
function removeGone(dir) {
  const gone = git('ls-files', '-z', '--', ...OWNED).split('\0').filter(f => f && !fs.existsSync(path.join(dir, f)));
  return gone.filter(f => {
    const [parents, subject] = git('log', '-1', '--no-renames', '--diff-filter=A', '--format=%P%x1f%s', '--', ':(literal)' + f).split('\x1f');
    if (parents && !String(subject).replace(/^Revert "/, '').startsWith(SUBJECT)) { console.log('새 버전에 없지만 직접 넣은 파일이라 남겼습니다: ' + f); return false; }
    fs.rmSync(path.join(ROOT, f), { force: true });
    return true;
  });
}

async function update() {
  const up = upstream();
  const ref = await passedCommit(up);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lychee-update-'));
  const r = await fetch(up.tar(ref), { signal: AbortSignal.timeout(120000) }).catch(() => null);
  if (!r || !r.ok) stop('원본 저장소를 내려받지 못했습니다. 원본 저장소가 공개 상태인지, UPSTREAM 파일의 주소가 맞는지 확인하세요: ' + up.src);
  fs.writeFileSync(path.join(tmp, 'src.tar.gz'), Buffer.from(await r.arrayBuffer()));
  const dir = path.join(tmp, 'src');
  fs.mkdirSync(dir);
  run('tar', ['-xzf', path.join(tmp, 'src.tar.gz'), '-C', dir, '--strip-components=1']);
  const v = versionIn(dir), cur = versionIn(ROOT);
  if (!v || !fs.existsSync(path.join(dir, 'package.json'))) stop('받은 파일이 리치 원본이 아닙니다. UPSTREAM 파일의 주소를 확인하세요: ' + up.src);
  if (cur && newer(cur, v)) { console.log('이미 최신 버전입니다(' + cur + '). 원본의 더 새로운 버전은 자동 검사를 마친 뒤에 받을 수 있습니다.'); return; }
  for (const k of KEEP) fs.rmSync(path.join(dir, k), { recursive: true, force: true });
  const gone = removeGone(dir);
  fs.cpSync(dir, ROOT, { recursive: true, force: true });
  fs.rmSync(tmp, { recursive: true, force: true });
  git('add', '-A');
  if (!git('status', '--porcelain')) { console.log('이미 최신 버전입니다.'); return; }
  git('commit', '-m', SUBJECT + ' ' + v, '-m', '이전 버전: ' + (cur || '알 수 없음') + '\n원본: ' + up.src + ' ' + ref);
  if (gone.length) console.log('새 버전에서 없어진 파일 ' + gone.length + '개를 지웠습니다: ' + gone.join(', '));
  console.log('업데이트했습니다: ' + (cur || '알 수 없음') + ' → ' + v + '. Cloudflare가 곧 다시 배포합니다.');
}

function back() {
  if (run('git', ['rev-parse', '--is-shallow-repository']).out === 'true') stop('저장소의 지난 기록이 없습니다. 작업 파일(.github/workflows/update.yml)을 새것으로 바꾸세요(README 6.5).');
  const log = git('log', '--no-merges', '--format=%H%x1f%s%x1f%b%x1e').split('\x1e').map(x => x.trim().split('\x1f')).filter(x => x[0]);
  const undone = new Set(log.flatMap(x => [...String(x[2] || '').matchAll(/This reverts commit ([0-9a-f]+)/g)].map(m => m[1])));
  const last = log.find(x => x[1].startsWith(SUBJECT) && !undone.has(x[0]));
  if (!last) stop('되돌릴 업데이트가 없습니다.');
  const cur = versionIn(ROOT);
  if (!run('git', ['-c', 'user.name=lychee-update', '-c', 'user.email=lychee-update@users.noreply.github.com', 'revert', '--no-edit', last[0]], true).ok) {
    run('git', ['revert', '--abort'], true);
    stop('업데이트한 뒤에 같은 파일을 고친 기록이 있어 자동으로 되돌리지 못했습니다. 바뀐 것은 없습니다. README 6.4의 Cloudflare 되돌리기를 사용하세요.');
  }
  console.log('되돌렸습니다: ' + cur + ' → ' + versionIn(ROOT) + '. Cloudflare가 곧 다시 배포합니다. 글과 설정은 그대로입니다.');
}

if (process.argv.includes('--back')) back(); else await update();
