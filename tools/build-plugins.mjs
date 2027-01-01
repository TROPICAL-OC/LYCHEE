// 코드 플러그인 묶기
// plugins/<id>/plugin.json(kind: "code")을 찾아 아래 세 파일을 만들고, index.html의 버전 표시를 바꿉니다.
//   src/plugins.gen.js   서버 묶음(각 플러그인의 server.js)
//   public/plugins.js    화면 묶음(각 플러그인의 client.js)
//   public/plugins.css   화면 꾸밈(각 플러그인의 style.css)
// wrangler.toml의 [build] command로 배포할 때와 wrangler dev를 켤 때마다 실행됩니다.
// Cloudflare Workers는 실행 중에 문자열을 코드로 바꾸지 못해서, 코드 플러그인은 이렇게 배포 때 함께 묶습니다.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { formatOk, ID_RE, FILE_RE, SERVER_HOOKS } from '../src/plugin-format.js';
import { pluginInfo } from '../src/plugin-info.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PDIR = path.join(ROOT, 'plugins');
const fail = msg => { console.error('플러그인 묶기 실패: ' + msg); process.exit(1); };
const writeIfChanged = (file, text) => {
  // 같은 내용이면 쓰지 않습니다(wrangler dev가 파일 변경을 보고 다시 묶는 일이 없도록)
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return false;
  fs.writeFileSync(file, text);
  return true;
};
const pick = m => {
  const s = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
  return {
    id: m.id, name: s(m.name, 40) || m.id, version: s(m.version, 20) || '0', author: s(m.author, 40), description: s(m.description, 200),
    homepage: /^https:\/\/[^\s"'<>]{1,300}$/.test(String(m.homepage || '')) ? String(m.homepage) : '',
    ...pluginInfo(m), // 없어도 멈추지 않습니다(예전에 설치한 플러그인). 새로 받을 때 tools/plugin-get.mjs가 검사합니다
    permissions: (Array.isArray(m.permissions) ? m.permissions : []).map(p => s(p, 20)).filter(Boolean).slice(0, 10),
    requires: (Array.isArray(m.requires) ? m.requires : []).map(String).filter(x => ID_RE.test(x) && x !== m.id).slice(0, 5),
  };
};

// ── 찾기·검사 ──
const found = [];
if (fs.existsSync(PDIR)) {
  for (const d of fs.readdirSync(PDIR).sort()) {
    if (d.startsWith('.') || d.startsWith('_')) continue;
    const dir = path.join(PDIR, d);
    if (!fs.statSync(dir).isDirectory()) continue;
    const mf = path.join(dir, 'plugin.json');
    if (!fs.existsSync(mf)) continue;
    let m;
    try { m = JSON.parse(fs.readFileSync(mf, 'utf8')); } catch (e) { fail(`plugins/${d}/plugin.json이 올바른 JSON이 아닙니다.`); }
    if (!formatOk(m.lychee)) fail(`plugins/${d}: 이 리치가 지원하지 않는 플러그인 형식입니다(lychee: ${m.lychee}). 리치를 업데이트해 주세요.`);
    if (m.kind !== 'code') { console.log(`건너뜀: plugins/${d}(설정형 플러그인은 사이트의 설정 → 플러그인에서 설치합니다)`); continue; }
    if (!ID_RE.test(String(m.id || '')) || m.id !== d) fail(`plugins/${d}: plugin.json의 id가 폴더 이름과 같아야 하고, 영문 소문자·숫자·- 로 3~40자여야 해요.`);
    for (const k of ['server', 'client', 'style']) {
      if (m[k] == null || m[k] === '') continue;
      if (!FILE_RE.test(String(m[k]))) fail(`plugins/${d}: ${k} 파일 이름이 올바르지 않습니다(${m[k]}). 같은 폴더의 .js/.css 파일 이름만 사용할 수 있습니다.`);
      if (!fs.existsSync(path.join(dir, m[k]))) fail(`plugins/${d}: ${k} 파일(${m[k]})이 없습니다.`);
    }
    found.push({ dir: d, m });
  }
}

// ── 함께 필요한 플러그인(requires) ──
// 확장 플러그인만 남고 필요한 플러그인이 없으면 멈춥니다(설치할 때는 먼저 설치하라고, 지울 때는 확장을 먼저 지우라고)
for (const p of found) {
  for (const need of pick(p.m).requires) {
    if (!found.some(x => x.m.id === need)) fail(`plugins/${p.dir}(${pick(p.m).name})은(는) '${need}' 플러그인이 있어야 동작합니다. '${need}'을(를) 먼저 설치하거나, '${need}'을(를) 지우려면 '${p.m.id}'을(를) 먼저 지워 주세요.`);
  }
}

// ── 서버 묶음 ──
// server.js를 미리 한 번 불러 봐서, 문법 오류가 있는 플러그인 때문에 사이트 전체가 멈추는 배포를 막습니다
for (const p of found) {
  if (!p.m.server) continue;
  let mod;
  try { mod = await import(pathToFileURL(path.join(PDIR, p.dir, p.m.server)).href + '?check=' + Date.now()); } catch (e) {
    fail(`plugins/${p.dir}/${p.m.server}를 불러오지 못했습니다: ${e && e.message}`);
  }
  const s = mod && mod.default;
  if (!s || typeof s !== 'object') fail(`plugins/${p.dir}/${p.m.server}는 export default { ... } 로 객체를 내보내야 해요.`);
  if (s.api != null && (typeof s.api !== 'object' || Object.values(s.api).some(f => typeof f !== 'function'))) fail(`plugins/${p.dir}: api는 함수들을 담은 객체여야 해요.`);
  if (s.botCommands != null && !Array.isArray(s.botCommands)) fail(`plugins/${p.dir}: botCommands는 목록이어야 해요.`);
  for (const k of SERVER_HOOKS) if (s[k] != null && typeof s[k] !== 'function') fail(`plugins/${p.dir}: ${k}는 함수여야 해요.`);
}
const gen = ['// 이 파일은 배포할 때 tools/build-plugins.mjs가 다시 만듭니다. 직접 고치지 마세요.',
  '// 코드 플러그인(plugins/<id>/)이 없으면 빈 목록입니다.'];
found.forEach((p, i) => { if (p.m.server) gen.push(`import s${i} from '../plugins/${p.dir}/${p.m.server}';`); });
gen.push(found.length ? 'export const CODE_PLUGINS = [' : 'export const CODE_PLUGINS = [];');
if (found.length) {
  found.forEach((p, i) => gen.push(`  { manifest: ${JSON.stringify(pick(p.m))}, server: ${p.m.server ? 's' + i : '{}'} },`));
  gen.push('];');
}
// 원본 저장소 주소(UPSTREAM 파일): 서버가 새 버전이 있는지 볼 때 씁니다(src/update.js)
const upFile = path.join(ROOT, 'UPSTREAM');
const upstream = (fs.existsSync(upFile) ? fs.readFileSync(upFile, 'utf8') : '').split('\n')[0].trim();
gen.push(`export const UPSTREAM = ${JSON.stringify(upstream)};`);
writeIfChanged(path.join(ROOT, 'src', 'plugins.gen.js'), gen.join('\n') + '\n');

// ── 화면 묶음 ──
// 각 플러그인의 client.js는 자기 함수 안에서 돌고, lychee.plugin(…)으로 넘긴 id와 상관없이 폴더 id로 등록됩니다.
// 한 플러그인의 화면 코드가 실행 중 오류를 내도 다른 플러그인과 사이트는 그대로 돕니다.
/** 플러그인 하나의 화면 코드. 문법 오류가 하나라도 있으면 묶음 전체가 실행되지 않으므로 배포 전에 멈춥니다(읽기만 하고 실행하지 않음) */
function clientCode(p) {
  const file = `plugins/${p.dir}/${p.m.client}`;
  const code = fs.readFileSync(path.join(PDIR, p.dir, p.m.client), 'utf8');
  const wrapped = `(function (lychee) {\ntry {\n${code}\n} catch (e) { console.error('플러그인 화면 코드 오류: ${p.m.id}', e); }\n})({ plugin: function (_id, setup) { window.lychee.plugin(${JSON.stringify(p.m.id)}, setup); } });`;
  try { new vm.Script(wrapped, { filename: file, lineOffset: -2 }); } catch (e) {
    const at = /:(\d+)\n/.exec(String(e && e.stack));
    fail(`${file}에 문법 오류가 있습니다${at ? `(${at[1]}번째 줄)` : ''}: ${e && e.message}`);
  }
  return wrapped;
}
/** 플러그인 하나의 꾸밈. 플러그인을 끄면 화면이 이 @media 덩어리만 빼므로(syncPluginCss) 하나로 감쌉니다. 괄호가 맞지 않으면 뒤에 묶이는 플러그인의 꾸밈까지 깨지므로 배포 전에 멈춥니다 */
function styleCode(p) {
  const text = fs.readFileSync(path.join(PDIR, p.dir, p.m.style), 'utf8');
  const bad = cssProblem(text);
  if (bad) fail(`plugins/${p.dir}/${p.m.style}: ${bad}`);
  return `@media all {\n${text}\n}`;
}
/** 닫지 않은 주석·따옴표·중괄호가 있으면 안내 문구, 없으면 빈 글자 */
function cssProblem(text) {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '\\') i++;
    else if (ch === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) + 1;
      if (!i) return '닫지 않은 주석(/*)이 있습니다.';
    } else if (ch === '"' || ch === "'") {
      for (i++; i < text.length && text[i] !== ch; i++) {
        if (text[i] === '\\') i++;
        else if (text[i] === '\n') return `닫지 않은 따옴표(${ch})가 있습니다.`;
      }
      if (i >= text.length) return `닫지 않은 따옴표(${ch})가 있습니다.`;
    } else if (/^url\(\s*[^\s"']/i.test(text.slice(i, i + 12))) { // 따옴표 없는 주소 안의 글자는 세지 않음
      i = text.indexOf(')', i);
      if (i < 0) return '닫지 않은 url(이 있습니다.';
    } else if (ch === '{') depth++;
    else if (ch === '}' && --depth < 0) return '여는 중괄호({) 없이 닫는 중괄호(})가 있습니다.';
  }
  return depth ? '닫지 않은 중괄호({)가 있습니다.' : '';
}
const js = ['/* 코드 플러그인 화면 묶음: tools/build-plugins.mjs가 만듭니다. 직접 고치지 마세요. */',
  'window.lychee = window.lychee || { plugin: function (id, setup) { (window.__lycheeQueue = window.__lycheeQueue || []).push({ id: String(id), setup: setup }); } };',
  `window.__lycheeCode = ${JSON.stringify(found.map(p => p.m.id))};`,
  `window.__lycheeCss = ${JSON.stringify(found.filter(p => p.m.style).map(p => p.m.id))};`];
