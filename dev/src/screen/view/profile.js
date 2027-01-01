// 프로필
import { auList, auName } from '../core/aus.js';
import { CF } from '../core/config.js';
import { $ } from '../core/dom.js';
import { addSorted, feedable } from '../core/feed-ids.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { persona, user } from '../core/users.js';
import { cachedIds, feedCtx, listLoading, renderIdList } from '../feed/list.js';
import { keepPos } from '../nav/position.js';
import { pluginProfButtons, pluginProfTabs, renderPluginProfTab } from '../plugins/pages.js';
import { avatar, avatarView, HEADER_OPT, smallImgAttrs } from '../post/avatar.js';
import { postHTML } from '../post/card.js';
import { renderText } from '../post/text.js';
import { joinPages } from './notifications.js';

export const FIELDS_MAX = 3;
/** 자기소개 아래 프로필 항목(라벨·내용) */
function fieldsHTML(fields) {
  const list = (Array.isArray(fields) ? fields : []).filter(f => f && f.name && f.value).slice(0, FIELDS_MAX);
  if (!list.length) return '';
  return `<dl class="p-fields">${list.map(f => `<div><dt>${esc(f.name)}</dt><dd>${renderText(f.value)}</dd></div>`).join('')}</dl>`;
}
function joined(ts) { const d = new Date(ts); return `${d.getFullYear()}년 ${d.getMonth() + 1}월에 가입`; }
// 프로필 탭: 글(타래를 시작한 글) / 답글 / 이미지(첨부가 있는 글, GitHub판) / 링크(본문에 주소가 있는 글)
const LINK_RE = /https?:\/\/[^\s<>"']/i;
function profTabs() {
  return [
    { id: '', label: '글', empty: '타래를 시작한 글이 없습니다.' },
    { id: 'reply', label: '답글', empty: '답글이 없습니다.' },
    CF ? { id: 'media', label: '이미지', empty: '이미지를 첨부한 글이 없습니다.' } : null,
    { id: 'links', label: '링크', empty: '링크가 있는 글이 없습니다.' },
  ].filter(Boolean).concat(pluginProfTabs());
}
export function profTab(id) { return profTabs().find(t => t.id === (id || '')) || profTabs()[0]; }
export function profMatch(p, tab) {
  if (tab === 'media') return !!(p.media && p.media.length);
  if (tab === 'links') return LINK_RE.test(p.content || '');
  const reply = !!(p.replyToId || p.orphan); // orphan: 원글을 가져오지 않은 답글
  if (tab === 'reply') return reply;
  return !reply;
}
export function renderProfile(el, params) {
  const au = params.au != null && (params.au === 0 || S.aus.has(params.au)) ? params.au : null;
  const tab = profTab(params.tab);
  const base = user(params.uid);
  const u = persona(params.uid, au || 0);
  const mine = S.me && u.id === S.me.id;
  // 이 사람이 모습을 정해 둔 세계관들
  const worlds = auList().filter(a => a.profiles && a.profiles[u.id]);
  const chip = (v, label, on) => `<button type="button" class="au-chip" data-act="profile-au" data-uid="${u.id}" data-au="${v}" aria-pressed="${on}">${label}</button>`;
  const chips = S.aus.size
    ? `<div class="p-worlds" role="group" aria-label="구분별 프로필">${chip('', '모든 글', au == null)}${chip(0, '기본', au === 0)}` +
      worlds.map(a => chip(a.id, `${avatar(persona(u.id, a.id), 'xs')}${esc(a.name)}`, au === a.id)).join('') + '</div>'
    : '';
  const editBtn = mine
    ? (au ? `<button type="button" class="btn" data-act="au-persona" data-au="${au}">이 구분의 프로필 수정</button>` : '<button type="button" class="btn" data-set="profile">프로필 편집</button>')
    : '';
  el.innerHTML = `<div style="--c:${esc(u.color)}">
      <div class="p-header">${base.headerUrl ? `<button type="button" class="p-header-view" data-act="img-view" data-alt="헤더 이미지" aria-label="헤더 이미지 크게 보기"><img ${smallImgAttrs(base.headerUrl, HEADER_OPT)} alt="" referrerpolicy="no-referrer"></button>` : ''}</div>
      <div class="p-body">
        <div class="p-top">${avatarView(u, 'lg')}${editBtn}</div>
        <h3 class="p-name">${esc(u.displayName)}</h3>
        <div class="p-handle">@${esc(u.handle)}${au ? ` <span class="au-tag">${esc(auName(au))}</span>` : ''}</div>
        ${!au && base.bio ? `<p class="p-bio">${renderText(base.bio)}</p>` : ''}
        ${!au ? fieldsHTML(base.fields) : ''}
        <div class="p-meta">${!au && u.createdAt ? joined(u.createdAt) : ''}</div>
        ${chips}
      </div>
      <div class="p-tabs"><div class="p-tablist" role="tablist" aria-label="${au ? esc(auName(au)) + '의 글' : au === 0 ? '기본 구분의 글' : '글'}">${profTabs().map(t =>
        `<button type="button" role="tab" data-act="profile-tab" data-tab="${t.id}" aria-selected="${t.id === tab.id}">${esc(t.label)}</button>`).join('')}</div>${pluginProfButtons({ uid: u.id, au: au || 0, mine: !!(S.me && u.id === S.me.id) }).map(b => b.run
        ? `<button type="button" class="p-tab-go p-tab-run" data-act="pl-run" data-pl="${esc(b.pl)}" data-i="${b.i}" data-au="${au || 0}" data-id="${u.id}">${b.icon ? `<svg aria-hidden="true"><use href="#${b.icon}"/></svg>` : ''}${esc(b.label)}</button>`
        : `<button type="button" class="p-tab-go" data-nav="x:${esc(b.pl)}:${esc(b.page)}" data-au="${au || 0}" data-id="${u.id}">${esc(b.label)}<svg><use href="#i-back"/></svg></button>`).join('')}</div>
    </div>
    <div class="feed pin-feed" id="ppins" hidden></div>
    <div class="feed" id="plist"><div class="loading">불러오는 중…</div></div>
    <div class="feed-more" id="pmore"></div>`;
  const myView = S.view;
  if (tab.plugin) { // 플러그인이 더한 탭: 글 목록 대신 플러그인이 그림
    S.prof = { uid: u.id, au, tab: tab.id, ids: [], hasMore: false, cursor: 0, loaded: false, plugin: true };
    renderPluginProfTab();
    return;
  }
  S.prof = { uid: u.id, au, tab: tab.id, ids: [], hasMore: false, cursor: 0, loaded: false };
  if (!tab.id) { S.prof.pins = (S.pinSeen && S.pinSeen.get(pinKey(S.prof)) || []).slice(); renderProfPins(); }
  const kept = S.profKeep.get(profKey(S.prof));
  const prov = kept ? kept.ids.filter(id => S.posts.has(id)) : cachedIds(p => p.userId === u.id && feedable(p) && (au == null || (p.au || 0) === au) && profMatch(p, tab.id));
  if (prov.length) { S.prof.ids = prov; renderProfList(); listLoading('#plist', true); }
  fetchProf(true).then(() => {
    if (S.view !== myView) return;
    keepPos(() => { listLoading('#plist', false); renderProfList(); });
  }).catch(e => {
    if (S.view === myView) { if (prov.length) listLoading('#plist', false); else $('#plist').innerHTML = emptyHTML(errMsg(e)); }
    handleErr(e, true);
  });
}
/** 프로필 목록마다(사람·구분·탭) 마지막으로 받은 것: 다시 열 때 보던 자리까지 바로 보여 줍니다 */
const profKey = st => st.uid + ':' + (st.au == null ? 'all' : st.au) + ':' + (st.tab || '');
/** 프로필 글 한 쪽. 링크 탭은 서버가 조금씩 찾아 주므로 한 쪽이 찰 때까지(최대 몇 번) 이어서 받습니다 */
export async function fetchProf(first) {
  const st = S.prof;
  const myView = S.view;
  const want = 15;
  let found = [];
  let rounds = 0;
  let cursor = first ? 0 : st.cursor;
  let hasMore = true;
  do {
    const r = await call('apiUserPosts', S.token, st.uid, cursor, st.au, st.tab || 'first');
    if (S.view !== myView || S.prof !== st) return;
    ingest(r.posts);
    if (first && rounds === 0 && Array.isArray(r.pinned)) { ingest(r.pinned); st.pins = r.pinned.map(p => p.id); rememberPins(st); }
    found = found.concat(r.posts.map(p => p.id));
    cursor = r.cursor;
    hasMore = r.hasMore;
    rounds++;
  } while (st.tab === 'links' && hasMore && found.length < want && rounds < 8);
  if (first) {
    const j = joinPages({ ids: found, hasMore, cursor }, S.profKeep.get(profKey(st)));
    found = j.ids; hasMore = j.hasMore; cursor = j.cursor;
    st.ids = [];
  }
  found.forEach(id => addSorted(st.ids, id));
  Object.assign(st, { hasMore, cursor, loaded: true });
  S.profKeep.set(profKey(st), st);
}
/** 프로필마다(사람·구분) 마지막으로 받은 고정한 글: 다시 열 때 목록이 밀려 내려가지 않게 먼저 보여 줍니다 */
function pinKey(st) { return st.uid + ':' + (st.au == null ? 'all' : st.au); }
export function rememberPins(st) { if (!S.pinSeen) S.pinSeen = new Map(); S.pinSeen.set(pinKey(st), st.pins.slice()); }
export function renderProfPins() {
  const box = $('#ppins');
  if (!box || !S.prof) return;
  const posts = (S.prof.pins || []).map(id => S.posts.get(id)).filter(p => p && !p.deleted && feedable(p));
  box.hidden = !posts.length;
  const ctx = feedCtx(box);
  box.innerHTML = posts.map(p => postHTML(p, ctx)).join('');
}
export function renderProfList() {
  renderProfPins();
  renderIdList('#plist', S.prof.ids, profTab(S.prof.tab).empty);
  renderProfMore();
}
export function renderProfMore() {
  const m = $('#pmore');
  if (m) m.innerHTML = S.prof.hasMore ? '<button type="button" class="btn" data-act="more-list" data-kind="prof">이전 글 더 보기</button>' : '';
}
