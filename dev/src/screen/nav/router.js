// 화면 이동: 화면 목록, 화면 열기, 주소(#/…)
import { syncSearchNav } from '../app/badges.js';
import { renderArchive } from '../archive/imported.js';
import { renderBackup } from '../backup/view.js';
import { renderScheduled } from '../compose/schedule.js';
import { replySoon } from '../compose/windows.js';
import { CFG, STATIC } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { persona } from '../core/users.js';
import { renderImport } from '../import/view.js';
import { doBack, sameScreen } from './history.js';
import { applyPos, NEAR_TOP, posKey, posNow } from './position.js';
import { renderPlugins } from '../plugins/manage.js';
import { pluginPage, pluginPageTitle, renderExtras, renderPluginPage } from '../plugins/pages.js';
import { renderSettings, settingsSec } from '../settings/settings.js';
import { applyTheme } from '../theme/apply.js';
import { renderSiteAdmin, renderTheme } from '../theme/editor.js';
import { isThemeEditor, shownTheme } from '../theme/mine.js';
import { holdPage } from '../ui/unsaved.js';
import { renderAus } from '../view/aus.js';
import { renderBookmarks } from '../view/bookmarks.js';
import { renderHome, showNewPill } from '../view/home.js';
import { renderMore } from '../view/more.js';
import { renderNotifs } from '../view/notifications.js';
import { renderProfile } from '../view/profile.js';
import { renderSearch } from '../view/search.js';
import { renderThread } from '../view/thread.js';

export const VIEWS = {
  home: { title: () => '홈', nav: 'home', render: renderHome },
  notifs: { title: () => '알림', nav: 'notifs', render: renderNotifs },
  bookmarks: { title: () => '북마크', nav: 'bookmarks', render: renderBookmarks },
  search: { title: () => '검색', nav: 'search', render: renderSearch },
  profile: { title: p => persona(p.uid, p.au || 0).displayName, nav: p => (S.me && p.uid === S.me.id ? 'profile' : ''), render: renderProfile },
  thread: { title: () => '타래', nav: '', render: renderThread },
  backup: { title: () => '백업', nav: 'backup', render: renderBackup },
  settings: { title: p => (p.onboarding ? '프로필 만들기' : (settingsSec(p.section) || { title: '설정' }).title), nav: 'settings', render: renderSettings },
  more: { title: () => '더보기', nav: 'more', render: renderMore },
  archive: { title: () => '보관함', nav: 'archive', render: renderArchive },
  import: { title: () => '기록 가져오기', nav: 'archive', render: renderImport },
  theme: { title: () => '꾸미기', nav: 'theme', render: renderTheme },
  siteadmin: { title: () => '사이트 관리', nav: 'settings', render: renderSiteAdmin }, // 설정 안의 항목
  aus: { title: () => '구분', nav: 'aus', render: renderAus },
  scheduled: { title: () => '예약된 글', nav: 'more', render: renderScheduled },
  plugins: { title: () => '플러그인', nav: 'more', render: renderPlugins },
  // 코드 플러그인이 더한 메뉴 모음(설정 목록처럼)
  extras: { title: () => '기타 기능', nav: 'extras', render: renderExtras },
  // 코드 플러그인이 더한 화면(#/x/<플러그인>/<화면>/<구분>/<번호>)
  // 프로필에 딸린 화면(profile: true, 예: 소개)은 그 사람의 프로필 메뉴에, 나머지는 기타 기능에 불을 켭니다
  plugin: { title: p => pluginPageTitle(p), nav: p => { const f = pluginPage(p); return f && f.pg.profile ? (S.me && String(p.id) === String(S.me.id) ? 'profile' : '') : 'extras'; }, render: renderPluginPage },
};
export const viewKey = v => v.name + ':' + JSON.stringify(v.params || {});
/** 지금 화면에서 불을 켤 메뉴 */
export function navKeyOf(view) { const d = view && VIEWS[view.name]; return !d ? '' : typeof d.nav === 'function' ? d.nav(view.params || {}) : d.nav; }

