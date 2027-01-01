// 꾸미기 화면
import { admSampleUid } from '../admin/site.js';
import { CF, CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call } from '../core/rpc.js';
import { ADM, S } from '../core/state.js';
import { clone, esc } from '../core/text.js';
import { now } from '../core/time.js';
import { handleErr, toast } from '../core/ui.js';
import { postHTML } from '../post/card.js';
import { settingsSec } from '../settings/settings.js';
import { applyTheme } from './apply.js';
import { normHex } from './color.js';
import { loadThemeText, themeCode } from './file.js';
import { removeFont, uploadFont } from './font-add.js';
import { FONT_REF_RE } from './fonts.js';
import { ensureBrandIcons } from './icons.js';
import { editorBase, lookOf, setMine, shownTheme, siteIdentity } from './mine.js';
import { deviceDark, paletteDark, themeMode, themePalettes, themeScheme } from './palette.js';
import {
  BUILTIN_FONTS, COLOR_FIELDS, pluginPresets, presetColors, PRESETS, SAFE_URL, THEME_DEFAULT, themeRound,
} from './presets.js';
import { uploadImage, whileUploading } from '../ui/image-field.js';

// 꾸미기 화면(내 꾸미기)과 사이트 관리(사이트 이름·로고·추가한 글꼴·기본 꾸미기): 같은 편집기를 씁니다
export function renderTheme(el) { renderThemeEditor(el, 'me'); }
export function renderSiteAdmin(el) { renderThemeEditor(el, 'site'); }
export function renderThemeEditor(el, mode) {
  S.themeMode = mode;
  S.themeDraft = editorBase();
  S.themeDirty = false;
  S.themeFonts = false;
  S.followSite = false;
  // 밝은·어두운 화면 중 고치는 쪽(처음엔 지금 보이는 쪽). 꾸미기 화면에 있는 동안 그쪽을 미리 보여 줍니다
  syncPalTab(S.themeDraft);
  applyTheme(S.themeDraft); // 사이트 관리에서는 기본 꾸미기를 보여 줍니다
  const site = mode === 'site';
  el.innerHTML = `<div class="page theme-head">
      ${site
        ? `<p class="lead">사이트 이름·로고·추가한 글꼴은 두 사람 모두에게 적용됩니다. 아래 <b>기본 꾸미기</b>는 로그인 화면과, 꾸미기를 따로 정하지 않은 사람에게 보입니다. 두 사람 모두 변경할 수 있으며 <b>저장</b>해야 적용됩니다. 글꼴 추가와 제거는 바로 적용됩니다.</p>
      <p class="hint-line">${ADM.on ? '사이트 주소·이미지 저장 위치·자동 백업·플러그인은 관리 화면의 ‘사이트 설정’에서 변경합니다.' : `${esc(settingsSec('site').sub())}는 <button type="button" class="link-btn" data-act="go-settings-site">설정 → 사이트</button>에서 변경합니다.`}</p>`
        : `<p class="lead">이곳의 꾸미기는 나에게만 적용됩니다. 변경 내용은 바로 표시되며, <b>저장</b>해야 내 다른 기기에도 적용됩니다.</p>
      <p class="hint-line">사이트 이름·로고·글꼴 추가와 처음 보이는 기본 꾸미기는 <button type="button" class="link-btn" data-nav="siteadmin">사이트 관리</button>에서 변경합니다.</p>`}
      <div class="theme-io">
        <button type="button" class="btn" data-act="theme-export">파일로 내보내기</button>
        <button type="button" class="btn" data-act="theme-export-drive">드라이브에 저장</button>
        <span class="btn file-btn">파일 불러오기<input type="file" accept=".json,application/json" id="theme-import"></span>
        <button type="button" class="link-btn" data-act="theme-code" aria-expanded="false">코드로 주고받기</button>
      </div>
      <div class="theme-code" id="theme-code-box" hidden>
        <textarea class="field" id="theme-code" rows="6" spellcheck="false" aria-label="테마 코드"></textarea>
        <div class="row"><button type="button" class="btn" data-act="theme-code-load">이 코드 불러오기</button>
          <span class="hint-line">현재 꾸미기가 코드로 담겨 있습니다. 전체를 복사해 보내거나, 받은 코드를 붙여넣고 불러오세요.</span></div>
      </div>
      <p class="hint-line">${site ? '불러온 테마는 미리 보기만 가능하며, 저장해야 적용됩니다. 업로드한 배경·로고 이미지는 주소로 저장되므로, 원래 드라이브 파일이 삭제되면 표시되지 않습니다.'
        : '불러온 테마는 미리 보기만 가능하며, 저장해야 적용됩니다. 테마의 색·배경·글자 설정만 불러오며, 로고·사이트 이름·추가 글꼴은 사이트 관리에서 불러옵니다.'}</p>
    </div>
    <div class="page theme-page" id="theme-page"></div>
    <div class="theme-bar">
      <span id="theme-state" class="theme-state"></span>
      <button type="button" class="link-btn" data-act="theme-default">${site ? '기본값으로' : '사이트 기본값으로'}</button>
      <button type="button" class="btn" data-act="theme-revert">되돌리기</button>
      <button type="button" class="btn btn-primary" data-act="theme-save">저장</button>
    </div>`;
  renderThemeForm();
  $('#theme-import').addEventListener('change', async e => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 64 * 1024) { toast('테마 파일이 너무 큽니다.'); return; }
    loadThemeText(await f.text());
  });
}

