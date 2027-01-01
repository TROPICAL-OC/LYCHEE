// 플러그인 관리: 설치, 업데이트, 지우기
import { expired } from '../app/auth.js';
import { CF } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { schedulePoll } from '../live/poll.js';
import { renderPluginSettings } from './pages.js';
import { setCodeState } from './runtime.js';
import { confirmBox } from '../ui/modal.js';

export function setPlugins(list) {
  list = Array.isArray(list) ? list : [];
  const sig = JSON.stringify(list);
  if (sig === S.pluginsSig) return false;
  S.pluginsSig = sig;
  S.plugins = list;
  return true;
}
/** 새 판 안내 한 줄. 설정형은 [업데이트] 단추, 코드형은 Actions 안내 */
function pluginUpdateHTML(u, code) {
  if (!u) return '';
  return `<p class="pl-update"><b>새 버전 ${esc(u.latest)}</b>${u.installed ? ` <span>(지금 ${esc(u.installed)})</span>` : ''}${code
    ? ' <span class="pl-update-how">GitHub 저장소의 Actions → [플러그인 모두 업데이트]를 실행하면 바뀝니다.</span>'
    : ` <button type="button" class="btn" data-pl-update="${esc(u.id)}" data-url="${esc(u.url)}">업데이트</button>`}</p>`;
}
const PLUG_PERMS = { network: '외부 주소 접속(network)', notify: '멤버에게 앱 알림 보내기(notify)', send: '내 이름으로 글 보내기(send)' };
const PLUG_MAKING = { human: '사람이 직접', 'ai-assisted': 'AI 보조', ai: 'AI 주도' };
/** 제작 정보: 기획자·배포자, 기획·개발 방식, 소스 코드 링크. 정보가 생기기 전에 설치한 플러그인은 '미기재' */
function pluginInfoHTML(p) {
  if (!p.planner || !p.publisher || !p.source) return `<p class="pl-meta">${p.author ? '만든 사람: ' + esc(p.author) + ' · ' : ''}제작 정보 미기재</p>`;
  return `<p class="pl-meta">기획자: ${esc(p.planner)} · 배포자: ${esc(p.publisher)}<br>기획 방식: ${PLUG_MAKING[p.planning] || '미기재'} · 개발 방식: ${PLUG_MAKING[p.development] || '미기재'}<br><a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">소스 코드 보기</a></p>`;
}
function pluginCardHTML(p, code, upd) {
  const parts = [];
  if (p.macros && p.macros.length) parts.push('봇 매크로: ' + p.macros.map(n => '[' + n + ']').join(' '));
  if (p.lists && p.lists.length) parts.push('봇 문구 목록: ' + p.lists.map(n => '[' + n + ']').join(' '));
  if (p.themes && p.themes.length) parts.push('테마: ' + p.themes.join(', '));
  if (code && p.permissions && p.permissions.length) parts.push('권한: ' + p.permissions.map(x => PLUG_PERMS[x] || x).join(', '));
  if (code && p.requires && p.requires.length) parts.push('함께 필요: ' + p.requires.join(', ') + '(꺼 두면 이 플러그인도 멈춥니다)');
  return `<div class="pl-card${p.on ? '' : ' is-off'}" data-pl="${esc(p.id)}">
    <div class="pl-head"><strong>${esc(p.name)}</strong><span class="pl-ver">${esc(p.version || '')}</span><span class="pl-kind">${code ? '코드형' : '설정형'}</span></div>
    ${p.description ? `<p class="pl-desc">${esc(p.description)}</p>` : ''}
    ${parts.length ? `<p class="pl-meta">${parts.map(esc).join('<br>')}</p>` : ''}
    ${pluginInfoHTML(p)}
    <p class="pl-meta"><code>${esc(p.id)}</code>${p.homepage ? ` · <a href="${esc(p.homepage)}" target="_blank" rel="noopener noreferrer">설명 보기</a>` : ''}${code ? ' · 배포에 포함됨' : ''}</p>
    <div class="pl-acts">
      <label class="check"><input type="checkbox" data-pl-on${p.on ? ' checked' : ''}><span>켜기</span></label>
      ${!code && p.src ? '<button type="button" class="link-btn" data-pl-refresh>다시 받기</button>' : ''}
      ${code ? '' : '<button type="button" class="link-btn" data-pl-del>삭제</button>'}
    </div>
    ${pluginUpdateHTML(upd, code)}
    ${code ? `<div class="pl-settings" data-plugin-settings="${esc(p.id)}"></div>` : ''}
  </div>`;
}
// 다른 카탈로그의 코드형: [플러그인 설치]에 넣을 '카탈로그 주소#id'(그 카탈로그의 해시로 확인). 카탈로그 주소를 모르면 폴더 주소
const catSrc = x => (x.from ? String(x.from).replace(/[?#].*$/, '') + '#' + x.id : x.folder || x.url);
/** 카탈로그의 플러그인 하나 */
const catItemHTML = x => `<div class="pl-card" data-pl-cat="${esc(x.id)}">
      <div class="pl-head"><strong>${esc(x.name)}</strong><span class="pl-ver">${esc(x.version)}</span><span class="pl-kind">${x.kind === 'code' ? '코드형' : '설정형'}</span></div>
      ${x.description ? `<p class="pl-desc">${esc(x.description)}</p>` : ''}
      ${pluginInfoHTML(x)}
      ${x.requires && x.requires.length ? `<p class="pl-meta">함께 필요: ${x.requires.map(r => esc(r.name) + (r.installed ? '(설치됨)' : '')).join(', ')}${x.installed || x.requires.every(r => r.installed) ? '' : ' · 먼저 설치해 주세요'}</p>` : ''}
      <div class="pl-acts">${x.installed && x.newer ? `<span class="pl-meta">설치됨(지금 ${esc(x.have)}) · 새 버전 있음${x.kind === 'code' ? ' · Actions의 [플러그인 모두 업데이트]로 바꿉니다' : ''}</span>${x.kind === 'code' ? '' : ` <button type="button" class="btn" data-pl-update="${esc(x.id)}" data-url="${esc(x.url)}">업데이트</button>`}`
        : x.installed ? '<span class="pl-meta">설치됨</span>'
        : x.kind === 'code' ? (CF
          ? (x.byId ? `<span class="pl-meta">GitHub 저장소의 Actions → [플러그인 설치]에 <code>${esc(x.id)}</code>를 입력해 설치합니다</span>`
            : `<span class="pl-meta">GitHub 저장소의 Actions → [플러그인 설치]에 아래 주소를 입력해 설치합니다(카탈로그에 적힌 해시로 파일을 확인)</span><span class="pl-folder"><code>${esc(catSrc(x))}</code><button type="button" class="link-btn" data-copy="${esc(catSrc(x))}">복사</button></span>`)
          : '<span class="pl-meta">리치(GitHub판) 전용입니다</span>')
        : `<button type="button" class="btn" data-pl-cat-install="${esc(x.url)}">설치</button>`}</div>
    </div>`;
/** 플러그인 화면: 설치한 플러그인·카탈로그 목록 그리기와 서버에 묻기. pg: renderPlugins의 상태 */
function pluginsState(pg) {
  const { el, myView, err } = pg;
  let state = null;
  pg.updates = {}; // id → { latest, installed, url, kind }
  pg.show = r => {
    state = r;
    if (r.code) setCodeState(r.live || r.code);
    const upd = (p, code) => { const u = pg.updates[p.id]; return u && u.kind === (code ? 'code' : 'data') && u.latest !== p.version ? u : null; };
    const all = (r.data || []).map(p => pluginCardHTML(p, false, upd(p, false))).concat((r.code || []).map(p => pluginCardHTML(p, true, upd(p, true))));
    const n = (r.data || []).filter(p => upd(p, false)).length + (r.code || []).filter(p => upd(p, true)).length;
    $('#pl-updates', el).innerHTML = n ? `<p class="pl-update-sum">새 버전이 있는 플러그인 ${n}개</p>` : '';
    $('#pl-list', el).innerHTML = all.length ? all.join('') : emptyHTML('아직 설치한 플러그인이 없습니다.', '카탈로그에서 선택하거나 plugin.json 주소·파일로 설치하세요.');
    $$('[data-plugin-settings]', el).forEach(box => renderPluginSettings(box));
    pg.showCats();
    showCatalog();
  };
  // 카탈로그 목록(주소마다 삭제·순서 바꾸기). 이름은 목록을 한 번 받으면 표시
  pg.catNames = {};
  pg.catList = () => (state && (state.catalogs || (state.catalog ? [state.catalog] : []))) || [];
  pg.showCats = () => {
    const list = pg.catList();
    const def = state && state.catalogDefault;
    $('#pl-cats', el).innerHTML = (list.length ? `<ol class="pl-cat-list">${list.map((u, i) => `<li data-cat-i="${i}">
        <span class="pl-cat-text">${pg.catNames[u] ? `<b>${esc(pg.catNames[u])}</b>` : ''}<span class="pl-cat-url">${esc(u)}</span>${u === def ? '<span class="pl-kind">기본</span>' : ''}</span>
        <span class="pl-cat-acts">${i ? `<button type="button" class="icon-btn" data-cat-up="${i}" aria-label="위로">↑</button>` : ''}<button type="button" class="link-btn" data-cat-del="${i}">삭제</button></span></li>`).join('')}</ol>` : '')
      + (state && state.catalogCustom && def && !(list.length === 1 && list[0] === def) ? '<button type="button" class="link-btn" data-cat-reset>기본 카탈로그로 되돌리기</button>' : '');
  };
  pg.saveCats = async (list, msg, btn) => {
    const ce = $('#pl-cat-err', el);
    ce.textContent = '';
    if (btn) btn.disabled = true;
    try { pg.after(await call('apiPluginSetCatalogs', S.token, list), msg); return true; } catch (x) {
      if (isAuthErr(x)) { expired(); return false; }
      ce.textContent = errMsg(x);
      return false;
    } finally { if (btn) btn.disabled = false; }
  };
  const showCatalog = () => {
    const box = $('#pl-cat', el);
    box.innerHTML = pg.catList().length
      ? '<button type="button" class="btn" data-pl-cat-load>카탈로그 목록 보기</button>'
      : '<p class="hint-line">카탈로그 주소가 없습니다. 위에 추가하면 목록에서 선택해 설치할 수 있습니다.</p>';
  };
  pg.after = (r, msg) => { pg.show(r); if (msg) toast(msg); schedulePoll(0); };
  pg.run = async (btn, fn) => {
    err.textContent = '';
    if (btn) btn.disabled = true;
    try { return await fn(); } catch (x) {
      if (isAuthErr(x)) { expired(); return null; }
      err.textContent = errMsg(x);
      return null;
    } finally { if (btn) btn.disabled = false; }
  };
  // 새 판 확인(카탈로그가 있을 때만, 실패해도 조용히)
  pg.checkUpdates = () => {
    if (!state || !state.catalog) return;
    call('apiPluginUpdates', S.token).then(u => {
      if (S.view !== myView) return;
      pg.updates = {};
      (u.updates || []).forEach(x => { pg.updates[x.id] = x; });
      pg.show(state);
    }).catch(() => { /* 다음에 */ });
  };
}
/** 플러그인 화면: 주소·파일로 설치, 켜고 끄기 */
function pluginsInstall(pg) {
  const { el, err } = pg;
  $('#pl-url', el).addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const url = f.elements.url.value.trim();
    if (!url) { err.textContent = 'plugin.json 주소를 입력해 주세요.'; return; }
    const r = await pg.run($('[type=submit]', f), () => call('apiPluginInstall', S.token, { url }));
    if (r) { f.reset(); pg.after(r, '플러그인을 설치했습니다.'); }
  });
  $('#pl-file', el).addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 64 * 1024) { err.textContent = '플러그인 파일은 64KB까지 가능합니다.'; return; }
    const fr = new FileReader();
    fr.onload = async () => {
      const r = await pg.run(null, () => call('apiPluginInstall', S.token, { text: String(fr.result || '') }));
      if (r) pg.after(r, '플러그인을 설치했습니다.');
    };
    fr.readAsText(file);
  });
  el.addEventListener('change', async e => {
    const box = e.target.closest('[data-pl-on]');
    if (!box) return;
    const id = box.closest('[data-pl]').dataset.pl;
    box.disabled = true;
    const r = await pg.run(null, () => call('apiPluginSet', S.token, id, box.checked));
    if (r) pg.after(r, box.checked ? '플러그인을 켰습니다.' : '플러그인을 껐습니다.');
    else box.checked = !box.checked;
    box.disabled = false;
  });
}
/** 플러그인 화면: 업데이트·삭제·카탈로그 단추 */
function pluginsClicks(pg) {
  const { el, myView } = pg;
  el.addEventListener('click', async e => {
    const card = e.target.closest('[data-pl]');
    const id = card && card.dataset.pl;
    if (e.target.closest('[data-pl-refresh]')) {
      const r = await pg.run(e.target.closest('button'), () => call('apiPluginRefresh', S.token, id));
      if (r) { delete pg.updates[id]; pg.after(r, `새 버전(${r.version})으로 업데이트했습니다.`); }
    } else if (e.target.closest('[data-pl-update]')) {
      const b = e.target.closest('[data-pl-update]');
      const uid = b.dataset.plUpdate;
      const r = await pg.run(b, () => call('apiPluginRefresh', S.token, uid, b.dataset.url));
      if (r) { delete pg.updates[uid]; pg.after(r, `새 버전(${r.version})으로 업데이트했습니다.`); }
    } else if (e.target.closest('[data-pl-del]')) {
      const name = card.querySelector('.pl-head strong').textContent;
      if (!(await confirmBox(`‘${name}’ 플러그인을 삭제하시겠습니까? 이미 작성한 글과 선택해 둔 테마 색은 그대로 남습니다.`, '삭제'))) return;
      const r = await pg.run(null, () => call('apiPluginRemove', S.token, id));
      if (r) pg.after(r, '플러그인을 삭제했습니다.');
    } else if (e.target.closest('[data-pl-cat-load]')) {
      const b = e.target.closest('button');
      const cat = await pg.run(b, () => call('apiPluginCatalog', S.token));
      if (!cat || S.view !== myView) return;
      const groups = cat.catalogs || [{ url: cat.catalog, name: cat.name, plugins: cat.plugins }];
      groups.forEach(g => { if (g.name) pg.catNames[g.url] = g.name; });
      pg.showCats();
      $('#pl-cat', el).innerHTML = groups.map(g => `<section class="pl-cat-group"><h4>${esc(g.name || '이름 없는 카탈로그')}<small>${esc(g.url)}</small></h4>
        ${g.error ? `<p class="form-err">${esc(g.error)}</p>` : g.plugins.length ? `<div class="pl-list">${g.plugins.map(catItemHTML).join('')}</div>` : '<p class="hint-line">카탈로그가 비어 있습니다.</p>'}</section>`).join('');
    } else if (e.target.closest('[data-cat-del]')) {
      const i = Number(e.target.closest('[data-cat-del]').dataset.catDel);
      const list = pg.catList().slice();
      if (!(await confirmBox(`이 카탈로그를 목록에서 삭제하시겠습니까? 이미 설치한 플러그인은 그대로 남습니다. (${list[i]})`, '삭제'))) return;
      list.splice(i, 1);
      await pg.saveCats(list, '카탈로그를 삭제했습니다.');
    } else if (e.target.closest('[data-cat-up]')) {
      const i = Number(e.target.closest('[data-cat-up]').dataset.catUp);
      const list = pg.catList().slice();
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
      await pg.saveCats(list, '');
    } else if (e.target.closest('[data-cat-reset]')) {
      await pg.saveCats(null, '기본 카탈로그로 되돌렸습니다.', e.target.closest('button'));
    } else if (e.target.closest('[data-copy]')) {
      const v = e.target.closest('[data-copy]').dataset.copy;
      try { await navigator.clipboard.writeText(v); toast('주소를 복사했습니다. GitHub의 [플러그인 설치] 칸에 붙여 넣으세요.'); } catch (x) { toast(v); }
    } else if (e.target.closest('[data-pl-cat-install]')) {
      const b = e.target.closest('button');
      const r = await pg.run(b, () => call('apiPluginInstall', S.token, { url: b.dataset.plCatInstall }));
      if (r) {
        pg.after(r, '플러그인을 설치했습니다.');
      }
    }
  });
}
export function renderPlugins(el) {
  const myView = S.view;
  el.innerHTML = `<div class="page plugins-page">
    <p class="lead">플러그인으로 자동봇 명령과 꾸미기 테마를 추가할 수 있습니다. 설치하면 모두에게 적용됩니다.
      ${CF ? '투표·링크 미리보기 같은 코드 플러그인은 GitHub 저장소의 Actions에서 설치합니다.' : '리치 lite에서는 설정형 플러그인(봇 명령·테마)만 사용할 수 있습니다.'}</p>
    <h3>설치한 플러그인</h3>
    <div class="pl-updates" id="pl-updates" role="status"></div>
    <div class="pl-list" id="pl-list"><p class="hint-line">불러오는 중…</p></div>
    <h3>새로 설치</h3>
    <form id="pl-url" class="pl-install" novalidate>
      <input name="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://…/plugin.json" aria-label="플러그인 파일(plugin.json) 주소">
      <button class="btn btn-primary" type="submit">설치</button>
    </form>
    <div class="row"><span class="btn file-btn">파일로 설치<input type="file" accept=".json,application/json" id="pl-file"></span></div>
    <p class="form-err" role="alert" id="pl-err"></p>
    <h3>카탈로그</h3>
    <p class="hint-line">카탈로그는 플러그인 목록(index.json)을 올려 둔 곳입니다. GitHub 저장소 주소(https://github.com/계정/저장소)를 그대로 넣어도 됩니다. 10개까지 추가할 수 있습니다.</p>
    <div class="pl-cats" id="pl-cats"></div>
    <form id="pl-cat-form" class="pl-install" novalidate>
      <input name="url" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="카탈로그 추가 (GitHub 저장소 또는 …/index.json 주소)" aria-label="추가할 카탈로그 주소">
      <button class="btn" type="submit">추가</button>
    </form>
    <p class="form-err" role="alert" id="pl-cat-err"></p>
    <div id="pl-cat"></div>
  </div>`;
  const err = $('#pl-err', el);
  const pg = { el, myView, err };
  pluginsState(pg);
  call('apiPlugins', S.token).then(r => { if (S.view === myView) { pg.show(r); pg.checkUpdates(); } }).catch(e => handleErr(e, true));
  pluginsInstall(pg);
  pluginsClicks(pg);
  $('#pl-cat-form', el).addEventListener('submit', async e => {
    e.preventDefault();
    const ce = $('#pl-cat-err', el);
    ce.textContent = '';
    const b = $('[type=submit]', e.target);
    const url = e.target.elements.url.value.trim();
    if (!url) { ce.textContent = '추가할 카탈로그 주소를 입력해 주세요.'; return; }
    if (await pg.saveCats(pg.catList().concat([url]), '카탈로그를 추가했습니다.', b)) e.target.reset();
  });
}