export function go(name, params, opts) {
  params = params || {};
  opts = opts || {};
  if (S.view && !opts.noHistory && !sameScreen(name, params, S.view.name, S.view.params) && holdPage(() => go(name, params, opts))) return;
  if (S.view && isThemeEditor(S.view.name) && name !== S.view.name) S.themeForce = null; // 밝기 미리 보기 끝
  if (S.view && isThemeEditor(S.view.name) && name !== S.view.name && S.themeDirty) {
    S.themeDirty = false;
    S.followSite = false;
    applyTheme(shownTheme());
  } else if (S.view && isThemeEditor(S.view.name) && name !== S.view.name) {
    applyTheme(shownTheme()); // 사이트 관리에서는 기본 꾸미기를 보여 주므로 나가면 내 꾸미기로
  }
  const prevView = S.view;
  if (STATIC && S.navD == null) { try { S.navD = history.state && history.state.rp ? history.state.d || 0 : 0; } catch (e) { S.navD = 0; } } // 새로 고침: 이 칸의 번호 그대로
  if (S.view) {
    S.scroll[S.view.pk] = S.want && S.want.view === S.view ? S.want.pos : posNow();
    if (opts.root) S.stack = [];
    else if (!opts.replace) S.stack.push(S.view);
  }
  S.view = { name, params, pk: posKey(name, params) };
  const pos = (opts.restore && S.scroll[S.view.pk]) || null;
  S.want = pos ? { view: S.view, pos } : null;
  document.documentElement.dataset.view = name;
  if (STATIC && !opts.noHistory) {
    // 따로 올린 사이트에서는 주소 뒤에 #/post/123 같은 표시를 붙이고, 옮긴 화면마다(하단 탭 포함) 기록을 한 칸씩 쌓습니다(아래 뒤로 가기)
    try {
      const h = routeHash(name, params);
      const push = prevView && !opts.replace && !opts.histReplace && !sameScreen(prevView.name, prevView.params, name, params);
      if (push) S.navD = (S.navD || 0) + 1;
      // b: 이 칸 바로 아래 칸의 화면(쌓을 때만). 화면 위 ← 단추가 주소 기록을 따라 뒤로 갈지 정할 때 씁니다
      const below = push ? routeHash(prevView.name, prevView.params) : (opts.replace || opts.histReplace) ? '' : ((history.state && history.state.b) || '');
      const st = { rp: 1, n: name, p: params, d: S.navD || 0, b: below };
      if (push) history.pushState(st, '', h); else history.replaceState(st, '', h);
    } catch (e) { /* noop */ }
  }
  if (name !== 'thread') S.thread = null;
  const v = VIEWS[name];
  $('#view-title').textContent = v.title(params);
  $('.topbar .back').hidden = S.stack.length === 0;
  const navKey = typeof v.nav === 'function' ? v.nav(params) : v.nav;
  $$('[data-nav]').forEach(b => {
    const k = b.dataset.nav;
    const on = k === navKey || (k === 'more' && (['backup', 'settings', 'archive', 'theme', 'siteadmin', 'aus', 'bookmarks', 'extras'].indexOf(navKey) >= 0));
    if (b.classList.contains('nav')) { if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  });
  syncSearchNav();
  const el = $('#view');
  el.innerHTML = '';
  v.render(el, params);
  if (applyPos(pos)) S.want = null;
  if (name === 'home' && S.awayNew) {
    if (window.scrollY > NEAR_TOP) { S.newCount = S.awayNew; showNewPill(); }
    S.awayNew = 0;
  }
}
/** 화면 위의 ← 단추: 앞 화면(없으면 홈). 따로 올린 사이트에서는 주소 기록도 함께 한 칸 뒤로 */
export function back() {
  if (holdPage(back)) return;
  // 아래 칸이 앞 화면이면 주소 기록도 함께 뒤로(popstate가 이어 받음). 바로 연 글·새로 고침처럼 기록이 다르면 화면만 앞으로
  const top = S.stack[S.stack.length - 1];
  const st = STATIC && history.state;
  if (top && st && st.rp && st.b && st.b === routeHash(top.name, top.params)) { history.back(); return; }
  if (S.stack.length) doBack(); else go('home', {}, { root: true });
}
export function routeHash(name, params) {
  if (name === 'thread') return '#/post/' + params.id;
  if (name === 'profile') return '#/user/' + params.uid;
  if (name === 'home' || (name === 'settings' && params.onboarding)) return '#/';
  if (name === 'settings' && params.section) return '#/settings/' + params.section;
  if (name === 'plugin') return '#/x/' + params.pl + '/' + params.page + (params.au != null ? '/' + params.au : (params.id ? '/0' : '')) + (params.id ? '/' + params.id : '');
  return '#/' + name;
}
/** 지금 주소의 #/… 부분. 화면 주소에 쓰는 글자(영문·숫자·_·-·/·#)만 남깁니다 */
export function hashNow() { return location.hash.replace(/[^\w#/-]/g, ''); }
function parseHash(h) {
  // 알림의 [답글] 단추: 그 글을 열고 답글 창까지
  const rp = String(h || '').match(/^#\/post\/(\d+)\/reply$/);
  if (rp) { replySoon(+rp[1]); return ['thread', { id: +rp[1] }]; }
  const x = String(h || '').match(/^#\/x\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])\/([a-z0-9][a-z0-9-]{0,29})(?:\/(\d{1,9}))?(?:\/([A-Za-z0-9_-]{1,40}))?\/?$/);
  if (x) { const prm = { pl: x[1], page: x[2] }; if (x[3] != null) prm.au = +x[3]; if (x[4]) prm.id = x[4]; return ['plugin', prm]; }
  const m = String(h || '').match(/^#\/(post|user|notifs|bookmarks|archive|import|backup|settings|theme|siteadmin|more|aus|plugins|extras|scheduled|search)(?:\/(\d+|[a-z]+))?\/?$/);
  if (!m) return null;
  if (m[1] === 'post') return m[2] ? ['thread', { id: +m[2] }] : null;
  if (m[1] === 'user') return m[2] && S.users.has(+m[2]) ? ['profile', { uid: +m[2] }] : null;
  if (m[1] === 'settings' && m[2] && settingsSec(m[2])) return ['settings', { section: m[2] }];
  if (m[1] === 'search' && !CFG.search) return null;
  return [m[1], {}];
}
export function openHash(h, opts) {
  const r = parseHash(h);
  if (!r) return false;
  // 설정의 한 분류를 주소로 바로 열면 뒤로 가기가 분류 목록으로 가도록 목록을 먼저 깝니다
  if (r[0] === 'settings' && r[1].section && !(S.view && S.view.name === 'settings' && !S.view.params.section)) {
    go('settings', {}, opts);
    go('settings', r[1], opts && (opts.noHistory || opts.histReplace) ? { noHistory: opts.noHistory, histReplace: opts.histReplace } : undefined);
    return true;
  }
  go(r[0], r[1], opts);
  return true;
}
export function navTo(key, au, id) {
  if (!S.me) return;
  // 플러그인 화면(x:<플러그인>:<화면>). 기타 기능 목록·구분 칸·프로필의 단추로 열면 뒤로 가기가 그 화면으로
  if (String(key).indexOf('x:') === 0) {
    const [, pl, page] = String(key).split(':');
    const prm = { pl, page };
    if (au != null && au !== '') prm.au = Number(au) || 0;
    if (id) prm.id = String(id);
    return go('plugin', prm);
  }
  // 보던 탭을 한 번 더 누르면 맨 위로, 다른 탭에 다녀오면 보던 자리로(안 읽은 알림이 있으면 알림은 맨 위부터)
  const prm = key === 'profile' ? { uid: S.me.id } : {};
  if (S.view && !S.stack.length && S.view.pk === posKey(key, prm)) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
  go(key, prm, { root: true, restore: ['home', 'profile', 'bookmarks', 'search'].indexOf(key) >= 0 || (key === 'notifs' && !S.unread) });
}