function themeState() {
  const el = $('#theme-state');
  if (!el) return;
  el.textContent = S.themeDirty ? (S.followSite ? '저장하면 사이트 기본 꾸미기를 사용합니다' : '저장하지 않은 변경 사항이 있습니다')
    : S.themeMode === 'me' && !S.mine ? '사이트 기본 꾸미기를 사용하고 있습니다' : '저장된 꾸미기입니다';
  el.classList.toggle('dirty', !!S.themeDirty);
  const rv = $('[data-act="theme-revert"]');
  if (rv) rv.disabled = !S.themeDirty;
}

function fontOptions(selected, d) {
  const b = Object.keys(BUILTIN_FONTS).map(k => `<option value="${k}"${k === selected ? ' selected' : ''}>${esc(BUILTIN_FONTS[k].name)}</option>`).join('');
  const u = d.fonts.map(f => `<option value="u:${esc(f.id)}"${'u:' + f.id === selected ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
  return `<optgroup label="기본 글꼴">${b}</optgroup>${u ? `<optgroup label="추가한 글꼴">${u}</optgroup>` : ''}`;
}
function fmtVal(v, unit) {
  v = Number(v);
  if (unit === 'em') return (v > 0 ? '+' : '') + v.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') + 'em';
  if (unit === '%') return v + '%';
  if (unit === 'px') return v + 'px';
  return v.toFixed(2).replace(/0$/, '');
}
function slider(name, label, value, min, max, step, unit) {
  value = Number(value);
  return `<label class="slider"><span class="slider-head"><span>${label}</span><output data-for="${name}" data-unit="${unit}">${fmtVal(value, unit)}</output></span>
    <input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}"></label>`;
}
function imgField(name, kind, url, cls, hint) {
  return `<div class="img-field">
      <span class="${cls}" style="${url && SAFE_URL.test(url) ? `background-image:url('${esc(url)}')` : ''}"></span>
      <div class="controls">
        <div class="row"><span class="btn file-btn">이미지 업로드<input type="file" accept="image/*" data-theme-upload="${kind}" data-target="${name}"></span>
          <button type="button" class="link-btn" data-theme-clear="${name}">삭제</button></div>
        <input name="${name}" placeholder="${hint}" value="${esc(url)}" spellcheck="false">
      </div>
    </div>`;
}

