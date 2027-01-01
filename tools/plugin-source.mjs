// 플러그인을 받는 도구(plugin-get.mjs, plugin-get-all.mjs)가 함께 쓰는 주소 규칙
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 시험용: LYCHEE_ALLOW_LOCAL=1 이면 http://127.0.0.1 주소도 받습니다
export const okUrl = u => /^https:\/\/[^\s"'<>]{1,500}$/.test(u) || (process.env.LYCHEE_ALLOW_LOCAL === '1' && /^http:\/\/127\.0\.0\.1:\d+\//.test(u));

/** GitHub 폴더·파일 주소 → 파일을 바로 받을 수 있는 주소 */
export function rawBase(u) {
  let m = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:tree|blob)\/([^/]+)\/(.+?)\/?$/.exec(u);
  if (m) {
    const p = m[4].replace(/\/plugin\.json$/, '');
    return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${p}/`;
  }
  m = /^(.*\/)plugin\.json$/.exec(u);
  if (m) return m[1];
  return u.endsWith('/') ? u : u + '/';
}
/** 카탈로그 주소 → index.json 주소(GitHub 저장소·폴더 주소도 받음) */
export function catalogIndex(u) {
  const m = /^https:\/\/github\.com\/([^/]+)\/([^/#?]+?)(?:\.git)?\/?$/.exec(u);
  if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/HEAD/index.json`;
  if (/\.json$/.test(u)) return rawBase(u).replace(/\/$/, '');
  return rawBase(u) + 'index.json';
}
/** wrangler.toml의 PLUGIN_CATALOG. 없으면 빈 글자 */
export function catalogFromToml() {
  try {
    const m = /^\s*PLUGIN_CATALOG\s*=\s*"([^"]*)"/m.exec(fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8'));
    return m ? m[1].trim() : '';
  } catch (e) { return ''; }
}
