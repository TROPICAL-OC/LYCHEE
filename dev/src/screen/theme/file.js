// 테마 파일 내보내기·불러오기
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { download } from '../core/download.js';
import { call, errMsg } from '../core/rpc.js';
import { S } from '../core/state.js';
import { clone, safeName } from '../core/text.js';
import { fileStamp } from '../core/time.js';
import { handleErr, toast, toastBad } from '../core/ui.js';
import { renderThemeForm, syncPalTab, themeChanged } from './editor.js';
import { fontProblem } from './font-add.js';
import { fontFileUrl } from './fonts.js';
import { lookOf } from './mine.js';
import { SCHEMES } from './palette.js';
import {
  BUILTIN_FONTS, COLOR_FIELDS, PLUGIN_PRESET_RE, PRESETS, SAFE_FAMILY, SAFE_LINK, SAFE_URL, THEME_DEFAULT,
} from './presets.js';

export function themeCode(t) {
  return JSON.stringify({ format: 'rp-sns-theme', version: 1, name: (t && t.siteTitle) || CFG.title, exportedAt: new Date().toISOString(), theme: t }, null, 2);
}

export async function exportThemeFile(toDrive, btn) {
  const name = safeName(((S.themeDraft && S.themeDraft.siteTitle) || CFG.title) + ' 테마 ' + fileStamp()) + '.json';
  const text = themeCode(S.themeDraft);
  if (!toDrive) { download(name, text, 'application/json'); toast('테마 파일 내려받기를 시작했습니다.'); return; }
  btn.disabled = true;
  try {
    const r = await call('apiSaveBackupFile', S.token, name, text, 'application/json');
    toast('드라이브 ‘역극 백업’ 폴더에 저장했습니다: ' + r.name);
  } catch (e) { handleErr(e); } finally { btn.disabled = false; }
}

/** 받은 테마를 서버와 같은 기준으로 먼저 걸러서, 미리보기에도 이상한 값이 들어가지 않게 합니다 */
function normalizeTheme(raw) {
  const t = raw && raw.format === 'rp-sns-theme' ? raw.theme : raw;
  if (!t || typeof t !== 'object' || !(t.type || t.preset || t.colors || t.bg)) throw new Error('테마 파일이 아닙니다.');
  const out = clone(THEME_DEFAULT);
  const num = (v, min, max, def) => { v = Number(v); return isFinite(v) ? Math.min(max, Math.max(min, v)) : def; };
  const hex = v => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : null);
  const url = v => { v = String(v || '').trim(); return v && SAFE_URL.test(v) ? v : ''; };
  out.preset = ['auto', 'custom'].concat(Object.keys(PRESETS)).indexOf(t.preset) >= 0 || PLUGIN_PRESET_RE.test(String(t.preset || '')) ? t.preset : 'auto';
  if (out.preset !== 'auto') {
    const c = t.colors || {};
    if (COLOR_FIELDS.every(([k]) => hex(c[k]))) {
      out.colors = {};
      COLOR_FIELDS.forEach(([k]) => { out.colors[k] = hex(c[k]); });
    } else out.preset = 'auto';
  }
  const c2 = t.colors2 || {};
  if (out.colors && COLOR_FIELDS.every(([k]) => hex(c2[k]))) {
    out.colors2 = {};
    COLOR_FIELDS.forEach(([k]) => { out.colors2[k] = hex(c2[k]); });
  }
  out.scheme = SCHEMES.indexOf(t.scheme) >= 0 ? t.scheme : '';
  out.siteTitle = String(t.siteTitle || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 30);
  out.showTitle = t.showTitle !== false;
  out.logoUrl = url(t.logoUrl);
  const bg = t.bg || {};
  out.bg = {
    url: url(bg.url), urlDark: url(bg.urlDark), fit: ['cover', 'contain', 'repeat'].indexOf(bg.fit) >= 0 ? bg.fit : 'cover',
    fixed: bg.fixed !== false, dim: num(bg.dim, 0, 85, 0), panel: num(bg.panel, 50, 100, 100),
  };
  const remap = {};
  const used = {};
  out.fonts = (Array.isArray(t.fonts) ? t.fonts : []).slice(0, 8).map(f => {
    if (!f || !SAFE_FAMILY.test(String(f.family || ''))) return null;
    let id = String(f.id || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
    if (!id || used[id]) id = Math.random().toString(36).slice(2, 8);
    used[id] = true;
    remap['u:' + f.id] = 'u:' + id;
    const name = String(f.name || f.family).replace(/[\r\n\t]+/g, ' ').slice(0, 30);
    if (f.kind === 'css') return SAFE_LINK.test(String(f.url || '')) ? { id, name, family: f.family, kind: 'css', url: f.url } : null;
    const files = (Array.isArray(f.files) ? f.files : []).slice(0, 4).filter(x => x && fontFileUrl(String(x.url || ''))).map(x => {
      const w = Number(x.weight);
      return { url: x.url, weight: w >= 100 && w <= 900 && w % 100 === 0 ? w : 400, style: x.style === 'italic' ? 'italic' : 'normal' };
    });
    return files.length ? { id, name, family: f.family, kind: 'file', files } : null;
  }).filter(Boolean);
  const fontOk = k => {
    k = remap[k] || k;
    return BUILTIN_FONTS[k] || out.fonts.some(f => 'u:' + f.id === k) ? k : null;
  };
  const ty = t.type || {};
  const b = ty.body || {}, u = ty.ui || {}, d = ty.display || {};
  out.type = {
    body: { font: fontOk(b.font) || 'gowun-batang', size: num(b.size, 12, 26, 16.5), line: num(b.line, 1.1, 2.6, 1.75), track: num(b.track, -0.1, 0.3, 0) },
    ui: { font: fontOk(u.font) || 'noto-sans', size: num(u.size, 12, 20, 15), track: num(u.track, -0.05, 0.15, 0) },
    display: { font: fontOk(d.font) || 'gowun-batang' },
  };
  const sh = t.shape || {};
  out.shape = { round: Math.round(num(sh.round, 0, 200, 100) / 10) * 10 };
  return out;
}

