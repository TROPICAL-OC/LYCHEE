// 상태: 화면 전체가 함께 쓰는 값(S)과 관리 계정 화면의 상태(ADM)
import { K, store } from './store.js';

/** 관리 계정 화면의 상태(아래 '관리 계정' 부분). on: 관리 화면을 띄운 탭, themeOpen: 사이트 꾸미기를 여는 중 */
export const ADM = { on: false, token: '', st: null, posts: new Map(), list: null, thread: null, user: 0, hidden: false, bound: false, busy: false, themeOpen: false };

// ───────────── 상태 ─────────────
/** @type {{ token: string, posts: Map<number, import('../../../../types/post').Post & { [k: string]: any }>, [k: string]: any }} */
export const S = {
  token: store.get(K.token),
  me: null,
  users: new Map(),
  usersSig: '',
  posts: new Map(),
  kids: new Map(),
  heads: new Map(), // 홈 타래의 첫 글: 타래 번호 → { id, n(홈에 보이는 글 수) }
  thFull: new Map(), // 홈에서 펼치면서 받은 타래의 글 번호 모두
  feedOpen: new Set(), // 홈에서 접힌 가운데를 펼친 타래(첫 글 번호)
  home: { ids: [], hasMore: false, loading: false, loaded: true },
  lists: {},
  aus: new Map(),
  ausSig: '',
  homeAu: 'all',
  auNew: new Set(),
  cwOpen: new Set(),
  cwOpenAll: false,
  profKeep: new Map(),
  textOpen: new Set(), // [글 전체 보기]로 펼친 글
  thread: null,
  prof: null,
  notif: null,
  lastId: 0,
  rev: -1,
  skew: 0,
  view: null,
  stack: [],
  scroll: {},          // 화면마다 보던 자리(posKey → posNow의 값)
  want: null,          // 글을 다 받은 뒤 되찾을 자리 { view, pos }
  awayNew: 0,          // 홈을 떠나 있는 동안 온 새 글 수
  notifRead: 0,
  unread: 0,
  newCount: 0,
  pollTimer: null,
  polling: false,
  pollFails: 0,
  onModalClose: null,
  npcs: new Map(),   // 함께 쓰는 NPC(GitHub판)
  npcsSig: '',
  oneOff: new Map(), // 이번 글만 쓴 NPC 이름(글쓴이 번호 → 모습)
};