const MODE_NAME = { light: '밝은 화면', dark: '어두운 화면' };
/** 밝은 화면 색·어두운 화면 색 탭(자동 = 반대쪽을 명도 반전해 만든 색) */
function palTabsHTML(d) {
  const pals = themePalettes(d);
  return `<div class="seg pal-tabs" role="tablist" aria-label="고칠 색">${['light', 'dark'].map(m => `<button type="button" role="tab" id="pal-tab-${m}" data-pal-tab="${m}" aria-selected="${S.themeTab === m}" aria-controls="pal-grid">${MODE_NAME[m]} 색${!pals.builtin && !pals.set[m] ? ' <small>자동</small>' : ''}</button>`).join('')}</div>`;
}
function palNoteHTML(d) {
  const pals = themePalettes(d);
  const x = S.themeTab, y = x === 'dark' ? 'light' : 'dark';
  let t;
  if (pals.builtin) t = '리치 기본 색입니다. 색을 하나라도 바꾸면 내 색 조합이 되고, 반대쪽 밝기는 명도를 뒤집어 자동으로 만듭니다.';
  else if (!pals.set[x]) t = `${MODE_NAME[y]} 색의 명도를 뒤집어 자동으로 만든 색입니다. 여기서 색을 바꾸면 ${MODE_NAME[x]} 색을 따로 정합니다.`;
  else if (!pals.set[y]) t = `${MODE_NAME[y]} 색은 이 색의 명도를 뒤집어 자동으로 만듭니다. 따로 정하려면 위에서 ‘${MODE_NAME[y]} 색’을 눌러 고르세요.`;
  else t = `밝은 화면·어두운 화면 색을 각각 따로 정했습니다. <button type="button" class="link-btn" data-act="pal-auto">${MODE_NAME[x]} 색을 자동(명도 반전)으로</button>`;
  const sc = themeScheme(d);
  const unused = sc !== 'system' && sc !== x ? ` ‘${sc === 'light' ? '늘 밝게' : '늘 어둡게'}’에서는 ${MODE_NAME[x]} 색을 쓰지 않습니다.` : '';
  return `<p class="hint-line pal-note" id="pal-note">${t}${unused}</p>`;
}
/** 색을 바꾼 뒤 탭의 ‘자동’ 표시와 안내만 다시(색 고르는 창이 닫히지 않게 칸은 그대로) */
function refreshPalNote() {
  const d = S.themeDraft;
  const tabs = $('.pal-tabs'), note = $('#pal-note');
  if (tabs) tabs.outerHTML = palTabsHTML(d);
  if (note) note.outerHTML = palNoteHTML(d);
}
/** 고치는 꾸미기가 통째로 바뀌면(기본값·되돌리기·불러오기·저장) 그 꾸미기가 실제로 보일 밝기의 탭으로 */
export function syncPalTab(t) {
  S.themeForce = null;
  S.themeTab = themeMode(t);
  S.themeForce = S.themeTab;
}
/** 밝기 탭 바꾸기: 그쪽 색을 보여 주고 미리 보기도 그 밝기로 */
function setPalTab(m) {
  S.themeTab = m;
  S.themeForce = m;
  applyTheme(S.themeDraft);
  renderThemeForm();
}

