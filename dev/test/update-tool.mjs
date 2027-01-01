// 업데이트 받기·되돌리기(tools/update.mjs): 흉내 원본 저장소와 임시 저장소로 확인. 서버는 필요 없음
// node update-tool.mjs
import fs from 'fs';
import http from 'http';
import path from 'path';
import { spawn, spawnSync } from 'child_process';

const TOOL = '/home/claude/rp-cf/worker/tools/update.mjs';
const TMP = fs.mkdtempSync('/tmp/update-');
const results = [];
const check = (name, cond, extra) => { results.push(!!cond); console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra !== undefined && !cond ? '  ' + JSON.stringify(extra).slice(0, 900) : '')); };
const write = (root, files) => Object.entries(files).forEach(([f, t]) => { const p = path.join(root, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); });
const ver = v => `// 버전\nexport const VERSION = '${v}';\n`;

// ── 흉내 원본: 커밋마다 압축 파일 하나 ──
const S = { passed: '', status: 200, tars: {} };
const sha = n => String(n).repeat(40);
function publish(n, files) {
  const d = path.join(TMP, 'up' + n, 'lychee-x');
  write(d, Object.assign({ 'package.json': '{}', UPSTREAM: '원본의 UPSTREAM', 'wrangler.toml': '원본 설정', '.github/workflows/update.yml': '원본 작업 파일' }, files));
  spawnSync('tar', ['-czf', path.join(TMP, n + '.tgz'), '-C', path.dirname(d), 'lychee-x']);
  S.tars[sha(n)] = S.tars.main = fs.readFileSync(path.join(TMP, n + '.tgz'));
}
const srv = http.createServer((req, res) => {
  if (req.url.startsWith('/repos/')) {
    S.asked = req.url;
    res.statusCode = S.status;
    return res.end(JSON.stringify({ workflow_runs: S.passed ? [{ head_sha: S.passed }] : [] }));
  }
  const t = S.tars[(req.url.split('/archive/')[1] || '').replace('.tar.gz', '')];
  res.statusCode = t ? 200 : 404;
  res.end(t || '');
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));

// ── 설치한 사람의 저장소 ──
const REPO = path.join(TMP, 'mine');
write(REPO, { 'package.json': '{}', UPSTREAM: 'https://github.com/someone/lychee\n', 'wrangler.toml': '내 설정', '.github/workflows/update.yml': '내 작업 파일', 'src/version.js': ver('2027.1.1'), 'src/a.js': '1판', 'src/old/gone.js': '없어질 파일', 'public/old.js': '없어질 화면', 'plugins/p/plugin.json': '{}' });
const git = (...a) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: REPO, encoding: 'utf8' }).stdout.trim();
git('init', '-qb', 'main'); git('add', '-A'); git('commit', '-qm', '처음');
write(REPO, { 'public/사이트 인증.html': '내가 넣은 파일' }); git('add', '-A'); git('commit', '-qm', '인증 파일');
const read = f => { try { return fs.readFileSync(path.join(REPO, f), 'utf8'); } catch (e) { return null; } };
const tool = (...a) => new Promise(resolve => {
  const p = spawn(process.execPath, [TOOL, ...a], { cwd: REPO, env: Object.assign({}, process.env, { LYCHEE_ALLOW_LOCAL: '1', LYCHEE_TEST_ORIGIN: 'http://127.0.0.1:' + srv.address().port }) });
  let out = '';
  p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; });
  p.on('close', c => resolve({ ok: c === 0, out }));
});
const clean = () => git('status', '--porcelain') === '';

publish(2, { 'src/version.js': ver('2027.1.2'), 'src/a.js': '2판', 'src/b.js': '새 파일' });
publish(3, { 'src/version.js': ver('2027.1.3'), 'src/a.js': '3판(시험에 실패)' });
let r = await tool();
check('통과한 버전이 없으면 받지 않음', !r.ok && /아직 없습니다/.test(r.out) && read('src/a.js') === '1판' && clean(), r);
S.status = 500;
r = await tool();
check('검사 결과를 확인하지 못하면 받지 않음', !r.ok && /확인하지 못/.test(r.out) && clean(), r);
S.status = 200; S.passed = sha(2);
r = await tool();
check('main이 더 새로워도 검사를 통과한 버전을 받음', r.ok && read('src/a.js') === '2판' && read('src/b.js') === '새 파일' && /branch=main&event=push&status=success/.test(S.asked), r);
check('내 설정·작업 파일·원본 주소·플러그인은 그대로', read('wrangler.toml') === '내 설정' && read('.github/workflows/update.yml') === '내 작업 파일' && /someone/.test(read('UPSTREAM')) && read('plugins/p/plugin.json') === '{}');
check('새 버전에서 없어진 파일은 지움', read('src/old/gone.js') === null && read('public/old.js') === null && /없어진 파일 2개/.test(r.out), r);
check('직접 넣은 파일은 남김', read('public/사이트 인증.html') === '내가 넣은 파일' && /남겼습니다: public\/사이트 인증\.html/.test(r.out), r);
check('커밋에 버전이 적힘', clean() && git('log', '-1', '--format=%s') === '새 버전으로 업데이트 2027.1.2', git('log', '-1', '--format=%B'));
r = await tool();
check('같은 버전이면 아무것도 안 함', r.ok && /이미 최신/.test(r.out) && git('rev-list', '--count', 'HEAD') === '3', r);

