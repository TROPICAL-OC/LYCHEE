// 글쓰기 상자
import { acKey, acPick, acUpdate } from './autocomplete.js';
import { bindMedia, mediaToolHTML } from './media-tray.js';
import { auLabel, auMenu, closeAuMenu, editAuProfile, openAuMenu, personaChipHTML } from './persona-chip.js';
import { localInputTime, roundUp, schedCountText, toLocalInput } from './schedule.js';
import { submitComposer } from './send.js';
import { CF, CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { esc } from '../core/text.js';
import { submitForm, toast } from '../core/ui.js';
import { npcOn, npcsFor, npcTagHTML, persona } from '../core/users.js';
import { pluginToolsHTML, runPluginTool } from '../plugins/runtime.js';
import { skinWriter } from '../plugins/skins.js';
import { avatar } from '../post/avatar.js';
import { eventFieldHTML, readEventField } from '../post/event.js';
import { mediaOn } from '../post/media.js';
import { npcPickUser, openNpcMenu } from '../settings/npc.js';
import { markDirty } from '../ui/unsaved.js';

export function composerHTML(key, o) {
  o = o || {};
  const value = o.value != null ? o.value : (store.get(K.draft(key)) || '');
  const label = o.submitLabel || '게시';
  const cwVal = o.cw != null ? o.cw : (store.get(K.draft(key) + '.cw') || '');
  const cwOn = !!cwVal;
  // 올라갈 모습(이름·@아이디·구분) 줄. 새 타래는 눌러서 구분을 고르고, 답글·이어 쓰기·수정은 타래의 구분이라 보여 주기만
  const au = o.au || 0;
  const pick = !!(o.auPick && S.aus.size);
  const chip = S.aus.size || au ? personaChipHTML(au, pick, !o.noEdit) : '';
  // 장소·날짜(사건): 새 타래와 첫 글 수정에서만
  const evOk = !!(CFG.postEvent && (o.auPick || o.eventOk));
  return `<form class="composer" data-key="${esc(key)}" data-au="${au}" novalidate>
    <div class="composer-row">${avatar(persona(S.me.id, au))}
      <div class="composer-field">
        ${pick ? `<input type="hidden" name="au" value="${au}">` : ''}${chip}
        ${o.replyHTML || ''}
        ${npcOn() && !o.noEdit ? '<div class="npc-pick" hidden></div>' : ''}
        ${CFG.schedule && !o.noEdit ? `<div class="sched-field" hidden><label class="sched-at"><span>올릴 시각</span><input type="datetime-local" name="schedAt" step="60"></label>
          <span class="sched-quick"><button type="button" class="chip-btn" data-sched-q="60">1시간 뒤</button><button type="button" class="chip-btn" data-sched-q="t9">내일 오전 9시</button><button type="button" class="chip-btn" data-sched-q="t21">내일 오후 9시</button></span>
          <button type="button" class="link-btn sched-list-link" data-nav="scheduled">예약된 글${schedCountText()}</button></div>` : ''}
        ${evOk ? eventFieldHTML(o.event) : ''}
        <div class="cw-field"${cwOn ? '' : ' hidden'}><input name="cw" maxlength="100" value="${esc(cwVal)}" placeholder="내용 경고 문구" aria-label="내용 경고(CW) 문구" autocomplete="off"></div>
        <textarea name="content" rows="${o.rows || 2}" placeholder="${esc(o.placeholder || '')}" aria-label="${esc(o.placeholder || '글 내용')}">${esc(value)}</textarea>
        ${mediaOn() ? '<div class="media-tray" hidden></div>' : ''}
        <div class="ac" role="listbox" hidden></div>
        <p class="hint-line writer-hint">이 구분의 글은 따로 여는 창에서 작성합니다.</p>
      </div>
    </div>
    <div class="composer-foot">
      ${o.grow ? '<button type="button" class="grow-btn" data-grow aria-pressed="false" aria-label="크게 보기" title="크게 보기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>' : ''}
      <div class="foot-tools">
        <button type="button" class="cw-btn" data-cw-toggle aria-pressed="${cwOn}" title="내용 경고(CW): 경고 문구만 보이고 본문은 접힙니다.(이미지 포함)">CW</button>
        ${evOk ? `<button type="button" class="cw-btn ev-btn" data-ev-toggle aria-pressed="${!!o.event}" title="${CF ? '장소·날짜: 타래 첫 글 위에 보이고, 연도까지 적으면 연표에 올라갑니다.' : '장소·날짜: 타래 첫 글 위에 보입니다.'}"><svg aria-hidden="true"><use href="#i-pin"/></svg><span class="t">장소·날짜</span></button>` : ''}
        ${CFG.schedule && !o.noEdit ? '<button type="button" class="cw-btn sched-btn" data-sched-toggle aria-pressed="false" title="예약: 정한 시각에 올라갑니다."><svg aria-hidden="true"><use href="#i-clock"/></svg><span class="t">예약</span></button>' : ''}
        ${npcOn() && !o.noEdit ? '<button type="button" class="cw-btn npc-btn" data-npc-toggle aria-haspopup="dialog" aria-expanded="false" aria-pressed="false" title="NPC로 올리기: 회원이 아닌 이름으로 올리고, 쓴 사람은 보이지 않습니다.">NPC</button>' : ''}
        ${mediaToolHTML()}
        ${pluginToolsHTML()}
      </div>
      <span class="count" aria-live="polite"></span>
      <span class="sr-only" aria-live="polite" data-au-live></span>
      <button class="btn btn-primary" type="submit" aria-keyshortcuts="Control+Enter Meta+Enter">${esc(label)}</button>
    </div>
  </form>`;
}

/** 글쓰기 창: 입력칸 높이와 크게 보기, 글자 수. 아래 composer… 함수들은 bindComposer가 만든 cp를 함께 씁니다 */
function composerSize(cp) {
  const { form, ctx, ta, count } = cp;
  cp.autosize = () => {
    if (form.classList.contains('is-big')) { ta.style.height = ''; return; } // 크게 보기: 높이는 CSS가 정함
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 2, window.innerHeight * 0.6) + 'px';
  };
  form.addEventListener('click', e => {
    const b = e.target.closest('[data-plugin-tool]');
    if (b) runPluginTool(b, ta);
  });
  const growBtn = $('[data-grow]', form);
  ctx.setBig = on => {
    if (!growBtn) return;
    form.classList.toggle('is-big', on);
    growBtn.setAttribute('aria-pressed', String(on));
    growBtn.setAttribute('aria-label', on ? '작게 보기' : '크게 보기');
    growBtn.title = on ? '작게 보기' : '크게 보기';
    cp.autosize();
  };
  if (growBtn) {
    growBtn.addEventListener('click', () => {
      ctx.setBig(!form.classList.contains('is-big'));
      ta.focus();
      // 커진 입력창의 끝(쓰던 자리)이 보이게
      if (form.classList.contains('is-big')) ta.scrollTop = ta.scrollHeight;
    });
  }
  cp.upd = () => {
    const max = ctx.max || CFG.maxPost;
    const n = ta.value.length, left = max - n;
    count.textContent = n ? `${n} / ${max}` : '';
    count.className = 'count' + (left < 0 ? ' over' : left < 50 ? ' warn' : '');
  };
  ctx.refresh = () => { cp.autosize(); cp.upd(); };
}
/** 글쓰기 창: 내용 경고, 장소·날짜 */
function composerFields(cp) {
  const { form, ctx, ta } = cp;
  // 답글은 원래 타래의 세계관, 새 타래는 고른 세계관
  const cwBtn = $('[data-cw-toggle]', form);
  const cwField = $('.cw-field', form);
  const cwIn = form.elements.cw;
  ctx.cwNow = () => (cwField.hidden ? '' : cwIn.value.trim());
  cwBtn.addEventListener('click', () => {
    if (ctx.editId && cwIn.value) markDirty(form);
    cwField.hidden = !cwField.hidden;
    cwBtn.setAttribute('aria-pressed', String(!cwField.hidden));
    if (!cwField.hidden) cwIn.focus(); else ta.focus();
  });
  cwIn.addEventListener('input', () => {
    if (ctx.editId) return;
    if (cwIn.value) store.set(K.draft(ctx.key) + '.cw', cwIn.value); else store.del(K.draft(ctx.key) + '.cw');
  });
  cwIn.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (e.ctrlKey || e.metaKey) submitForm(form); else ta.focus(); }
  });
  ctx.auNow = () => {
    if (ctx.au != null) return ctx.au;
    const sel = form.elements.au;
    return sel ? Number(sel.value) || 0 : 0;
  };
  // 장소·날짜: [장소·날짜]를 누르면 칸이 열림. 닫으면 넣지 않음(수정에서는 지움)
  const evBtn = $('[data-ev-toggle]', form);
  const evField = $('.ev-field', form);
  ctx.eventOk = !!evField;
  ctx.eventNow = () => (evField && !evField.hidden ? readEventField(form) : null);
  ctx.setEv = on => {
    if (!evField) return;
    evField.hidden = !on;
    evBtn.setAttribute('aria-pressed', String(on));
    if (!on && !ctx.editId) evField.querySelectorAll('input, select').forEach(x => { x.value = x.tagName === 'SELECT' ? '0' : ''; });
  };
  if (evBtn) evBtn.addEventListener('click', () => { if (ctx.editId) markDirty(form); ctx.setEv(evField.hidden); if (!evField.hidden) form.elements.evPlace.focus(); else ta.focus(); });
}
/** 글쓰기 창: 예약 */
function composerSched(cp) {
  const { form, ctx, ta } = cp;
  // 예약: [예약]을 누르면 시각 칸이 열리고, 올리기 단추가 '예약'으로
  const schedBtn = $('[data-sched-toggle]', form);
  const schedField = $('.sched-field', form);
  cp.submitBtn = $('[type=submit]', form);
  cp.submitLabel = cp.submitBtn.textContent;
  ctx.schedAt = () => (schedField && !schedField.hidden ? localInputTime(form.elements.schedAt.value) : 0);
  ctx.setSched = on => {
    if (!schedField) return;
    schedField.hidden = !on;
    schedBtn.setAttribute('aria-pressed', String(on));
    cp.submitBtn.textContent = on ? '예약' : cp.submitLabel;
    if (on) {
      const inp = form.elements.schedAt;
      inp.min = toLocalInput(Date.now() + 60000);
      if (!inp.value || localInputTime(inp.value) < Date.now() + 60000) inp.value = toLocalInput(roundUp(Date.now() + 3600e3, 5));
      const link = $('.sched-list-link', schedField);
      if (link) link.textContent = '예약된 글' + schedCountText();
    }
  };
  if (schedBtn) {
    schedBtn.addEventListener('click', () => { ctx.setSched(schedField.hidden); if (!schedField.hidden) form.elements.schedAt.focus(); else ta.focus(); });
    schedField.addEventListener('click', e => {
      const q = e.target.closest('[data-sched-q]');
      if (!q) return;
      const d = new Date();
      if (q.dataset.schedQ === '60') { form.elements.schedAt.value = toLocalInput(roundUp(Date.now() + 3600e3, 5)); return; }
      d.setDate(d.getDate() + 1);
      d.setHours(q.dataset.schedQ === 't9' ? 9 : 21, 0, 0, 0);
      form.elements.schedAt.value = toLocalInput(d.getTime());
    });
  }
}
/** 글쓰기 창: 누구로 올릴지(구분, NPC) */
function composerWho(cp) {
  const { form, ctx, ta, box } = cp;
  // NPC로 올리기: 작성창 위에 'OO(으)로 올립니다' 줄, 프로필 이미지도 NPC로
  ctx.npc = null;
  const npcBtn = $('[data-npc-toggle]', form);
  ctx.setNpc = pick => {
    if (!npcBtn) return;
    ctx.npc = pick || null;
    npcBtn.setAttribute('aria-pressed', String(!!pick));
    const u = pick ? npcPickUser(pick) : persona(S.me.id, ctx.auNow());
    const av = $('.composer-row > .av', form);
    if (av) av.outerHTML = avatar(u);
    const line = $('.npc-pick', form);
    line.hidden = !pick;
    line.style.setProperty('--c', u.color);
    line.innerHTML = pick ? `${avatar(u, 'sm')}<span class="np-main"><span class="np-line"><strong>${esc(u.displayName)}</strong>${npcTagHTML(u)}${u.handle ? `<span class="handle">@${esc(u.handle)}</span>` : ''}</span>` +
      `<span class="np-sub">${pick.id ? '이 NPC로 올립니다. 쓴 사람은 보이지 않습니다.' : '이번 글에만 쓰는 이름입니다. 쓴 사람은 보이지 않습니다.'}</span></span>` +
      '<button type="button" class="link-btn" data-npc-clear>내 이름으로</button>' : '';
    form.classList.toggle('as-npc', !!pick);
  };
  // 고른 구분의 스킨이 글쓰기 창을 직접 그리면(편지 등) 입력칸을 접고 올리기 단추로 그 창을 엽니다
  cp.fitWriter = () => {
    const w = !ctx.editId && !ctx.replyTo ? skinWriter(ctx.auNow()) : null;
    form.classList.toggle('is-writer', !!w);
    if (w) { ctx.setSched(false); if (ctx.setEv) ctx.setEv(false); }
    cp.submitBtn.textContent = w ? w.label : ctx.schedAt() ? '예약' : cp.submitLabel;
  };
  // 모습 줄을 눌러 구분 고르기. 바꾸면 줄과 프로필 이미지 테두리가 캐릭터 색으로 잠깐 물듭니다
  const setAu = au => {
    const was = ctx.auNow();
    form.elements.au.value = String(au);
    store.set(K.lastAu, au);
    const chip = $('[data-au-chip]', form);
    chip.outerHTML = personaChipHTML(au, true, true);
    const av = $('.composer-row > .av', form);
    if (av) av.outerHTML = avatar(persona(S.me.id, au));
    if (ctx.npc) {
      // 그 구분에서 쓸 수 없는 NPC면 내 이름으로 되돌림
      if (ctx.npc.id && !npcsFor(au).some(n => n.id === ctx.npc.id)) { ctx.setNpc(null); toast('고른 NPC는 이 구분에서 쓸 수 없어 내 이름으로 바꿨습니다.'); } else ctx.setNpc(ctx.npc);
    }
    cp.fitWriter();
    if (au === was) return;
    const me = persona(S.me.id, au);
    const live = $('[data-au-live]', form);
    if (live) live.textContent = `이제 ${auLabel(au)}의 ${me.displayName}(으)로 올라갑니다.`;
    const flash = [$('[data-au-chip]', form), $('.composer-row > .av', form)].filter(Boolean);
    flash.forEach(x => x.classList.add('is-flash'));
    clearTimeout(ctx.flashT);
    ctx.flashT = setTimeout(() => { flash.forEach(x => x.classList.remove('is-flash')); if (live) live.textContent = ''; }, 900);
    acUpdate(ta, box, au);
  };
  form.addEventListener('click', e => {
    const chip = e.target.closest('[data-au-chip]');
    if (chip) {
      if (auMenu && auMenu.chip === chip) { closeAuMenu(); return; }
      openAuMenu(chip, ctx.auNow(), au => { setAu(au); const c = $('[data-au-chip]', form); if (c) c.focus(); });
      return;
    }
    const ed = e.target.closest('[data-au-edit]');
    if (ed) editAuProfile(Number(ed.dataset.auEdit) || 0);
    const nb = e.target.closest('[data-npc-toggle]');
    if (nb) {
      if (auMenu && auMenu.chip === nb) { closeAuMenu(); return; }
      openNpcMenu(nb, ctx);
      return;
    }
    if (e.target.closest('[data-npc-clear]')) { ctx.setNpc(null); ta.focus(); }
  });
  form.addEventListener('keydown', e => {
    const chip = e.target.closest && e.target.closest('[data-au-chip]');
    if (chip && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && !auMenu) { e.preventDefault(); chip.click(); }
  });
}
export function bindComposer(form, ctx) {
  const ta = form.elements.content;
  const box = $('.ac', form);
  const count = $('.count', form);
  ctx.form = form;
  const cp = { form, ctx, ta, count, box };
  composerSize(cp);
  composerFields(cp);
  composerSched(cp);
  composerWho(cp);
  ta.addEventListener('input', () => {
    cp.autosize(); cp.upd();
    if (!ctx.editId) {
      if (ta.value) store.set(K.draft(ctx.key), ta.value); else store.del(K.draft(ctx.key));
    }
    acUpdate(ta, box, ctx.auNow());
  });
  ta.addEventListener('keydown', e => {
    if (acKey(e, ta, box)) return;
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); submitForm(form); }
  });
  ta.addEventListener('click', () => acUpdate(ta, box, ctx.auNow()));
  ta.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 150));
  box.addEventListener('mousedown', e => {
    const b = e.target.closest('button[data-handle]');
    if (b) { e.preventDefault(); acPick(ta, box, b.dataset.handle); }
  });
  form.addEventListener('submit', e => { e.preventDefault(); submitComposer(form, ctx); });
  if (mediaOn()) bindMedia(form, ctx);
  ctx.refresh();
  cp.fitWriter();
}
