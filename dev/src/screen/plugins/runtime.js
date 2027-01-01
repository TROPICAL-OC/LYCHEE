// @ts-check
// 플러그인 시작, 켜고 끄기, 글에 붙는 칸
import { expired } from '../app/auth.js';
import { insertComposerText } from '../compose/windows.js';
import { API_BASE, CF } from '../core/config.js';
import { $ } from '../core/dom.js';
import { errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { toastBad } from '../core/ui.js';
import { go } from '../nav/router.js';
import { PLUG, pluginApi } from './api.js';
import {
  pluginOnChange, pluginPage, pluginPageParams, renderPluginProfTab, runPluginRender, updatePluginBadges,
} from './pages.js';
import { DRIVE_IMG_RE } from '../post/avatar.js';
import { SAFE_URL } from '../theme/presets.js';

/** 묶은 plugins.js가 적어 둔 전역(tools/build-plugins.mjs) */
const win = /** @type {any} */ (window);

/** 플러그인 자료가 바뀜(상대나 내 다른 기기가 저장): 그 플러그인 화면을 보고 있으면 다시 그림 */
export function notePlugRev(map) {
  const prev = S.plugRev;
  S.plugRev = map || {};
  if (!prev) return;
  Object.keys(S.plugRev).filter(k => S.plugRev[k] !== prev[k]).forEach(id => {
    pluginOnChange(id, {}); // 어느 화면에 있든 플러그인에게 알림(새 콕 찌르기 알려 주기 등)
    pluginRemoteChange(id);
  });
}
function pluginRemoteChange(id) {
  if (!$('#modal').hidden) return; // 창에서 고치는 중이면 건드리지 않음(저장하면 다시 그림)
  // 플러그인이 '방해하지 말 것'으로 표시한 것(재생 중인 플레이어 등)이 있으면 다시 그리지 않음
  if (document.querySelector('#view [data-pl-busy]')) return;
  const v = S.view;
  // 확장 플러그인의 자료가 바뀌면 그 확장이 붙은 플러그인의 화면도 다시 그림
  const src = PLUG.list.find(p => p.id === id);
  const ids = [id].concat(src && src.hooks.extends ? Object.keys(src.hooks.extends) : []);
  if (ids.length > 1) { ids.slice(1).forEach(b => { if (b !== id) pluginRemoteChange(b); }); }
  if (v && v.name === 'plugin' && v.params.pl === id) {
    const f = pluginPage(v.params);
    const box = $('.pl-page');
    if (!f || !box) return;
    const y = window.scrollY;
    runPluginRender(box, id, f.pg.refresh || f.pg.render, pluginPageParams(v.params)).then(() => window.scrollTo(0, y));
  } else if (v && v.name === 'profile' && S.prof && S.prof.plugin && String(S.prof.tab).indexOf('x:' + id + ':') === 0) {
    renderPluginProfTab();
  }
}
/** 그림판에 그릴 이미지: 구글 드라이브 이미지는 서버가 대신 받아 오고, 그 밖은 그 사이트가 허락할 때만 */
export async function pluginLoadImage(url) {
  url = String(url || '');
  if (!SAFE_URL.test(url)) return null;
  const viaImg = src => new Promise(resolve => {
    const img = new Image();
    if (!/^blob:/.test(src)) img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
  if (CF && DRIVE_IMG_RE.test(url)) {
    try {
      const r = await fetch(API_BASE + '/media/proxy', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, url }) });
      if (r.ok) return viaImg(URL.createObjectURL(await r.blob()));
    } catch (e) { /* 아래에서 바로 시도 */ }
  }
  return viaImg(url);
}
export function initPlugins() {
  const queue = (win.__lycheeQueue || []).splice(0);
  queue.forEach(({ id, setup }) => {
    if (typeof setup === 'function' && !PLUG.list.some(p => p.id === id)) PLUG.list.push({ id, hooks: {}, setup });
  });
}
/** 플러그인의 화면 코드를 처음 쓸 때 한 번 시작합니다. 꺼 둔 플러그인은 켤 때까지 시작하지 않습니다 */
function startPlugin(p) {
  if (!p.setup) return;
  const setup = p.setup;
  p.setup = null;
  try { p.hooks = setup(pluginApi(p.id)) || {}; } catch (e) { console.error('플러그인 시작 오류: ' + p.id, e); }
}
/** 꺼진 플러그인의 꾸밈(style.css)을 빼고, 켜진 것은 다시 넣습니다. 묶음(plugins.css)에는 플러그인마다 @media 한 덩어리가 __lycheeCss 순서로 들어 있습니다 */
function syncPluginCss() {
  const ids = win.__lycheeCss || [];
  const sheet = ids.length ? Array.from(document.styleSheets).find(s => /\/plugins\.css(?:\?|$)/.test(s.href || '')) : null;
  if (!sheet) return;
  try {
    const rules = /** @type {CSSMediaRule[]} */ (Array.from(sheet.cssRules)).filter(r => r.media);
    if (rules.length !== ids.length) return;
    ids.forEach((id, i) => {
      const want = PLUG.off.has(id) ? 'not all' : 'all';
      if (rules[i].media.mediaText !== want) rules[i].media.mediaText = want;
    });
  } catch (e) { console.error('플러그인 꾸밈을 맞추지 못했습니다', e); }
}
/** 코드 플러그인 켜짐·꺼짐을 받습니다. 바뀌었으면 true(보이는 글을 다시 그리게) */
export function setCodeState(list) {
  const off = new Set((list || []).filter(x => x && !x.on).map(x => x.id));
  const same = off.size === PLUG.off.size && [...off].every(id => PLUG.off.has(id));
  PLUG.off = off;
  syncPluginCss();
  updatePluginBadges();
  // 보고 있던 플러그인 화면·탭의 플러그인이 꺼지거나 켜지면 그 화면을 다시 그림
  if (!same && S.view && (S.view.name === 'plugin' || (S.view.name === 'profile' && S.prof && S.prof.plugin))) {
    go(S.view.name, S.view.params, { replace: true, noHistory: true, restore: true });
  }
  return !same && PLUG.list.length > 0;
}
export function livePlugins() {
  const live = PLUG.list.filter(p => !PLUG.off.has(p.id));
  live.forEach(startPlugin);
  return live;
}
export function pluginExtrasHTML(p, hidden) {
  if (!PLUG.list.length || !p || p.deleted || p.pending) return '';
  const parts = livePlugins().map(pl => {
    if (typeof pl.hooks.postExtra !== 'function') return '';
    try {
      const h = pl.hooks.postExtra(p);
      return h ? `<div class="pl-extra" data-plugin="${esc(pl.id)}">${h}</div>` : '';
    } catch (e) { console.error('플러그인 postExtra 오류: ' + pl.id, e); return ''; }
  }).filter(Boolean);
  return parts.length ? `<div class="pl-extras"${hidden ? ' hidden' : ''}>${parts.join('')}</div>` : '';
}
export function pluginToolsHTML() {
  return livePlugins().map(pl => (Array.isArray(pl.hooks.composerTools) ? pl.hooks.composerTools : []).map((t, i) => (t && t.label
    ? `<button type="button" class="pl-tool" data-plugin-tool="${esc(pl.id)}:${i}"${t.title ? ` title="${esc(t.title)}"` : ''}>${esc(String(t.label).slice(0, 12))}</button>` : '')).join('')).join('');
}
export function runPluginTool(btn, ta) {
  const [id, i] = btn.dataset.pluginTool.split(':');
  const pl = livePlugins().find(p => p.id === id);
  const t = pl && pl.hooks.composerTools && pl.hooks.composerTools[Number(i)];
  if (!t) return;
  try {
    if (typeof t.insert === 'string') insertComposerText(ta, t.insert);
    else if (typeof t.onClick === 'function') t.onClick(ta);
  } catch (e) { console.error('플러그인 버튼 오류: ' + id, e); }
}
export async function runPluginAct(el) {
  const box = el.closest('[data-plugin]');
  const pl = livePlugins().find(p => p.id === box.dataset.plugin);
  const fn = pl && pl.hooks.actions && pl.hooks.actions[el.dataset.pluginAct];
  if (typeof fn !== 'function') return;
  const host = el.closest('[data-id]');
  const post = host ? S.posts.get(Number(host.dataset.id)) || null : null;
  if (el.disabled) return;
  el.disabled = true;
  try { await fn(el, post); } catch (e) {
    if (isAuthErr(e)) { expired(); return; }
    toastBad(errMsg(e));
  } finally { el.disabled = false; }
}
