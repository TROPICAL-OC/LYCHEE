// @ts-check
// 글 올리기: 서버의 답을 기다리지 않고 바로 표시
import { expired } from '../app/auth.js';
import { LOCK_TEXT } from '../app/notice.js';
import { saveSnap } from '../app/snapshot.js';
import { mediaItemFrom, mediaReady, nextMediaId, renderTray } from './media-tray.js';
import { clearComposer, scheduleComposer } from './schedule.js';
import { auName } from '../core/aus.js';
import { CF, CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { addSorted, removeId, TEMP_BASE } from '../core/feed-ids.js';
import { ingest } from '../core/ingest.js';
import { call, errMsg, isAuthErr, isNetErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { now } from '../core/time.js';
import { handleErr, toast, toastBad } from '../core/ui.js';
import { NPC_BASE, NPC_COLOR, ONEOFF_BASE } from '../core/users.js';
import { linkLines } from '../feed/list.js';
import { applyChanges, poll } from '../live/poll.js';
import { openSkinWriter, skinWriter } from '../plugins/skins.js';
import { eventProblem } from '../post/event.js';
import { mediaSrc } from '../post/media.js';
import { confirmBox } from '../ui/modal.js';
import { modalDirty, pageDirty } from '../ui/unsaved.js';
import { inHomeFilter } from '../view/home.js';
import { renderProfList } from '../view/profile.js';
import { renderThreadList } from '../view/thread.js';
import { updateThreadTarget } from '../view/thread-composer.js';

// 새 글은 '보내는 중' 상태로 먼저 화면에 넣고, 서버가 받으면 진짜 글로 바꿉니다.
// 여러 개를 빠르게 보내도 쓴 순서대로 하나씩 보냅니다. 실패하면 빼고 쓴 글을 입력칸에 되돌립니다.
let TEMP_SEQ = 0;
export function isTemp(id) { return id >= TEMP_BASE; }
const sendState = { real: new Map() }; // 임시 번호 → 서버가 준 번호
// GitHub판: 서버에 닿지 않으면 글(사진 포함)을 이 기기에 보관했다가, 연결되면 쓴 순서대로 저절로 보냅니다. 앱을 닫아도 남습니다.
// 글마다 표(nonce)를 붙여 보내므로, 답을 못 받아 다시 보내도 서버가 한 번만 올립니다. lite는 예전처럼 입력칸으로 되돌립니다
/** @type {{ q: import('../../../../types/post').TempPost[], [k: string]: any }} */
export const OUT = { q: [], busy: false, timer: 0, tries: 0, uid: 0 };
const outboxOn = () => CF && !!CFG.sendOnce && 'indexedDB' in window;
const outDb = {
  /** @type {Promise<any> | null} */
  db: null,
  open() {
    if (!this.db) {
      this.db = new Promise((resolve, reject) => {
        const r = indexedDB.open('lychee-outbox', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('posts', { keyPath: 'nonce' });
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
      this.db.catch(() => { this.db = null; });
    }
    return this.db;
  },
  async run(mode, fn) {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('posts', mode);
      const r = fn(tx.objectStore('posts'));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  },
  put(v) { return this.run('readwrite', o => o.put(v)); },
  get(k) { return this.run('readonly', o => o.get(k)); },
  all() { return this.run('readonly', o => o.getAll()); },
  del(k) { return this.run('readwrite', o => o.delete(k)); },
};
/**
 * 화면에 먼저 보여 줄 글
 * @param {{ content: string, cw: string, createdAt: number, replyTo?: number, rootId?: number, au?: number, npc?: any, event?: any }} d
 * @param {any[]} [items] 붙인 사진
 * @returns {import('../../../../types/post').TempPost}
 */
function makeTemp(d, items) {
  const id = TEMP_BASE + (++TEMP_SEQ);
  /** @type {import('../../../../types/post').TempPost} */
  const temp = {
    id, userId: S.me.id, content: d.content, cw: d.cw, createdAt: d.createdAt, replyToId: d.replyTo || 0,
    rootId: d.replyTo ? d.rootId || d.replyTo : id, mentions: [], editedAt: 0, deleted: false,
    au: d.au || 0, pub: false, pubKey: '', pending: true,
  };
  const npc = d.npc;
  if (d.event && !d.replyTo) temp.event = d.event;
  if (npc) {
    temp.npcPick = npc;
    temp.userId = npc.id ? NPC_BASE - npc.id : ONEOFF_BASE - id;
    temp.npc = npc.id ? { id: npc.id, mine: true } : { id: 0, mine: true, name: npc.name, avatarUrl: npc.avatarUrl || '', color: npc.color || NPC_COLOR };
  }
  if (items && items.length) {
    // 올리는 동안에도 미리 보기로 보여 주고, 다 올라가면 주소만 서버로 보냅니다
    temp.media = items.map(x => ({ preview: x.preview, w: x.w, h: x.h }));
    temp.mediaItems = items;
  }
  return temp;
}
function postNow(form, ctx, text, cw, items, npc, ev) {
  const replyTo = ctx.replyTo || 0;
  const parent = replyTo ? S.posts.get(replyTo) : null;
  const temp = makeTemp({
    content: text, cw, createdAt: now(), replyTo, rootId: parent ? parent.rootId || parent.id : 0,
    au: parent ? parent.au || 0 : ctx.auNow(), npc, event: ev,
  }, items);
  temp.ctx = ctx;
  if (outboxOn() && (navigator.onLine === false || OUT.q.some(x => x.waiting))) temp.waiting = true; // 끊긴 것을 이미 앎
  applyChanges([temp], []);
  OUT.q.push(temp);
  if (outboxOn()) {
    temp.nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    temp.uid = S.me.id;
    temp.keeping = (async () => {
      await Promise.all((items || []).map(x => (x.read ? x.read.catch(() => null) : null))); // 사진을 줄이는 중이면 끝난 뒤 함께
      await keepTemp(temp);
    })();
  }
  pumpOut();
  return temp;
}
/** 기기에 보관(고쳐 적기도). 보관하지 못해도(개인 정보 보호 모드 등) 보내기는 그대로 합니다 */
async function keepTemp(t) {
  try {
    const up = isTemp(t.replyToId) ? OUT.q.find(x => x.id === t.replyToId) : null;
    await outDb.put({
      nonce: t.nonce, uid: t.uid, seq: t.id, at: t.createdAt, content: t.content, cw: t.cw, au: t.au, key: (t.ctx && t.ctx.key) || 'home',
      replyTo: up ? 0 : t.replyToId, replyNonce: up ? up.nonce : '', rootId: isTemp(t.rootId) ? 0 : t.rootId, npc: t.npcPick || null, event: t.event || null,
      media: (t.mediaItems || []).map(x => ({ u: x.u || '', upAt: x.upAt || 0, w: x.w, h: x.h, a: x.a || '', blob: x.img ? x.img.blob : null, type: x.img ? x.img.type : '' })),
    });
    t.saved = true;
  } catch (e) { console.warn('outbox', e); }
}
export function forgetTemp(t) { if (t.nonce) outDb.del(t.nonce).catch(() => {}); }
/** 지난번에 보내지 못하고 남은 글을 다시 줄에 넣음(로그인한 사람의 것만) */
export async function outboxStart() {
  if (!S.me || !outboxOn() || OUT.uid === S.me.id) return;
  const uid = OUT.uid = S.me.id;
  let list;
  try { list = (await outDb.all()).filter(r => r.uid === uid); } catch (e) { return; }
  if (!S.me || S.me.id !== uid) return;
  const byNonce = new Map(OUT.q.map(t => [t.nonce, t]));
  const back = [];
  list.sort((a, b) => a.at - b.at || a.seq - b.seq).forEach(r => {
    if (byNonce.has(r.nonce)) return;
    const items = (r.media || []).map(m => {
      const img = m.blob ? { blob: m.blob, type: m.type, w: m.w, h: m.h } : null;
      const v = { u: m.u, w: m.w, h: m.h };
      if (m.a) v.a = m.a;
      const it = { id: nextMediaId(), state: m.u ? 'ok' : 'wait', preview: img ? URL.createObjectURL(img.blob) : mediaSrc(m), img, u: m.u, upAt: m.upAt, w: m.w, h: m.h, a: m.a || '' };
      it.done = m.u ? Promise.resolve(v) : Promise.reject(new Error('NetworkError: 아직 올리지 못함'));
      it.done.catch(() => {});
      return it;
    });
    const up = r.replyNonce ? byNonce.get(r.replyNonce) : null;
    const t = makeTemp({ content: r.content, cw: r.cw, createdAt: r.at, replyTo: up ? up.id : r.replyTo, rootId: up ? up.rootId : r.rootId, au: r.au, npc: r.npc, event: r.event }, items);
    Object.assign(t, { nonce: r.nonce, uid, ctx: { key: r.key }, saved: true, waiting: true });
    byNonce.set(r.nonce, t);
    back.push(t);
  });
  if (!back.length) return;
  OUT.q = back.concat(OUT.q);
  applyChanges(back, []);
  pumpOut();
}
/** 첫 화면을 새로 받은 뒤에도 보내는 중인 글이 목록에 남게 */
export function outboxKeep() {
  if (!OUT.q.length) return;
  ingest(OUT.q);
  OUT.q.forEach(t => addSorted(S.home.ids, t.id));
}
export function sendingHTML(p) {
  return p.waiting ? `연결되면 보냅니다 <button type="button" class="link-btn" data-act="unsend" data-id="${p.id}">취소</button>` : '보내는 중…';
}
function paintSending(t) { $$(`#view [data-id="${t.id}"] .sending`).forEach(x => { x.innerHTML = sendingHTML(t); }); }
function outRetry() {
  clearTimeout(OUT.timer);
  OUT.timer = setTimeout(pumpOut, Math.min(60000, 3000 * Math.pow(2, OUT.tries++)));
}
/** 줄의 맨 앞부터 하나씩. 서버에 닿지 않으면 멈추고 조금 뒤(또는 연결되면) 이어서 합니다 */
async function pumpOut() {
  if (OUT.busy) return;
  clearTimeout(OUT.timer);
  OUT.busy = true;
  let late = 0;
  try {
    while (OUT.q.length && S.me) {
      const t = OUT.q[0];
      const waited = t.waiting;
      t.sending = true;
      const r = await sendTemp(t);
      t.sending = false;
      if (r === 'wait') {
        if (OUT.q.indexOf(t) < 0) break; // 그사이 로그아웃
        if (!waited) toast(KEPT_TEXT);
        OUT.q.forEach(x => { if (!x.waiting) { x.waiting = true; paintSending(x); } });
        outRetry();
        break;
      }
      OUT.tries = 0;
      if (waited && r === 'ok') late++;
      const i = OUT.q.indexOf(t);
      if (i >= 0) OUT.q.splice(i, 1);
    }
  } finally { OUT.busy = false; }
  if (late) toast(late > 1 ? `기다리던 글 ${late}개를 올렸습니다.` : '기다리던 글을 올렸습니다.');
}
export const KEPT_TEXT = '연결이 끊겨 글을 이 기기에 보관했습니다. 연결되면 저절로 올라갑니다.';
export const outKick = () => { if (OUT.q.length && !OUT.busy) { OUT.tries = 0; pumpOut(); } };
/** 보내는 중에 창을 닫으면 확인하고, 다시 연결되거나 화면으로 돌아오면 밀린 글을 보냅니다(시작할 때 한 번) */
export function watchOutbox() {
  window.addEventListener('beforeunload', e => {
    if (!OUT.q.some(t => !t.saved) && !(S.me && (modalDirty() || pageDirty()))) return;
    e.preventDefault();
    e.returnValue = ''; // 기기에 보관하지 못한, 보내는 중인 글이 있으면 창을 닫기 전에 물어봅니다. 저장하지 않은 내용이 있을 때도
  });
  window.addEventListener('online', outKick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) outKick(); });
}
/** 앞 글이 올라갔거나(id) 빠졌으면(원래 대상) 그 글에 이어 쓴 글의 대상을 바꿈 */
function moveReplies(temp, id, rootId) {
  OUT.q.forEach(t => {
    if (t.replyToId !== temp.id) return;
    t.replyToId = id;
    t.rootId = id ? rootId || id : t.id;
    if (t.saved) keepTemp(t);
  });
}
/** 보내기를 그만두고 쓴 글을 입력칸으로 */
export async function unsend(id) {
  const t = OUT.q.find(x => x.id === id);
  if (!t) return;
  const pics = (t.mediaItems || []).length;
  if (!await confirmBox('이 글을 보내지 않고 입력창으로 되돌리시겠습니까?' + (pics ? ' 첨부한 이미지는 다시 골라야 할 수 있습니다.' : ''), '되돌리기')) return;
  const i = OUT.q.indexOf(t);
  if (i < 0) return;
  if (t.sending) { toast('지금 보내고 있습니다. 잠시 후 다시 시도하세요.'); return; }
  OUT.q.splice(i, 1);
  sendState.real.set(t.id, t.replyToId || 0);
  forgetTemp(t);
  moveReplies(t, t.replyToId, t.rootId);
  dropTemp(t);
  restoreDraft(t.ctx || { key: 'home' }, t.content, t.cw, t.mediaItems || []);
}
const SEND_WAIT = 45000; // 답이 이만큼 없으면 끊긴 것으로 보고 다시 보냄(표가 같아 두 번 올라가지 않음)
/** 하나 보내기. 'ok' 올라감, 'wait' 나중에 다시, 'drop' 빠짐(입력칸으로 되돌렸거나 다른 창에서 처리됨) */
async function sendTemp(/** @type {import('../../../../types/post').TempPost} */ temp) {
  const ctx = temp.ctx || { key: 'home' };
  if (temp.keeping) await temp.keeping;
  const keep = !!temp.nonce; // 다시 보내도 되는 글
  if (temp.saved && !await outDb.get(temp.nonce).catch(() => true)) { dropTemp(temp); poll(); return 'drop'; } // 다른 창에서 이미 보냈거나 취소함
  let replyTo = temp.replyToId;
  if (isTemp(replyTo)) replyTo = sendState.real.get(replyTo) || 0; // 앞서 보낸 글에 이어 쓴 글
  try {
    if (keep && navigator.onLine === false) throw new Error('NetworkError: offline');
    let media;
    if (temp.mediaItems) {
      try { media = await Promise.all(temp.mediaItems.map(mediaReady)); } catch (e) { e.mediaFailed = true; throw e; }
      if (temp.saved) await keepTemp(temp); // 올린 주소를 적어 둠(다시 열어도 사진을 두 번 올리지 않게)
    }
    // 빈 칸은 보내지 않음(옛 서버와도 맞게): [본문, 답글 대상, 구분, CW, 사진, NPC, 장소·날짜, 표]
    /** @type {[string, import('../../../../types/post').PostId, import('../../../../types/post').AuId, string, ...any[]]} */
    const args = [temp.content, replyTo, replyTo ? 0 : temp.au, temp.cw, media || null, temp.npcPick || null, temp.event || null, temp.nonce || null];
    while (args.length > 4 && args[args.length - 1] == null) args.pop();
    const req = call('apiCreatePost', S.token, ...args);
    const p = await (keep ? Promise.race([req, new Promise((_, no) => setTimeout(() => no(new Error('NetworkError: timeout')), SEND_WAIT))]) : req);
    const bot = p.bot; // 봇을 불렀으면 서버가 뽑은 결과 답글
    delete p.bot;
    sendState.real.set(temp.id, p.id);
    forgetTemp(temp);
    moveReplies(temp, p.id, p.rootId);
    if (!S.me) return 'ok'; // 보내는 사이 로그아웃
    dropTemp(temp);
    applyChanges(bot ? [p, bot] : [p], []);
    saveSnap();
    return 'ok';
  } catch (e) {
    if (keep && isNetErr(e)) return 'wait';
    if (temp.saved && isAuthErr(e)) { expired(); return 'wait'; } // 다시 로그인하면 이어서 보냄
    // 이 글에 이어 쓴 글은 원래 글에 달리게 하고, 쓴 글은 입력칸으로 돌려놓습니다
    sendState.real.set(temp.id, replyTo || 0);
    forgetTemp(temp);
    moveReplies(temp, replyTo || 0, temp.rootId);
    if (!S.me) return 'drop';
    dropTemp(temp);
    restoreDraft(ctx, temp.content, temp.cw, (temp.mediaItems || []).filter(x => x.state === 'ok'));
    if (temp.npcPick && ctx.setNpc && !ctx.npc && ctx.form && document.body.contains(ctx.form)) ctx.setNpc(temp.npcPick);
    if (isAuthErr(e)) { expired(); return 'drop'; }
    if (e && e.mediaFailed) toastBad('이미지를 업로드하지 못해 글을 올리지 않았습니다. ' + errMsg(e) + ' 작성하던 글은 입력창에 남아있습니다.');
    else toastBad('글이 올라가지 않았습니다. ' + errMsg(e) + ' 작성하던 글은 입력창에 남아있습니다.');
    return 'drop';
  }
}
function dropTemp(temp) {
  S.posts.delete(temp.id);
  removeId(S.home.ids, temp.id);
  Object.keys(S.lists).forEach(k => removeId(S.lists[k].ids, temp.id));
  if (temp.replyToId) S.kids.set(temp.replyToId, Math.max(0, (S.kids.get(temp.replyToId) || 1) - 1));
  $$(`#view .post[data-id="${temp.id}"], #view .msg[data-id="${temp.id}"]`).forEach(el => el.remove());
  if (S.thread && removeId(S.thread.ids, temp.id)) { renderThreadList(); updateThreadTarget(); }
  if (S.prof && removeId(S.prof.ids, temp.id) && S.view && S.view.name === 'profile') renderProfList();
  $$('#view .feed').forEach(linkLines);
}
function restoreDraft(ctx, text, cw, items) {
  const key = K.draft(ctx.key);
  const form = $(`.composer[data-key="${ctx.key}"]`);
  const ta = form && form.elements.content;
  // 다 올라간 이미지는 입력칸이 열려 있고 비어 있으면 다시 놓습니다(창이 닫혔으면 이미지는 되돌릴 수 없음)
  if (form && items && items.length && ctx.media && !ctx.media.length && ctx.form === form) {
    ctx.media = items.map(x => (x.img ? x : mediaItemFrom(x)));
    renderTray(ctx);
  }
  if (ta && !ta.value) {
    ta.value = text;
    ta.dispatchEvent(new Event('input'));
    if (cw && form.elements.cw && !form.elements.cw.value) {
      form.elements.cw.value = cw;
      $('.cw-field', form).hidden = false;
      $('[data-cw-toggle]', form).setAttribute('aria-pressed', 'true');
    }
    return;
  }
  // 그사이 다른 글을 쓰고 있었으면 그 아래에 이어 붙여 둘 다 남깁니다
  if (ta && text) { ta.value += '\n\n' + text; ta.dispatchEvent(new Event('input')); return; }
  // 입력칸이 닫혔으면(답글 창 등) 임시 저장해 두었다가 다시 열 때 채웁니다
  const had = store.get(key);
  store.set(key, had ? had + '\n\n' + text : text);
  if (cw && !had) store.set(key + '.cw', cw);
}

export async function submitComposer(form, ctx) {
  const ta = form.elements.content;
  const btn = $('[type=submit]', form);
  /** @type {string} */
  const text = ta.value;
  const items = ctx.media ? ctx.media.slice() : [];
  const sw = !ctx.editId && !ctx.replyTo ? skinWriter(ctx.auNow()) : null;
  if (sw) {
    const au = ctx.auNow();
    if (text) { ta.value = ''; ta.dispatchEvent(new Event('input')); } // 쓰던 글은 그 창으로 옮김
    openSkinWriter(sw, { au, text });
    return;
  }
  if ((!text.trim() && !items.length) || btn.disabled) { ta.focus(); return; }
  if (S.locked) { toast(LOCK_TEXT); return; }
  const max = ctx.max || CFG.maxPost;
  if (text.length > max) { toast(`글은 ${max}자까지 작성 가능합니다.`); return; }
  if (ctx.eventOk && ctx.eventNow) {
    const bad = eventProblem(ctx.eventNow());
    if (bad) { toast(bad); return; }
  }
  if (!ctx.editId && ctx.schedAt && ctx.schedAt()) return scheduleComposer(form, ctx, text, items);
  if (!ctx.editId) {
    const cw = ctx.cwNow();
    clearComposer(form, ctx);
    ctx.refresh();
    const npc = ctx.npc;
    if (npc) ctx.setNpc(null); // NPC는 한 글씩(다음 글은 다시 내 이름으로)
    const ev = ctx.eventNow ? ctx.eventNow() : null;
    if (ctx.setEv) ctx.setEv(false);
    const temp = postNow(form, ctx, text, cw, items, npc, ev);
    if (!ctx.replyTo && S.view && S.view.name === 'home' && !inHomeFilter(temp)) {
      toast(`‘${auName(temp.au) || '기본'}’에 올렸습니다. 지금 보고 있는 타임라인에는 보이지 않습니다.`);
    }
    if (ctx.onDone) ctx.onDone(temp);
    return;
  }
  btn.disabled = true;
  try {
    const cw = ctx.cwNow();
    // 수정: 이미지 목록도 함께(아직 올라가는 중이면 끝날 때까지 기다림). 이미지 기능이 없는 판에서는 보내지 않습니다
    const media = ctx.media ? await Promise.all(items.map(mediaReady)) : undefined;
    const p = ctx.editId
      ? await call('apiEditPost', S.token, ctx.editId, text, cw, media === undefined ? null : media, ...(ctx.eventOk ? [ctx.eventNow() || false] : []))
      : await call('apiCreatePost', S.token, text, ctx.replyTo || 0, ctx.replyTo ? 0 : ctx.auNow(), cw, media);
    clearComposer(form, ctx);
    ctx.refresh();
    if (ctx.editId) applyChanges([], [p]); else applyChanges([p], []);
    if (!ctx.editId && !ctx.replyTo && S.view && S.view.name === 'home' && !inHomeFilter(p)) {
      toast(`‘${auName(p.au) || '기본'}’에 올렸습니다. 지금 보고 있는 타임라인에는 보이지 않습니다.`);
    }
    if (ctx.onDone) ctx.onDone(p);
  } catch (e) {
    handleErr(e);
  } finally {
    btn.disabled = false;
  }
}