export function renderThemeForm() {
  const page = $('#theme-page');
  if (!page) return;
  const d = S.themeDraft;
  // 화면 밝기를 직접 고르기 전(값 없음)에는 고른 색 조합의 밝기 그대로(리치 기본만 기기 설정). 기기 설정 따라가기는 눌러서 켭니다
  const scheme = themeScheme(d);
  const pal = themePalettes(d)[S.themeTab] || currentPalette();
  const sample = {
    id: 0, userId: S.me ? S.me.id : admSampleUid(), createdAt: now(), replyToId: 0, rootId: 0, mentions: [], editedAt: 0,
    content: "디자인 시안과 타이포그래피 흐름을 확인하기 위한 임시 텍스트입니다! \"여백과 자간, 줄간격(line-height)이 적절한지\" 먼저 살펴보세요; A/B 테스트용 v2.4_beta#01 값도 함께 넣어 둡니다. 주의: 실제 서비스 문구가 아니며, 가격(₩19,900 / $14.99)이나 날짜(2026-12-16) 같은 표기 형태만 가늠하는 용도입니다.\n반응형 화면에서 긴 문자열(example.com)과 특수기호(©, ®, ™, §, •, ·, …, →, ←)가 줄바꿈을 깨뜨리지 않는지 확인하세요! 괄호 [대괄호], {중괄호}, <꺾쇠>, 따옴표 '홑따옴표'와 \"겹따옴표\"가 섞여 있을 때 폰트 렌더링과 말줄임표(...) 처리도 함께 체크할 수 있습니다.",
  };
  const site = S.themeMode === 'site';
  page.innerHTML = `
    <form id="theme-form" class="stack" novalidate>
      ${site ? `<h3>로고와 사이트 이름</h3>
      ${imgField('logo-url', 'logo', d.logoUrl, 'logo-prev', '또는 로고 이미지 주소 (https://…)')}
      <label>사이트 이름 <small>비워 두면 ‘${esc(CFG.title)}’</small><input name="site-title" maxlength="30" value="${esc(d.siteTitle)}"></label>
      <label class="check"><input type="checkbox" name="show-title"${d.showTitle !== false ? ' checked' : ''}><span>로고를 넣었을 때 사이트 이름도 함께 표시</span></label>
      <p class="hint-line">${CF
        ? '로고는 브라우저 탭, 설치한 앱, 앱 알림의 아이콘에도 쓰입니다. 이미 설치한 앱의 아이콘은 바로 바뀌지 않습니다. 안드로이드(크롬)는 앱을 다시 열 때 새 아이콘을 확인하고 사용자가 확인하면 바뀌며, 아이폰·아이패드는 홈 화면에서 지우고 다시 추가해야 바뀝니다.'
        : '로고는 브라우저 탭, 앱 알림, 아이폰 홈 화면 아이콘에도 쓰입니다(안드로이드에 설치한 앱은 기본 아이콘). 아이폰·아이패드는 홈 화면에 추가할 때의 아이콘을 계속 쓰므로, 로고를 바꾸면 지우고 다시 추가해야 바뀝니다.'}</p>

      <h3>글꼴 추가</h3>
      <p class="hint-line">추가한 글꼴은 두 사람 모두 꾸미기에서 고를 수 있습니다. 불러올 수 없는 글꼴은 추가되지 않습니다. (${d.fonts.length}/8)</p>
      ${d.fonts.length ? `<div class="font-list">${d.fonts.map(f => `<div class="font-row"><span class="font-name">${esc(f.name)}</span>
        <small>${esc(f.family)} (${f.kind === 'css' ? 'CSS 주소' : f.files.some(x => FONT_REF_RE.test(x.url)) ? '업로드한 파일' : `파일 ${f.files.length}개`})</small>
        <button type="button" class="link-btn" data-font-del="${esc(f.id)}">제거</button></div>`).join('')}</div>` : ''}
      <div class="font-add">
        <label>글꼴 추가 <small>눈누 등에서 복사한 @font-face 코드를 그대로 붙여넣거나, 글꼴 CSS·파일 주소를 입력하세요. 8개까지</small>
          <textarea class="field" name="font-src" rows="4" spellcheck="false" placeholder="@font-face { font-family: '글꼴이름'; src: url('https://….woff2') format('woff2'); }"></textarea></label>
        <label>글꼴 이름 (font-family) <small>코드에 포함되어 있으면 비워 두어도 됩니다${CF ? '. 파일은 비워 두면 파일 이름을 씁니다' : ''}</small><input name="font-family" spellcheck="false"></label>
        <div class="row"><button type="button" class="btn" data-act="font-add"${d.fonts.length >= 8 ? ' disabled' : ''}>글꼴 추가</button>${CF ? `<span class="btn file-btn"${d.fonts.length >= 8 ? ' aria-disabled="true"' : ''}>파일 업로드<input type="file" accept=".woff2,.woff,.ttf,.otf" aria-label="글꼴 파일 업로드" data-font-file${d.fonts.length >= 8 ? ' disabled' : ''}></span>` : ''}<span class="form-err" id="font-err" role="alert"></span></div>
        ${CF ? '<p class="hint-line">파일은 woff2·woff·ttf·otf, 8MB까지 업로드할 수 있습니다.</p>' : ''}
      </div>

      <h2 class="theme-sub">기본 꾸미기</h2>
      <p class="hint-line">로그인 화면과, 꾸미기를 따로 정하지 않은 사람에게 보입니다.</p>` : ''}
      <h3>색</h3>
      <div class="presets" role="group" aria-label="색 조합">
        <button type="button" class="preset" data-preset="auto" aria-pressed="${d.preset === 'auto'}"><span class="preset-sw auto"></span>리치 기본</button>
        ${Object.keys(PRESETS).map(k => {
          const c = PRESETS[k].colors;
          return `<button type="button" class="preset" data-preset="${k}" aria-pressed="${d.preset === k}"><span class="preset-sw" style="--a:${c.bg};--b:${c.surface};--k:${c.accent}"></span>${PRESETS[k].name}</button>`;
        }).join('')}
        ${pluginPresets().map(t => `<button type="button" class="preset" data-preset="${esc(t.key)}" aria-pressed="${d.preset === t.key}" title="플러그인: ${esc(t.plugin)}"><span class="preset-sw" style="--a:${t.colors.bg};--b:${t.colors.surface};--k:${t.colors.accent}"></span>${esc(t.name)}</button>`).join('')}
      </div>
      <div class="scheme-row"><span class="scheme-label" id="scheme-label">화면 밝기</span>
        <div class="seg seg-sm seg-3" role="group" aria-labelledby="scheme-label">${[['system', '기기 설정 따라가기'], ['light', '늘 밝게'], ['dark', '늘 어둡게']].map(([v, l]) => `<button type="button" data-set-scheme="${v}" aria-pressed="${scheme === v}">${l}</button>`).join('')}</div></div>
      <p class="hint-line">‘기기 설정 따라가기’를 고르면 휴대폰·컴퓨터가 어두운 모드일 때 어두운 화면 색으로, 아니면 밝은 화면 색으로 바뀝니다. 색 조합을 고르면 처음에는 그 조합의 밝기로 표시합니다.</p>
      ${palTabsHTML(d)}
      <div class="color-grid" id="pal-grid" role="tabpanel" aria-labelledby="pal-tab-${S.themeTab}">${COLOR_FIELDS.map(([k, label]) => `<label class="color-field"><input type="color" name="c-${k}" value="${normHex(pal[k])}"><span>${label}</span><code data-code="${k}">${normHex(pal[k])}</code></label>`).join('')}</div>
      ${palNoteHTML(d)}

      <h3>배경 이미지</h3>
      <p class="bg-mode">밝은 화면</p>
      ${imgField('bg-url', 'background', d.bg.url, 'prev-header bg-prev', '또는 이미지 주소 (https://…)')}
      <p class="bg-mode">어두운 화면</p>
      ${imgField('bg-url-dark', 'background', d.bg.urlDark || '', 'prev-header bg-prev', '또는 이미지 주소 (https://…)')}
      <p class="hint-line">어두운 화면 이미지를 비워 두면 밝은 화면 이미지를 그대로 씁니다. 이미지를 넣으면 미리 보기가 그 밝기로 바뀝니다.${scheme === 'light' ? ' ‘늘 밝게’에서는 어두운 화면 이미지를 쓰지 않습니다.' : scheme === 'dark' ? ' ‘늘 어둡게’에서는 밝은 화면 이미지를 쓰지 않습니다(어두운 화면 이미지가 비어 있을 때만 씀).' : ''}</p>
      <div class="row">
        <label class="inline">채우는 방식
          <select name="bg-fit">
            <option value="cover"${d.bg.fit === 'cover' ? ' selected' : ''}>화면에 꽉 채우기</option>
            <option value="contain"${d.bg.fit === 'contain' ? ' selected' : ''}>전체가 보이게</option>
            <option value="repeat"${d.bg.fit === 'repeat' ? ' selected' : ''}>원래 크기로 반복</option>
          </select></label>
        <label class="check"><input type="checkbox" name="bg-fixed"${d.bg.fixed ? ' checked' : ''}><span>스크롤해도 배경 고정</span></label>
      </div>
      ${slider('bg-dim', '배경 흐리게', d.bg.dim, 0, 85, 1, '%')}
      ${slider('bg-panel', '글 영역 불투명도', d.bg.panel, 50, 100, 1, '%')}

      <h3>글꼴</h3>
      <div class="font-selects">
        <label>본문 <small>글, 소개, 글쓰기 칸</small><select name="f-body">${fontOptions(d.type.body.font, d)}</select></label>
        <label>화면 <small>메뉴, 버튼, 이름</small><select name="f-ui">${fontOptions(d.type.ui.font, d)}</select></label>
        <label>제목 <small>사이트 이름, 프로필 이름</small><select name="f-display">${fontOptions(d.type.display.font, d)}</select></label>
      </div>
      ${site ? '' : `<p class="hint-line">글꼴은 <button type="button" class="link-btn" data-nav="siteadmin">사이트 관리</button>에서 추가합니다.</p>`}

      <h3>글자 크기와 간격</h3>
      <div class="theme-sample compact">${postHTML(sample, { inThread: true })}</div>
      ${slider('b-size', '본문 글자 크기', d.type.body.size, 12, 26, 0.5, 'px')}
      ${slider('b-line', '본문 줄 간격', d.type.body.line, 1.1, 2.6, 0.05, '')}
      ${slider('b-track', '본문 자간', d.type.body.track, -0.1, 0.3, 0.005, 'em')}
      ${slider('u-size', '화면 글자 크기', d.type.ui.size, 12, 20, 0.5, 'px')}
      ${slider('u-track', '화면 자간', d.type.ui.track, -0.05, 0.15, 0.005, 'em')}

      <h3>모서리</h3>
      <div class="shape-sample" aria-hidden="true">
        <span class="btn btn-primary">단추</span><span class="btn">단추</span><span class="au-tag">구분 이름</span>
        <span class="shape-field">입력 칸</span><span class="shape-card">글 상자·창</span>
      </div>
      ${slider('r-round', '모서리 둥글기', Math.round(themeRound(d) * 100), 0, 200, 10, '%')}
      <p class="hint-line">단추, 입력 칸, 상자, 창, 태그의 모서리가 함께 바뀝니다. 0%면 각지고, 100%가 리치 기본입니다. 프로필 사진은 늘 원입니다.</p>
    </form>`;
  bindThemeForm($('#theme-form'));
  themeState();
  const code = $('#theme-code');
  if (code && document.activeElement !== code) code.value = themeCode(S.themeDraft);
}

