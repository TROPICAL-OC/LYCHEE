// 데이터베이스 표 모양이 바뀌면 번호(src/schema-version.js)를 1 올립니다. npm run site가 버전 번호보다 먼저 실행합니다.
// migrations/*.sql과 src/schema.js의 UPGRADES를 봅니다(설명과 빈칸은 빼고).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const FILE = path.join(ROOT, 'src', 'schema-version.js');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

const sql = fs.readdirSync(path.join(ROOT, 'migrations')).filter(f => f.endsWith('.sql')).sort().map(f => read('migrations/' + f)).join('\n');
const upgrades = /const UPGRADES = \[([\s\S]*?)\n\];/.exec(read('src/schema.js'));
if (!upgrades) throw new Error('src/schema.js에서 UPGRADES를 찾지 못했습니다.');
const plain = sql.replace(/--[^\n]*/g, '') + '\n' + upgrades[1].replace(/^\s*\/\/[^\n]*/gm, '');
const hash = crypto.createHash('sha256').update(plain.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 16);

const old = fs.readFileSync(FILE, 'utf8');
// 병합 충돌로 번호가 둘이면 큰 쪽에서 이어 올립니다
const have = [...old.matchAll(/SCHEMA_VERSION = (\d+)/g)].map(m => Number(m[1]));
const hashes = [...old.matchAll(/표 해시: ([0-9a-f]+)/g)].map(m => m[1]);
const last = Math.max(0, ...have);
if (have.length === 1 && hashes.length === 1 && hashes[0] === hash) {
  console.log('표 번호 그대로: ' + last);
} else {
  fs.writeFileSync(FILE, old.replace(/^(<{7}|={7}|>{7}|\|{7}).*\n/gm, '').split('export const')[0] + `export const SCHEMA_VERSION = ${last + 1};\n// 표 해시: ${hash}\n`);
  console.log('표 번호: ' + last + ' → ' + (last + 1));
}