const css = ['/* 코드 플러그인 꾸밈 묶음: tools/build-plugins.mjs가 만듭니다 */'];
for (const p of found) {
  if (p.m.client) {
    js.push(`/* ── ${p.m.id} ${pick(p.m).version} ── */`, clientCode(p));
  }
  if (p.m.style) css.push(`/* ── ${p.m.id} ── */`, styleCode(p));
}
const jsText = js.join('\n') + '\n';
const cssText = css.join('\n') + '\n';
writeIfChanged(path.join(ROOT, 'public', 'plugins.js'), jsText);
writeIfChanged(path.join(ROOT, 'public', 'plugins.css'), cssText);

// index.html의 plugins.js·plugins.css 주소에 각 파일 내용의 해시(?h=)를 붙여 브라우저가 새 묶음을 받게 합니다.
// 서비스 워커는 받은 파일이 이 해시와 맞을 때만 저장합니다(배포가 퍼지는 사이 앞 판 파일이 굳지 않게). 예전 판의 ?v= 자리도 바꿉니다
const h = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 10);
const hv = { js: h(jsText), css: h(cssText) };
const idx = path.join(ROOT, 'public', 'index.html');
if (fs.existsSync(idx)) {
  const html = fs.readFileSync(idx, 'utf8').replace(/plugins\.(js|css)\?[vh]=[A-Za-z0-9]*/g, (_, ext) => `plugins.${ext}?h=${hv[ext]}`);
  writeIfChanged(idx, html);
}
console.log(found.length ? `코드 플러그인 ${found.length}개를 묶었습니다: ${found.map(p => p.m.id).join(', ')}` : '코드 플러그인 없음(plugins/ 폴더가 비어 있습니다)');