function currentPalette() {
  const cs = getComputedStyle(document.documentElement);
  const o = {};
  COLOR_FIELDS.forEach(([k]) => { o[k] = normHex(cs.getPropertyValue('--' + k)); });
  return o;
}

export function readThemeForm(form) {
  const f = form.elements;
  const d = S.themeDraft;
  d.bg = {
    url: f['bg-url'].value.trim(), urlDark: f['bg-url-dark'] ? f['bg-url-dark'].value.trim() : ((d.bg && d.bg.urlDark) || ''), fit: f['bg-fit'].value, fixed: f['bg-fixed'].checked,
    dim: Number(f['bg-dim'].value), panel: Number(f['bg-panel'].value),
  };
  if (f['logo-url']) {
    d.logoUrl = f['logo-url'].value.trim();
    d.siteTitle = f['site-title'].value.trim();
    d.showTitle = f['show-title'].checked;
  }
  d.type = {
    body: { font: f['f-body'].value, size: Number(f['b-size'].value), line: Number(f['b-line'].value), track: Number(f['b-track'].value) },
    ui: { font: f['f-ui'].value, size: Number(f['u-size'].value), track: Number(f['u-track'].value) },
    display: { font: f['f-display'].value },
  };
  if (f['r-round']) d.shape = { round: Number(f['r-round'].value) };
}

