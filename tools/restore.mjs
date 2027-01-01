// 데이터베이스 통째로 백업(.json.gz)을 빈 데이터베이스에 되살립니다.
// 쓰는 법: node tools/restore.mjs <백업 파일들 또는 폴더> [--check] [--local] [-c 설정 파일] [--persist-to 폴더]
//   --allow-partial  풀리지 않는 글이나 설정이 있어도 나머지를 되살립니다(그 글은 읽을 수 없는 채로 남음).
//   --check  파일과 키만 확인하고 아무것도 쓰지 않습니다(데이터베이스에도 접속하지 않음).
//   --local  Cloudflare가 아니라 내 컴퓨터의 시험용 데이터베이스(wrangler dev)에 씁니다.
// 암호화 키는 실행하면 물어봅니다. 환경 변수 ENC_KEY로 넣을 수도 있습니다.
//
// 쓰기 전에 모두 확인하고, 하나라도 맞지 않으면 아무것도 쓰지 않고 멈춥니다:
//   파일이 빠지거나 섞이지 않았는지 · 키로 암호화한 내용이 모두 풀리는지 · 이 버전이 아는 표와 칸인지 · 데이터베이스가 비어 있는지
// 번호(글·계정·답글·타래)는 백업 그대로 씁니다. 되살아나지 않는 것은 README 10.2를 참고하세요.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { decRaw, deriveKeys, isEnc } from '../src/crypto.js';
import { SCHEMA_VERSION } from '../src/schema-version.js';
import { ARCHIVE_BASE } from '../src/util.js';
import { ROOT } from './plugin-source.mjs';

const stop = msg => { console.error('\n멈췄습니다: ' + msg); process.exit(1); };
const num = n => Number(n).toLocaleString('ko-KR');

// ───── 실행 옵션 ─────
const opt = { files: [], check: false, partial: false, local: false, conf: '', persist: '' };
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === '--check') opt.check = true;
  else if (a === '--allow-partial') opt.partial = true;
  else if (a === '--local') opt.local = true;
  else if (a === '-c' || a === '--config') opt.conf = process.argv[++i] || '';
  else if (a === '--persist-to') opt.persist = process.argv[++i] || '';
  else if (a.startsWith('-')) stop('모르는 옵션입니다: ' + a);
  else opt.files.push(a);
}
if (!opt.files.length) {
  console.log('쓰는 법: node tools/restore.mjs <백업 파일들 또는 폴더> [--check] [--allow-partial] [--local]');
  process.exit(1);
}

// ───── 1. 백업 파일 ─────
function readPart(file) {
  let buf = fs.readFileSync(file);
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    try { buf = zlib.gunzipSync(buf); } catch (e) { stop('압축을 풀 수 없습니다(파일이 잘렸거나 깨짐): ' + file); }
  }
  let j;
  try { j = JSON.parse(buf.toString('utf8')); } catch (e) { stop('읽을 수 없는 파일입니다(잘렸거나 깨짐): ' + file); }
  if (!j || j.format !== 'rp-d1-backup' || !j.tables) stop('데이터베이스 통째로 백업 파일이 아닙니다: ' + file);
  if (j.v !== 2 && j.v !== 3) stop('이 도구가 모르는 백업 형식(' + j.v + ')입니다. 리치를 최신 버전으로 업데이트한 뒤 다시 실행하세요: ' + file);
  return Object.assign(j, { file });
}

