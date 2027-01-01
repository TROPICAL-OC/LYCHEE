// @ts-check
// 플러그인 화면·메뉴·구분 단추·프로필 탭
import { expired } from '../app/auth.js';
import { CF } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { emptyHTML, toastBad } from '../core/ui.js';
import { navKeyOf } from '../nav/router.js';
import { PLUG } from './api.js';
import { livePlugins } from './runtime.js';
import { profTab } from '../view/profile.js';

const PLUG_ICONS = { calendar: 'i-calendar', timeline: 'i-timeline', pin: 'i-pin', card: 'i-idcard', puzzle: 'i-puzzle', globe: 'i-globe', books: 'i-books', bookmark: 'i-bookmark', poke: 'i-poke', mail: 'i-mail', dice: 'i-dice' };
export function pluginPage(p) {
  const pl = p && livePlugins().find(x => x.id === p.pl);
  const pages = pl && pl.hooks.pages;
  const pg = pages && Object.prototype.hasOwnProperty.call(pages, p.page) ? pages[p.page] : null;
  return pg && typeof pg.render === 'function' ? { pl, pg } : null;
}
export function pluginPageParams(p) { return { au: p.au != null ? Number(p.au) : null, id: p.id || '' }; }
export function pluginPageTitle(p) {
  const f = pluginPage(p);
  if (!f) return '플러그인';
  try { return String((typeof f.pg.title === 'function' ? f.pg.title(pluginPageParams(p)) : f.pg.title) || '플러그인').slice(0, 30); } catch (e) { return '플러그인'; }
}
function pluginFail(box, id, e) {
  // 다른 기기에서 막 끈 플러그인: 오류가 아니라 안내만
  if (/플러그인은 꺼져 있습니다|플러그인이 꺼져 있어|설치되지 않은 플러그인/.test(errMsg(e))) {
    if (box) box.innerHTML = emptyHTML('이 플러그인 화면을 열 수 없습니다.', errMsg(e));
    return;
  }
  console.error('플러그인 화면 오류: ' + id, e);
  if (box) box.innerHTML = emptyHTML('플러그인 화면을 표시하지 못했습니다.', errMsg(e));
}
export function runPluginRender(box, id, fn, arg) {
  try {
    const r = fn(box, arg);
    if (r && typeof r.then === 'function') return r.catch(e => { if (isAuthErr(e)) return expired(); pluginFail(box, id, e); });
  } catch (e) { pluginFail(box, id, e); }
  return Promise.resolve();
}
export function renderPluginPage(el, params) {
  const f = pluginPage(params);
  if (!f) {
    el.innerHTML = `<div class="page">${emptyHTML('이 플러그인 화면을 열 수 없습니다.', '플러그인이 꺼져 있거나 삭제되었습니다. [더보기] > [플러그인]에서 확인하세요.')}</div>`;
    return;
  }
  el.innerHTML = `<div class="pl-page" data-plugin-page="${esc(params.pl)}"></div>`;
  runPluginRender(el.firstChild, params.pl, f.pg.render, pluginPageParams(params));
}
export function pluginMenus() {
  return livePlugins().flatMap(pl => (Array.isArray(pl.hooks.menu) ? pl.hooks.menu : [])
    .filter(m => m && m.label && pluginPage({ pl: pl.id, page: String(m.page) }))
    .map(m => ({ pl: pl.id, page: String(m.page), label: String(m.label).slice(0, 12), desc: String(m.desc || '').slice(0, 60), icon: PLUG_ICONS[m.icon] || 'i-puzzle', badge: menuBadge(pl.id, m) })));
}
/** 메뉴 항목의 숫자(받은 콕 찌르기 수 등): menu[].badge()가 돌려준 0~99 */
function menuBadge(id, m) {
  if (typeof m.badge !== 'function') return 0;
  try { const n = Math.floor(Number(m.badge())); return n > 0 ? Math.min(n, 99) : 0; } catch (e) { console.error('플러그인 메뉴 숫자 오류: ' + id, e); return 0; }
}
export const badgeHTML = n => `<i class="badge"${n ? '' : ' hidden'}>${n || ''}</i>`;
/** 기타 기능(왼쪽 메뉴·더보기 목록·기타 기능 목록)과 휴대폰 [더보기]의 숫자를 다시 셉니다 */
export function updatePluginBadges() {
  renderPluginNav();
  const menus = pluginMenus();
  const total = Math.min(99, menus.reduce((a, m) => a + m.badge, 0));
  const put = (b, n) => { if (b) { b.hidden = !n; b.textContent = n ? String(n) : ''; } };
  $$('.menu-list [data-nav="extras"] .badge, .tabbar .nav[data-nav="more"] .badge').forEach(b => put(b, total));
  menus.forEach(m => $$(`.extras-page [data-nav="x:${m.pl}:${m.page}"] .badge`).forEach(b => put(b, m.badge)));
}
/** 플러그인의 onChange(자료가 바뀜, 또는 로그인해 사이트를 연 직후 { start: true }) */
export function pluginOnChange(id, info) {
  const pl = livePlugins().find(x => x.id === id);
  if (!pl || typeof pl.hooks.onChange !== 'function') return;
  try {
    const r = pl.hooks.onChange(info || {});
    if (r && typeof r.then === 'function') r.catch(e => { if (!isAuthErr(e)) console.error('플러그인 onChange 오류: ' + id, e); });
  } catch (e) { console.error('플러그인 onChange 오류: ' + id, e); }
}
/** 로그인해 사이트를 연 직후 한 번: 켜진 플러그인에게 알립니다(밀린 콕 찌르기 알려 주기 등) */
export function pluginStart() {
  if (PLUG.started || !S.me) return;
  PLUG.started = true;
  setTimeout(() => livePlugins().forEach(pl => pluginOnChange(pl.id, { start: true })), 300);
}
export function pluginAuLinks() {
  return livePlugins().flatMap(pl => (Array.isArray(pl.hooks.auLinks) ? pl.hooks.auLinks : [])
    .filter(l => l && l.label && pluginPage({ pl: pl.id, page: String(l.page) }))
    .map(l => ({ pl: pl.id, page: String(l.page), label: String(l.label).slice(0, 12) })));
}
/** base 플러그인의 name 칸을 채우는 켜진 확장 플러그인 */
export function pluginExtensions(base, name) {
  return livePlugins().filter(pl => pl.id !== base).flatMap(pl => {
    const ex = pl.hooks.extends && pl.hooks.extends[base];
    const hook = ex && Object.prototype.hasOwnProperty.call(ex, name) ? ex[name] : null;
    return hook ? [{ id: pl.id, hook }] : [];
  });
}
export async function renderPluginExtensions(base, name, box, ctx) {
  const out = [];
  for (const ex of pluginExtensions(base, name)) {
    if (typeof ex.hook.render !== 'function') continue;
    const d = document.createElement('div');
    d.className = 'pl-ext';
    d.dataset.plugin = ex.id;
    box.appendChild(d);
    try { out.push({ id: ex.id, result: await ex.hook.render(d, ctx) }); } catch (e) { console.error('플러그인 확장 칸 오류: ' + ex.id, e); d.remove(); }
  }
  return out;
}
/** 프로필 탭 줄의 단추: 누르면 그 사람·그 구분으로 플러그인 화면을 엽니다(params: { au, id: 사람 번호 }) */
export function pluginProfButtons(prm) {
  return livePlugins().flatMap(pl => (Array.isArray(pl.hooks.profileButtons) ? pl.hooks.profileButtons : [])
    .map((b, i) => ({ b, i }))
    .filter(({ b }) => b && b.label && (typeof b.run === 'function' || pluginPage({ pl: pl.id, page: String(b.page) })))
    .filter(({ b }) => { // show({ uid, au, mine }): 이 프로필에서 보일지(없으면 늘)
      if (typeof b.show !== 'function') return true;
      try { return !!b.show(prm || {}); } catch (e) { return false; }
    })
    .map(({ b, i }) => ({ pl: pl.id, i, page: String(b.page || ''), label: String(b.label).slice(0, 10), run: typeof b.run === 'function', icon: PLUG_ICONS[b.icon] || '' })));
}
/** 프로필 단추의 run({ au, id }): 화면을 열지 않고 바로 하는 일(콕 찌르기 등) */
export async function runPluginProfButton(btn) {
  const pl = livePlugins().find(x => x.id === btn.dataset.pl);
  const b = pl && Array.isArray(pl.hooks.profileButtons) ? pl.hooks.profileButtons[Number(btn.dataset.i)] : null;
  if (!b || typeof b.run !== 'function' || btn.disabled) return;
  btn.disabled = true;
  try { await b.run({ au: Number(btn.dataset.au) || 0, id: String(btn.dataset.id || '') }); } catch (e) {
    if (isAuthErr(e)) { expired(); return; }
    toastBad(errMsg(e));
  } finally { if (btn.isConnected) btn.disabled = false; }
}
export function pluginProfTabs() {
  // 단추(profileButtons)를 쓰는 플러그인은 탭을 넣지 않습니다(예전 리치와 함께 쓰려고 둘 다 적은 플러그인)
  return livePlugins().filter(pl => !Array.isArray(pl.hooks.profileButtons) || !pl.hooks.profileButtons.length).flatMap(pl => (Array.isArray(pl.hooks.profileTabs) ? pl.hooks.profileTabs : [])
    .filter(t => t && t.label && /^[a-z0-9-]{1,30}$/.test(String(t.id || '')) && typeof t.render === 'function')
    .map(t => ({ id: 'x:' + pl.id + ':' + t.id, label: String(t.label).slice(0, 10), plugin: pl, def: t, empty: '' })));
}
/** 왼쪽 메뉴의 '기타 기능'(플러그인이 더한 메뉴가 있을 때만) */
function renderPluginNav() {
  const box = $('#rail-plugins');
  if (!box) return;
  const menus = pluginMenus();
  const total = Math.min(99, menus.reduce((a, m) => a + m.badge, 0));
  const html = menus.length ? `<button class="nav" data-nav="extras"${navKeyOf(S.view) === 'extras' ? ' aria-current="page"' : ''}><svg><use href="#i-grid"/></svg><span>기타 기능</span>${badgeHTML(total)}</button>` : '';
  if (box.innerHTML !== html) box.innerHTML = html;
}
/** 기타 기능: 플러그인이 더한 메뉴를 설정 목록처럼 */
export function renderExtras(el) {
  const list = pluginMenus();
  el.innerHTML = list.length
    ? `<div class="page page-flush extras-page"><div class="set-list">${list.map(m => `<button type="button" data-nav="x:${esc(m.pl)}:${esc(m.page)}"><svg><use href="#${m.icon}"/></svg>
        <span class="set-text"><b>${esc(m.label)}</b>${m.desc ? `<small>${esc(m.desc)}</small>` : ''}</span><span class="set-end">${badgeHTML(m.badge)}<svg class="set-go"><use href="#i-back"/></svg></span></button>`).join('')}</div></div>`
    : emptyHTML('기타 기능이 없습니다.', CF ? '디데이·연표 같은 코드 플러그인을 설치하면 여기에 표시됩니다.' : '');
}
export function renderPluginProfTab() {
  const st = S.prof;
  const box = $('#plist');
  const t = st && profTab(st.tab);
  if (!box || !t || !t.plugin) return;
  box.className = 'pl-tab';
  box.setAttribute('data-plugin-page', t.plugin.id);
  const more = $('#pmore');
  if (more) more.innerHTML = '';
  runPluginRender(box, t.plugin.id, t.def.render, { uid: st.uid, au: st.au });
}
export function renderPluginSettings(box) {
  const pl = livePlugins().find(p => p.id === box.dataset.pluginSettings);
  const st = pl && pl.hooks.settings;
  if (!st || typeof st.render !== 'function') { box.remove(); return; }
  try { st.render(box); } catch (e) { console.error('플러그인 설정 화면 오류: ' + pl.id, e); box.remove(); }
}
