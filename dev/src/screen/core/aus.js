// 세계관(AU) 구분의 이름과 목록
import { S } from './state.js';
import { K, store } from './store.js';
import { esc } from './text.js';
import { skinFor } from '../plugins/skins.js';

export function auName(au) { const a = au ? S.aus.get(au) : null; return a ? a.name : ''; }
export function auList() { return Array.from(S.aus.values()); }
export function setAus(list) {
  const sig = JSON.stringify(list || []);
  if (sig === S.ausSig) return false;
  S.ausSig = sig;
  S.aus = new Map((list || []).map(a => [a.id, a]));
  if (S.homeAu !== 'all' && S.homeAu !== '0' && !S.aus.has(+S.homeAu)) { S.homeAu = 'all'; store.set(K.homeAu, 'all'); }
  return true;
}
/** 사이트를 열 때 홈에 처음 보일 구분(이 기기): 'last'(마지막으로 본 구분) | 'all' | '0' | 구분 번호 */
export function homeStart() { const v = store.get(K.homeStart); return v && /^(all|\d+)$/.test(v) ? v : 'last'; }
/** 열 때 고를 홈 탭. 그사이 지운 구분이면 setAus가 '전체'로 바꿉니다 */
export function startAu() {
  const v = homeStart() === 'last' ? store.get(K.homeAu) : homeStart();
  return v && /^(all|\d+)$/.test(v) ? v : 'all';
}
export function auOptions(selected, withAll) {
  const sel = v => (String(v) === String(selected) ? ' selected' : '');
  return (withAll ? `<option value="all"${sel('all')}>모든 구분</option>` : '') +
    `<option value="0"${sel(0)}>기본</option>` +
    auList().map(a => `<option value="${a.id}"${sel(a.id)}>${esc(a.name)}${a.chat ? ' (채팅)' : skinFor(a.id) ? ` (${esc(skinFor(a.id).name)})` : ''}</option>`).join('');
}
/** 이 세계관을 채팅 형식(말풍선)으로 보기로 했는지. 두 사람 모두에게 같게 적용됩니다 */
export function isChatAu(au) { const a = au ? S.aus.get(au) : null; return !!(a && a.chat); }
/** 구분의 보기 방식: ''(기본), 'chat'(채팅), 'skin:<플러그인>.<스킨>'(플러그인 형식). lite·예전 서버는 chat만 줍니다 */
export function auView(au) { const a = au ? S.aus.get(au) : null; return a ? String(a.view || (a.chat ? 'chat' : '')) : ''; }
/** 보기 방식 이름(채팅 형식·플러그인 형식). 기본 형식이거나 꺼진 플러그인의 형식이면 '' */
export function auViewName(au) {
  if (isChatAu(au)) return '채팅 형식';
  const sk = skinFor(au);
  return sk ? sk.name : '';
}
