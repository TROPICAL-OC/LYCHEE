// 세계관(AU) 화면
import { expired } from '../app/auth.js';
import { saveSnap } from '../app/snapshot.js';
import { auList, auName, auView, homeStart, setAus } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { now } from '../core/time.js';
import { emptyHTML, handleErr, submitForm, toast } from '../core/ui.js';
import { npcOn, persona } from '../core/users.js';
import { repaintUsers } from '../live/poll.js';
import { go } from '../nav/router.js';
import { pluginAuLinks } from '../plugins/pages.js';
import { auViewDesc, auViewOptions, auViewPicker } from '../plugins/skins.js';
import { avatar } from '../post/avatar.js';
import { postHTML } from '../post/card.js';
import { npcMgrHTML } from '../settings/npc.js';
import { bindSwatches, clearImage, uploadImage, whileUploading } from '../ui/image-field.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';
import { markDirty } from '../ui/unsaved.js';
import { renderAuTabs } from './home.js';
import { renderThreadAu } from './thread.js';
import { renderThreadComposer } from './thread-composer.js';

export function renderAus(el) {
  const list = auList();
  el.innerHTML = `<div class="page">
    <p class="lead">구분마다 캐릭터의 이름·이미지·색을 따로 설정할 수 있습니다. 새 타래를 작성할 때 구분을 선택하면, 그 타래에 다는 답글은 모두 같은 구분으로 이어집니다.</p>
    <form id="au-new" class="au-new" novalidate>
      <input name="name" maxlength="20" placeholder="새 구분 이름" aria-label="새 구분 이름" autocomplete="off">
      <button class="btn btn-primary" type="submit">만들기</button>
      ${auViewPicker()
        ? `<label class="au-new-view">보기 방식 <select name="view">${auViewOptions('')}</select><small>나중에 변경할 수 있습니다.</small></label>`
        : '<label class="check au-new-chat"><input type="checkbox" name="chat"><span>채팅 형식으로 보기 <small>타래를 메신저처럼 말풍선으로 표시합니다. 나중에 변경할 수 있습니다.</small></span></label>'}
    </form>
    <p class="form-err" role="alert" id="au-err"></p>
    ${list.length ? `<label class="au-view au-start">홈에서 처음 보일 구분 <select id="au-start">${homeStartOptions()}</select><small>사이트를 열 때 홈에 표시할 구분입니다. 이 기기에만 적용됩니다.</small></label>` : ''}
    ${list.length > 1 ? '<div class="au-order-open"><button type="button" class="btn" data-act="au-order">순서 변경</button></div>' : ''}
    <div class="au-list" id="au-list">${list.length ? list.map(auCardHTML).join('')
      : emptyHTML('아직 구분이 없습니다.', '구분을 만들면 홈에서 구분별로 타임라인을 나눠 볼 수 있습니다.')}</div>
    ${npcOn() ? `<section class="npc-sec" id="npc-sec" aria-labelledby="npc-sec-title"><h3 id="npc-sec-title">NPC</h3>
      <p class="hint-line">멤버 누구나 고를 수 있는 이름입니다. 작성창의 [NPC]를 눌러 고르면 그 이름으로 올라가고, 쓴 사람은 보이지 않습니다. NPC 글에 단 답글과 @NPC 멘션 알림은 그 글을 쓴 멤버에게만 갑니다.</p>
      <div class="npc-mgr">${npcMgrHTML()}</div></section>` : ''}
  </div>`;
  if (S.toNpcs) { S.toNpcs = false; const sec = $('#npc-sec', el); if (sec) setTimeout(() => sec.scrollIntoView({ block: 'start' }), 0); }
  const form = $('#au-new', el);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('#au-err');
    const btn = $('[type=submit]', form);
    err.textContent = '';
    const name = form.elements.name.value.trim();
    if (!name) { err.textContent = '구분 이름을 입력해 주세요.'; form.elements.name.focus(); return; }
    btn.disabled = true;
    try {
      const r = await call('apiSaveAu', S.token, form.elements.view ? { name, view: form.elements.view.value } : { name, chat: form.elements.chat.checked });
      setAus(r.aus);
      go('aus', {}, { replace: true, noHistory: true });
      toast(`‘${name}’ 구분을 만들었습니다. 이 구분에서 사용할 프로필을 설정할 수 있습니다.`);
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    } finally { btn.disabled = false; }
  });
  const startSel = $('#au-start', el);
  if (startSel) startSel.addEventListener('change', () => {
    const v = startSel.value;
    if (v === 'last') store.del(K.homeStart); else store.set(K.homeStart, v);
    saveSnap(); // 저장해 둔 화면에 새로 만든 구분이 없으면 열 때 '전체'로 바뀌므로 함께 맞춥니다
    toast(v === 'last' ? '다음에 열 때 홈에 마지막으로 본 구분을 표시합니다.' : `다음에 열 때 홈에 ‘${v === 'all' ? '전체' : v === '0' ? '기본' : auName(+v)}’${v === 'all' ? '를' : v === '0' ? '을' : ' 구분을'} 표시합니다.`);
  });
  $('#au-list', el).addEventListener('change', async e => {
    const sel = e.target.closest('select[data-au-view]');
    if (sel) {
      const id = +sel.dataset.auView;
      const a = S.aus.get(id);
      if (!a) return;
      const before = auView(id), v = sel.value;
      const name = (sel.selectedOptions[0] || {}).textContent || '';
      sel.disabled = true;
      try {
        const r = await call('apiSaveAu', S.token, { id, name: a.name, view: v });
        setAus(r.aus);
        const hint = sel.closest('.au-view') && $('small', sel.closest('.au-view'));
        if (hint) hint.textContent = auViewDesc(v) + ' 두 사람 모두에게 적용됩니다.';
        toast(v ? `‘${a.name}’ 타래를 ${name}으로 표시합니다. 상대 화면에도 함께 적용됩니다.` : `‘${a.name}’ 타래를 원래 형식으로 표시합니다.`);
      } catch (ex) {
        sel.value = before;
        handleErr(ex);
      } finally { sel.disabled = false; }
      return;
    }
    const box = e.target.closest('input[data-au-chat]');
    if (!box) return;
    const id = +box.dataset.auChat;
    const a = S.aus.get(id);
    if (!a) return;
    box.disabled = true;
    try {
      const r = await call('apiSaveAu', S.token, { id, name: a.name, chat: box.checked });
      setAus(r.aus);
      toast(box.checked ? `‘${a.name}’ 타래를 채팅 형식으로 표시합니다. 상대 화면에도 함께 적용됩니다.` : `‘${a.name}’ 타래를 원래 형식으로 표시합니다.`);
    } catch (ex) {
      box.checked = !box.checked;
      handleErr(ex);
    } finally { box.disabled = false; }
  });
}