export function themeChanged() {
  S.themeDirty = true;
  S.followSite = false;
  applyTheme(S.themeDraft);
  themeState();
}

function bindThemeForm(form) {
  const onInput = e => {
    const t = e.target;
    if (t.name === 'font-src' || t.name === 'font-family') return;
    if (/^c-/.test(t.name || '')) {
      const d = S.themeDraft;
      const pals = themePalettes(d);
      const edited = {};
      COLOR_FIELDS.forEach(([k]) => { edited[k] = normHex(form.elements['c-' + k].value); });
      // 고치는 쪽 색만 바꿉니다. 리치 기본에서 시작하면 이 색이 기준이 되고 반대쪽은 명도 반전
      if (pals.builtin) { d.colors = edited; d.colors2 = null; }
      else if (S.themeTab === pals.base) d.colors = edited;
      else d.colors2 = edited;
      d.preset = 'custom';
      const code = form.querySelector(`[data-code="${t.name.slice(2)}"]`);
      if (code) code.textContent = normHex(t.value);
      $$('.preset', form).forEach(b => b.setAttribute('aria-pressed', 'false'));
      const now = themePalettes(d);
      if (!now.set[S.themeTab] && now.base) { // 기준 색의 바탕을 반대 밝기로 바꿈: 그 밝기 탭으로 옮겨 보여 줌
        S.themeTab = now.base;
        S.themeForce = now.base;
        toast(`바탕색에 맞춰 ${MODE_NAME[now.base]} 색으로 옮겼습니다.`);
        readThemeForm(form);
        themeChanged();
        renderThemeForm();
        return;
      }
      refreshPalNote();
    }
    if (t.type === 'range') {
      const out = form.querySelector(`output[data-for="${t.name}"]`);
      if (out) out.textContent = fmtVal(t.value, out.dataset.unit);
    }
    readThemeForm(form);
    if (t.name === 'bg-url' || t.name === 'bg-url-dark' || t.name === 'logo-url') {
      const prev = t.closest('.img-field').querySelector('span[class]');
      const v = t.value.trim();
      prev.style.backgroundImage = v && SAFE_URL.test(v) ? `url('${v}')` : '';
    }
    themeChanged();
  };
  form.addEventListener('input', onInput);
  form.addEventListener('change', e => {
    if (e.target.matches('[data-theme-upload]')) return uploadThemeImage(e.target, form);
    if (e.target.matches('[data-font-file]')) return uploadFont(e.target);
    onInput(e);
    bgPreviewMode(e.target.name);
  });
  form.addEventListener('click', e => {
    const p = e.target.closest('[data-preset]');
    if (p) {
      const d = S.themeDraft;
      d.preset = p.dataset.preset;
      d.colors = d.preset === 'auto' ? null : clone(presetColors(d.preset) || PRESETS.lilac.colors);
      d.colors2 = null; // 반대쪽 밝기는 명도 반전(필요하면 따로 정함)
      if (d.colors) {
        const m = paletteDark(d.colors) ? 'dark' : 'light';
        if (d.scheme === 'light' || d.scheme === 'dark') d.scheme = m; // ‘늘 밝게’에서 어두운 조합을 고르면 ‘늘 어둡게’로
        S.themeTab = m;
      } else if (themeScheme(d) !== 'system') S.themeTab = themeScheme(d);
      S.themeForce = S.themeTab;
      themeChanged();
      renderThemeForm();
      return;
    }
    const sc = e.target.closest('[data-set-scheme]');
    if (sc) {
      const d = S.themeDraft;
      d.scheme = sc.dataset.setScheme;
      if (d.scheme !== 'system') S.themeTab = d.scheme;
      else S.themeTab = deviceDark() ? 'dark' : 'light';
      S.themeForce = S.themeTab;
      themeChanged();
      renderThemeForm();
      return;
    }
    const tab = e.target.closest('[data-pal-tab]');
    if (tab) { if (tab.dataset.palTab !== S.themeTab) setPalTab(tab.dataset.palTab); return; }
    if (e.target.closest('[data-act="pal-auto"]')) {
      const d = S.themeDraft;
      const pals = themePalettes(d);
      if (!pals.builtin && d.colors2) {
        if (S.themeTab === pals.base) d.colors = d.colors2; // 반대쪽을 기준으로 삼고 이쪽을 자동으로
        d.colors2 = null;
        themeChanged();
        renderThemeForm();
      }
      return;
    }
    const clr = e.target.closest('[data-theme-clear]');
    if (clr) {
      const inp = form.elements[clr.dataset.themeClear];
      inp.value = '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      bgPreviewMode(inp.name);
      return;
    }
    const del = e.target.closest('[data-font-del]');
    if (del) return removeFont(del.dataset.fontDel);
  });
}

