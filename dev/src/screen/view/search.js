// 검색
import { auName, auOptions } from '../core/aus.js';
import { CF, CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { emptyHTML, handleErr } from '../core/ui.js';
import { renderIdList } from '../feed/list.js';

// 서버의 색인으로 찾은 글을 최근 것부터 20개씩. 검색어·조건·결과는 다른 화면에 다녀와도 그대로 둡니다(S.search)
const SEARCH_FILL = 4; // 조건이 까다로워 한 번에 다 못 채우면 이만큼 더 이어서 찾음
function searchState() {
  if (!S.search) S.search = { q: '', opts: {}, ids: [], words: [], cursor: 0, hasMore: false, ran: false, index: null, open: false, err: '', seq: 0, loading: false };
  return S.search;
}
function searchOptCount(o) { return (o.au != null ? 1 : 0) + (o.who ? 1 : 0) + (o.from || o.to ? 1 : 0) + (o.saved ? 1 : 0); }
function ymdOf(ts) { if (!ts) return ''; const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dayStart(v) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : 0; }
function dayEnd(v) { const t = dayStart(v); return t ? t + 86400000 - 1 : 0; }
export function koDate(ts) { return new Date(ts).toLocaleDateString('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }); }
/** 쓴 사람 고르기: 멤버, NPC(이름만. NPC로 쓴 글은 쓴 멤버로 거를 때 나오지 않습니다) */
function searchWhoOptions(sel) {
  const pick = v => (v === sel ? ' selected' : '');
  const members = Array.from(S.users.values()).filter(u => u.id > 0 && !u.npc);
  const npcs = Array.from(S.npcs ? S.npcs.values() : []);
  return `<option value=""${pick('')}>모든 사람</option>` +
    `<optgroup label="멤버">${members.map(u => `<option value="u:${u.id}"${pick('u:' + u.id)}>${esc(u.displayName)} (@${esc(u.handle)})</option>`).join('')}</optgroup>` +
    (npcs.length ? `<optgroup label="NPC">${npcs.map(n => `<option value="n:${n.id}"${pick('n:' + n.id)}>${esc(n.name)}${n.deleted ? ' (지운 NPC)' : ''}</option>`).join('')}</optgroup>` : '');
}
function searchSummary(o) {
  const out = [];
  if (o.au != null) out.push(o.au ? (auName(o.au) || '지운 구분') : '기본 구분');
  if (o.who) {
    const [k, id] = o.who.split(':');
    const n = k === 'n' && S.npcs ? S.npcs.get(+id) : null;
    out.push(k === 'n' ? (n ? n.name : 'NPC') : (S.users.get(+id) || { displayName: '멤버' }).displayName);
  }
  if (o.from || o.to) out.push((o.from ? ymdOf(o.from).replace(/-/g, '.') : '') + '~' + (o.to ? ymdOf(o.to).replace(/-/g, '.') : ''));
  if (o.saved) out.push('보관함 타래');
  return out.join(', ');
}
export function renderSearch(el) {
  const st = searchState();
  const o = st.opts;
  const n = searchOptCount(o);
  el.innerHTML = `<div class="search-page">
    <form class="search-form" id="search-form" role="search" novalidate>
      <div class="search-box">
        <svg class="search-ico" aria-hidden="true"><use href="#i-search"/></svg>
        <input type="search" name="q" id="search-q" maxlength="200" placeholder="글 내용과 CW에서 찾기" aria-label="찾을 낱말" autocomplete="off" enterkeyhint="search" value="${esc(st.q)}">
        <button class="btn btn-primary" type="submit">찾기</button>
      </div>
      <div class="search-bar">
        <button type="button" class="search-opt-btn" data-act="search-opts" aria-expanded="${st.open}" aria-controls="search-filters"><svg aria-hidden="true"><use href="#i-sliders"/></svg>조건${n ? `<b>${n}</b>` : ''}</button>
        <span class="search-sum" id="search-sum">${st.open ? '' : esc(searchSummary(o))}</span>
      </div>
      <fieldset class="search-filters" id="search-filters"${st.open ? '' : ' hidden'}>
        <legend class="sr-only">검색 조건</legend>
        <label>구분<select name="au"><option value="">모든 구분</option>${auOptions(o.au != null ? o.au : '', false)}</select></label>
        <label>쓴 사람<select name="who">${searchWhoOptions(o.who || '')}</select></label>
        <label>시작일<input type="date" name="from" value="${ymdOf(o.from)}"></label>
        <label>종료일<input type="date" name="to" value="${ymdOf(o.to)}"></label>
        ${CFG.threadSaves ? `<label class="check search-saved"><input type="checkbox" name="saved"${o.saved ? ' checked' : ''}><span>보관함에 담은 타래만</span></label>` : ''}
        <button type="button" class="link-btn search-clear" data-act="search-clear"${n ? '' : ' hidden'}>조건 지우기</button>
      </fieldset>
      <p class="form-err" role="alert" id="search-err">${esc(st.err || '')}</p>
    </form>
    <p class="search-note" id="search-note" role="status"></p>
    <div class="feed" id="slist"></div>
    <div class="feed-more" id="smore"></div>
  </div>`;
  // 구분을 고르지 않았으면 '모든 구분'이 골라지도록(auOptions의 기본 구분 값 0과 겹치지 않게)
  if (o.au == null) $('select[name=au]', el).value = '';
  const form = $('#search-form', el);
  form.addEventListener('submit', e => {
    e.preventDefault();
    st.q = $('#search-q', form).value;
    runSearch(false);
  });
  form.addEventListener('change', e => {
    if (!e.target.closest('#search-filters')) return;
    readSearchOpts(form);
    if (st.q.trim()) runSearch(false);
  });
  renderSearchResults();
  if (!st.q && !matchMedia('(hover: none)').matches) $('#search-q', el).focus();
}
function readSearchOpts(form) {
  const st = searchState();
  const f = form.elements;
  const o = {};
  if (f.au.value !== '') o.au = Number(f.au.value) || 0;
  if (f.who.value) o.who = f.who.value;
  const from = dayStart(f.from.value), to = dayEnd(f.to.value);
  if (from) o.from = from;
  if (to) o.to = to;
  if (f.saved && f.saved.checked) o.saved = true;
  st.opts = o;
  const n = searchOptCount(o);
  const btn = $('.search-opt-btn', form);
  btn.innerHTML = `<svg aria-hidden="true"><use href="#i-sliders"/></svg>조건${n ? `<b>${n}</b>` : ''}`;
  $('.search-clear', form).hidden = !n;
}
export function toggleSearchOpts(btn) {
  const st = searchState();
  st.open = !st.open;
  btn.setAttribute('aria-expanded', String(st.open));
  $('#search-filters').hidden = !st.open;
  $('#search-sum').textContent = st.open ? '' : searchSummary(st.opts);
  if (st.open) { const first = $('#search-filters select'); if (first) first.focus(); }
}
export function clearSearchOpts() {
  const st = searchState();
  st.opts = {};
  const form = $('#search-form');
  if (!form) return;
  form.elements.au.value = '';
  form.elements.who.value = '';
  form.elements.from.value = '';
  form.elements.to.value = '';
  if (form.elements.saved) form.elements.saved.checked = false;
  readSearchOpts(form);
  $('#search-sum').textContent = '';
  if (st.q.trim()) runSearch(false);
}
export async function runSearch(more) {
  const st = searchState();
  const q = st.q.trim();
  if (!q) { st.ran = false; st.ids = []; st.err = ''; renderSearchResults(); return; }
  if (more && (st.loading || !st.hasMore)) return;
  const seq = ++st.seq;
  st.loading = true;
  st.err = '';
  if (!more) { st.ids = []; st.cursor = 0; st.hasMore = false; st.ran = false; }
  renderSearchResults();
  try {
    let got = 0;
    for (let i = 0; i <= SEARCH_FILL; i++) {
      const r = await call('apiSearch', S.token, q, st.opts, st.cursor);
      if (seq !== st.seq) return; // 그사이 새로 찾기 시작함
      ingest(r.posts);
      r.posts.forEach(p => { if (st.ids.indexOf(p.id) < 0) st.ids.push(p.id); });
      Object.assign(st, { words: r.words || [], cursor: r.cursor, hasMore: r.hasMore, index: r.index || null, ran: true });
      got += r.posts.length;
      if (!r.hasMore || got >= 20) break;
    }
  } catch (e) {
    if (seq !== st.seq) return;
    st.err = errMsg(e); // 검색 칸 아래에 보여 줌(입력 안내는 오류 기록에 남기지 않음)
    st.ran = st.ids.length > 0;
    if (isAuthErr(e)) handleErr(e, true);
  } finally {
    if (seq === st.seq) { st.loading = false; renderSearchResults(); }
  }
}
function renderSearchResults() {
  const st = searchState();
  const list = $('#slist');
  if (!list) return;
  const err = $('#search-err');
  if (err) err.textContent = st.err || '';
  const note = $('#search-note');
  const more = $('#smore');
  if (!st.ran) {
    list.innerHTML = st.loading ? '<div class="loading">찾는 중…</div>'
      : st.err ? '' : emptyHTML('낱말을 넣고 [찾기]를 누르세요.', '두 글자 이상인 낱말이 하나는 있어야 합니다. 낱말을 여러 개 넣으면 모두 들어간 글을 찾고, 조사가 붙은 낱말도 찾습니다.');
    note.innerHTML = '';
    more.innerHTML = '';
    return;
  }
  renderIdList('#slist', st.ids, `‘${st.q.trim()}’ 검색 결과가 없습니다.`, '낱말이나 조건을 바꿔 다시 찾을 수 있습니다.');
  highlightIn(list, st.words);
  const bits = [];
  if (st.ids.length) bits.push(`<b>${st.ids.length}개</b>${st.hasMore ? ' 찾음, 더 있을 수 있습니다.' : ' 찾았습니다.'}`);
  const ix = st.index || {};
  if (ix.pending) bits.push('방금 올라온 글 일부는 색인하는 중이라 빠졌을 수 있습니다. 잠시 후 다시 찾아 주세요.');
  if (ix.before) bits.push(`${esc(koDate(ix.before))} 이전 글은 아직 색인하는 중이라 결과에 나오지 않습니다. ${CF ? '예전 글은 하루에 2만 개씩 색인합니다.' : '예전 글은 검색할 때마다 조금씩 색인합니다.'}`);
  note.innerHTML = bits.join(' ');
  more.innerHTML = st.hasMore ? `<button type="button" class="btn" data-act="search-more"${st.loading ? ' disabled' : ''}>${st.loading ? '찾는 중…' : '더 찾기'}</button>` : '';
}
/** 찾은 낱말에 표시(본문·CW 문구의 글자만. 링크 주소나 기호는 그대로) */
export function highlightIn(root, words) {
  if (!root || !words || !words.length) return;
  const re = new RegExp(words.slice().sort((a, b) => b.length - a.length).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'giu');
  $$('.post-text, .cw-text', root).forEach(box => {
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(nd => {
      if (nd.parentNode.closest('mark, .cw-label, .cw-pics')) return;
      const t = nd.nodeValue;
      re.lastIndex = 0;
      if (!re.test(t)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, m;
      while ((m = re.exec(t))) {
        if (!m[0]) { re.lastIndex++; continue; }
        frag.append(t.slice(last, m.index));
        const mk = document.createElement('mark');
        mk.className = 'hit';
        mk.textContent = m[0];
        frag.append(mk);
        last = m.index + m[0].length;
      }
      frag.append(t.slice(last));
      nd.replaceWith(frag);
    });
  });
}