/** 파일들을 번호순으로 맞춰 보고 표별 목록을 이어 붙입니다 */
function readBackup(args) {
  const files = args.flatMap(a => {
    if (!fs.existsSync(a)) stop('파일이 없습니다: ' + a);
    return fs.statSync(a).isDirectory() ? fs.readdirSync(a).filter(f => /\.json(\.gz)?$/.test(f)).sort().map(f => path.join(a, f)) : [a];
  });
  if (!files.length) stop('폴더에 백업 파일(.json.gz)이 없습니다.');
  const parts = files.map(readPart).sort((a, b) => a.part - b.part);
  const list = parts.map(p => '  ' + p.part + '번: ' + p.file).join('\n');
  if (new Set(parts.map(p => p.at)).size > 1) stop('서로 다른 때에 만든 백업이 섞여 있습니다. 이름이 같고 끝 번호만 다른 파일을 한 번에 넣으세요.\n' + list);
  parts.forEach((p, i) => { if (p.part !== i + 1) stop((p.part <= i ? p.part + '번 파일이 두 개 있습니다.' : i + 1 + '번 파일이 없습니다.') + '\n' + list); });
  if (!parts[parts.length - 1].last) stop('마지막 파일이 없습니다(' + (parts.length + 1) + '번부터).\n' + list);
  if (parts.slice(0, -1).some(p => p.last)) stop('마지막 표시가 있는 파일이 가운데에 있습니다.\n' + list);
  const tables = {};
  const fixed = new Set();
  for (const p of parts) for (const t of Object.keys(p.tables)) {
    const rows = p.tables[t];
    if (!p.fix) tables[t] = (tables[t] || []).concat(rows);
    // 백업하는 사이에 바뀐 것을 담은 파일(src/jobs.js dbBackup): 글은 바뀐 글만, 나머지는 표 전체가 들어 있습니다
    else if (t === 'posts') { const m = new Map((tables.posts || []).map(r => [r.id, r])); rows.forEach(r => m.set(r.id, r)); tables.posts = [...m.values()]; }
    else if (fixed.has(p.fix + t)) tables[t] = tables[t].concat(rows);
    else { fixed.add(p.fix + t); tables[t] = rows; }
  }
  for (const t of ['counters', 'meta', 'users', 'posts']) if (!tables[t]) stop('백업에 ' + t + ' 표가 없습니다.');
  return { parts, tables, at: parts[0].at, app: parts[0].app || '', schema: parts[0].schema || 0, changed: !!parts[parts.length - 1].changed };
}

// ───── 2. 암호화 키 ─────
function askKey() {
  if (process.env.ENC_KEY) return Promise.resolve(process.env.ENC_KEY.trim());
  if (!process.stdin.isTTY) stop('암호화 키가 필요합니다. 환경 변수 ENC_KEY로 넣으세요.');
  return new Promise(resolve => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question('암호화 키(입력해도 화면에 보이지 않습니다): ', v => { rl.close(); console.log(''); resolve(v.trim()); });
    rl._writeToOutput = () => {}; // 친 글자를 화면에 남기지 않음
  });
}

// 암호화한 칸마다 [칸, 보여 줄 이름, 암호화할 때 쓴 자리 이름]. src/의 enc(…)와 같아야 합니다(dev/test/restore.mjs가 빠진 칸이 없는지 확인)
const SEALED = {
  posts: [['content', '본문', r => 'post:' + r.id], ['cw', 'CW', r => 'post:' + r.id + ':cw'], ['media', '이미지 주소', r => 'post:' + r.id + ':media'],
    ['npc_enc', 'NPC', r => 'post:' + r.id + ':npc'], ['event', '장소·날짜', r => 'post:' + r.id + ':event'], ['plug', '플러그인 자료', r => 'post:' + r.id + ':plug'], ['source_enc', '원래 주소', r => 'post:' + r.id + ':uri']],
  users: [['display_name', '이름', r => 'user:' + r.id + ':displayName'], ['bio', '소개', r => 'user:' + r.id + ':bio'], ['fields', '프로필 항목', r => 'user:' + r.id + ':fields'],
    ['avatar_url', '프로필 사진', r => 'user:' + r.id + ':avatarUrl'], ['header_url', '헤더 사진', r => 'user:' + r.id + ':headerUrl']],
  aus: [['name', '이름', r => 'au:' + r.id + ':name'], ['profiles', '프로필', r => 'au:' + r.id + ':profiles']],
  npcs: [['data', '내용', r => 'npc:' + r.id]],
  scheduled: [['data', '내용', r => 'sched:' + r.id]],
  thread_saves: [['title', '제목', r => 'tsave:' + r.user_id], ['memo', '메모', r => 'tsave:' + r.user_id + ':memo']],
  settings: [['v', '값', r => r.k + ':' + r.user_id]],
  meta: [['v', '값', r => (r.k === 'vapid_priv' ? 'vapid' : String(r.k).startsWith('pkv:') ? r.k : 'meta:' + r.k)]],
};
const ROW_NAME = {
  posts: r => r.id + '번 글', users: r => '계정 @' + r.handle, aus: r => r.id + '번 구분', npcs: r => r.id + '번 NPC', scheduled: r => r.id + '번 예약 글',
  thread_saves: r => '보관한 ' + r.root_id + '번 타래', settings: r => r.user_id + '번 계정의 설정 ' + r.k, meta: r => '사이트 자료 ' + r.k,
};

