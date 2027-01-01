// 예약 글(GitHub판)
import { expired } from '../app/auth.js';
import { updateBadges } from '../app/badges.js';
import { mediaReady, renderTray } from './media-tray.js';
import { auName } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc, nf } from '../core/text.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { goneText, npcTagHTML, persona } from '../core/users.js';
import { applyChanges } from '../live/poll.js';
import { badgeHTML } from '../plugins/pages.js';
import { renderText } from '../post/text.js';
import { npcPickUser } from '../settings/npc.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';
import { renderMore } from '../view/more.js';

const pad2 = n => String(n).padStart(2, '0');
/** datetime-local 칸의 값(이 기기의 시간대) */
export function toLocalInput(ms) { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; }
export function localInputTime(v) { const t = v ? new Date(v).getTime() : 0; return Number.isFinite(t) ? t : 0; }
export function roundUp(ms, min) { const step = min * 60000; return Math.ceil(ms / step) * step; }
export function schedCountText() { const n = (S.sched && (S.sched.wait + S.sched.fail)) || 0; return n ? ` ${nf(n)}` : ''; }
export function schedBadgeHTML() { const f = (S.sched && S.sched.fail) || 0; return f ? badgeHTML(f) : ''; }
/** '12월 17일 (수) 오후 9:00' */
function schedWhen(ms) {
  const d = new Date(ms);
  const h = d.getHours();
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]}) ${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad2(d.getMinutes())}`;
}
function schedLeft(ms) {
  const m = Math.round((ms - Date.now()) / 60000);
  if (m <= 0) return '곧';
  if (m < 60) return `${m}분 뒤`;
  if (m < 60 * 48) return `${Math.round(m / 60)}시간 뒤`;
  return `${Math.round(m / 1440)}일 뒤`;
}
export function setSchedCounts(c) {
  if (!c) return;
  const before = JSON.stringify(S.sched || {});
  S.sched = { wait: Number(c.wait) || 0, fail: Number(c.fail) || 0 };
  if (before === JSON.stringify(S.sched)) return;
  $$('.sched-list-link').forEach(el => { el.textContent = '예약된 글' + schedCountText(); });
  updateBadges();
  if (S.view && S.view.name === 'more') renderMore($('#view'));
  if (S.view && S.view.name === 'scheduled' && !S.schedBusy) loadScheduled();
}
/** 올린 뒤 글쓰기 칸 비우기: 본문·쓰던 글·내용 경고(이어 쓰는 칸은 그대로)·이미지. 단추 상태는 ctx.refresh()로 */
export function clearComposer(form, ctx) {
  form.elements.content.value = '';
  store.del(K.draft(ctx.key));
  store.del(K.draft(ctx.key) + '.cw');
  if (!ctx.keepCw) {
    form.elements.cw.value = '';
    $('.cw-field', form).hidden = true;
    $('[data-cw-toggle]', form).setAttribute('aria-pressed', 'false');
  }
  if (ctx.media) { ctx.media = []; renderTray(ctx); }
}
export async function scheduleComposer(form, ctx, text, items) {
  const btn = $('[type=submit]', form);
  const at = ctx.schedAt();
  if (at < Date.now() + 55000) { toast('예약 시각은 지금부터 1분 뒤 이후로 정해 주세요.'); form.elements.schedAt.focus(); return; }
  btn.disabled = true;
  try {
    const media = items.length ? await Promise.all(items.map(mediaReady)) : [];
    const r = await call('apiSchedulePost', S.token, at, text, ctx.replyTo || 0, ctx.replyTo ? 0 : ctx.auNow(), ctx.cwNow(), media, ctx.npc || null, (ctx.eventNow && ctx.eventNow()) || null);
    clearComposer(form, ctx);
    if (ctx.setNpc) ctx.setNpc(null);
    if (ctx.setEv) ctx.setEv(false);
    ctx.setSched(false);
    ctx.refresh();
    setSchedCounts(r.counts);
    if (form.closest('#modal')) closeModal();
    toast(`${schedWhen(r.item.at)}에 올라갑니다. ‘예약된 글’에서 고치거나 취소할 수 있습니다.`);
  } catch (e) {
    handleErr(e);
  } finally {
    btn.disabled = false;
  }
}
export function renderScheduled(el) {
  el.innerHTML = `<div class="page sched-page">
    <p class="lead">정한 시각에 올라갈 글입니다. 답글을 달 글이 그 사이에 삭제되면 올리지 않고 이곳에 남겨 알려 드립니다.</p>
    <div id="sched-list"><div class="loading">불러오는 중…</div></div></div>`;
  loadScheduled();
}
async function loadScheduled() {
  const myView = S.view;
  try {
    const r = await call('apiScheduled', S.token);
    if (S.view !== myView || !$('#sched-list')) return;
    S.schedItems = r.items;
    S.sched = r.counts;
    paintScheduled();
  } catch (e) {
    if (S.view === myView && $('#sched-list')) $('#sched-list').innerHTML = emptyHTML(errMsg(e));
    handleErr(e, true);
  }
}
function schedItemHTML(it) {
  const parent = it.replyTo ? S.posts.get(it.replyTo) : null;
  const ctxBits = [];
  if (it.replyTo) ctxBits.push(parent ? `<b>${esc(persona(parent.userId, parent.au).displayName)}</b>의 글에 답글` : '답글');
  if (it.au && auName(it.au)) ctxBits.push(`<span class="au-tag">${esc(auName(it.au))}</span>`);
  if (it.npc) ctxBits.push(`${esc(npcPickUser(it.npc).displayName)}${npcTagHTML({ npc: true })}`);
  const fail = it.state === 'fail';
  return `<article class="sched-item${fail ? ' is-fail' : ''}" data-sched="${it.id}">
    <header class="sched-head"><time datetime="${new Date(it.at).toISOString()}">${esc(schedWhen(it.at))}</time>
      ${fail ? '<span class="sched-state">올리지 못함</span>' : `<span class="sched-left">${esc(schedLeft(it.at))}</span>`}</header>
    ${ctxBits.length ? `<p class="sched-ctx">${ctxBits.join(' · ')}</p>` : ''}
    ${it.cw ? `<p class="sched-cw">CW: ${esc(goneText(it.cw))}</p>` : ''}
    <div class="sched-body">${renderText(it.content)}</div>
    ${it.media && it.media.length ? `<p class="sched-media">이미지 ${it.media.length}장</p>` : ''}
    ${fail ? `<p class="sched-err" role="status">${esc(it.error || '올리지 못했습니다.')}</p>` : ''}
    <footer class="sched-acts">
      <button type="button" class="btn btn-sm" data-act="sched-edit" data-id="${it.id}">수정</button>
      <button type="button" class="btn btn-sm" data-act="sched-now" data-id="${it.id}">지금 올리기</button>
      ${fail && it.replyTo ? `<button type="button" class="btn btn-sm" data-act="sched-new" data-id="${it.id}">새 글로 올리기</button>` : ''}
      <span class="spacer"></span>
      <button type="button" class="link-btn" data-act="sched-cancel" data-id="${it.id}">예약 취소</button>
    </footer>
  </article>`;
}
function paintScheduled() {
  const box = $('#sched-list');
  if (!box) return;
  const items = S.schedItems || [];
  box.innerHTML = items.length ? items.map(schedItemHTML).join('')
    : emptyHTML('예약된 글이 없습니다.', '작성창의 [예약]을 누르고 시각을 정하면, 그때 자동으로 올라갑니다.');
  updateBadges();
}
export async function schedAction(kind, id) {
  const it = (S.schedItems || []).find(x => x.id === id);
  if (!it) return;
  if (kind === 'edit') return editScheduled(it);
  if (kind === 'cancel' && !(await confirmBox('이 예약을 취소하시겠습니까? 쓴 글과 붙인 이미지가 사라집니다.', '예약 취소'))) return;
  S.schedBusy = true;
  try {
    if (kind === 'cancel') {
      const r = await call('apiCancelScheduled', S.token, id);
      S.schedItems = S.schedItems.filter(x => x.id !== id);
      S.sched = r.counts;
      toast('예약을 취소했습니다.');
    } else {
      const r = await call('apiPublishScheduled', S.token, id, kind === 'new');
      S.schedItems = S.schedItems.filter(x => x.id !== id);
      S.sched = r.counts;
      applyChanges([r.post], []);
      toast('올렸습니다.');
    }
  } catch (e) {
    handleErr(e);
    await loadScheduled();
    return;
  } finally { S.schedBusy = false; }
  paintScheduled();
}
function editScheduled(it) {
  openModal(modalHead('예약 글 수정') + `<form class="stack modal-body" id="sched-form" novalidate>
      <label>올릴 시각<input type="datetime-local" name="at" step="60" value="${toLocalInput(it.at > Date.now() + 60000 ? it.at : roundUp(Date.now() + 3600e3, 5))}" min="${toLocalInput(Date.now() + 60000)}"></label>
      <label>CW <small>비워 두면 내용 경고 없이</small><input name="cw" maxlength="100" value="${esc(it.cw)}" autocomplete="off"></label>
      <label>내용<textarea name="content" rows="6" maxlength="${CFG.maxPost}">${esc(it.content)}</textarea></label>
      ${it.media && it.media.length ? `<p class="hint-line">붙인 이미지 ${it.media.length}장은 그대로 올라갑니다.</p>` : ''}
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">저장</button></div>
    </form>`, card => {
    const form = $('#sched-form', card);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', form);
      const err = $('.form-err', form);
      err.textContent = '';
      btn.disabled = true;
      try {
        const r = await call('apiEditScheduled', S.token, it.id, localInputTime(form.elements.at.value), form.elements.content.value, form.elements.cw.value);
        S.schedItems = (S.schedItems || []).map(x => (x.id === it.id ? r.item : x)).sort((a, b) => a.at - b.at || a.id - b.id);
        S.sched = r.counts;
        closeModal();
        paintScheduled();
        toast(`${schedWhen(r.item.at)}에 올라갑니다.`);
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        err.textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
  });
}
