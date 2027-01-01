// [이미지로 공유] 화면: 글의 일부를 골라 배경·글꼴·크기·비율을 정하고 이미지로 저장하거나 공유합니다
// 타래 읽기, 글의 공유 창과 본문 드래그(image-entry.js), 플러그인의 api.shareImage가 함께 씁니다. 이미지는 이 기기에서만 만듭니다
import { platform } from '../app/install.js';
import { auName } from '../core/aus.js';
import { esc, safeName } from '../core/text.js';
import { store } from '../core/store.js';
import { toast } from '../core/ui.js';
import { persona } from '../core/users.js';
import { giveFiles } from '../post/lightbox.js';
import { mediaUrl } from '../post/media.js';
import { emHTML, splitCw } from '../post/text.js';
import { drawImages, loadImg, MAX_PAGES, RATIOS } from './image-draw.js';
import { siteTitle } from '../theme/apply.js';
import { modalHead, openModal } from '../ui/modal.js';

const SWATCHES = [
  ['종이', '#f3ede2'], ['먹', '#1f1d24'], ['밤하늘', '#1e2b47'], ['숲', '#2e4a3b'],
  ['장미', '#b4475e'], ['라벤더', '#d4c8ea'], ['하늘', '#cfe2ec'], ['모래', '#e5d1b5'],
];
const FONTS = { body: '본문 글꼴', ui: '화면 글꼴', display: '제목 글꼴' };
const ALIGNS = [['left', '왼쪽'], ['center', '가운데'], ['justify', '양쪽']];
const SHOW = { avatar: true, name: true, date: false, time: false, title: true, au: true, site: true, logo: false };
const KEY = 'rp.share.image';

