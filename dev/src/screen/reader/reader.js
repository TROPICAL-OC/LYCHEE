// 타래 읽기(책으로 읽기)
import { callKept } from '../app/offline.js';
import { isTemp } from '../compose/send.js';
import { auName } from '../core/aus.js';
import { $, $$ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { esc, nf } from '../core/text.js';
import { dateRange, fullTime } from '../core/time.js';
import { handleErr, toast } from '../core/ui.js';
import { BOT_ID, goneText, persona } from '../core/users.js';
import { dropLayer, pushLayer } from '../nav/history.js';
import { mediaUrl } from '../post/media.js';
import { renderText, splitCw, STRIKE_RE } from '../post/text.js';
import { BOOK, BOOK_DEF, BOOK_STEPS, bookPrefs } from './prefs.js';
import { pickedText, pickQuote } from './quote.js';
import { openShareImage } from '../share/image-editor.js';
import { copyText } from '../share/share.js';
import { loadFont } from '../theme/fonts.js';
import { SANS_FALLBACK, SERIF_FALLBACK } from '../theme/presets.js';

// 글을 쓴 순서대로 이어 붙여 쪽으로 나눕니다(넓은 화면은 두 쪽 펼침). 날짜가 바뀌는 곳이 장(목차)입니다.
// 읽는 동안은 글만 보이고, 가운데를 누르면 위·아래 메뉴, 양옆을 누르거나 밀면 쪽을 넘깁니다.
const RD_ICON = {
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  mark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="rd-mark-shape" d="M7 3.8h10a.8.8 0 0 1 .8.8V20l-5.8-4-5.8 4V4.6a.8.8 0 0 1 .8-.8z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  toc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5h11M9 12h11M9 17.5h11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="4.8" cy="6.5" r="1.3" fill="currentColor"/><circle cx="4.8" cy="12" r="1.3" fill="currentColor"/><circle cx="4.8" cy="17.5" r="1.3" fill="currentColor"/></svg>',
};

/** 책 화면에 넣을 내용. r: apiThread가 돌려준 타래. 읽을 글이 없으면 null */
function readerBook(r) {
  const posts = r.posts.filter(p => !p.deleted && !isTemp(p.id)).sort((a, b) => (a.createdAt - b.createdAt) || (a.id - b.id));
  if (!posts.length) return null;
  const au = r.au || 0;
  const note = r.note || (S.sv && S.sv.threads.find(x => x.rootId === r.rootId)) || {};
  const firstLine = (splitCw(posts[0]).body || '').replace(STRIKE_RE, '$1$2').replace(/\*\*|__/g, '').split('\n').map(x => x.trim()).find(Boolean) || '';
  const title = note.title || firstLine.slice(0, 40) || '타래';
  const who = [...new Set(posts.map(p => p.userId))].filter(uid => uid !== BOT_ID).map(uid => persona(uid, au).displayName);
  const key = 'rp.book.' + r.rootId;
  const prefs = bookPrefs();
  // 읽던 곳·책갈피(예전에는 읽던 곳의 비율만 숫자로 적어 둠)
  let saved = {};
  try { const v = JSON.parse(store.get(key) || 'null'); saved = typeof v === 'number' ? { frac: v } : (v && typeof v === 'object' ? v : {}); } catch (e) { saved = {}; }
  const marks = (Array.isArray(saved.marks) ? saved.marks : []).filter(m => m && typeof m.k === 'string').slice(0, 200);

  // ── 본문: 날짜가 바뀌는 곳이 장, 글은 줄마다 문단 ──
  const chapters = [];
  const snip = {};
  let lastDay = '';
  const body = posts.map(p => {
    const u = persona(p.userId, p.au || au);
    const sp = splitCw(p);
    const d = new Date(p.createdAt);
    const day = `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
    let dayHTML = '';
    if (day !== lastDay) {
      const k = 'd' + chapters.length;
      chapters.push({ k, label: day, n: 0 });
      snip[k] = day;
      dayHTML = `<p class="rd-day" data-k="${k}">${day}</p>`;
    }
    chapters[chapters.length - 1].n++;
    lastDay = day;
    const k = 'p' + p.id;
    const plain = sp.body.replace(STRIKE_RE, '$1$2').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
    snip[k] = `${u.displayName}: ${plain.slice(0, 48)}${plain.length > 48 ? '…' : ''}`;
    const text = sp.body.trim() ? `<div class="rd-text">${sp.body.split('\n').map(l => (l.trim() ? `<p class="rd-p">${renderText(l)}</p>` : '<p class="rd-p rd-gap"></p>')).join('')}</div>` : '';
    const pics = (p.media || []).map(m => `<img class="rd-img" src="${esc(mediaUrl(m))}" alt="${esc(m.a || '')}" loading="lazy" referrerpolicy="no-referrer">`).join('');
    return `${dayHTML}<section class="rd-post" data-k="${k}"><p class="rd-who" style="--c:${esc(u.color || '#8a879c')}">${esc(u.displayName)}</p>
      ${sp.cw ? `<p class="rd-cw">CW · ${esc(goneText(sp.cw))}</p>` : ''}${text}${pics}</section>`;
  }).join('');
  snip.cover = '표지';
  snip.end = '끝';
  return { posts, au, note, title, who, key, prefs, saved, marks, chapters, snip, body };
}
/** 책 화면의 뼈대: 본문, 위아래 메뉴, 아래에서 올라오는 창(목차·보기 설정) */
function readerHTML({ posts, au, note, title, who, body }) {
  const seg = (k, opts) => `<div class="rd-seg" role="group">${opts.map(([v, l]) => `<button type="button" data-pick="${k}" data-v="${v}" aria-pressed="false">${l}</button>`).join('')}</div>`;
  const stepper = (k, label) => `<div class="rd-set-row"><span class="rd-set-l" id="rd-l-${k}">${label}</span>
    <div class="rd-stepper" role="group" aria-labelledby="rd-l-${k}"><button type="button" data-step="${k}" data-d="-1" aria-label="${label} 줄이기">−</button><output data-out="${k}"></output><button type="button" data-step="${k}" data-d="1" aria-label="${label} 늘리기">+</button></div></div>`;
  return `<div class="rd-view"><div class="rd-flow">
      <section class="rd-cover" data-k="cover"><p class="rd-kicker">${esc(au ? auName(au) || '' : '')}</p><h1>${esc(title)}</h1>
        ${note.memo ? `<p class="rd-memo">${esc(note.memo)}</p>` : ''}
        <p class="rd-meta">${esc(who.join(' · '))}</p>
        <p class="rd-meta">${esc(dateRange(posts[0].createdAt, posts[posts.length - 1].createdAt))} · 글 ${nf(posts.length)}개</p></section>
      ${body}
      <p class="rd-end" data-k="end">끝</p>
    </div></div>
    <div class="rd-run" aria-hidden="true"><span class="rd-run-chap"></span><span class="rd-run-page"></span></div>
    <span class="rd-ribbon" aria-hidden="true" hidden></span>
    <div class="rd-dim" aria-hidden="true"></div>
    <header class="rd-top">
      <button type="button" class="rd-btn" data-rd="close" aria-label="닫기">${RD_ICON.close}</button>
      <div class="rd-head"><p class="rd-title">${esc(title)}</p><p class="rd-chap"></p></div>
      <button type="button" class="rd-btn rd-markbtn" data-rd="mark" aria-pressed="false" aria-label="이 쪽에 책갈피">${RD_ICON.mark}</button>
    </header>
    <footer class="rd-bottom">
      <div class="rd-prog">
        <button type="button" class="rd-btn" data-rd="prev" aria-label="앞 쪽">‹</button>
        <input type="range" class="rd-range" min="1" max="1" value="1" aria-label="쪽 이동">
        <button type="button" class="rd-btn" data-rd="next" aria-label="다음 쪽">›</button>
      </div>
      <div class="rd-tools">
        <button type="button" class="rd-tool" data-rd="toc" aria-haspopup="dialog">${RD_ICON.toc}<span>목차</span></button>
        <span class="rd-page"></span>
        <button type="button" class="rd-tool" data-rd="prefs" aria-haspopup="dialog"><span class="rd-aa" aria-hidden="true">가</span><span>보기 설정</span></button>
      </div>
    </footer>
    <section class="rd-sheet" data-sheet="toc" role="dialog" aria-label="목차와 책갈피" hidden>
      <div class="rd-sheet-head"><div class="rd-tabs" role="tablist">
          <button type="button" role="tab" data-tab="toc" aria-selected="true">목차</button>
          <button type="button" role="tab" data-tab="marks" aria-selected="false">책갈피</button></div>
        <button type="button" class="rd-btn" data-rd="sheet-close" aria-label="닫기">${RD_ICON.close}</button></div>
      <div class="rd-sheet-body rd-list"></div>
    </section>
    <section class="rd-sheet" data-sheet="prefs" role="dialog" aria-label="보기 설정" hidden>
      <div class="rd-sheet-head"><b>보기 설정</b><button type="button" class="rd-link" data-rd="reset">기본값으로</button>
        <button type="button" class="rd-btn" data-rd="sheet-close" aria-label="닫기">${RD_ICON.close}</button></div>
      <div class="rd-sheet-body rd-set">
        <div class="rd-set-row rd-set-wide"><span class="rd-set-l">배경</span><div class="rd-swatches" role="group" aria-label="배경">${BOOK.themes.map(([k, l, bg, ink]) => `<button type="button" data-pick="theme" data-v="${k}" aria-pressed="false"><span class="rd-sw" style="--sw-bg:${bg};--sw-ink:${ink}">가</span>${l}</button>`).join('')}</div></div>
        <div class="rd-set-row"><span class="rd-set-l" id="rd-l-bright">밝기</span><input type="range" class="rd-bright" min="30" max="100" step="5" aria-labelledby="rd-l-bright"></div>
        <div class="rd-set-row"><span class="rd-set-l">글꼴</span>${seg('font', BOOK.fonts)}</div>
        ${stepper('size', '글자 크기')}${stepper('line', '줄 간격')}${stepper('para', '문단 간격')}${stepper('width', '문단 너비')}
        <div class="rd-set-row"><span class="rd-set-l">문단 정렬</span>${seg('align', [['left', '왼쪽'], ['justify', '양쪽']])}</div>
        <div class="rd-set-row"><span class="rd-set-l">보기 방식</span>${seg('mode', [['page', '쪽 넘김'], ['scroll', '스크롤']])}</div>
        <div class="rd-set-row" data-only="page"><span class="rd-set-l">넘김 효과</span>${seg('anim', [['slide', '밀기'], ['none', '없음']])}</div>
        <div class="rd-set-row" data-only="page"><span class="rd-set-l">두 쪽 보기</span>${seg('spread', [['auto', '넓은 화면에서'], ['one', '한 쪽만']])}</div>
      </div>
    </section>
    <div class="rd-pick" role="toolbar" aria-label="고른 글" hidden><button type="button" data-rd="pick-copy">복사</button><button type="button" class="is-main" data-rd="pick-share">이미지로 공유</button></div>
    <p class="rd-toast" role="status" hidden></p>
    <p class="sr-only rd-say" aria-live="polite"></p>`;
}
/** 책 화면: 보기 설정 입히기와 저장. 아래 reader… 함수들은 openReader가 만든 상태(rd)에 하는 일을 더합니다 */
function readerLook(rd) {
  const { prefs, el } = rd;
  // ── 보기 설정 입히기 ──
  const FONT = { base: 'var(--font-body)', serif: "'Gowun Batang', " + SERIF_FALLBACK, sans: "'IBM Plex Sans KR', " + SANS_FALLBACK };
  rd.apply = () => {
    el.dataset.theme = prefs.theme;
    el.dataset.mode = prefs.mode;
    el.dataset.anim = prefs.anim;
    el.dataset.align = prefs.align;
    const wl = BOOK.widths[prefs.width - 1];
    el.style.setProperty('--rd-size', BOOK.sizes[prefs.size - 1] + 'px');
    el.style.setProperty('--rd-line', String(BOOK.lines[prefs.line - 1]));
    el.style.setProperty('--rd-para', BOOK.paras[prefs.para - 1] + 'em');
    el.style.setProperty('--rd-font', FONT[prefs.font]);
    el.style.setProperty('--rd-maxw', wl[0] + 'px');
    el.style.setProperty('--rd-pad', wl[2] + 'px');
    el.style.setProperty('--rd-dim', String(((100 - prefs.bright) / 70) * 0.62));
    $$('[data-pick]', el).forEach(b => b.setAttribute('aria-pressed', String(prefs[b.dataset.pick] === b.dataset.v)));
    $$('[data-out]', el).forEach(o => { o.textContent = String(prefs[o.dataset.out]); });
    $$('[data-step]', el).forEach(b => { const v = prefs[b.dataset.step] + Number(b.dataset.d); b.disabled = v < 1 || v > BOOK_STEPS[b.dataset.step]; });
    $('.rd-bright', el).value = String(prefs.bright);
    $$('[data-only]', el).forEach(x => { x.hidden = prefs.mode !== x.dataset.only; });
  };
  rd.savePrefs = () => { try { store.set('rp.book.prefs', JSON.stringify(prefs)); } catch (e) { /* 기억 못 해도 읽기는 됨 */ } };
}
/** 책 화면: 쪽 나누기와 위치 */
function readerPages(rd) {
  const { prefs, el, view, flow, scrollMode } = rd;
  // ── 쪽 나누기와 위치 ──
  // 위치는 '어느 글(블록)의 몇 % 지점'으로 적어 두어, 글자 크기를 바꾸거나 화면이 돌아가도 같은 곳을 엽니다
  const measure = () => {
    if (scrollMode()) {
      rd.blocks = $$('[data-k]', flow).map(b => ({ k: b.dataset.k, top: b.offsetTop, h: Math.max(1, b.offsetHeight) }));
      return;
    }
    const fr = flow.getBoundingClientRect();
    rd.blocks = $$('[data-k]', flow).map(b => {
      const rs = b.getClientRects();
      if (!rs.length) return null;
      return { k: b.dataset.k, s: Math.floor((rs[0].left - fr.left + 2) / rd.W), e: Math.floor((rs[rs.length - 1].left - fr.left + 2) / rd.W) };
    }).filter(Boolean);
  };
  rd.anchorNow = () => {
    if (!rd.blocks.length) return null;
    if (scrollMode()) {
      const y = view.scrollTop + 2;
      let b = rd.blocks[0];
      rd.blocks.forEach(x => { if (x.top <= y) b = x; });
      return { k: b.k, f: Math.min(1, Math.max(0, (y - b.top) / b.h)) };
    }
    let b = rd.blocks[0];
    rd.blocks.forEach(x => { if (x.s <= rd.page) b = x; });
    return { k: b.k, f: b.e > b.s ? (rd.page - b.s) / (b.e - b.s) : 0 };
  };
  rd.where = a => { // 위치 → 쪽 번호(쪽 넘김) 또는 스크롤 위치
    const b = a && rd.blocks.find(x => x.k === a.k);
    if (!b) return null;
    if (scrollMode()) return b.top + (Number(a.f) || 0) * b.h;
    return Math.min(rd.pages - 1, b.s + Math.round((Number(a.f) || 0) * (b.e - b.s)));
  };
  rd.layout = keep => {
    const a = keep || rd.anchorNow();
    el.classList.add('rd-measuring'); // 다시 나누는 동안은 넘김 효과 없이
    rd.W = Math.max(1, view.clientWidth);
    if (scrollMode()) {
      ['left', 'width', 'columnCount', 'columnGap', 'transform'].forEach(k => { flow.style[k] = ''; });
      el.classList.remove('is-spread');
      measure();
      const y = rd.where(a);
      if (y != null) view.scrollTop = y;
      else if (keep && keep.frac) view.scrollTop = keep.frac * (view.scrollHeight - view.clientHeight);
    } else {
      view.scrollTop = 0;
      const wl = BOOK.widths[prefs.width - 1];
      const spread = prefs.spread === 'auto' && rd.W >= 900;
      // 양옆 여백 P, 쪽 사이(두 쪽이면 가운데)는 2P: 한 번 넘길 때마다 화면 폭(W)만큼 옮깁니다
      const P = Math.floor(spread ? Math.max(wl[2] + 24, (rd.W - 2 * wl[1]) / 4) : Math.max(wl[2], (rd.W - wl[0]) / 2));
      flow.style.left = P + 'px';
      flow.style.width = (rd.W - 2 * P) + 'px';
      flow.style.columnCount = spread ? '2' : '1';
      flow.style.columnGap = (2 * P) + 'px';
      el.classList.toggle('is-spread', spread);
      el.style.setProperty('--rd-gutter', P + 'px');
      flow.style.transform = 'translateX(0)';
      rd.pages = Math.max(1, Math.ceil((flow.scrollWidth + 2 * P - 4) / rd.W));
      measure();
      const n = rd.where(a);
      rd.page = n != null ? n : Math.min(rd.pages - 1, Math.round((keep && keep.frac ? keep.frac : 0) * (rd.pages - 1)));
    }
    rd.paint();
    void flow.offsetWidth;
    el.classList.remove('rd-measuring');
  };
}
/** 책 화면: 지금 쪽·장·책갈피 그리기, 읽던 곳 저장, 안내 */
function readerPaint(rd) {
  const { key, marks, chapters, el, view, flow, range, scrollMode } = rd;
  // ── 그리기 ──
  let saveT = 0;
  rd.marksHere = () => {
    if (scrollMode()) { const y = view.scrollTop, h = view.clientHeight; return marks.filter(m => { const p = rd.where(m); return p != null && p >= y - 4 && p < y + h * 0.5; }); }
    return marks.filter(m => rd.where(m) === rd.page);
  };
  rd.chapterNow = () => {
    let c = null;
    chapters.forEach(ch => {
      const b = rd.blocks.find(x => x.k === ch.k);
      if (b && (scrollMode() ? b.top <= view.scrollTop + view.clientHeight * 0.3 : b.s <= rd.page)) c = ch;
    });
    return c;
  };
  const progress = () => (scrollMode() ? Math.round(100 * view.scrollTop / Math.max(1, view.scrollHeight - view.clientHeight)) : rd.pages > 1 ? Math.round(100 * rd.page / (rd.pages - 1)) : 100);
  const pageText = () => (scrollMode() ? `${Math.min(100, Math.max(0, progress()))}%` : `${rd.page + 1} / ${rd.pages}`);
  rd.paint = () => {
    if (!scrollMode()) {
      flow.style.transform = `translateX(${-rd.page * rd.W}px)`;
      range.min = '1'; range.max = String(rd.pages); range.step = '1'; range.value = String(rd.page + 1);
      range.setAttribute('aria-valuetext', `${rd.page + 1}쪽 / ${rd.pages}쪽`);
    } else {
      range.min = '0'; range.max = '100'; range.step = '1'; range.value = String(progress());
      range.setAttribute('aria-valuetext', `${progress()}%`);
    }
    const txt = pageText();
    $('.rd-page', el).textContent = txt;
    $('.rd-run-page', el).textContent = scrollMode() ? '' : txt;
    const ch = rd.chapterNow();
    $('.rd-chap', el).textContent = ch ? ch.label : '';
    $('.rd-run-chap', el).textContent = ch ? ch.label : '';
    const here = rd.marksHere().length > 0;
    $('.rd-ribbon', el).hidden = !here;
    $('[data-rd="mark"]', el).setAttribute('aria-pressed', String(here));
    $('[data-rd="mark"]', el).setAttribute('aria-label', here ? '이 쪽의 책갈피 빼기' : '이 쪽에 책갈피');
    clearTimeout(saveT);
    saveT = setTimeout(rd.saveState, 250);
  };
  rd.saveState = () => { try { store.set(key, JSON.stringify({ pos: rd.anchorNow(), marks })); } catch (e) { /* noop */ } };
  rd.say = t => { $('.rd-say', el).textContent = t; };
  let toastT = 0;
  rd.toast = t => { const x = $('.rd-toast', el); x.textContent = t; x.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { x.hidden = true; }, 1800); };
}
/** 책 화면: 메뉴(위·아래)와 아래에서 올라오는 창 */
function readerSheets(rd) {
  const { marks, chapters, snip, el, view, scrollMode } = rd;
  // ── 메뉴(위·아래)와 아래에서 올라오는 창 ──
  rd.setUI = on => {
    el.classList.toggle('ui', on);
    $$('.rd-top, .rd-bottom', el).forEach(x => { x.inert = !on; x.setAttribute('aria-hidden', String(!on)); });
  };
  rd.closeSheet = () => {
    if (!rd.sheet) return;
    const s0 = rd.sheet;
    rd.sheet = null;
    dropLayer(rd.closeSheet);
    s0.hidden = true;
    el.classList.remove('has-sheet');
    const t = $(`[data-rd="${s0.dataset.sheet}"]`, el);
    rd.setUI(true);
    if (t) t.focus();
  };
  rd.openSheet = name => {
    if (rd.sheet) rd.closeSheet();
    rd.sheet = $(`.rd-sheet[data-sheet="${name}"]`, el);
    if (name === 'toc') rd.renderList(rd.sheet.dataset.tab || 'toc');
    rd.sheet.hidden = false;
    el.classList.add('has-sheet');
    rd.setUI(false);
    pushLayer(rd.closeSheet); // 휴대폰의 뒤로 가기로 이 창만 닫힘
    const f = $('[aria-selected="true"], [aria-pressed="true"], button', rd.sheet);
    if (f) f.focus();
  };
  rd.renderList = tab => {
    const s0 = $('.rd-sheet[data-sheet="toc"]', el);
    s0.dataset.tab = tab;
    $$('[data-tab]', s0).forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    $('[data-tab="marks"]', s0).textContent = marks.length ? `책갈피 ${marks.length}` : '책갈피';
    const pos = a => { const w = rd.where(a); return w == null ? '' : scrollMode() ? `${Math.round(100 * w / Math.max(1, view.scrollHeight - view.clientHeight))}%` : `${w + 1}쪽`; };
    const list = $('.rd-list', s0);
    if (tab === 'toc') {
      const cur = rd.chapterNow();
      list.innerHTML = `<ul class="rd-items">
        <li><button type="button" class="rd-item" data-go="cover"><span class="rd-item-t">표지</span><span class="rd-item-p">${pos({ k: 'cover', f: 0 })}</span></button></li>
        ${chapters.map(c => `<li><button type="button" class="rd-item"${cur && cur.k === c.k ? ' aria-current="true"' : ''} data-go="${c.k}"><span class="rd-item-t">${esc(c.label)}<small>글 ${nf(c.n)}개</small></span><span class="rd-item-p">${pos({ k: c.k, f: 0 })}</span></button></li>`).join('')}
      </ul>`;
    } else {
      const sorted = marks.map((m, i) => ({ m, i, w: rd.where(m) })).sort((a, b) => (a.w == null ? 1e9 : a.w) - (b.w == null ? 1e9 : b.w));
      list.innerHTML = sorted.length ? `<ul class="rd-items">${sorted.map(({ m, i }) => `<li class="rd-mark-item"><button type="button" class="rd-item" data-go-mark="${i}"><span class="rd-item-t">${esc(snip[m.k] || '')}<small>${esc(fullTime(m.at || 0))}</small></span><span class="rd-item-p">${pos(m)}</span></button>
          <button type="button" class="rd-btn rd-item-x" data-del-mark="${i}" aria-label="이 책갈피 빼기">${RD_ICON.close}</button></li>`).join('')}</ul>`
        : '<p class="rd-empty">책갈피가 없습니다. 메뉴 오른쪽 위의 책갈피 단추로 지금 쪽을 표시해 두세요.</p>';
    }
  };
}
/** 책 화면: 고른 글 복사, 이미지로 공유 */
function readerShots(rd) {
  const { posts, au, note, el, flow } = rd;
  // ── 고른 글: 복사, 이미지로 공유 ──
  rd.picked = null; rd.pickT = 0;
  rd.pickBar = $('.rd-pick', el);
  rd.selRange = () => {
    const s0 = window.getSelection();
    return s0 && s0.rangeCount && !s0.isCollapsed && flow.contains(s0.getRangeAt(0).commonAncestorContainer) ? s0.getRangeAt(0) : null;
  };
  rd.onSelect = () => {
    clearTimeout(rd.pickT);
    const r0 = rd.selRange();
    const q = r0 && !rd.sheet ? pickQuote(flow, r0) : null;
    if (q) {
      rd.picked = q;
      if (rd.pickBar.hidden) { rd.pickBar.hidden = false; rd.setUI(false); }
    } else rd.pickT = setTimeout(() => { rd.pickBar.hidden = true; }, 200); // 단추를 누르는 순간 고른 것이 풀리는 기기가 있어 잠깐 기다림
  };
  rd.openShots = () => {
    if (!rd.picked) return;
    rd.pickBar.hidden = true;
    const s0 = window.getSelection();
    if (s0) s0.removeAllRanges();
    openShareImage(rd.picked.map(q => ({ post: posts.find(p => p.id === q.id), text: pickedText([q]), paras: q.paras })), { au, title: note.title });
  };
  rd.pickBar.addEventListener('pointerdown', e => e.preventDefault());
  rd.pickBar.addEventListener('mousedown', e => e.preventDefault()); // 누를 때 고른 것이 풀리지 않게
  document.addEventListener('selectionchange', rd.onSelect);
}
/** 책 화면: 쪽·위치 옮기기와 책갈피 */
function readerMove(rd) {
  const { prefs, marks, view, scrollMode } = rd;
  // ── 옮기기 ──
  rd.goPage = (n, user) => {
    if (scrollMode()) return;
    const np = Math.min(rd.pages - 1, Math.max(0, n));
    if (user) { rd.setUI(false); if (rd.sheet) rd.closeSheet(); }
    if (np === rd.page) { if (user && (n < 0 || n >= rd.pages)) rd.toast(n < 0 ? '첫 쪽입니다.' : '마지막 쪽입니다.'); return; }
    rd.page = np;
    rd.paint();
    if (user) rd.say(`${rd.page + 1}쪽 / ${rd.pages}쪽`);
  };
  rd.goAnchor = a => {
    const w = rd.where(a);
    if (w == null) return;
    if (scrollMode()) view.scrollTop = w; else { rd.page = w; }
    rd.paint();
  };
  const scrollBy = d => view.scrollBy({ top: d * view.clientHeight * 0.88, behavior: prefs.anim === 'slide' ? 'smooth' : 'auto' });
  rd.step = d => { if (scrollMode()) { rd.setUI(false); scrollBy(d); } else rd.goPage(rd.page + d, true); };
  rd.toggleMark = () => {
    const here = rd.marksHere();
    if (here.length) {
      here.forEach(m => { const i = marks.indexOf(m); if (i >= 0) marks.splice(i, 1); });
      rd.toast('책갈피를 뺐습니다.');
    } else {
      const a = rd.anchorNow();
      if (!a) return;
      marks.push({ k: a.k, f: Math.round(a.f * 1000) / 1000, at: Date.now() });
      rd.toast('이 쪽에 책갈피를 꽂았습니다.');
    }
    rd.paint();
    rd.saveState();
  };
}
/** 책 화면: 닫기, 글쇠, 화면 크기 바뀜 */
function readerKeys(rd) {
  const { back, el, view, scrollMode } = rd;
  rd.close = () => {
    if (rd.sheet) { const s0 = rd.sheet; rd.sheet = null; dropLayer(rd.closeSheet); s0.hidden = true; }
    dropLayer(rd.close);
    rd.saveState();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('selectionchange', rd.onSelect);
    clearTimeout(rd.pickT);
    window.removeEventListener('resize', rd.onResize);
    el.remove();
    document.documentElement.classList.remove('reading');
    if (back && back.focus) back.focus();
  };
  const onKey = e => {
    if (!$('#modal').hidden) return; // 위에 열린 창(이미지로 공유)의 글쇠
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (rd.sheet) rd.closeSheet(); else rd.close(); return; }
    if (rd.sheet || (e.target.closest && e.target.closest('input, .rd-sheet'))) return;
    const k = e.key;
    if (k === 'ArrowRight' || k === 'PageDown' || (k === 'ArrowDown' && !scrollMode()) || (k === ' ' && !e.shiftKey)) { e.preventDefault(); rd.step(1); }
    else if (k === 'ArrowLeft' || k === 'PageUp' || (k === 'ArrowUp' && !scrollMode()) || (k === ' ' && e.shiftKey)) { e.preventDefault(); rd.step(-1); }
    else if (k === 'Home') { e.preventDefault(); if (scrollMode()) view.scrollTop = 0; else rd.goPage(0, true); }
    else if (k === 'End') { e.preventDefault(); if (scrollMode()) view.scrollTop = view.scrollHeight; else rd.goPage(rd.pages - 1, true); }
  };
  let rt = 0;
  rd.onResize = () => { clearTimeout(rt); rt = setTimeout(() => rd.layout(), 120); };
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', rd.onResize);
  pushLayer(rd.close); // 휴대폰의 뒤로 가기로 닫힘
}
/** 책 화면: 단추와 본문 누르기 */
function readerClicks(rd) {
  const { prefs, marks, el, view, flow, scrollMode } = rd;
  el.addEventListener('click', e => {
    e.stopPropagation(); // 책 안의 멘션 등을 눌러도 뒤의 화면이 바뀌지 않게
    const b = e.target.closest('button');
    if (b && !flow.contains(b)) {
      const k = b.dataset.rd;
      if (k === 'close') rd.close();
      else if (k === 'prev') rd.goPage(rd.page - 1);
      else if (k === 'next') rd.goPage(rd.page + 1);
      else if (k === 'mark') rd.toggleMark();
      else if (k === 'toc' || k === 'prefs') rd.openSheet(k);
      else if (k === 'sheet-close') rd.closeSheet();
      else if (k === 'pick-share') rd.openShots();
      else if (k === 'pick-copy') { copyText(pickedText(rd.picked), null, '글을 복사했습니다.'); rd.pickBar.hidden = true; const s0 = window.getSelection(); if (s0) s0.removeAllRanges(); }
      else if (k === 'reset') { const a = rd.anchorNow(); Object.assign(prefs, BOOK_DEF); rd.savePrefs(); rd.apply(); rd.layout(a); }
      else if (b.dataset.pick) {
        const a = rd.anchorNow(); // 보기 방식을 바꾸면 쪽 정보가 달라지므로 바꾸기 전에 위치를 잡아 둠
        prefs[b.dataset.pick] = b.dataset.v;
        rd.savePrefs();
        rd.apply();
        if (['mode', 'font', 'align', 'spread'].indexOf(b.dataset.pick) >= 0) rd.layout(a);
      } else if (b.dataset.step) {
        const k2 = b.dataset.step;
        const v = prefs[k2] + Number(b.dataset.d);
        if (v >= 1 && v <= BOOK_STEPS[k2]) { const a = rd.anchorNow(); prefs[k2] = v; rd.savePrefs(); rd.apply(); rd.layout(a); }
      } else if (b.dataset.tab) rd.renderList(b.dataset.tab);
      else if (b.dataset.go) { rd.goAnchor({ k: b.dataset.go, f: 0 }); rd.closeSheet(); rd.setUI(false); }
      else if (b.dataset.goMark != null) { const m = marks[Number(b.dataset.goMark)]; if (m) rd.goAnchor(m); rd.closeSheet(); rd.setUI(false); }
      else if (b.dataset.delMark != null) { marks.splice(Number(b.dataset.delMark), 1); rd.saveState(); rd.paint(); rd.renderList('marks'); }
      return;
    }
    if (e.target.closest('.rd-sheet, .rd-top, .rd-bottom, .rd-pick') || !e.target.closest('.rd-view')) return;
    if (String(window.getSelection() || '').length) return; // 글자를 고르는 중
    if (rd.sheet) { rd.closeSheet(); rd.setUI(false); return; }
    if (el.classList.contains('ui')) { rd.setUI(false); return; }
    if (scrollMode()) { rd.setUI(true); return; }
    // 쪽 넘김: 오른쪽 30%는 다음, 왼쪽 30%는 앞, 가운데는 메뉴
    const rc = view.getBoundingClientRect();
    const x = (e.clientX - rc.left) / rc.width;
    if (x > 0.7) rd.goPage(rd.page + 1, true); else if (x < 0.3) rd.goPage(rd.page - 1, true); else rd.setUI(true);
  });
}
/** 책 화면: 쪽 막대, 밝기, 휠, 밀어서 넘기기 */
function readerSwipe(rd) {
  const { prefs, el, view, range, scrollMode } = rd;
  range.addEventListener('input', () => {
    if (scrollMode()) view.scrollTop = Number(range.value) / 100 * (view.scrollHeight - view.clientHeight);
    else { rd.page = Number(range.value) - 1; rd.paint(); }
  });
  $('.rd-bright', el).addEventListener('input', e => { prefs.bright = Number(e.target.value); rd.savePrefs(); rd.apply(); });
  // 쪽 넘김에서는 마우스 휠로도 넘깁니다
  let lastWheel = 0;
  view.addEventListener('wheel', e => {
    if (scrollMode()) return;
    e.preventDefault();
    const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    if (Math.abs(d) < 6 || Date.now() - lastWheel < 320) return;
    lastWheel = Date.now();
    rd.goPage(rd.page + (d > 0 ? 1 : -1), true);
  }, { passive: false });
  let sf = 0;
  view.addEventListener('scroll', () => {
    if (!scrollMode()) return;
    if (el.classList.contains('ui') && !rd.sheet) rd.setUI(false);
    cancelAnimationFrame(sf);
    sf = requestAnimationFrame(rd.paint);
  }, { passive: true });
  // 밀어서 넘기기
  let sx = null, sy = 0;
  view.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' && !scrollMode()) { sx = e.clientX; sy = e.clientY; } });
  view.addEventListener('pointerup', e => {
    if (sx == null) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = null;
    if (rd.selRange()) return; // 길게 눌러 글자를 고르는 중
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) rd.goPage(rd.page + (dx < 0 ? 1 : -1), true);
  });
  view.addEventListener('pointercancel', () => { sx = null; });
}
export async function openReader(rootId) {
  let r;
  try { r = await callKept('apiThread', rootId); } catch (e) { handleErr(e); return; }
  ingest(r.posts);
  const bk = readerBook(r);
  if (!bk) { toast('읽을 글이 없습니다.'); return; }
  const { au, note, title, key, prefs, saved, marks, chapters, snip } = bk;
  const back = document.activeElement;
  const el = document.createElement('div');
  el.className = 'reader ui';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', `${title} 타래 읽기`);
  el.tabIndex = -1;
  el.innerHTML = readerHTML(bk);
  document.body.appendChild(el);
  document.documentElement.classList.add('reading');
  const view = $('.rd-view', el), flow = $('.rd-flow', el), range = $('.rd-range', el);
  const scrollMode = () => prefs.mode === 'scroll';
  const rd = { prefs, el, view, flow, scrollMode, key, marks, chapters, range, snip, posts: bk.posts, au, note, title, back, page: 0, pages: 1, W: 1, blocks: [], sheet: null };
  readerLook(rd);
  readerPages(rd);
  readerPaint(rd);
  readerSheets(rd);
  readerShots(rd);
  readerMove(rd);
  readerKeys(rd);
  readerClicks(rd);
  readerSwipe(rd);
  rd.apply();
  rd.setUI(true);
  const start = () => rd.layout(saved.pos && typeof saved.pos.k === 'string' ? saved.pos : { frac: Number(saved.frac) || 0 });
  start();
  // 글꼴·이미지가 늦게 오면 쪽 수가 바뀌므로 한 번 더
  const fit = () => { if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (el.isConnected) rd.layout(); }); };
  fit();
  // [고딕]의 글꼴은 처음부터 받아 두는 기본 글꼴이 아니므로 책을 열 때 받음
  const sans = loadFont('ibm-plex');
  if (sans) sans.addEventListener('load', () => requestAnimationFrame(fit), { once: true });
  $$('.rd-img', el).forEach(img => img.addEventListener('load', () => { if (el.isConnected) rd.onResize(); }, { once: true }));
  el.focus();
}