/** 암호화한 칸을 모두 풀어 봅니다. 하나도 풀리지 않으면 틀린 키, 일부만 풀리지 않으면 손상된 것 */
async function checkKey(key, tables) {
  try { await deriveKeys(key); } catch (e) { stop('암호화 키의 모양이 올바르지 않습니다(44자, 끝이 =). README 4.1에서 보관한 값을 그대로 넣으세요.'); }
  const env = { ENC_KEY: key };
  const todo = [];
  for (const t of Object.keys(tables)) for (const r of tables[t]) for (const c of Object.keys(r)) {
    if (!isEnc(r[c])) continue;
    const s = (SEALED[t] || []).find(x => x[0] === c);
    todo.push({ v: r[c], ad: s ? s[2](r) : '', name: (ROW_NAME[t] || (() => t))(r) + '(' + (s ? s[1] : c) + ')' });
  }
  const bad = [];
  for (let i = 0; i < todo.length; i += 500) {
    const r = await Promise.all(todo.slice(i, i + 500).map(async x => (await decRaw(env, x.v, x.ad)).ok));
    r.forEach((ok, j) => { if (!ok) bad.push(todo[i + j].name); });
  }
  if (!todo.length) stop('백업에 암호화한 글이나 이름이 없어 키를 확인할 수 없습니다.');
  if (bad.length === todo.length) stop('이 암호화 키로는 백업의 글을 풀 수 없습니다. 백업한 사이트의 키인지 확인하세요.');
  if (!bad.length) return;
  const list = num(todo.length) + '곳 중 ' + num(bad.length) + '곳이 이 키로 풀리지 않습니다(손상되었거나, 백업하기 전부터 읽을 수 없던 것):\n' +
    bad.slice(0, 20).map(x => '  ' + x).join('\n') + (bad.length > 20 ? '\n  … 외 ' + num(bad.length - 20) + '곳' : '');
  if (!opt.partial) stop(list + '\n먼저 다른 날의 백업을 --check로 확인해 보세요. 이대로 나머지만 되살리려면 --allow-partial을 붙여 다시 실행하세요.');
  console.log('주의: ' + list + '\n--allow-partial을 붙여 그대로 진행합니다. 위의 것은 되살린 뒤에도 읽을 수 없습니다.');
}

// ───── 3. 되살릴 행 ─────
/** 새 사이트에 그대로 두면 안 되는 행을 빼고, 번호표가 실제 번호보다 작지 않게 맞춥니다 */
function prepare(tables) {
  const T = Object.assign({}, tables);
  // 사이트 주소는 새로 접속한 주소로, 임시 비밀번호와 새 버전 확인 결과는 지난 것이라 뺍니다
  T.meta = T.meta.filter(r => !/^(site_url|upstream_version|sidx)$|^(pw_reset|brand_icon):/.test(r.k));
  // 글에 붙지 않은 이미지 기록: 되살린 사이트가 원래 사이트의 이미지를 정리하지 않게 뺍니다
  T.media_files = (T.media_files || []).filter(r => Number(r.post_id) !== 0);
  // 올리는 도중에 백업된 예약 글: 이미 올라갔을 수 있어 자동으로 다시 올리지 않습니다
  T.scheduled = (T.scheduled || []).map(r => (r.state === 'busy' ? Object.assign({}, r, { state: 'fail', error: '올리는 도중에 백업되어 올라갔는지 확인할 수 없습니다.' }) : r));
  // 백업하는 사이에 올라온 글이 있으면 번호표가 글보다 먼저 저장되어 작을 수 있습니다
  const max = (rows, f) => (rows || []).reduce((m, r) => Math.max(m, f(r)), 0);
  const id = r => Number(r.id) || 0;
  const at = {
    post_seq: max(T.posts.filter(r => id(r) <= ARCHIVE_BASE), id), import_seq: max(T.posts, id), user_seq: max(T.users, id),
    au_seq: max(T.aus, id), npc_seq: max(T.npcs, id), sched_seq: max(T.scheduled, id), rev: max(T.posts, r => Math.max(Number(r.rev) || 0, Number(r.crev) || 0)),
  };
  T.counters = T.counters.map(r => (at[r.k] > r.n ? { k: r.k, n: at[r.k] } : r));
  return T;
}