const absUrl = u => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
const len = s => Array.from(s).length;
function hslHex(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

// ── 글자와 고른 범위 ──
/** 글의 본문을 글자와 모양으로: { src: 글자, segs: [{ a, z, b, i, s }] } */
function sourceOf(post) {
  const box = document.createElement('div');
  box.innerHTML = emHTML(String(splitCw(post).body || '').replace(/\r/g, ''));
  const segs = [];
  let src = '';
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const p = n.parentElement;
    segs.push({ a: src.length, z: src.length + n.data.length, b: !!p.closest('strong'), i: !!p.closest('em'), s: !!p.closest('s') });
    src += n.data;
  }
  return { src, segs };
}
/** 글자 조각들을 문단으로: 줄 안의 띄어쓰기는 하나로, 빈 줄은 뺌 */
function parasOf(runs) {
  const paras = [[]];
  runs.forEach(r => r.t.split('\n').forEach((t, i) => {
    if (i) paras.push([]);
    t = t.replace(/[ \t\u00a0]+/g, ' ');
    if (t) paras[paras.length - 1].push(Object.assign({}, r, { t }));
  }));
  paras.forEach(p => {
    if (!p.length) return;
    p[0].t = p[0].t.replace(/^ /, '');
    p[p.length - 1].t = p[p.length - 1].t.replace(/ $/, '');
  });
  return paras.map(p => p.filter(r => r.t)).filter(p => p.length);
}
const textOf = paras => paras.map(p => p.map(r => r.t).join('')).join('\n');
const rangeParas = ({ src, segs }, [a, z]) => parasOf(segs.filter(g => g.a < z && g.z > a).map(g => ({ t: src.slice(Math.max(a, g.a), Math.min(z, g.z)), b: g.b, i: g.i, s: g.s })));
/** 처음 고를 부분: 앞 문장들 n자 안쪽(적어도 한 문장). 첫 문장이 아주 길면 띄어쓰기에서 자름 */
function firstRange(src, n) {
  const re = /[^.!?…。\n]+(?:[.!?…。]+["”’」』)\]]*)?/g;
  let m, end = 0;
  while ((m = re.exec(src))) {
    const e = m.index + m[0].length;
    if (end && len(src.slice(0, e)) > n) break;
    end = e;
    if (len(src.slice(0, end)) > n) break;
  }
  if (!end) end = src.length;
  if (len(src.slice(0, end)) > 400) {
    end = Array.from(src).slice(0, 160).join('').length;
    const sp = src.lastIndexOf(' ', end);
    if (sp > 10) end = sp;
  }
  return [0, end];
}
/** 본문(src)에서 글자 찾기: 띄어쓰기·줄바꿈 차이는 무시. 찾으면 [처음, 끝] */
function findIn(src, text) {
  const want = String(text || '').replace(/\s+/g, ' ').trim();
  if (!want) return null;
  let flat = '';
  const map = [];
  for (let i = 0; i < src.length; i++) {
    const ch = /\s/.test(src[i]) ? ' ' : src[i];
    if (ch === ' ' && flat.endsWith(' ')) continue;
    flat += ch;
    map.push(i);
  }
  const at = flat.indexOf(want);
  return at < 0 ? null : [map[at], map[at + want.length - 1] + 1];
}
/** 본문에 있는 글이면 굵게 같은 모양까지, 없으면 글자 그대로 */
function parasFor(source, text) {
  const r = findIn(source.src, text);
  return r ? rangeParas(source, r) : parasOf([{ t: String(text || '').replace(/\r/g, '') }]);
}
function itemOf(post, au, paras) {
  const p = persona(post.userId, post.au || au);
  return { name: p.displayName, color: p.color, avatarUrl: p.avatarUrl ? absUrl(p.avatarUrl) : '', at: post.createdAt, paras };
}

/**
 * 한 장짜리 이미지(SNS 미리보기 카드 등)
 * o: { post, quote(넣을 글), ratio, label(열람 주의 등), bg: { color, img }, ink, font, size, align, show }
 * 돌려주는 것: { cv: 그림판, cut: 글이 길어 잘렸는지 }
 */
export async function shareImageCard(o) {
  const r = RATIOS[o.ratio] || RATIOS.wide;
  const d = await drawImages({
    w: r.w, h: r.h, items: [itemOf(o.post, 0, parasFor(sourceOf(o.post), o.quote))], label: o.label, title: '', auName: o.post.au ? auName(o.post.au) || '' : '', site: siteTitle(),
    bg: o.bg, ink: o.ink, font: o.font || 'body', size: o.size || 3, align: o.align || 'left', one: true, show: Object.assign({}, SHOW, o.show),
  });
  return { cv: d.pages[0], cut: d.cut };
}

// ── 화면 ──
// 아래 함수들의 x는 열린 화면 하나: { posts, multi(여러 글), fixed(여러 글의 고른 부분), source(본문), au, title, actions(더한 단추), ed(고른 것), card, stage, seq, files }
const colorOf = x => persona(x.posts[0].userId, x.posts[0].au || x.au).color || '#8456c2';
const bgColor = x => { const { ed } = x; return ed.bg.kind === 'char' ? colorOf(x) : ed.bg.kind === 'custom' ? hslHex(ed.hsl.h, ed.hsl.s, ed.hsl.l) : ed.bg.color || SWATCHES[0][1]; };
const photosOf = x => x.posts.flatMap(p => p.media || []).slice(0, 4);
const pickedParas = x => (x.ed.free ? parasOf([{ t: x.ed.free }]) : rangeParas(x.source, x.ed.range));
/** 이미지에 들어가는 글자 */
const quoteOf = x => (x.multi ? x.fixed.map(textOf).join('\n\n') : textOf(pickedParas(x)));

/** 처음 상태: 지난번에 고른 모양(이 기기)과 고른 부분 */
function editorState(source, pick) {
  const saved = (() => {
    try {
      // 예전에는 발췌 공유 플러그인이 따로 기억했음
      const v = JSON.parse(store.get(KEY) || store.get('rp.pl.og-preview.xs') || '{}');
      return (typeof v === 'string' ? JSON.parse(v) : v) || {};
    } catch (e) { return {}; }
  })();
  const picked = source && pick ? findIn(source.src, pick) : null;
  return {
    range: picked || (source ? firstRange(source.src, 120) : [0, 0]), // 고른 부분(본문 글자 위치)
    free: source && !picked && pick ? String(pick).replace(/\r/g, '') : '', // 본문에서 찾지 못한 고른 글자(그대로 씀)
    bg: saved.bg && ['char', 'swatch', 'custom'].includes(saved.bg.kind) ? saved.bg : { kind: 'char' },
    hsl: saved.hsl || { h: 330, s: 42, l: 38 },
    font: FONTS[saved.font] ? saved.font : 'body',
    size: saved.size >= 1 && saved.size <= 5 ? saved.size : 3,
    align: ALIGNS.some(a => a[0] === saved.align) ? saved.align : 'left',
    ratio: RATIOS[saved.ratio] ? saved.ratio : 'square',
    show: Object.assign({}, SHOW, saved.show),
    tab: source ? 'text' : 'bg', upload: null, mediaImg: null,
  };
}
function remember(ed) {
  const bg = ed.bg.kind === 'media' || ed.bg.kind === 'upload' ? { kind: 'char' } : ed.bg;
  try { store.set(KEY, JSON.stringify({ bg, hsl: ed.hsl, font: ed.font, size: ed.size, align: ed.align, ratio: ed.ratio, show: ed.show })); } catch (e) { /* 기억 못 해도 만들기는 됨 */ }
}
function setRange(x, a, b) {
  const { src } = x.source;
  while (a < b && /\s/.test(src[a])) a++;
  while (b > a && /\s/.test(src[b - 1])) b--;
  if (b <= a) return false;
  x.ed.range = [a, b];
  x.ed.free = '';
  return true;
}
function drawOpts(x, ratio) {
  const { ed, posts, au } = x, r = RATIOS[ratio];
  const img = ed.bg.kind === 'upload' ? ed.upload : ed.bg.kind === 'media' ? ed.mediaImg : null;
  const paras = x.multi ? x.fixed : [pickedParas(x)];
  return {
    w: r.w, h: r.h, items: posts.map((p, i) => itemOf(p, au, paras[i])), title: x.title, auName: au ? auName(au) || '' : '', site: siteTitle(),
    bg: img ? { img } : { color: bgColor(x) }, font: ed.font, size: ed.size, align: ed.align, show: ed.show,
  };
}

// 화면 조각
const tabsHTML = x => [['text', '문장'], ['bg', '배경'], ['type', '글자'], ['frame', '꾸밈']].filter(t => !x.multi || t[0] !== 'text').map(([k, l]) =>
  `<button type="button" role="tab" class="oxs-tab" data-tab="${k}" aria-selected="${x.ed.tab === k}">${l}</button>`).join('');
const segHTML = (attr, opts, cur, label) => `<div class="oxs-seg" role="group" aria-label="${label}">${opts.map(([k, l]) => `<button type="button" data-${attr}="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
function textPanelHTML(x) {
  const { ed, source: { src } } = x;
  const [a, b] = ed.range;
  return `<div class="oxs-meta"><span class="oxs-count">${len(quoteOf(x))}자</span><button type="button" class="link-btn" data-x="copy">텍스트 복사</button></div>
    ${splitCw(x.posts[0]).cw ? '<p class="oxs-warn">열람 주의 글입니다. 고른 부분이 경고 없이 이미지에 들어갑니다.</p>' : ''}
    <p class="oxs-tip">넣을 부분을 드래그해 고르세요. 휴대폰은 글자를 길게 누른 뒤 양쪽 손잡이로 넓힙니다. 길면 여러 장으로 나눕니다.</p>
    ${ed.free ? `<p class="oxs-free">글에서 고른 부분: “${esc(ed.free)}”</p>` : ''}
    <div class="oxs-src" tabindex="0" aria-label="본문. 이미지에 넣을 부분을 드래그해 고르세요">${ed.free ? esc(src) : `${esc(src.slice(0, a))}<mark class="oxs-mark">${esc(src.slice(a, b))}</mark>${esc(src.slice(b))}`}</div>`;
}
function bgPanelHTML(x) {
  const { ed } = x;
  const dot = (kind, color, label, extra) => `<button type="button" class="oxs-dot${extra || ''}" data-bg="${kind}"${color ? ` data-color="${esc(color)}" style="--dot:${esc(color)}"` : ''} aria-pressed="${ed.bg.kind === kind && (!color || kind !== 'swatch' || ed.bg.color === color)}" aria-label="${esc(label)}" title="${esc(label)}"></button>`;
  const bar = (k, label, min, max, vars) => `<label><span>${label}</span><input type="range" min="${min}" max="${max}" value="${ed.hsl[k]}" data-hsl="${k}"${k === 'h' ? ' class="oxs-hue"' : ''}${vars || ''}></label>`;
  return `<p class="oxs-sub">색</p>
    <div class="oxs-dots">${dot('char', colorOf(x), '캐릭터 색', ' is-char')}${SWATCHES.map(([n, c]) => dot('swatch', c, n)).join('')}${dot('custom', '', '직접 고르기', ' is-custom')}</div>
    ${ed.bg.kind === 'custom' ? `<div class="oxs-picker">${bar('h', '색상', 0, 359)}${bar('s', '채도', 0, 100)}${bar('l', '밝기', 6, 94)}
      <output class="oxs-hex">${bgColor(x)}</output>
    </div>` : ''}
    <p class="oxs-sub">사진</p>
    <div class="oxs-photos">${photosOf(x).map((m, i) => `<button type="button" class="oxs-photo" data-bg="media" data-i="${i}" aria-pressed="${ed.bg.kind === 'media' && ed.bg.i === i}" aria-label="글의 사진 ${i + 1}"><img src="${esc(mediaUrl(m))}" alt="" referrerpolicy="no-referrer"></button>`).join('')}
      <label class="oxs-photo oxs-upload${ed.bg.kind === 'upload' ? ' is-on' : ''}"><input type="file" accept="image/*" hidden data-x="upload">${ed.upload ? `<img src="${esc(ed.upload.src)}" alt="">` : '<span>사진 올리기</span>'}</label>
    </div>
    <p class="hint-line">사진 위에는 글자가 잘 보이도록 어둡게 깔립니다. 올린 사진은 이 기기에서 이미지를 만들 때만 쓰고 사이트에 올리지 않습니다.</p>`;
}
function typePanelHTML({ ed }) {
  return `<p class="oxs-sub">글꼴</p>
    <div class="oxs-fonts">${Object.keys(FONTS).map(k => `<button type="button" class="oxs-font" data-font="${k}" aria-pressed="${ed.font === k}" style="font-family:var(--font-${k})"><b>가나다 Aa</b><small>${FONTS[k]}</small></button>`).join('')}</div>
    <p class="oxs-sub">크기</p>
    <label class="oxs-size"><span aria-hidden="true">가</span><input type="range" min="1" max="5" step="1" value="${ed.size}" data-x="size" aria-label="글자 크기"><span aria-hidden="true" class="big">가</span></label>
    <p class="oxs-sub">정렬</p>
    ${segHTML('align', ALIGNS, ed.align, '정렬')}`;
}
const siteMark = show => (show.site === false ? 'none' : show.logo ? 'logo' : 'name');
function framePanelHTML(x) {
  const { ed } = x;
  const checks = [['avatar', '인장'], ['name', '이름'], ['date', '날짜'], ['time', '시간']].concat(x.title ? [['title', '타래 제목']] : [], [['au', '구분 이름']]);
  return `<p class="oxs-sub">비율</p>
    <div class="oxs-ratios">${Object.keys(RATIOS).map(k => { const r = RATIOS[k]; return `<button type="button" class="oxs-ratio" data-ratio="${k}" aria-pressed="${ed.ratio === k}"><i style="aspect-ratio:${r.w}/${r.h}"></i><b>${r.label}</b><small>${r.note}</small></button>`; }).join('')}</div>
    <p class="oxs-sub">넣을 것</p>
    <div class="oxs-checks">${checks.map(([k, l]) =>
    `<label class="check"><input type="checkbox" data-show="${k}"${ed.show[k] ? ' checked' : ''}${k === 'au' && !x.au ? ' disabled' : ''}><span>${l}</span></label>`).join('')}</div>
    <p class="oxs-sub">사이트 표시</p>
    ${segHTML('site', [['name', '이름'], ['logo', '로고'], ['none', '없음']], siteMark(ed.show), '사이트 표시')}`;
}
const PANELS = { text: textPanelHTML, bg: bgPanelHTML, type: typePanelHTML, frame: framePanelHTML };
function actsHTML({ actions }) {
  const share = (() => { try { return !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.png', { type: 'image/png' })] })); } catch (e) { return false; } })();
  const save = !(share && platform().ios); // 아이폰은 공유 창의 [이미지 저장]으로 사진 앱에
  return `${actions.map((a, i) => `<button type="button" class="btn" data-act-i="${i}"${a.key ? ` data-x="${esc(a.key)}"` : ''}${a.disabled ? ' disabled' : ''} title="${esc(a.title || '')}">${esc(a.label)}</button>`).join('')}
    <span class="oxs-gap"></span>
    ${share ? `<button type="button" class="btn${save ? '' : ' btn-primary'}" data-x="share">공유</button>` : ''}
    ${save ? '<button type="button" class="btn btn-primary" data-x="save">이미지 저장</button>' : ''}`;
}
/** 직접 고르기의 색 막대 바탕과 고른 색 */
function paintPicker(x) {
  const pk = x.card.querySelector('.oxs-picker');
  if (!pk) return;
  const { h, s, l } = x.ed.hsl, set = (k, vars) => Object.keys(vars).forEach(v => pk.querySelector(`[data-hsl="${k}"]`).style.setProperty('--' + v, vars[v]));
  set('s', { a: hslHex(h, 0, l), b: hslHex(h, 100, l) });
  set('l', { a: hslHex(h, s, 6), m: hslHex(h, s, 50), b: hslHex(h, s, 94) });
  pk.querySelector('.oxs-hex').textContent = bgColor(x);
  x.card.querySelector('.oxs-dot.is-custom').style.setProperty('--dot', bgColor(x));
}
function paintPanel(x) {
  x.card.querySelector('.oxs-tabs').innerHTML = tabsHTML(x);
  x.card.querySelector('.oxs-panel').innerHTML = PANELS[x.ed.tab](x);
  paintPicker(x);
}
async function renderStage(x) {
  const { ed, stage } = x, seq = ++x.seq;
  const r = await drawImages(Object.assign(drawOpts(x, ed.ratio), { preview: true }));
  if (seq !== x.seq || !stage.isConnected) return;
  const n = r.pages.length;
  r.pages.forEach((cv, i) => {
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', `발췌 이미지 미리 보기${n > 1 ? ` ${i + 1}/${n}` : ''}: ${i ? '' : quoteOf(x)}`);
  });
  stage.replaceChildren(...r.pages);
  stage.classList.toggle('is-many', n > 1);
  stage.style.setProperty('--ar', `${RATIOS[ed.ratio].w}/${RATIOS[ed.ratio].h}`);
  const note = x.card.querySelector('.oxs-note');
  note.textContent = [
    r.more ? `글이 길어 앞부분만 ${MAX_PAGES}장으로 만듭니다.` : n > 1 ? `글이 길어 ${n}장으로 나눕니다.` : '',
    r.noLogo ? '로고를 불러오지 못해 사이트 이름을 넣었습니다.' : '',
  ].filter(Boolean).join(' ');
  note.hidden = !note.textContent;
}
/** 고른 모양을 기억하고 다시 그림. panel: 아래 칸도 */
function update(x, panel) { remember(x.ed); if (panel) paintPanel(x); renderStage(x); }

// 드래그로 고르기: 고르는 동안은 글자 수와 미리 보기만 바꾸고(본문을 다시 그리면 고른 것이 풀림),
// 고른 것이 풀리면(다른 곳을 누름) 고른 부분을 형광펜으로 다시 그립니다
const offsetIn = (root, node, off) => { const r = document.createRange(); r.selectNodeContents(root); r.setEnd(node, off); return r.toString().length; };
/** 고르기를 따라갑니다. 돌려주는 것: 그만두는 함수 */
function watchSelection(x) {
  const { card, ed } = x;
  let selecting = false, selTimer = 0;
  const onSel = () => {
    const srcEl = card.querySelector('.oxs-src');
    if (!srcEl || ed.tab !== 'text') return;
    const sel = document.getSelection();
    const inside = sel && sel.rangeCount && !sel.isCollapsed && srcEl.contains(sel.anchorNode) && srcEl.contains(sel.focusNode);
    if (inside) {
      const rg = sel.getRangeAt(0);
      if (!setRange(x, offsetIn(srcEl, rg.startContainer, rg.startOffset), offsetIn(srcEl, rg.endContainer, rg.endOffset))) return;
      selecting = true;
      srcEl.classList.add('is-selecting');
      const c = card.querySelector('.oxs-count');
      if (c) c.textContent = `${len(quoteOf(x))}자`;
      clearTimeout(selTimer);
      selTimer = setTimeout(() => renderStage(x), 150);
    } else if (selecting) {
      selecting = false;
      paintPanel(x);
      renderStage(x);
    }
  };
  document.addEventListener('selectionchange', onSel);
  return () => document.removeEventListener('selectionchange', onSel);
}

// 단추
async function pickBg(x, b) {
  const { ed } = x, kind = b.dataset.bg;
  if (kind === 'media') {
    const i = Number(b.dataset.i) || 0;
    b.classList.add('is-loading');
    const img = await loadImg(absUrl(mediaUrl(photosOf(x)[i])));
    b.classList.remove('is-loading');
    if (!img) { toast('이 사진은 이미지에 넣을 수 없습니다.'); return; }
    ed.mediaImg = img;
    ed.bg = { kind: 'media', i };
  } else if (kind === 'swatch') ed.bg = { kind, color: b.dataset.color };
  else ed.bg = { kind };
  update(x, true);
}
/** 지금 모양의 PNG 파일들. 모양이 그대로면 만들어 둔 것을 다시 씀(공유 단추를 한 번 더 누르면 바로 열리게) */
async function filesOf(x) {
  if (x.files && x.files.seq === x.seq) return x.files.list;
  const seq = x.seq, { pages } = await drawImages(drawOpts(x, x.ed.ratio));
  const who = x.multi ? x.title || (x.au && auName(x.au)) || '타래' : persona(x.posts[0].userId, x.posts[0].au || x.au).displayName;
  const name = `발췌 ${safeName(who).slice(0, 40)} ${x.posts[0].id}`, list = [];
  for (let i = 0; i < pages.length; i++) {
    const blob = await new Promise(res => pages[i].toBlob(res, 'image/png'));
    list.push(new File([blob], `${name}${pages.length > 1 ? '-' + (i + 1) : ''}.png`, { type: 'image/png' }));
  }
  x.files = { seq, list };
  return list;
}
const ACTS = {
  async copy(x) {
    try { await navigator.clipboard.writeText(`“${quoteOf(x)}”\n— ${persona(x.posts[0].userId, x.posts[0].au || x.au).displayName}`); toast('발췌한 문장을 복사했습니다.'); } catch (e) { toast('복사하지 못했습니다.'); }
  },
  async save(x) { await giveFiles(await filesOf(x), true); toast('이미지를 저장했습니다.'); },
  async share(x) { await giveFiles(await filesOf(x)); },
};
/** 부른 쪽이 준 단추(SNS 미리보기로 등): 한 장짜리 가로 카드와 꾸민 모양을 넘김 */
async function runAction(x, action) {
  const { ed } = x;
  const d = await drawImages(Object.assign(drawOpts(x, 'wide'), { one: true }));
  const bg = ed.bg.kind === 'media' ? { kind: 'media', i: ed.bg.i } : ed.bg.kind === 'upload' || ed.bg.kind === 'char' ? { kind: 'char' } : { kind: 'color', color: bgColor(x) };
  await action.run(d.pages[0], { quote: quoteOf(x), font: ed.font, size: ed.size, align: ed.align, show: ed.show, bg });
}
async function onClick(x, e) {
  const { card, ed } = x;
  const b = e.target.closest('button');
  if (!b || !card.contains(b) || b.disabled) return;
  if (b.dataset.tab) { ed.tab = b.dataset.tab; paintPanel(x); return; }
  if (b.dataset.bg) { await pickBg(x, b); return; }
  if (b.dataset.site) { ed.show.site = b.dataset.site !== 'none'; ed.show.logo = b.dataset.site === 'logo'; update(x, true); return; }
  for (const k of ['font', 'align', 'ratio']) if (b.dataset[k]) { ed[k] = b.dataset[k]; update(x, true); return; }
  const extra = x.actions[b.dataset.actI];
  const act = extra ? () => runAction(x, extra) : Object.prototype.hasOwnProperty.call(ACTS, b.dataset.x || '') ? ACTS[b.dataset.x] : null;
  if (!act) return;
  b.disabled = true;
  try { await act(x); } catch (ex) { toast('이미지를 만들지 못했습니다. 조금 짧게 골라 다시 시도하세요.'); } finally { b.disabled = false; }
}
function onInput(x, e) {
  const el = e.target;
  if (el.dataset.hsl) { x.ed.hsl[el.dataset.hsl] = Number(el.value); paintPicker(x); update(x, false); }
  else if (el.dataset.x === 'size') { x.ed.size = Number(el.value); update(x, false); }
}
function onChange(x, e) {
  const el = e.target;
  if (el.dataset.show) { x.ed.show[el.dataset.show] = el.checked; update(x, false); return; }
  const file = el.dataset.x === 'upload' && el.files && el.files[0];
  if (!file) return;
  if (!/^image\//.test(file.type)) { toast('이미지 파일을 골라 주세요.'); return; }
  const img = new Image();
  img.onload = () => { x.ed.upload = img; x.ed.bg = { kind: 'upload' }; update(x, true); };
  img.onerror = () => toast('이미지를 읽지 못했습니다.');
  img.src = URL.createObjectURL(file);
}

/**
 * [이미지로 공유] 화면 열기
 * picks: [{ post, text(고른 글자. 없으면 앞 문장들), paras(고른 글의 문단들 [[{ t, b, i, s }]]. 글이 여럿일 때) }]
 * o: { au(구분), title(타래 제목), actions: [{ key, label, title, disabled, run(그림판, 꾸민 모양) }] }
 */
export function openShareImage(picks, o) {
  o = o || {};
  const multi = picks.length > 1, posts = picks.map(p => p.post);
  const source = multi ? null : sourceOf(posts[0]);
  if (source && !source.src.trim()) { toast('글자가 없는 글은 이미지로 만들 수 없습니다.'); return; }
  const x = {
    posts, multi, fixed: multi ? picks.map(p => p.paras) : null, source, au: o.au || posts[0].au || 0, title: o.title || '', actions: o.actions || [],
    ed: editorState(source, picks[0].text), card: null, stage: null, seq: 0, files: null,
  };
  let stopWatch = null;
  openModal(`${modalHead('이미지로 공유')}<div class="oxs">
      <div class="oxs-stage"></div>
      <div class="oxs-side">
        <div class="oxs-tabs" role="tablist" aria-label="꾸미기"></div>
        <p class="oxs-note" role="status" hidden></p>
        <div class="oxs-panel"></div>
      </div>
      <div class="oxs-acts">${actsHTML(x)}</div>
    </div>`, card => {
    // 창의 카드는 다른 창도 쓰므로 이 화면의 상자에만 이벤트를 겁니다
    x.card = card.querySelector('.oxs');
    x.stage = x.card.querySelector('.oxs-stage');
    paintPanel(x);
    renderStage(x);
    if (!multi) stopWatch = watchSelection(x);
    x.card.addEventListener('click', e => onClick(x, e));
    x.card.addEventListener('input', e => onInput(x, e));
    x.card.addEventListener('change', e => onChange(x, e));
  }, () => { if (stopWatch) stopWatch(); });
}