/** 배경 이미지를 넣거나 지우면 미리 보기를 그 밝기로(어두운 화면 이미지를 정했을 때만 밝은 쪽으로 되돌림) */
function bgPreviewMode(name) {
  const d = S.themeDraft;
  if (!d) return;
  if (name === 'bg-url-dark' && d.bg.urlDark && S.themeTab !== 'dark') setPalTab('dark');
  else if (name === 'bg-url' && d.bg.urlDark && S.themeTab !== 'light') setPalTab('light');
}
async function uploadThemeImage(inp, form) {
  const kind = inp.dataset.themeUpload;
  await whileUploading(inp, async file => {
    const url = await uploadImage(file, kind === 'logo' ? 512 : 2400, kind);
    if (kind === 'logo') S.logoFile = { url, file }; // 저장하면 이 원본으로 아이콘을 만듭니다
    const target = form.elements[inp.dataset.target];
    target.value = url;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    bgPreviewMode(target.name);
  });
}

export function themeReset(next, markDirty) {
  S.themeDraft = next;
  S.themeDirty = !!markDirty;
  if (!markDirty) S.themeFonts = false;
  syncPalTab(next);
  applyTheme(next);
  renderThemeForm();
}
/** 기본값 단추: 사이트 관리는 기본 꾸미기를 처음 상태로(사이트 이름·로고·글꼴은 그대로), 꾸미기는 사이트 기본 꾸미기 사용 */
export function themeDefault() {
  if (S.themeMode === 'site') return themeReset(Object.assign(clone(THEME_DEFAULT), siteIdentity(S.themeDraft)), true);
  themeReset(clone(S.theme), true);
  S.followSite = true;
  themeState();
}