export async function loadThemeText(text) {
  let theme;
  let bad = [];
  try {
    theme = normalizeTheme(JSON.parse(String(text || '').trim()));
  } catch (e) {
    toastBad(e instanceof SyntaxError ? '테마 코드를 읽지 못했습니다. 처음부터 끝까지 전체를 붙여넣었는지 확인해 주세요.' : errMsg(e));
    return;
  }
  if (S.themeMode === 'site') {
    // 테마 파일의 글꼴도 불러올 수 있는 것만(이미 추가해 둔 글꼴은 그대로)
    const page = $('#theme-page');
    const have = S.theme.fonts.map(f => JSON.stringify(f));
    if (theme.fonts.some(f => !have.includes(JSON.stringify(f)))) toast('테마의 글꼴을 확인하고 있습니다…');
    const why = await Promise.all(theme.fonts.map(f => (have.includes(JSON.stringify(f)) ? '' : fontProblem(f))));
    if ($('#theme-page') !== page || S.themeMode !== 'site') return; // 그사이 다른 화면으로
    bad = theme.fonts.filter((f, i) => why[i]).map(f => f.name);
    theme = normalizeTheme(Object.assign({}, theme, { fonts: theme.fonts.filter((f, i) => !why[i]) }));
    S.themeFonts = JSON.stringify(theme.fonts) !== JSON.stringify(S.theme.fonts);
  }
  S.themeDraft = S.themeMode === 'site' ? theme : Object.assign(clone(S.theme), lookOf(theme));
  syncPalTab(S.themeDraft);
  themeChanged();
  renderThemeForm();
  $('#theme-code').value = themeCode(S.themeDraft);
  toast('테마를 불러왔습니다. 확인 후 저장하면 적용됩니다.' + (bad.length ? ` 불러올 수 없는 글꼴은 뺐습니다: ${bad.join(', ')}` : ''));
}
