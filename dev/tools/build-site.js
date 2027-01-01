// src/의 화면 파일(Index·Stylesheet·screen 폴더의 모듈)로 Cloudflare Pages에 올릴 site/ 폴더를 만듭니다.
// 같은 화면 코드가 구글 주소(Apps Script)와 따로 올린 사이트 양쪽에서 돌아갑니다.
// 사용: node tools/build-site.js [출력 폴더]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'src');
// --cf: Cloudflare Worker 하나로 설치할 때(화면과 서버가 같은 주소). config.js를 고칠 필요가 없습니다
const CF_MODE = process.argv.includes('--cf');
const OUT = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) || path.join(ROOT, 'site'));
const read = n => fs.readFileSync(path.join(SRC, n), 'utf8');
const { minify } = require('./minify');
const { bundle } = require('./bundle');

const css = read('Stylesheet.html').replace(/^\s*<style>\s*/i, '').replace(/\s*<\/style>\s*$/i, '\n');
const js = bundle();
const swSource = read('sw.js');
// 서비스 워커와 아이콘(이 파일이 고르는 것)이 바뀌어도 버전이 바뀌게(설치한 앱이 새 아이콘을 받도록)
const LYCHEE_DIR = path.join(__dirname, 'lychee');
const brandExtra = fs.readFileSync(__filename, 'utf8') + swSource +
  fs.readdirSync(path.join(LYCHEE_DIR, 'icons')).sort().map(f => fs.readFileSync(path.join(LYCHEE_DIR, 'icons', f)).toString('base64')).join('');
const version = crypto.createHash('sha256').update(css + js + read('Index.html') + brandExtra).digest('hex').slice(0, 10);
// 프로그램 이름: Cloudflare(GitHub)판은 리치, 구글 시트(Apps Script)판은 리치 lite. 로고·색·아이콘은 같습니다
const TITLE = CF_MODE ? '리치' : '리치 lite';
// app.js·style.css는 주소에 그 파일 내용의 해시(?h=)를 붙입니다. 서비스 워커가 받은 파일이 그 해시와 맞을 때만 저장해서,
// 배포가 퍼지는 사이 바로 앞 판의 파일을 받아도 그대로 굳지 않게 합니다(맞지 않으면 다시 받음)
const hashOf = text => crypto.createHash('sha256').update(text, 'utf8').digest('hex').slice(0, 10);
const cssOut = minify(css, 'css');
const LITE_TITLE = 'title: "리치 lite"'; // esbuild가 묶으면서 따옴표를 바꿉니다
if (!js.includes(LITE_TITLE)) throw new Error('화면 코드에서 기본 이름을 찾지 못했습니다');
const jsOut = minify(CF_MODE ? js.replace(LITE_TITLE, 'title: "리치"') : js, 'js');
const hCss = hashOf(cssOut), hJs = hashOf(jsOut);

let html = read('Index.html')
  .replace(/\s*<base target="_top">/, '')
  .replace(/<\?!= include\('Stylesheet'\); \?>/, `<link rel="stylesheet" href="style.css?h=${hCss}">`)
  .replace(/<\?= siteTitle \?>/g, TITLE)
  .replace(/\s*<script>window\.APP_CONFIG = <\?!= cfgJson \?>; window\.APP_THEME = <\?!= themeJson \?>;<\/script>/, '')
  .replace(/<\?!= include\('JavaScript'\); \?>/, `<script src="config.js?v=${version}"></script>\n  <script src="app.js?h=${hJs}"></script>`)
  .replace('<meta charset="utf-8">', [
    '<meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    // 밝은·어두운 화면을 사이트가 직접 지원한다고 알림. 삼성 인터넷(24 이상)이 다크 모드에서 색을 강제로 바꾸지 않고 사이트의 어두운 화면을 씁니다
    '  <meta name="color-scheme" content="light dark">',
    `  <title>${TITLE}</title>`,
    // 로그인한 사람만 보는 사이트: 검색에 안 나오게, 메신저 미리보기에는 내용 없이 이름만
    '  <meta name="robots" content="noindex, nofollow">',
    '  <meta name="description" content="로그인한 사람만 볼 수 있는 역극 타래입니다.">',
    `  <meta property="og:title" content="${TITLE}">`,
    '  <meta property="og:description" content="로그인한 사람만 열람할 수 있습니다.">',
    '  <meta property="og:type" content="website">',
    '  <meta name="theme-color" content="#f7f1f0" media="(prefers-color-scheme: light)">',
    '  <meta name="theme-color" content="#1b1516" media="(prefers-color-scheme: dark)">',
    '  <meta name="mobile-web-app-capable" content="yes">',
    '  <meta name="apple-mobile-web-app-capable" content="yes">',
    `  <meta name="apple-mobile-web-app-title" content="${TITLE}">`,
    // GitHub판은 서버가 꾸미기의 사이트 이름·로고로 만든 앱 정보 파일(app.webmanifest)을 씁니다
    `  <link rel="manifest" href="${CF_MODE ? 'app.webmanifest' : 'manifest.webmanifest'}">`,
    '  <link rel="icon" href="icons/icon-192.png" data-default-href="icons/icon-192.png">',
    '  <link rel="apple-touch-icon" href="icons/apple-touch-icon.png" data-default-href="icons/apple-touch-icon.png">',
  ].join('\n'));
