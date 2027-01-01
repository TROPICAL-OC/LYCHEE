// 오프라인 저장(GitHub판): 보관한 타래를 이 기기에 받아 두기
import { isStandalone } from './install.js';
import { fetchMediaBytes } from '../backup/save.js';
import { API_BASE, CF, CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, isNetErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc, nf } from '../core/text.js';
import { relTime } from '../core/time.js';
import { go } from '../nav/router.js';

// 처음에는 보관한 타래를 조금씩 모두 받고, 그 뒤로는 바뀐 타래만 다시 받습니다. 로그아웃하거나 끄면 지웁니다.
// 설치한 앱에서는 기본으로 켜고, 브라우저에서는 보관함이나 [설정 → 이 기기]에서 켭니다
export const OFF = { db: null, gen: 0, busy: false, timer: 0, dirty: new Set(), checked: 0, have: null, done: 0, total: 0, at: 0, back: 0, full: false, urls: new Map() };
const OFF_EVERY = 30 * 60e3; // 전체 확인 간격(그 사이 바뀐 타래는 받는 대로 고침)
export function offCan() { return CF && !!CFG.savedCopy && 'indexedDB' in window; }
export function offOn() { const v = store.get(K.offline); return offCan() && (v === '1' || (v !== '0' && isStandalone())); }
export function offPicsOn() { return offOn() && store.get(K.offlinePics) === '1'; }
function offOpen() {
  if (!OFF.db) {
    OFF.db = new Promise((resolve, reject) => {
      const r = indexedDB.open('lychee-offline', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('list', { keyPath: 'rootId' });              // 보관함 목록 한 줄(첫 글, 글 수, 제목·메모, 표)
        d.createObjectStore('posts', { keyPath: 'rootId' }).createIndex('ids', 'ids', { multiEntry: true }); // 타래의 글 전부
        d.createObjectStore('pics', { keyPath: 'u' });
        d.createObjectStore('meta', { keyPath: 'k' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    OFF.db.catch(() => { OFF.db = null; });
  }
  return OFF.db;
}
/** fn(칸 이름 → 저장소) 안에서 요청을 하고, 다 적힌 뒤 마지막으로 돌려준 요청의 값을 줍니다 */
export async function offTx(names, mode, fn) {
  const d = await offOpen();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(names, mode);
    const r = fn(n => tx.objectStore(n));
    tx.oncomplete = () => resolve(r && r.result);
    tx.onerror = tx.onabort = () => reject(tx.error || new Error('저장하지 못했습니다.'));
  });
}
const offAll = n => offTx([n], 'readonly', o => o(n).getAll());
const offKeys = n => offTx([n], 'readonly', o => o(n).getAllKeys());
const offGet = (n, k) => offTx([n], 'readonly', o => o(n).get(k));
export function offWipe() {
  OFF.gen++;
  clearTimeout(OFF.timer);
  OFF.have = null; OFF.done = OFF.total = OFF.at = OFF.checked = 0; OFF.full = false;
  OFF.dirty.clear();
  OFF.urls.forEach(u => u && URL.revokeObjectURL(u));
  OFF.urls.clear();
  if (!('indexedDB' in window)) return Promise.resolve();
  return offTx(['list', 'posts', 'pics', 'meta'], 'readwrite', o => { ['list', 'posts', 'pics', 'meta'].forEach(n => o(n).clear()); }).catch(() => {});
}
export function offSet(on) {
  store.set(K.offline, on ? '1' : '0');
  if (!on) { store.del(K.offlinePics); offWipe().then(offPaint); return; }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* noop */ }
  offSync(true);
}
/** 처음 켰을 때·앱을 열었을 때: 서버의 표와 견주어 바뀐 타래만 받습니다 */
export async function offSync(force) {
  if (!offOn() || !S.me || !S.token || navigator.onLine === false) return;
  if (S.refreshing || OFF.busy) return offSoon(4000); // 앞의 일이 끝난 뒤에
  if (!force && Date.now() - OFF.checked < OFF_EVERY) return offSome();
  const gen = OFF.gen, uid = S.me.id;
  OFF.busy = true;
  OFF.full = false;
  try {
    const meta = await offGet('meta', 'state');
    if (meta && meta.uid !== uid) { await offTx(['list', 'posts', 'pics', 'meta'], 'readwrite', o => { ['list', 'posts', 'pics', 'meta'].forEach(n => o(n).clear()); }); }
    OFF.have = new Map((await offAll('list')).map(t => [t.rootId, t.fp]));
    const idx = (await call('apiSavedIndex', S.token)).threads;
    if (gen !== OFF.gen) return;
    const now1 = new Set(idx.map(t => t[0]));
    await offDrop([...OFF.have.keys()].filter(r => !now1.has(r)));
    const need = idx.filter(t => OFF.have.get(t[0]) !== t[1]).sort((a, b) => b[3] - a[3]).map(t => t[0]); // 최근에 보관한 것부터
    OFF.total = idx.length;
    OFF.done = idx.length - need.length;
    OFF.checked = Date.now();
    offPaint();
    await offFetch(need, gen);
    if (gen !== OFF.gen) return;
    OFF.at = Date.now();
    await offTx(['meta'], 'readwrite', o => o('meta').put({ k: 'state', uid, at: OFF.at, total: OFF.total }));
    if (offPicsOn()) await offPics(gen);
  } catch (e) {
    if (e && e.name === 'QuotaExceededError') OFF.full = true;
    else if (!isNetErr(e)) console.warn('offline', e);
    OFF.checked = 0; // 다음 기회에 이어서
  } finally { OFF.busy = false; offPaint(); }
  if (OFF.dirty.size) offSoon(3000);
}
async function offDrop(roots) {
  if (!roots.length) return;
  roots.forEach(r => OFF.have && OFF.have.delete(r));
  await offTx(['list', 'posts'], 'readwrite', o => { roots.forEach(r => { o('list').delete(r); o('posts').delete(r); }); });
}
async function offFetch(roots, gen) {
  while (roots.length && gen === OFF.gen) {
    const r = await call('apiSavedCopy', S.token, roots.slice(0, 200));
    if (gen !== OFF.gen) return;
    await offDrop(r.gone);
    await offTx(['list', 'posts'], 'readwrite', o => {
      r.threads.forEach(t => {
        const posts = t.posts;
        const line = Object.assign({}, t, { post: posts.find(p => !p.deleted) || posts[0] });
        delete line.posts;
        o('list').put(line);
        o('posts').put({ rootId: t.rootId, ids: posts.map(p => p.id), posts, at: Date.now() });
      });
    });
    r.threads.forEach(t => { if (!OFF.have.has(t.rootId) || OFF.done < OFF.total) OFF.done = Math.min(OFF.total, OFF.done + 1); OFF.have.set(t.rootId, t.fp); });
    roots = r.rest.concat(roots.slice(200));
    if (!r.threads.length && !r.gone.length) return; // 더 줄 것이 없음
    offPaint();
    if (roots.length) await new Promise(z => setTimeout(z, 150)); // 화면이 버벅이지 않게 쉬엄쉬엄
  }
}
/** 보고 있는 사이 바뀐 타래(새 글·수정·보관·제목)만 */
async function offSome() {
  if (!OFF.dirty.size || OFF.busy || !offOn() || !S.me || navigator.onLine === false) return;
  const roots = [...OFF.dirty];
  OFF.dirty.clear();
  const gen = OFF.gen;
  OFF.busy = true;
  try {
    if (!OFF.have) OFF.have = new Map((await offAll('list')).map(t => [t.rootId, t.fp]));
    const keep = roots.filter(r => S.saved && S.saved.has(r));
    await offDrop(roots.filter(r => keep.indexOf(r) < 0));
    OFF.total = Math.max(OFF.have.size, S.saved ? S.saved.size : 0);
    OFF.done = OFF.have.size;
    await offFetch(keep, gen);
    if (offPicsOn()) await offPics(gen);
  } catch (e) {
    if (e && e.name === 'QuotaExceededError') OFF.full = true;
    roots.forEach(r => OFF.dirty.add(r));
  } finally { OFF.busy = false; offPaint(); }
}
export function offSoon(ms) { clearTimeout(OFF.timer); OFF.timer = setTimeout(() => offSync(), ms); }
/** 이 타래가 바뀜(보관·해제·제목·새 글) */
export function offTouch(roots, ms) {
  if (!offOn() || !roots.length) return;
  roots.forEach(r => OFF.dirty.add(r));
  offSoon(ms || 1500);
}
/** 이미지(고른 사람만): 저장한 타래에 붙은 것 가운데 없는 것만 받고, 더는 쓰지 않는 것은 지움 */
async function offPics(gen) {
  const use = new Set();
  (await offAll('posts')).forEach(t => t.posts.forEach(p => (p.media || []).forEach(m => { if (m.u) use.add(m.u); })));
  const have = new Set(await offKeys('pics'));
  const old = [...have].filter(u => !use.has(u));
  if (old.length) await offTx(['pics'], 'readwrite', o => { old.forEach(u => o('pics').delete(u)); });
  for (const u of use) {
    if (have.has(u)) continue;
    if (gen !== OFF.gen || !offPicsOn()) return;
    let r;
    try { r = await fetchMediaBytes({ u }); } catch (e) { if (navigator.onLine === false) return; continue; } // 지워진 이미지 등은 건너뜀
    if (gen !== OFF.gen) return;
    await offTx(['pics'], 'readwrite', o => o('pics').put({ u, blob: new Blob([r.data], { type: 'image/' + (r.ext === 'jpg' ? 'jpeg' : r.ext) }) }));
  }
}
/** 화면에서 받지 못한 이미지를 저장해 둔 것으로. 없으면 끊겼을 때만 안내를 보여 줌 */
export async function offImage(img) {
  const src = img.dataset.full || img.getAttribute('src') || '';
  if (!src || /^(blob|data):/.test(img.getAttribute('src') || '') || !img.matches('.pm-item img, .rd-img, .lightbox img')) return;
  const local = CF && src.indexOf(API_BASE + '/media/') === 0 ? 'r2:' + src.slice(API_BASE.length + 7) : src;
  let url = OFF.urls.get(local);
  if (!url && offOn()) {
    const r = await offGet('pics', local).catch(() => null);
    if (r && r.blob) { url = URL.createObjectURL(r.blob); OFF.urls.set(local, url); }
  }
  if (url) { img.dataset.full = url; img.src = url; }
  else if (navigator.onLine === false) { const box = img.closest('.pm-item') || img; box.classList.add('is-offline'); }
}
const OFF_WAIT = 8000; // 이만큼 답이 없으면(신호가 약함) 저장해 둔 것을 먼저 보여 줌
/** 읽기 요청. 서버에 닿지 않으면 이 기기에 저장해 둔 타래로 답합니다(돌려준 값의 off: 저장한 시각) */
export async function callKept(fn, ...args) {
  if (!offOn()) return call(fn, S.token, ...args);
  if (navigator.onLine === false) { const r = await offAnswer(fn, args).catch(() => null); if (r) return r; }
  const req = call(fn, S.token, ...args);
  req.catch(() => {});
  let slow = 0;
  try {
    return await Promise.race([req, new Promise((_, no) => { slow = setTimeout(() => no(new Error('NetworkError: slow')), OFF_WAIT); })]);
  } catch (e) {
    if (!isNetErr(e)) throw e;
    const r = await offAnswer(fn, args).catch(() => null);
    if (r) {
      req.then(() => { if (Date.now() - OFF.back > 60e3) offBack(); }, () => {}); // 늦게라도 닿으면 새 내용으로(되풀이하지 않게 1분에 한 번)
      return r;
    }
    return req; // 저장해 둔 것이 없으면 끝까지 기다리거나 원래 오류로
  } finally { clearTimeout(slow); }
}
async function offAnswer(fn, args) {
  const fresh = p => S.posts.get(p.id) || p; // 이미 받아 둔 글이 더 새것
  if (fn === 'apiThread') {
    const id = Number(args[0]);
    const t = await offTx(['posts'], 'readonly', o => o('posts').index('ids').get(id));
    if (!t) return null;
    const l = (await offGet('list', t.rootId)) || {};
    return { rootId: t.rootId, focusId: id, posts: t.posts.map(fresh), au: l.au || 0, note: { title: l.title || '', memo: l.memo || '' }, off: t.at };
  }
  if (fn === 'apiSavedThreads') {
    const [offset, order, au] = args;
    const every = await offAll('list');
    const st = await offGet('meta', 'state');
    if (!every.length && !st) return null;
    const list = every.filter(t => au == null || (t.au || 0) === au);
    list.sort(order === 'asc' ? (a, b) => a.firstAt - b.firstAt || a.rootId - b.rootId : order === 'desc' ? (a, b) => b.firstAt - a.firstAt || b.rootId - a.rootId : (a, b) => b.savedAt - a.savedAt || b.rootId - a.rootId);
    const n = offset + 30;
    return { threads: list.slice(offset, n).map(t => Object.assign({}, t, { post: fresh(t.post) })), total: list.length, saved: every.length, nextOffset: n < list.length ? n : 0, off: (st && st.at) || 1 };
  }
  return null;
}
/** 연결되면 저장해 둔 것으로 보던 화면을 새 내용으로(글을 쓰는 중이면 그대로 둠) */
export function offBack() {
  offSoon(4000);
  const v = S.view;
  if (!v || !v.off || (document.activeElement && document.activeElement.matches('textarea, input')) || $('.reader')) return;
  v.off = 0;
  OFF.back = Date.now();
  go(v.name, v.params, { replace: true, restore: true, noHistory: true });
}
/** 다시 연결되면 저장본으로 본 화면을 새로 받고, 화면으로 돌아오면 저장본을 맞춥니다(시작할 때 한 번) */
export function watchOffline() {
  window.addEventListener('online', () => setTimeout(offBack, 500));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && offOn()) offSoon(5000); });
}
/** 보관함 위의 한 줄: 지금 상태와, 꺼져 있으면 켜는 단추 */
function offLineHTML() {
  if (!offCan()) return '';
  const v = S.view;
  if (v && v.off) return `<span>${offWord()} 이 기기에 저장해 둔 타래를 보여 줍니다.</span>`;
  if (!offOn()) return `<span>인터넷이 끊겨도 보관한 타래를 읽을 수 있습니다.</span><button type="button" class="link-btn" data-act="offline-on">오프라인 저장 켜기</button>`;
  return `<span>${esc(offState())}</span>`;
}
function offState() {
  if (OFF.full) return `기기의 저장 공간이 부족해 타래 ${nf(OFF.done)}개만 저장했습니다.`;
  if (OFF.total && OFF.done < OFF.total) return OFF.busy ? `오프라인에서 볼 수 있게 저장하는 중 (${nf(OFF.done)}/${nf(OFF.total)})` : `타래 ${nf(OFF.total)}개 중 ${nf(OFF.done)}개를 저장했습니다. 연결되면 이어서 저장합니다.`;
  if (OFF.done) return `오프라인에서도 볼 수 있습니다. 타래 ${nf(OFF.done)}개를 저장했습니다.`;
  return S.saved && S.saved.size ? '오프라인에서 볼 수 있게 저장할 준비를 하고 있습니다.' : '타래를 보관하면 오프라인에서도 볼 수 있게 저장합니다.';
}
export function offPaint() {
  const a = $('#off-line');
  if (a) { a.innerHTML = offLineHTML(); a.hidden = !a.innerHTML; }
  const b = $('#off-state');
  if (b) {
    b.textContent = offOn() ? offState() : '';
    if (offOn() && navigator.storage && navigator.storage.estimate && !OFF.busy) offSize().then(t => { if (b.isConnected && t && offOn()) b.textContent = offState() + ' ' + t; }).catch(() => {});
  }
  const pics = $('#offline-pics');
  if (pics) { pics.disabled = !offOn(); pics.checked = offPicsOn(); }
}
async function offSize() {
  const e = await navigator.storage.estimate();
  const mb = (e.usageDetails && e.usageDetails.indexedDB != null ? e.usageDetails.indexedDB : 0) / 1048576;
  return mb ? `(${mb < 1 ? '1MB 미만' : Math.round(mb) + 'MB'} 사용)` : '';
}
/** 앱을 연 뒤: 저장해 둔 것이 있으면 상태부터 읽고, 한가해지면 확인 */
export async function offStart() {
  if (!offOn() || !S.me) return;
  if (!OFF.have) {
    try {
      const [keys, st] = [await offKeys('list'), await offGet('meta', 'state')];
      if (!OFF.total) { OFF.done = keys.length; OFF.total = st ? Math.max(st.total || 0, keys.length) : keys.length; OFF.at = st ? st.at : 0; }
      offPaint();
    } catch (e) { return; }
  }
  offSoon(6000);
}
function offWord() { return navigator.onLine === false ? '오프라인입니다.' : '연결이 원활하지 않습니다.'; }
export function offNote(ts) {
  const t = Date.now() - ts < 60e3 ? '방금' : relTime(ts) + '에';
  return `<p class="off-note" role="status">${offWord()} ${esc(t)} 저장해 둔 내용입니다.</p>`;
}
