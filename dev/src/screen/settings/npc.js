// NPC(GitHub판): 고르기, 만들기, 고치기
import { expired } from '../app/auth.js';
import { auLabel, auMenu, closeAuMenu, openChipMenu } from '../compose/persona-chip.js';
import { auList } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $, $$ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { now } from '../core/time.js';
import { emptyHTML, handleErr, toast } from '../core/ui.js';
import { NPC_BASE, NPC_COLOR, npcsFor, npcTagHTML, npcUser, persona, setNpcs } from '../core/users.js';
import { repaintUsers } from '../live/poll.js';
import { avatar, avatarView } from '../post/avatar.js';
import { postHTML } from '../post/card.js';
import { bindSwatches, uploadImage, whileUploading } from '../ui/image-field.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';

export function npcPickUser(pick) {
  if (pick.id) return npcUser(NPC_BASE - pick.id);
  return { id: 0, handle: '', displayName: pick.name, color: pick.color || NPC_COLOR, avatarUrl: pick.avatarUrl || '', headerUrl: '', bio: '', npc: true, oneOff: true };
}
const NPC_CHECK = '<svg class="ao-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
function npcMenuHTML(ctx) {
  const au = ctx.auNow();
  const cur = ctx.npc;
  const me = persona(S.me.id, au);
  const list = npcsFor(au);
  const pen = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16v4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>';
  const people = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5M15.5 5.6a3 3 0 010 5.8M17.5 14.4c1.7.6 2.8 2.2 3 4.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const opt = (key, u, sub, sel) => `<button type="button" class="au-opt" role="option" data-npc-opt="${key}" aria-selected="${sel}" style="--c:${esc(u.color)}">${avatar(u)}<span class="ao-main"><strong>${esc(u.displayName)}</strong><span>${esc(sub)}</span></span>${NPC_CHECK}</button>`;
  return `<div class="au-menu-head" id="npc-menu-title"><b>누구로 올리시겠습니까?</b><span>NPC로 올리면 쓴 사람은 보이지 않습니다.</span></div>
    <div role="listbox" aria-labelledby="npc-menu-title" class="npc-opts">
      ${opt('me', me, '내 이름으로', !cur)}
      ${list.map(n => opt(n.id, npcUser(NPC_BASE - n.id), (n.handle ? '@' + n.handle : '멘션 아이디 없음') + (n.au ? ' · ' + auLabel(n.au) + ' 전용' : ''), !!(cur && cur.id === n.id))).join('')}
      ${cur && !cur.id ? opt('once', npcPickUser(cur), '이번 글만', true) : ''}
    </div>
    ${list.length ? '' : '<p class="hint-line npc-empty">아직 함께 쓰는 NPC가 없습니다. ‘NPC 관리’에서 만들거나, 이번 글에만 쓸 이름을 정하세요.</p>'}
    <div class="au-menu-acts">
      <button type="button" data-npc-once>${pen}이번 글만 다른 이름</button>
      <button type="button" data-act="npc-manage">${people}NPC 관리</button>
    </div>`;
}
export function openNpcMenu(btn, ctx) {
  const el = openChipMenu(btn, npcMenuHTML(ctx), 'npc-menu-title', e => {
    const o = e.target.closest('[data-npc-opt]');
    if (o) {
      const k = o.dataset.npcOpt;
      closeAuMenu();
      if (k === 'me') ctx.setNpc(null); else if (k !== 'once') ctx.setNpc({ id: Number(k) });
      ctx.form.elements.content.focus();
      return;
    }
    if (e.target.closest('[data-npc-once]')) { showOneOffForm(el, ctx); return; }
    if (e.target.closest('[data-once-cancel]')) { closeAuMenu(true); }
  }, 'npc-menu');
}
/** 이번 글만 쓸 이름: 목록 창 안에서 바로(작성창이 모달 안이어도 그대로) */
function showOneOffForm(el, ctx) {
  const cur = ctx.npc && !ctx.npc.id ? ctx.npc : { name: '', avatarUrl: '', color: NPC_COLOR };
  const colors = [NPC_COLOR].concat(CFG.colors.filter(c => c !== NPC_COLOR));
  el.innerHTML = `<form class="npc-once stack" novalidate>
    <div class="au-menu-head" id="npc-menu-title"><b>이번 글만 쓸 이름</b><span>NPC 목록에 남지 않고 이 글에만 쓰입니다.</span></div>
    <label>이름<input name="name" maxlength="30" value="${esc(cur.name)}" autocomplete="off"></label>
    <div class="img-field"><span class="pf-av" data-once-av></span>
      <div class="controls"><span class="btn btn-sm file-btn">이미지 업로드<input type="file" accept="image/*" data-once-upload></span>
        <input name="avatarUrl" placeholder="또는 이미지 주소 (https://…)" value="${esc(cur.avatarUrl)}" spellcheck="false"></div></div>
    <div class="swatches" role="group" aria-label="색">${colors.map(c => `<button type="button" class="swatch" style="--sw:${c}" data-color="${c}" aria-label="${c}" aria-pressed="${c === cur.color}"></button>`).join('')}</div>
    <p class="form-err" role="alert"></p>
    <div class="row"><button type="submit" class="btn btn-primary">이 이름으로</button><button type="button" class="link-btn" data-once-cancel>취소</button></div>
  </form>`;
  const form = $('form', el);
  let color = cur.color || NPC_COLOR;
  const prev = () => { $('[data-once-av]', form).innerHTML = avatar({ displayName: form.elements.name.value.trim() || 'NPC', avatarUrl: form.elements.avatarUrl.value.trim(), color }); };
  bindSwatches(form, c => { color = c; }, prev);
  form.addEventListener('change', e => {
    const inp = e.target.closest('[data-once-upload]');
    if (inp) whileUploading(inp, async file => { form.elements.avatarUrl.value = await uploadImage(file, 480, 'avatar'); prev(); });
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    const url = form.elements.avatarUrl.value.trim();
    if (!name) { $('.form-err', form).textContent = '이름을 입력해 주세요.'; form.elements.name.focus(); return; }
    if (url && !/^https:\/\/\S+$/.test(url)) { $('.form-err', form).textContent = '이미지 주소는 https://로 시작해야 합니다.'; return; }
    closeAuMenu();
    ctx.setNpc({ id: 0, name, avatarUrl: url, color });
    ctx.form.elements.content.focus();
  });
  prev();
  if (auMenu && auMenu.place) auMenu.place();
  form.elements.name.focus();
}
export function npcInfo(uid) {
  const u = npcUser(uid);
  const note = u.oneOff ? '이 글에만 쓴 NPC 이름입니다.'
    : u.gone ? '삭제된 NPC입니다. 이미 올린 글에는 이 이름이 그대로 남습니다.'
      : '멤버 누구나 이 NPC로 글을 올릴 수 있습니다. 쓴 사람은 보이지 않고, 이 NPC 글에 단 답글과 멘션 알림은 그 글을 쓴 멤버에게만 갑니다.';
  openModal(modalHead(u.displayName) + `<div class="npc-info stack">
    <div class="npc-card" style="--c:${esc(u.color)}">${avatarView(u)}<div class="npc-row-main"><strong>${esc(u.displayName)}${npcTagHTML(u)}</strong><span>${u.handle ? '@' + esc(u.handle) : ''}${u.npcAu ? (u.handle ? ' · ' : '') + esc(auLabel(u.npcAu)) + ' 전용' : ''}</span></div></div>
    ${u.bio ? `<p class="npc-bio">${esc(u.bio)}</p>` : ''}
    <p class="hint-line">${note}</p>
    ${u.npcId && !u.gone ? `<div class="row"><button type="button" class="btn" data-act="npc-edit" data-id="${u.npcId}">NPC 수정</button><button type="button" class="link-btn" data-act="npc-manage">NPC 관리</button></div>` : ''}
  </div>`);
}
export function npcMgrHTML() {
  const list = Array.from(S.npcs.values()).filter(n => !n.deleted);
  return (list.length ? `<ul class="npc-list">${list.map(n => {
    const u = npcUser(NPC_BASE - n.id);
    return `<li class="npc-row" style="--c:${esc(u.color)}"><button type="button" class="npc-av" data-act="profile" data-uid="${u.id}" aria-label="${esc(u.displayName)} 보기">${avatar(u)}</button>
      <div class="npc-row-main"><strong>${esc(u.displayName)}</strong><span>${n.handle ? '@' + esc(n.handle) : '멘션 아이디 없음'} · ${n.au ? esc(auLabel(n.au)) + ' 전용' : '모든 구분'}</span></div>
      <button type="button" class="btn btn-sm" data-act="npc-edit" data-id="${n.id}">수정</button>
      <button type="button" class="link-btn" data-act="npc-del" data-id="${n.id}" aria-label="${esc(u.displayName)} 삭제">삭제</button></li>`;
  }).join('')}</ul>` : emptyHTML('아직 NPC가 없습니다.', 'NPC를 만들면 멤버 누구나 그 이름으로 글을 올릴 수 있습니다.')) +
    '<div class="row"><button type="button" class="btn" data-act="npc-new">NPC 만들기</button></div>';
}
export function renderNpcMgr() { $$('.npc-mgr').forEach(el => { el.innerHTML = npcMgrHTML(); }); }
/** onSaved: 저장한 NPC를 받아 이어서 할 일(가져오기 화면에서 만들 때) */
export function openNpcEditor(id, onSaved) {
  const n = id ? S.npcs.get(id) : null;
  if (id && (!n || n.deleted)) { toast('없거나 삭제된 NPC입니다.'); return; }
  const cur = n || { name: '', handle: '', au: 0, avatarUrl: '', color: NPC_COLOR, bio: '' };
  const colors = [NPC_COLOR].concat(CFG.colors.filter(c => c !== NPC_COLOR));
  openModal(modalHead(n ? 'NPC 수정' : 'NPC 만들기') + `<form class="stack persona-form modal-body" id="npc-form" novalidate>
      <div class="compact" id="npc-preview"></div>
      <label>이름<input name="name" maxlength="30" value="${esc(cur.name)}" autocomplete="off"></label>
      <label>멘션 아이디 <small>@아이디로 멘션하면 그 NPC로 글을 쓴 멤버에게 알림이 갑니다. 비워 두면 멘션할 수 없습니다.</small>
        <input name="handle" maxlength="21" value="${esc(cur.handle)}" placeholder="영문·숫자·_ 2~20자" spellcheck="false" autocapitalize="off" autocomplete="off"></label>
      ${S.aus.size ? `<label>쓸 수 있는 구분<select name="au"><option value="0">모든 구분</option>${auList().map(a => `<option value="${a.id}"${a.id === cur.au ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>` : ''}
      <fieldset class="fs"><legend>프로필 이미지</legend>
        <div class="img-field"><span class="pf-av" id="npc-av"></span>
          <div class="controls">
            <div class="row"><span class="btn file-btn">이미지 업로드<input type="file" accept="image/*" data-npc-upload></span>
              <button type="button" class="link-btn" data-npc-clear-img>삭제</button></div>
            <input name="avatarUrl" placeholder="또는 이미지 주소 (https://…)" value="${esc(cur.avatarUrl)}" spellcheck="false">
          </div></div>
      </fieldset>
      <fieldset class="fs"><legend>색</legend>
        <div class="swatches">${colors.map(c => `<button type="button" class="swatch" style="--sw:${c}" data-color="${c}" aria-label="${c}" aria-pressed="${c === cur.color}"></button>`).join('')}
          <label class="swatch swatch-custom" aria-label="직접 선택"><input type="color" value="${esc(cur.color || NPC_COLOR)}" data-custom-color></label></div>
      </fieldset>
      <label>소개 <small>NPC를 누르면 보입니다.</small><textarea name="bio" rows="3" maxlength="300">${esc(cur.bio || '')}</textarea></label>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">${n ? '저장' : '만들기'}</button></div>
    </form>`, card => {
    const form = $('#npc-form', card);
    let color = cur.color || NPC_COLOR;
    const prev = () => {
      const pr = { id: 0, handle: form.elements.handle.value.trim().replace(/^@/, ''), displayName: form.elements.name.value.trim() || 'NPC', avatarUrl: form.elements.avatarUrl.value.trim(), color, npc: true };
      $('#npc-preview', card).innerHTML = postHTML({ id: 0, userId: 0, content: '이 NPC로 올린 글은 이렇게 보입니다.', createdAt: now(), replyToId: 0, rootId: 0, mentions: [], editedAt: 0 }, { user: pr, inThread: true });
      $('#npc-av', card).innerHTML = avatar(pr);
    };
    bindSwatches(form, c => { color = c; }, prev);
    form.addEventListener('click', e => {
      if (e.target.closest('[data-npc-clear-img]')) { form.elements.avatarUrl.value = ''; prev(); }
    });
    form.addEventListener('change', e => {
      const inp = e.target.closest('[data-npc-upload]');
      if (inp) whileUploading(inp, async file => { form.elements.avatarUrl.value = await uploadImage(file, 480, 'avatar'); prev(); });
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', form);
      const err = $('.form-err', form);
      err.textContent = '';
      if (!form.elements.name.value.trim()) { err.textContent = 'NPC 이름을 입력해 주세요.'; form.elements.name.focus(); return; }
      btn.disabled = true;
      try {
        const r = await call('apiSaveNpc', S.token, {
          id: n ? n.id : 0, name: form.elements.name.value, handle: form.elements.handle.value, au: form.elements.au ? Number(form.elements.au.value) || 0 : 0,
          avatarUrl: form.elements.avatarUrl.value, color, bio: form.elements.bio.value,
        });
        setNpcs(r.npcs);
        closeModal();
        renderNpcMgr();
        repaintUsers();
        if (onSaved) onSaved(r.npc);
        toast(n ? 'NPC를 저장했습니다.' : `‘${r.npc.name}’ NPC를 만들었습니다.${onSaved ? '' : ' 작성창의 [NPC]에서 고를 수 있습니다.'}`);
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        err.textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
    prev();
  });
}
export async function deleteNpc(id) {
  const n = S.npcs.get(id);
  if (!n) return;
  if (!(await confirmBox(`‘${n.name}’ NPC를 목록에서 삭제하시겠습니까? 이미 올린 글에는 이 이름이 그대로 남습니다.`, '삭제'))) return;
  try {
    const r = await call('apiDeleteNpc', S.token, id);
    setNpcs(r.npcs);
    renderNpcMgr();
    toast('NPC를 삭제했습니다.');
  } catch (e) { handleErr(e); }
}