function homeStartOptions() {
  const cur = homeStart();
  const sel = cur === 'last' || cur === '0' || S.aus.has(+cur) ? cur : 'all'; // 지운 구분이면 '전체'
  return [['last', '마지막으로 본 구분'], ['all', '전체'], ['0', '기본']].concat(auList().map(a => [String(a.id), a.name]))
    .map(([v, name]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${esc(name)}</option>`).join('');
}
function auCardHTML(a) {
  const people = Array.from(S.users.values()).sort((x, y) => (x.id === S.me.id ? -1 : y.id === S.me.id ? 1 : x.id - y.id));
  return `<section class="au-card" data-au="${a.id}">
    <header class="au-card-head"><h4>${esc(a.name)}</h4>
      <button type="button" class="link-btn" data-act="au-rename" data-au="${a.id}">이름 변경</button>
      <button type="button" class="link-btn danger" data-act="au-delete" data-au="${a.id}">삭제</button></header>
    <div class="au-people">${people.map(u => {
      const pr = persona(u.id, a.id);
      const set = !!(a.profiles && a.profiles[u.id]);
      const mine = u.id === S.me.id;
      return `<div class="au-person" style="--c:${esc(pr.color)}">${avatar(pr, 'sm')}
        <span class="au-person-name"><b>${esc(pr.displayName)}</b><small>@${esc(u.handle)}${set ? '' : ' — 기본 프로필 사용'}</small></span>
        ${mine ? `<button type="button" class="btn" data-act="au-persona" data-au="${a.id}">${set ? '수정' : '프로필 설정'}</button>` : ''}</div>`;
    }).join('')}</div>
    ${auViewPicker()
      ? `<label class="au-view">보기 방식 <select data-au-view="${a.id}">${auViewOptions(auView(a.id))}</select><small>${esc(auViewDesc(auView(a.id)))} 두 사람 모두에게 적용됩니다.</small></label>`
      : `<label class="check au-chat"><input type="checkbox" data-au-chat="${a.id}"${a.chat ? ' checked' : ''}><span>채팅 형식으로 보기 <small>이 구분의 타래를 메신저처럼 말풍선으로 표시합니다. 두 사람 모두에게 적용됩니다.</small></span></label>`}
    <div class="row"><button type="button" class="link-btn" data-act="home-au-go" data-au="${a.id}">이 구분의 타임라인 보기</button>
      ${pluginAuLinks().map(l => `<button type="button" class="link-btn" data-nav="x:${esc(l.pl)}:${esc(l.page)}" data-au="${a.id}">${esc(l.label)}</button>`).join('')}</div>
  </section>`;
}

export function openAuRename(id) {
  const a = S.aus.get(id);
  if (!a) return;
  openModal(modalHead('구분 이름 변경') + `<form class="stack modal-body" id="au-rename-form" novalidate>
      <label>이름<input name="name" maxlength="20" value="${esc(a.name)}" autocomplete="off"></label>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">변경</button><button type="button" class="btn" data-act="close">취소</button></div>
    </form>`, card => {
    const form = $('form', card);
    form.elements.name.select();
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        const r = await call('apiSaveAu', S.token, { id, name: form.elements.name.value });
        setAus(r.aus);
        closeModal();
        afterAusChanged();
        toast('이름을 변경했습니다.');
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        $('.form-err', form).textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
  });
}

/** 구분을 보여 줄 순서: 손잡이를 끌거나 ↑·↓로 옮기고 [저장] */
export function openAuOrder() {
  const row = a => `<li data-id="${a.id}"><span class="au-order-grip" aria-hidden="true">⠿</span><b>${esc(a.name)}</b>
      <button type="button" class="icon-btn" data-move="-1" aria-label="${esc(a.name)} 위로">↑</button><button type="button" class="icon-btn" data-move="1" aria-label="${esc(a.name)} 아래로">↓</button></li>`;
  openModal(modalHead('구분 순서 변경') + `<form class="stack modal-body" id="au-order-form" novalidate>
      <p class="hint-line">홈의 탭과 구분을 고르는 목록에 이 순서로 표시합니다. ‘전체’와 ‘기본’은 항상 맨 앞에 있습니다. 모든 멤버에게 적용됩니다.</p>
      <ol class="au-order">${auList().map(row).join('')}</ol>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">저장</button><button type="button" class="btn" data-act="close">취소</button></div>
    </form>`, card => {
    const form = $('form', card);
    const ol = $('.au-order', form);
    const ends = () => Array.from(ol.children).forEach((li, i, all) => {
      $('[data-move="-1"]', li).disabled = !i;
      $('[data-move="1"]', li).disabled = i === all.length - 1;
    });
    ends();
    ol.addEventListener('click', e => {
      const btn = e.target.closest('[data-move]');
      if (!btn) return;
      const li = btn.closest('li');
      markDirty(form);
      if (btn.dataset.move === '1') li.nextElementSibling.after(li); else li.previousElementSibling.before(li);
      ends();
      // 자리를 옮기면 초점이 풀리므로 되돌립니다(맨 끝이라 꺼졌으면 반대쪽 단추로)
      (btn.disabled ? $('[data-move]:not(:disabled)', li) : btn).focus();
      li.scrollIntoView({ block: 'nearest' });
    });
    // 끌어서 옮기기. 끄는 칸은 자리가 바뀌므로 포인터는 목록이 잡습니다
    let drag = null;
    ol.addEventListener('pointerdown', e => {
      const grip = e.target.closest('.au-order-grip');
      if (!grip || drag || e.button) return;
      e.preventDefault();
      drag = grip.closest('li');
      markDirty(form);
      drag.classList.add('is-drag');
      ol.setPointerCapture(e.pointerId);
    });
    ol.addEventListener('pointermove', e => {
      if (!drag) return;
      const mid = li => { const r = li.getBoundingClientRect(); return r.top + r.height / 2; };
      let to;
      while ((to = drag.previousElementSibling) && e.clientY < mid(to)) to.before(drag);
      while ((to = drag.nextElementSibling) && e.clientY > mid(to)) to.after(drag);
      ends();
      drag.scrollIntoView({ block: 'nearest' });
    });
    ol.addEventListener('lostpointercapture', () => {
      if (!drag) return;
      drag.classList.remove('is-drag');
      drag = null;
      ends();
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        setAus(await call('apiOrderAus', S.token, Array.from(ol.children).map(li => +li.dataset.id)));
        closeModal();
        afterAusChanged();
        toast('구분 순서를 변경했습니다.');
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        $('.form-err', form).textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
  });
}

export async function deleteAu(id) {
  const a = S.aus.get(id);
  if (!a) return;
  const ok = await confirmBox(`‘${a.name}’ 구분을 삭제하시겠습니까? 글이 남아 있는 구분은 삭제할 수 없습니다.`, '삭제');
  if (!ok) return;
  try {
    const list = await call('apiDeleteAu', S.token, id);
    setAus(list);
    afterAusChanged();
    toast('구분을 삭제했습니다.');
  } catch (e) { handleErr(e); }
}

/** 이 세계관에서의 내 모습: 이름·사진·색 */
export function openPersona(auId) {
  const a = S.aus.get(auId);
  if (!a) return;
  const base = S.me;
  const cur = (a.profiles && a.profiles[base.id]) || { name: '', avatarUrl: '', color: '' };
  const colors = CFG.colors.slice();
  openModal(modalHead(`‘${a.name}’에서 사용할 프로필`) + `<form class="stack persona-form" id="persona-form" data-color="${esc(cur.color || '')}" novalidate>
      <div class="compact" id="ps-preview"></div>
      <label>이름 <small>비워 두면 기본 이름(${esc(base.displayName)})</small><input name="name" maxlength="30" value="${esc(cur.name)}" placeholder="${esc(base.displayName)}"></label>
      <fieldset class="fs"><legend>프로필 이미지 <small>비워 두면 기본 이미지</small></legend>
        <div class="img-field">
          <span class="pf-av" id="ps-av"></span>
          <div class="controls">
            <div class="row"><span class="btn file-btn">이미지 업로드<input type="file" accept="image/*" data-ps-upload></span>
              <button type="button" class="link-btn" data-ps-clear>삭제</button></div>
            <input name="avatarUrl" placeholder="또는 이미지 주소 (https://…)" value="${esc(cur.avatarUrl)}" spellcheck="false">
          </div>
        </div>
      </fieldset>
      <fieldset class="fs"><legend>캐릭터 색</legend>
        <div class="swatches">
          <button type="button" class="swatch swatch-base" data-color="" aria-pressed="${!cur.color}" style="--sw:${esc(base.color)}" title="기본 색 사용">기본</button>
          ${colors.map(c => `<button type="button" class="swatch" style="--sw:${c}" data-color="${c}" aria-label="${c}" aria-pressed="${c === cur.color}"></button>`).join('')}
          <label class="swatch swatch-custom" aria-label="직접 선택"><input type="color" value="${esc(cur.color || base.color)}" data-custom-color></label>
        </div>
      </fieldset>
      <p class="form-err" role="alert"></p>
      <div class="row"><button type="submit" class="btn btn-primary">저장</button>
        ${a.profiles && a.profiles[base.id] ? '<button type="button" class="link-btn" data-ps-reset>기본 프로필로 되돌리기</button>' : ''}</div>
    </form>`, card => {
    const form = $('#persona-form', card);
    const prev = () => {
      const pr = {
        id: base.id, handle: base.handle,
        displayName: form.elements.name.value.trim() || base.displayName,
        avatarUrl: form.elements.avatarUrl.value.trim() || base.avatarUrl,
        color: form.dataset.color || base.color,
      };
      $('#ps-preview', card).innerHTML = postHTML({ id: 0, userId: base.id, content: `${a.name}에서는 이렇게 표시됩니다.`, createdAt: now(), replyToId: 0, rootId: 0, mentions: [], editedAt: 0 }, { user: pr, inThread: true });
      $('#ps-av', card).innerHTML = avatar(pr);
    };
    bindSwatches(form, c => { form.dataset.color = c; }, prev);
    form.addEventListener('click', e => {
      const clr = e.target.closest('[data-ps-clear]');
      if (clr) {
        const fresh = S.aus.get(auId) || a;
        const p = (fresh.profiles && fresh.profiles[base.id]) || {};
        clearImage(form, clr, 'avatarUrl', p.avatarUrl, async () => {
          const r = await call('apiSaveAuProfile', S.token, auId, { name: p.name || '', avatarUrl: '', color: p.color || '' });
          S.aus.set(r.id, r);
          S.ausSig = '';
          afterAusChanged();
        }, prev);
      }
      if (e.target.closest('[data-ps-reset]')) {
        form.elements.name.value = ''; form.elements.avatarUrl.value = ''; form.dataset.color = '';
        submitForm(form);
      }
    });
    form.addEventListener('change', e => {
      const inp = e.target.closest('[data-ps-upload]');
      if (inp) whileUploading(inp, async file => { form.elements.avatarUrl.value = await uploadImage(file, 480, 'avatar'); prev(); });
    });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = $('[type=submit]', form);
      btn.disabled = true;
      try {
        const r = await call('apiSaveAuProfile', S.token, auId, {
          name: form.elements.name.value, avatarUrl: form.elements.avatarUrl.value, color: form.dataset.color || '',
        });
        S.aus.set(r.id, r);
        S.ausSig = '';
        closeModal();
        afterAusChanged();
        toast('이 구분의 프로필을 저장했습니다.');
      } catch (ex) {
        if (isAuthErr(ex)) return expired();
        $('.form-err', form).textContent = errMsg(ex);
      } finally { btn.disabled = false; }
    });
    prev();
  });
}

/** 세계관 목록이나 모습이 바뀌면 보이는 곳을 다시 그립니다 */
function afterAusChanged() {
  const v = S.view;
  if (!v) return;
  if (v.name === 'aus' || v.name === 'profile') { go(v.name, v.params, { replace: true, restore: true, noHistory: true }); return; }
  if (v.name === 'home') renderAuTabs();
  if (v.name === 'thread') { renderThreadAu(); renderThreadComposer(); }
  repaintUsers();
}
