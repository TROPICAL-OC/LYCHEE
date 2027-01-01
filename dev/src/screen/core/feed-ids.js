// 글 번호 목록: 순서 비교, 넣기, 빼기
import { CFG } from './config.js';
import { S } from './state.js';

/** 이 번호부터는 아직 보내는 중인 글(임시 번호) */
export const TEMP_BASE = 2e9;
/** 이 번호부터는 가져온 글 */
export function ARCH_BASE() { return CFG.archiveBase || 1000000; }

/**
 * 목록에서 a가 b보다 최근(위)인가. GitHub판은 가져온 글이 원래 쓴 날짜 자리에 끼므로 쓴 시각 순(같으면 번호, 서버와 같은 순서),
 * lite는 번호 순. 보내는 중인 글은 늘 맨 위
 */
export function newerId(a, b) {
  if (!CFG.importFeed || a >= TEMP_BASE || b >= TEMP_BASE) return a > b;
  const pa = S.posts.get(a), pb = S.posts.get(b);
  const ta = pa ? Number(pa.createdAt) || 0 : 0, tb = pb ? Number(pb.createdAt) || 0 : 0;
  return !pa || !pb || ta === tb ? a > b : ta > tb;
}
export function byNewest(a, b) { return newerId(a, b) ? -1 : newerId(b, a) ? 1 : 0; }
/** 홈·구분·프로필 목록에 보이는 글: 사이트 글, 그리고(GitHub판) 가져온 글 중 서버가 inFeed로 표시한 글 */
export function feedable(p) { return !!p && (p.id < ARCH_BASE() || p.id >= TEMP_BASE || (!!CFG.importFeed && !!p.inFeed)); }
/** 홈·구분 목록에는 원글을 가져오지 않은 답글(미확인 게시물의 답글)과 거기에 이어 쓴 글을 넣지 않습니다(offHome: 서버가 동기화 때 알려 줌) */
export function homeable(p) { return feedable(p) && !p.orphan && !p.offHome; }
export function addSorted(arr, id, asc) {
  if (arr.indexOf(id) >= 0) return false;
  const i = arr.findIndex(x => (asc ? newerId(x, id) : newerId(id, x)));
  if (i < 0) arr.push(id); else arr.splice(i, 0, id);
  return true;
}
export function removeId(arr, id) { const i = arr.indexOf(id); if (i >= 0) arr.splice(i, 1); return i >= 0; }