// 리치(GitHub판): 코드 플러그인 묶음(public/plugins.js·plugins.css)을 app.js보다 먼저 불러 둡니다.
// 배포할 때 tools/build-plugins.mjs가 내용을 채우고 ?h= 를 각 파일의 내용 해시로 바꿉니다
if (CF_MODE) {
  html = html.replace(`<link rel="stylesheet" href="style.css?h=${hCss}">`, `<link rel="stylesheet" href="style.css?h=${hCss}">\n  <link rel="stylesheet" href="plugins.css?h=0">`)
    .replace(`<script src="app.js?h=${hJs}"></script>`, `<script src="plugins.js?h=0"></script>\n  <script src="app.js?h=${hJs}"></script>`);
  if (!html.includes('plugins.js?h=') || !html.includes('plugins.css?h=')) throw new Error('index.html에 플러그인 묶음 자리를 넣지 못했습니다');
}
if (/<\?/.test(html)) throw new Error('Apps Script 템플릿 표시가 남았습니다');
for (const must of ['style.css?h=', 'config.js?v=', 'app.js?h=', CF_MODE ? 'app.webmanifest' : 'manifest.webmanifest']) {
  if (!html.includes(must)) throw new Error('index.html에 ' + must + ' 가 없습니다');
}

const config = `// 이 파일만 고치면 됩니다. 고친 뒤 사이트 폴더를 다시 올리세요.
window.RP_SITE = {
  // 서버 주소: 구글 Apps Script 편집기의 [배포 → 배포 관리]에 있는 '웹 앱 URL'(…/exec 로 끝남)을 그대로 붙여넣으세요.
  api: 'https://script.google.com/macros/s/여기에-웹-앱-URL을-붙여넣기/exec',
  backend: 'gas', // 구글 시트판이라는 표시(바꾸지 마세요)

  // 이 사이트의 주소. 내 도메인을 연결했다면 그 주소를 넣으세요(예: 'https://rp.example.com/').
  // 넣어 두면 xxx.pages.dev 같은 다른 주소로 들어와도 이 주소로 옮겨 가고, 알림을 누르면 이 주소로 열립니다.
  siteUrl: '',
};
`;


const configCf = `// Cloudflare Worker 하나로 설치한 사이트: 화면과 서버가 같은 주소라 고칠 것이 없습니다.
window.RP_SITE = {
  api: '/',
  backend: 'cf',
  // 내 도메인을 연결했다면 그 주소를 넣으면 다른 주소(xxx.workers.dev)로 들어와도 이 주소로 옮겨 갑니다(예: 'https://rp.example.com/').
  siteUrl: '',
};
`;

