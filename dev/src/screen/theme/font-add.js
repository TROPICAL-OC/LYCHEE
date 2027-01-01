// 글꼴 추가(사이트 관리)
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { clone } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { applyTheme } from './apply.js';
import { readThemeForm, renderThemeForm } from './editor.js';
import { findFont, fontFileUrl } from './fonts.js';
import { SAFE_FAMILY, SAFE_LINK, SAFE_URL, THEME_DEFAULT } from './presets.js';
import { confirmBox } from '../ui/modal.js';

/** 눈누 @font-face 코드, <link>/@import, 글꼴 CSS·파일 주소를 읽습니다 */
function parseFontInput(text, fam) {
  text = String(text || '').trim();
  const out = { kind: 'file', family: String(fam || '').trim().replace(/^['"]|['"]$/g, ''), files: [] };
  const blocks = text.match(/@font-face\s*{[^}]*}/gi);
  if (blocks) {
    blocks.slice(0, 4).forEach(b => {
      const fm = b.match(/font-family\s*:\s*['"]?([^'";}]+?)['"]?\s*(?:;|})/i);
      // 따옴표 안은 통째로 읽고(괄호가 섞여 있으면 아래 검사에서 거절), 따옴표 없는 주소는 괄호 앞까지.
      // 주소가 여럿이면(예전 브라우저용 eot 등) woff2 → woff → ttf·otf 순으로 고름
      const urls = Array.from(b.matchAll(/url\(\s*(?:(['"])(.*?)\1|([^'")\s]+))\s*\)/gi)).map(m => m[2] || m[3] || '');
      const um = [/\.woff2(?:[?#]|$)/i, /\.woff(?:[?#]|$)/i, /\.(?:ttf|otf)(?:[?#]|$)/i].map(re => urls.find(u => re.test(u))).find(Boolean) || urls[0] || '';
      const wm = b.match(/font-weight\s*:\s*(\d{3}|normal|bold)/i);
      if (!out.family && fm) out.family = fm[1].trim();
      if (um) {
        out.files.push({
          url: um.trim(),
          weight: wm ? (wm[1] === 'bold' ? 700 : wm[1] === 'normal' ? 400 : Number(wm[1])) : 400,
          style: /font-style\s*:\s*italic/i.test(b) ? 'italic' : 'normal',
        });
      }
    });
  } else {
    const m = text.match(/href=["'](https:\/\/[^"']+)["']/i) ||
      text.match(/@import\s+url\(\s*['"]?(https:\/\/[^'")\s]+)/i) || text.match(/^(https:\/\/\S+)$/);
    if (!m) return { error: '@font-face 코드나 https://로 시작하는 주소를 입력해 주세요.' };
    const url = m[1].replace(/&amp;/g, '&');
    if (/\.(woff2?|ttf|otf)(?:[?#]|$)/i.test(url)) {
      out.files.push({ url, weight: 400, style: 'normal' });
    } else {
      out.kind = 'css';
      out.url = url;
      if (!out.family) {
        const g = url.match(/[?&]family=([^:&]+)/);
        if (g) out.family = decodeURIComponent(g[1].replace(/\+/g, ' '));
      }
    }
  }
  if (!out.family) return { error: '글꼴 이름(font-family)을 확인할 수 없습니다. 아래 칸에 입력해 주세요.' };
  if (!SAFE_FAMILY.test(out.family)) return { error: '글꼴 이름에는 글자·숫자·공백·_·-만 사용할 수 있습니다.' };
  if (out.kind === 'file' && !out.files.length) return { error: '글꼴 파일 주소(https://…)를 찾지 못했습니다.' };
  if (out.kind === 'css' ? !SAFE_LINK.test(out.url) : out.files.some(x => !SAFE_URL.test(x.url))) {
    return { error: '주소에 따옴표·괄호·공백이 들어 있으면 사용할 수 없습니다.' };
  }
  out.name = out.family.slice(0, 30).trim(); // 표시 이름은 30자까지
  out.id = Math.random().toString(36).slice(2, 8);
  if (out.kind === 'css') delete out.files;
  return { font: out };
}

/** 글꼴을 실제로 불러와 봅니다. 되면 빈 글자, 안 되면 이유 */
const FONT_WAIT = 20000;
export async function fontProblem(f) {
  let timer;
  const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('late')), FONT_WAIT); });
  const link = document.createElement('link');
  try {
    if (f.kind !== 'css') {
      await Promise.race([late, Promise.all(f.files.map(x => new FontFace('font-check', `url("${fontFileUrl(x.url)}")`).load()))]);
      return '';
    }
    const before = new Set(document.fonts);
    link.rel = 'stylesheet';
    link.href = f.url;
    await Promise.race([late, new Promise((ok, no) => { link.onload = ok; link.onerror = () => no(new Error('css')); document.head.appendChild(link); })]);
    const nameOf = x => x.family.replace(/^['"]|['"]$/g, '');
    const added = Array.from(document.fonts).filter(x => !before.has(x));
    const mine = added.filter(x => nameOf(x).toLowerCase() === f.family.toLowerCase());
    if (!mine.length) {
      const names = Array.from(new Set(added.map(nameOf))).slice(0, 3);
      return names.length ? `CSS에 ‘${f.family}’ 글꼴이 없습니다. 들어 있는 글꼴: ${names.join(', ')}` : 'CSS에 글꼴이 들어 있지 않습니다. 주소를 확인해 주세요.';
    }
    await Promise.race([late, mine[0].load()]);
    return '';
  } catch (e) {
    return '글꼴을 불러올 수 없어 추가하지 않았습니다. 주소가 맞는지, 방화벽이나 글꼴 서버가 막고 있지 않은지 확인해 주세요.';
  } finally {
    clearTimeout(timer);
    link.remove();
  }
}

/** 글꼴 추가·제거는 바로 저장합니다. 고치던 다른 값(저장 전)은 그대로 둡니다 */
function gotFonts(r) {
  S.theme = r.theme;
  S.themeV = r.themeV;
  const form = $('#theme-form');
  if (!form || S.themeMode !== 'site' || !S.themeDraft) return;
  readThemeForm(form);
  const d = S.themeDraft;
  d.fonts = clone(r.theme.fonts);
  [d.type.body, d.type.ui, d.type.display].forEach((t, i) => {
    if (t.font.indexOf('u:') === 0 && !findFont(d, t.font)) t.font = THEME_DEFAULT.type[['body', 'ui', 'display'][i]].font;
  });
  applyTheme(d);
  renderThemeForm();
}
/** 글꼴 칸이 바쁜 동안 두 번 누르지 못하게 하고, 오류는 칸 아래에 보여 줍니다 */
async function fontJob(label, job) {
  if (S.fontBusy) return;
  const say = t => { const e = $('#font-err'); if (e) e.textContent = t; };
  if (S.themeFonts) { say('불러온 테마를 먼저 저장하거나 되돌려 주세요.'); return; }
  const btn = $('[data-act="font-add"]');
  const old = btn.textContent;
  S.fontBusy = true;
  say('');
  btn.disabled = true;
  btn.textContent = label;
  try {
    const why = await job();
    if (why) say(why);
  } catch (e) {
    if (isAuthErr(e)) handleErr(e); else { console.warn(e); say(errMsg(e)); }
  } finally {
    S.fontBusy = false;
    if (btn.isConnected) { btn.disabled = S.themeDraft && S.themeDraft.fonts.length >= 8; btn.textContent = old; }
  }
}
async function saveFont(font) {
  const why = await fontProblem(font);
  if (why) return why;
  gotFonts(await call('apiFontAdd', S.token, font));
  toast(`‘${font.name}’ 글꼴을 추가했습니다. 본문·화면·제목 글꼴에서 선택할 수 있습니다.`);
  return '';
}
const hasFamily = name => S.theme.fonts.some(f => f.family.toLowerCase() === name.toLowerCase());
export function addFont() {
  const form = $('#theme-form');
  return fontJob('확인 중…', () => {
    const r = parseFontInput(form.elements['font-src'].value, form.elements['font-family'].value);
    if (r.error) return r.error;
    if (hasFamily(r.font.family)) return '이미 추가한 글꼴입니다.';
    return saveFont(r.font);
  });
}
/** 글꼴 파일 업로드(Cloudflare판): 읽을 수 있는 글꼴인지 먼저 보고, 조각으로 나눠 올린 뒤 추가 */
export function uploadFont(inp) {
  const file = inp.files && inp.files[0];
  const typed = inp.form.elements['font-family'].value.trim();
  inp.value = '';
  if (!file) return undefined;
  return fontJob('업로드 중…', async () => {
    if (file.size > 8 * 1024 * 1024) return '글꼴 파일은 8MB까지 업로드할 수 있습니다.';
    const family = (typed || file.name.normalize('NFC').replace(/\.[^.]*$/, '').replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim());
    if (!SAFE_FAMILY.test(family)) return '글꼴 이름에는 글자·숫자·공백·_·-만 사용할 수 있습니다.';
    if (hasFamily(family)) return '이미 추가한 글꼴입니다.';
    const bytes = new Uint8Array(await file.arrayBuffer());
    try { await new FontFace('font-check', bytes.slice().buffer).load(); } catch (e) { return '글꼴로 읽을 수 없는 파일입니다. woff2·woff·ttf·otf 파일인지 확인해 주세요.'; }
    const PART = 600 * 1024;
    let key = '';
    for (let i = 0; i * PART < bytes.length; i++) {
      const b = bytes.subarray(i * PART, (i + 1) * PART);
      let s = '';
      for (let o = 0; o < b.length; o += 0x8000) s += String.fromCharCode.apply(null, b.subarray(o, o + 0x8000));
      key = (await call('apiFontPut', S.token, key, i, btoa(s))).key;
    }
    return saveFont({ id: Math.random().toString(36).slice(2, 8), name: family.slice(0, 30).trim(), family, kind: 'file', files: [{ url: 'font:' + key, weight: 400, style: 'normal' }] });
  });
}
export async function removeFont(id) {
  const f = S.themeDraft.fonts.find(x => x.id === id);
  if (!f || S.fontBusy) return;
  if (!S.themeFonts && !(await confirmBox(`‘${f.name}’ 글꼴을 제거하시겠습니까? 이 글꼴을 쓰던 곳은 기본 글꼴로 바뀝니다.`, '제거'))) return;
  await fontJob('제거 중…', async () => {
    gotFonts(await call('apiFontRemove', S.token, id));
    toast(`‘${f.name}’ 글꼴을 제거했습니다.`);
  });
}