S.passed = sha(3);
await tool();
write(REPO, { 'wrangler.toml': '내가 나중에 바꾼 설정' }); git('commit', '-qam', '설정');
check('다음 업데이트: 지난 업데이트로 들어온 파일도 없어졌으면 지움', read('src/a.js') === '3판(시험에 실패)' && read('src/b.js') === null);
S.passed = sha(2);
r = await tool();
check('통과한 버전이 지금보다 예전 것이면 내려가지 않음', r.ok && /이미 최신/.test(r.out) && read('src/a.js') === '3판(시험에 실패)', r);
r = await tool('--back');
check('되돌리기: 바로 전 버전, 나중에 바꾼 설정은 그대로', r.ok && /2027\.1\.3 → 2027\.1\.2/.test(r.out) && read('src/a.js') === '2판' && read('wrangler.toml') === '내가 나중에 바꾼 설정' && clean(), r);
r = await tool('--back');
check('한 번 더 되돌리면 그 전 버전', r.ok && read('src/a.js') === '1판' && read('src/b.js') === null && read('src/old/gone.js') === '없어질 파일' && read('public/사이트 인증.html') === '내가 넣은 파일' && clean(), r);
r = await tool('--back');
check('더 되돌릴 것이 없으면 멈춤', !r.ok && /되돌릴 업데이트가 없/.test(r.out), r);
S.passed = sha(3);
r = await tool();
check('되돌린 뒤 다시 받을 수 있음(되살아난 옛 파일도 다시 지움)', r.ok && read('src/a.js') === '3판(시험에 실패)' && read('src/old/gone.js') === null, r);
write(REPO, { 'src/a.js': '직접 고침' }); git('commit', '-qam', '직접 고침');
const head = git('rev-parse', 'HEAD');
r = await tool('--back');
check('같은 파일을 직접 고쳤으면 바꾸지 않고 멈춤', !r.ok && /6\.4/.test(r.out) && git('rev-parse', 'HEAD') === head && clean() && read('src/a.js') === '직접 고침', r);
S.status = 404;
publish(4, { 'src/version.js': ver('2027.1.4'), 'src/a.js': '4판' });
r = await tool();
check('검사 기록이 없는 원본이면 멈추고 고르게 함', !r.ok && /검사 없이 새 버전 받기/.test(r.out) && read('src/a.js') === '직접 고침' && clean(), r);
write(REPO, { UPSTREAM: 'https://github.com/TROPICAL-OC/LYCHEE.git\n' }); git('commit', '-qam', '공식 원본');
r = await tool('--unchecked');
check('공식 원본은 검사 없이 받지 않음', !r.ok && /원본의 문제/.test(r.out) && read('src/a.js') === '직접 고침' && clean(), r);
write(REPO, { UPSTREAM: 'https://github.com/dong-su-kim/lychee\n' }); git('commit', '-qam', '옮기기 전의 공식 원본');
r = await tool('--unchecked');
check('옮기기 전 주소의 공식 원본도 검사 없이 받지 않음', !r.ok && /원본의 문제/.test(r.out) && read('src/a.js') === '직접 고침' && clean(), r);
write(REPO, { UPSTREAM: 'https://github.com/someone/lychee\n' }); git('commit', '-qam', '다른 원본');
r = await tool('--unchecked');
check('다른 원본은 직접 고르면 main을 받음', r.ok && read('src/a.js') === '4판', r);

srv.close();
fs.rmSync(TMP, { recursive: true, force: true });
const ok = results.filter(Boolean).length;
console.log(`${ok}/${results.length} 통과`);
process.exit(ok === results.length ? 0 : 1);
