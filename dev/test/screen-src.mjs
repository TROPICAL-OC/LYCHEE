// 화면 코드의 모듈(dev/src/screen/)을 이어 붙인 글: 함수 하나만 꺼내 시험할 때 씁니다(어느 모듈에 있든 찾도록)
import fs from 'node:fs';
import path from 'node:path';

export function screenSrc(srcDir) {
  const dir = path.join(srcDir, 'screen');
  return fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js')).sort()
    .map(f => fs.readFileSync(path.join(dir, f), 'utf8').replace(/^export /gm, '')).join('\n');
}
