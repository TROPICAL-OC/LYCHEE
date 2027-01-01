// 화면 코드의 모듈(src/screen/)을 한 파일로 묶습니다. 브라우저는 묶은 파일 하나만 받습니다.
// esbuild는 저장소 맨 위에서 npm install을 하면 설치됩니다.
// 사용: require('./bundle').bundle()          묶은 코드(줄이지 않음)
//       node dev/tools/bundle.js <출력 파일>   리치 lite의 Apps Script용 JavaScript.html(<script> 파일, 줄임)
const fs = require('fs');
const path = require('path');
const { esbuild, minify } = require('./minify');

const SRC = path.join(__dirname, '..', 'src');

function bundle() {
  if (!esbuild) throw new Error('esbuild를 찾지 못했습니다. 저장소 맨 위에서 npm install을 먼저 실행하세요.');
  const out = esbuild.buildSync({
    absWorkingDir: SRC, entryPoints: ['screen/main.js'], bundle: true, write: false, format: 'iife', charset: 'utf8', legalComments: 'none',
    banner: { js: "'use strict';" }, logLevel: 'silent',
  });
  // 이름을 잘못 가져온 것 등은 경고여도 멈춥니다
  if (out.warnings.length) throw new Error(out.warnings.map(w => (w.location ? w.location.file + ':' + w.location.line + ' ' : '') + w.text).join('\n'));
  return out.outputFiles[0].text;
}
/** Apps Script용: <script> … </script>로 감싼 파일의 내용 */
function scriptHtml(small) {
  const js = small ? minify(bundle(), 'js') : bundle();
  if (/<\/script/i.test(js)) throw new Error('묶은 코드에 </script가 생겨 Apps Script 파일로 쓸 수 없습니다');
  return `<script>\n${js}</script>\n`;
}
module.exports = { bundle, scriptHtml };

if (require.main === module) {
  if (!process.argv[2]) throw new Error('출력 파일을 적어 주세요. 예: node dev/tools/bundle.js JavaScript.html');
  fs.writeFileSync(process.argv[2], scriptHtml(true));
  console.log('묶음: ' + process.argv[2]);
}