const manifest = {
  name: TITLE,
  short_name: TITLE,
  id: './',
  start_url: './',
  scope: './',
  display: 'standalone',
  background_color: '#f7f1f0',
  theme_color: '#f7f1f0',
  lang: 'ko',
  icons: [
    { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

// 서비스 워커 원본(src/sw.js): 판 번호와 앱 정보 파일 이름을 채우고, @cf 표시 사이는 GitHub판에만 남깁니다
const fillSw = src => {
  const out = src
    .replace(/^\/\/ 만드는 도구\(.*\n/m, '')
    .replace(/^\/\/ @cf\n([\s\S]*?)^\/\/ @cf-end\n/gm, (m, body) => (CF_MODE ? body : ''))
    .replace('__VERSION__', version)
    .replace('__MANIFEST__', CF_MODE ? 'app.webmanifest' : 'manifest.webmanifest');
  if (/__[A-Z]+__|@cf/.test(out)) throw new Error('sw.js에 채우지 못한 자리가 남았습니다');
  return out;
};
const sw = fillSw(swSource);

// Cloudflare Pages 헤더. 화면을 고쳐 올리면 바로 반영되도록 진입 파일은 캐시하지 않고,
// 이 사이트는 서버(Cloudflare Worker *.workers.dev 또는 구글 Apps Script)로만 통신하게 막습니다(CSP).
// Worker를 내 도메인에 연결했다면 RP_API_ORIGIN=https://api.example.com 으로 빌드하세요
function apiOrigin() {
  const o = String(process.env.RP_API_ORIGIN || '').trim().replace(/\/+$/, '');
  if (!o) return '';
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(o)) throw new Error('RP_API_ORIGIN은 https://도메인 형식이어야 합니다');
  return ' ' + o + ' ' + o.replace(/^https/, 'wss');
}
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https:",
  "font-src 'self' https: data:",
  "img-src 'self' https: data: blob:",
  (CF_MODE
    // 같은 주소의 서버(실시간 연결 wss 포함) + 구글 도우미. 'self'가 같은 주소의 wss까지 허용하는 건 CSP3 규칙이고
    // Safari도 2022년(WebKit 235873)에 맞췄습니다. 그보다 오래된 브라우저는 실시간 연결만 막히고 주기적 확인으로 동작합니다.
    // 예전 값 'wss:'는 어느 서버로든 실시간 연결을 열 수 있어서 좁혔습니다.
    ? "connect-src 'self' https://script.google.com https://script.googleusercontent.com"
    : "connect-src 'self' https://*.workers.dev wss://*.workers.dev https://script.google.com https://script.googleusercontent.com" + apiOrigin()),
  "worker-src 'self'",
  // 플러그인이 넣는 유튜브 플레이어(쿠키를 덜 쓰는 주소만). 예: 프로필 확장판의 테마곡
  "frame-src https://www.youtube-nocookie.com",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');
// 판 번호(?v=)를 붙여 부르는 파일은 오래 저장해 두게 합니다(내용이 바뀌면 판 번호가 바뀜)
const LONG = 'Cache-Control: public, max-age=31536000, immutable';
const headers = `/*
  Content-Security-Policy: ${CSP}
  X-Content-Type-Options: nosniff
  X-Robots-Tag: noindex, nofollow
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000

/app.js
  ${LONG}
/style.css
  ${LONG}
${CF_MODE ? `/plugins.js
  ${LONG}
/plugins.css
  ${LONG}
` : ''}
/
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/config.js
  Cache-Control: no-cache
/manifest.webmanifest
  Cache-Control: no-cache
`;

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'icons'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'style.css'), cssOut);
fs.writeFileSync(path.join(OUT, 'app.js'), jsOut);
fs.writeFileSync(path.join(OUT, 'config.js'), CF_MODE ? configCf : config);
// 자리를 채운 결과의 문법이 깨지지 않았는지 읽어 봅니다(실행하지 않고 문법만)
try { new Function(sw); } catch (e) { throw new Error('sw.js 문법 오류: ' + e.message); }
fs.writeFileSync(path.join(OUT, 'sw.js'), sw);
if (CF_MODE) {
  // 빈 묶음(코드 플러그인이 없을 때). 배포할 때 tools/build-plugins.mjs가 다시 씁니다
  fs.writeFileSync(path.join(OUT, 'plugins.js'), "/* 코드 플러그인 화면 묶음: tools/build-plugins.mjs가 만듭니다. 직접 고치지 마세요. */\nwindow.lychee = window.lychee || { plugin: function (id, setup) { (window.__lycheeQueue = window.__lycheeQueue || []).push({ id: String(id), setup: setup }); } };\nwindow.__lycheeCode = [];\n");
  fs.writeFileSync(path.join(OUT, 'plugins.css'), '/* 코드 플러그인 꾸밈 묶음: tools/build-plugins.mjs가 만듭니다 */\n');
}
fs.writeFileSync(path.join(OUT, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n');
fs.writeFileSync(path.join(OUT, '_headers'), headers);
const ICONS = path.join(LYCHEE_DIR, 'icons');
for (const f of fs.readdirSync(ICONS)) if (!/^preview-/.test(f)) fs.copyFileSync(path.join(ICONS, f), path.join(OUT, 'icons', f));
console.log('site built:', OUT, 'version', version);