// ───── 4. SQL ─────
const PIECE = 20000;      // 긴 값을 나누는 글자 수(D1은 문장 하나가 100KB까지)
const STMT = 60000;       // 문장 하나에 담는 크기(바이트)
const name = s => '"' + String(s).replace(/"/g, '""') + '"';
function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return String(v);
  let t = String(v), open = '', close = '';
  // 그대로 적을 수 없는 것은 글에 없는 글자로 바꿔 적고 SQLite가 되돌리게 합니다(wrangler는 글 안의 BEGIN TRANSACTION도 막음)
  const swap = (re, to, back) => {
    if (!re.test(t)) return;
    let m = 0xe000;
    while (t.includes(String.fromCharCode(m))) m++;
    t = t.replace(re, to(String.fromCharCode(m)));
    open = 'replace(' + open; close += `, '${String.fromCharCode(m)}', ${back})`;
  };
  swap(/\0/g, m => m, 'char(0)');
  swap(/(BEGIN) (TRANSACTION)/gi, m => '$1' + m + '$2', "' '");
  return open + "'" + t.replace(/'/g, "''") + "'" + close;
}
const pieces = s => { const out = []; for (let i = 0; i < s.length;) { let e = Math.min(s.length, i + PIECE); if (e < s.length && /[\ud800-\udbff]/.test(s[e - 1])) e--; out.push(s.slice(i, e)); i = e; } return out; };

/** 표 하나의 INSERT 문장들. 한 문장에 들어가지 않는 긴 값은 앞부분만 넣고 뒤를 이어 붙입니다 */
function* insertSql(table, cols, pk, rows) {
  const into = `INSERT INTO ${name(table)} (${cols.map(name).join(', ')}) VALUES\n`;
  let buf = [], size = 0;
  const flush = function* () { if (buf.length) yield into + buf.join(',\n') + ';\n'; buf = []; size = 0; };
  for (const r of rows) {
    const long = Buffer.byteLength(JSON.stringify(r)) > STMT ? cols.filter(c => typeof r[c] === 'string' && r[c].length > PIECE / 8 && !pk.includes(c)) : [];
    const v = '(' + cols.map(c => (long.includes(c) ? "''" : lit(r[c]))).join(', ') + ')';
    const n = Buffer.byteLength(v);
    if (size + n > STMT) yield* flush();
    buf.push(v); size += n;
    if (!long.length) continue;
    yield* flush();
    const where = pk.map(c => name(c) + ' = ' + lit(r[c])).join(' AND ');
    for (const c of long) for (const p of pieces(r[c])) yield `UPDATE ${name(table)} SET ${name(c)} = ${name(c)} || ${lit(p)} WHERE ${where};\n`;
  }
  yield* flush();
}

// ───── 5. wrangler ─────
const WRANGLER = path.join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
function d1(args, show) {
  const r = spawnSync(process.execPath, [WRANGLER, 'd1', 'execute', 'DB', opt.local ? '--local' : '--remote', '--yes',
    ...(opt.conf ? ['-c', opt.conf] : []), ...(opt.local && opt.persist ? ['--persist-to', opt.persist] : []), ...args],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: show ? ['inherit', 'inherit', 'inherit'] : ['ignore', 'pipe', 'pipe'] });
  return { ok: r.status === 0, out: String(r.stdout || ''), err: String(r.stderr || '') };
}
function ask(sql) {
  const r = d1(['--json', '--command', sql]);
  const at = r.out.search(/^\s*[[{]/m);
  let j = null;
  try { j = JSON.parse(r.out.slice(at)); } catch (e) { j = null; }
  if (!r.ok || !Array.isArray(j)) stop('데이터베이스를 읽지 못했습니다. npx wrangler login과 wrangler.toml의 database_id를 확인하세요.\n' + (r.err || r.out).slice(-1500));
  return j.map(x => x.results || []);
}
/** 표마다 행 수 [{ t, n }] */
const counts = tables => Object.entries(ask('SELECT ' + tables.map(t => `(SELECT count(*) FROM ${name(t)}) AS ${name(t)}`).join(', '))[0][0]).map(([t, n]) => ({ t, n }));

/** 표·칸을 확인합니다. 돌려주는 것: { 표: { cols, pk } } */
function readShape(tables) {
  const info = ask("SELECT m.name AS t, c.name AS c, c.pk AS pk FROM sqlite_master m, pragma_table_info(m.name) c WHERE m.type = 'table' AND m.name IN (" + tables.map(lit).join(', ') + ')')[0];
  const shape = {};
  for (const r of info) { const s = shape[r.t] = shape[r.t] || { cols: [], pk: [] }; s.cols.push(r.c); if (r.pk) s.pk.push(r.c); }
  return shape;
}

// ───── 실행 ─────
if (!opt.check && !fs.existsSync(WRANGLER)) stop('배포 도구가 없습니다. 이 폴더에서 npm install을 먼저 실행하세요.');
const B = readBackup(opt.files);
console.log('백업: ' + new Date(B.at).toLocaleString('ko-KR') + ' · 파일 ' + B.parts.length + '개 · 본체 ' + (B.app || '(적혀 있지 않음)') + ' · 표 번호 ' + (B.schema || '(적혀 있지 않음)'));
console.log('계정 ' + num(B.tables.users.length) + '개, 글 ' + num(B.tables.posts.length) + '개');
if (B.schema > SCHEMA_VERSION) stop('이 폴더의 리치보다 새 버전에서 만든 백업입니다(표 번호 ' + B.schema + ', 이 폴더는 ' + SCHEMA_VERSION + '). 리치를 업데이트한 뒤 다시 실행하세요.');
if (B.changed) console.log('주의: 백업하는 동안 글이나 설정이 계속 바뀌어, 일부가 서로 다른 때의 내용일 수 있습니다. 다른 백업이 있으면 그것을 쓰는 편이 낫습니다.');
await checkKey(await askKey(), B.tables);
console.log('파일과 암호화 키를 확인했습니다.');
if (opt.check) process.exit(0);

const T = prepare(B.tables);
const TABLES = Object.keys(T);
const shape = readShape(TABLES);
const noTable = TABLES.filter(t => !shape[t]);
if (noTable.length) stop('데이터베이스에 표가 없습니다(' + noTable.join(', ') + '). npm run deploy로 표를 먼저 만드세요.');
for (const t of TABLES) {
  const cols = new Set(T[t].flatMap(r => Object.keys(r)));
  const extra = [...cols].filter(c => !shape[t].cols.includes(c));
  if (extra.length) stop('이 버전이 모르는 칸이 백업에 있습니다(' + t + ': ' + extra.join(', ') + '). 리치를 백업한 사이트와 같거나 새로운 버전으로 업데이트하세요.');
  shape[t].use = [...cols];
  const keys = new Set(T[t].map(r => JSON.stringify(shape[t].pk.map(c => r[c]))));
  if (keys.size !== T[t].length) stop('백업의 ' + t + ' 표에 같은 번호가 두 번 있습니다. 파일이 바뀌지 않았는지 확인하세요.');
}
const OWN = ['counters', 'meta']; // 새 사이트에 접속만 해도 생기는 값
const used = counts(TABLES.filter(t => !OWN.includes(t))).filter(r => Number(r.n) > 0);
if (used.length) stop('비어 있지 않은 데이터베이스입니다(' + used.map(r => r.t + ' ' + num(r.n) + '행').join(', ') + '). 이미 있는 자료를 덮어쓰지 않습니다. 새 데이터베이스를 만들어 연결하세요.');

// 무료 요금제의 하루 쓰기 한도(10만 행). 글은 색인까지 7행으로 셉니다
const writes = TABLES.reduce((n, t) => n + T[t].length * (t === 'posts' ? 7 : 2), 0);
if (!opt.local && writes > 90000) console.log('주의: D1 쓰기가 약 ' + num(writes) + '행입니다. 무료 요금제의 하루 한도(10만 행)를 넘으면 되살리기가 실패할 수 있습니다. 되살리는 동안 Workers Paid 요금제를 쓰세요.');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lychee-restore-'));
const file = path.join(dir, 'restore.sql');
let done;
try {
  const fd = fs.openSync(file, 'w', 0o600);
  fs.writeSync(fd, OWN.map(t => `DELETE FROM ${name(t)};\n`).join(''));
  for (const t of TABLES) if (T[t].length) for (const s of insertSql(t, shape[t].use, shape[t].pk, T[t])) fs.writeSync(fd, s);
  fs.closeSync(fd);
  console.log('데이터베이스에 씁니다.');
  done = d1(['--file', file], !opt.local);
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

const now = counts(TABLES);
const wrong = now.filter(r => Number(r.n) !== T[r.t].length);
if (!done.ok || wrong.length) {
  const left = now.some(r => !OWN.includes(r.t) && Number(r.n) > 0);
  stop('되살리기를 마치지 못했습니다.' + (done.err ? '\n' + done.err.slice(-1500) : '') + '\n' + (left
    ? '일부만 들어갔습니다. 이 데이터베이스를 지우고 새로 만든 뒤 다시 실행하세요.'
    : '데이터베이스에는 아무것도 들어가지 않았습니다. 원인을 고친 뒤 그대로 다시 실행하면 됩니다.'));
}
console.log('되살렸습니다: 계정 ' + num(T.users.length) + '개, 글 ' + num(T.posts.length) + '개.');
if (!opt.local) console.log('사이트에 같은 암호화 키를 넣어야 글이 보입니다: npx wrangler secret put ENC_KEY');