export async function saveTheme(btn) {
  btn.disabled = true;
  try {
    if (S.themeMode === 'site') {
      const send = clone(S.themeDraft);
      if (!S.themeFonts) delete send.fonts; // 글꼴 추가·제거는 이미 저장됨. 테마 파일로 불러온 글꼴만 보냄
      const r = await call('apiSaveTheme', S.token, send);
      S.themeFonts = false;
      S.theme = r.theme;
      S.themeV = r.themeV;
      S.themeDraft = clone(r.theme);
      S.themeDirty = false;
      syncPalTab(S.themeDraft);
      applyTheme(S.themeDraft);
      renderThemeForm();
      toast(ADM.on ? '사이트 꾸미기를 저장했습니다. 두 사람의 화면에도 곧 적용됩니다.' : '사이트 관리를 저장했습니다. 상대 화면에도 곧 적용됩니다.');
      ensureBrandIcons(true);
      return;
    }
    const r = await call('apiSaveMyTheme', S.token, S.followSite ? null : lookOf(S.themeDraft));
    setMine(r.myTheme);
    S.themeV = r.themeV;
    S.themeDirty = false;
    S.followSite = false;
    S.themeDraft = editorBase();
    syncPalTab(S.themeDraft);
    applyTheme(shownTheme());
    renderThemeForm();
    toast(S.mine ? '꾸미기를 저장했습니다.' : '사이트 기본 꾸미기를 사용합니다.');
  } catch (e) {
    handleErr(e);
  } finally {
    btn.disabled = false;
  }
}
