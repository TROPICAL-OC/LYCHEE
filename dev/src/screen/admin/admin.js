// 관리 계정(GitHub판): 로그인과 화면 틀
import { admBack, admLoadPosts, admOpenThread, admRenderList, admRenderThread, admSearchHTML } from './posts.js';
import { admCountLine, admLoadSite, admLockHTML, admSiteHTML, admThemeBack, admThemeView, admUsersHTML } from './site.js';
import { CF, CFG, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { removeId } from '../core/feed-ids.js';
import { pwNew } from '../core/password.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { ADM } from '../core/state.js';
import { esc } from '../core/text.js';
import { fullTime } from '../core/time.js';
import { emptyHTML, toast, toastBad } from '../core/ui.js';
import { NPC_COLOR } from '../core/users.js';
import { copyText } from '../share/share.js';
import { siteTitle } from '../theme/apply.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';

// 배포 설정의 관리 키(ADMIN_KEY)로 들어가는 긴급 조치용 화면입니다. 두 사람의 로그인과 따로이고, 토큰은 이 탭에만 둡니다(탭을 닫으면 로그아웃).
// 글 내용은 화면에 그릴 때만 쓰고 이 기기에 저장하지 않습니다.
export const admStore = {
  get() { try { return sessionStorage.getItem('rp.admin') || ''; } catch (e) { return ''; } },
  set(v) { try { if (v) sessionStorage.setItem('rp.admin', v); else sessionStorage.removeItem('rp.admin'); } catch (e) { /* 저장소 막힘 */ } },
};
export function isAdminHash() { return STATIC && /^#\/admin\/?$/.test(location.hash); }
export async function showAdmin() {
  closeModal();
  ['#boot', '#auth', '#shell', '#public'].forEach(s => { $(s).hidden = true; });
  $('#admin').hidden = false;
  document.title = '관리 계정 · ' + siteTitle();
  if (!CF) {
    $('#admin-body').innerHTML = emptyHTML('관리 계정은 GitHub판(Cloudflare)에서만 쓸 수 있습니다.', 'lite(구글 시트판)는 시트 주인이 스프레드시트에서 직접 관리합니다.');
    return;
  }
  if (!ADM.bound) bindAdmin();
  ADM.on = true;
  ADM.token = admStore.get();
  if (!ADM.token) { admLoginView(); return; }
  await admLoad();
}
export function admLoginView(msg) {
  ADM.token = '';
  ADM.st = null;
  $('#admin-body').innerHTML = `<section class="adm-login">
      <h1 class="adm-title">관리 계정</h1>
      <p class="lead">급할 때 계정과 글을 조치하는 계정입니다. 배포 설정에 넣은 관리 키(ADMIN_KEY)를 입력하세요.</p>
      <form id="adm-login" class="stack" novalidate>
        <label>관리 키<input name="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        <p class="form-err" role="alert">${esc(msg || '')}</p>
        <button class="btn btn-primary btn-wide" type="submit">들어가기</button>
      </form>
      <p class="hint-line">이 탭에서만 로그인되며, 탭을 닫거나 12시간이 지나면 로그아웃됩니다.</p>
    </section>`;
  const form = $('#adm-login');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', form);
    const btn = $('[type=submit]', form);
    const key = form.elements.key.value.trim();
    err.textContent = '';
    if (!key) { err.textContent = '관리 키를 입력해 주세요.'; return; }
    btn.disabled = true;
    try {
      const r = await call('apiAdminLogin', key);
      admStore.set(r.token);
      ADM.token = r.token;
      await admLoad();
    } catch (ex) {
      err.textContent = errMsg(ex);
      btn.disabled = false;
    }
  });
  form.elements.key.focus();
}
/** 로그인이 끝났으면 다시 키를 묻고 true */
export function admFail(e) {
  if (isAuthErr(e)) { admStore.set(''); admLoginView('관리 로그인이 끝났습니다. 관리 키를 다시 입력하세요.'); return true; }
  toastBad(errMsg(e));
  return false;
}
async function admLoad() {
  $('#admin-body').innerHTML = '<div class="loading">불러오는 중…</div>';
  try { ADM.st = await call('apiAdminState', ADM.token); } catch (e) { if (!admFail(e)) $('#admin-body').innerHTML = emptyHTML(errMsg(e)); return; }
  ADM.thread = null;
  admRender();
  admLoadPosts(true);
}
async function admRefreshState() {
  try { ADM.st = await call('apiAdminState', ADM.token); } catch (e) { admFail(e); return; }
  $('#adm-lock').outerHTML = admLockHTML();
  $('#adm-users').innerHTML = admUsersHTML();
  if ($('#adm-search')) $('#adm-search').outerHTML = admSearchHTML();
  admCountLine();
}
export function admUser(uid) {
  const st = ADM.st || {};
  if (uid === -1 && st.bot) return st.bot;
  return (st.users || []).find(u => u.id === uid) || { id: uid, handle: 'unknown', displayName: '알 수 없음', color: '#8a879c', avatarUrl: '' };
}
/** 구분별 이름·이미지·색(구분 프로필이 있으면) */
export function admPersona(p) {
  // NPC 글: 이번 글만 쓴 이름이면 그 이름, 함께 쓰는 NPC면 번호(관리 화면에는 NPC 목록이 없음)
  if (p.npc) return { id: p.userId, handle: 'npc', displayName: p.npc.name || ('NPC ' + p.npc.id), avatarUrl: p.npc.avatarUrl || '', color: p.npc.color || NPC_COLOR };
  const base = admUser(p.userId);
  const a = p.au ? (ADM.st.aus || []).find(x => x.id === p.au) : null;
  const pr = a && a.profiles ? a.profiles[p.userId] : null;
  if (!pr) return base;
  return Object.assign({}, base, { displayName: pr.name || base.displayName, avatarUrl: pr.avatarUrl || base.avatarUrl, color: pr.color || base.color });
}
export function admAuName(au) { const a = au ? (ADM.st.aus || []).find(x => x.id === au) : null; return a ? a.name : ''; }
export function admRender() {
  const st = ADM.st;
  $('#admin-body').innerHTML = `
    <header class="adm-top">
      <div><h1 class="adm-title">관리 계정</h1>
        <p class="lead">두 사람의 글을 읽고, 급할 때 계정과 글을 조치합니다. 이 탭을 닫거나 ${fullTime(st.expiresAt)}이 지나면 로그아웃됩니다.</p></div>
      <button type="button" class="btn" data-adm="logout">로그아웃</button>
    </header>
    ${admLockHTML()}
    <section class="adm-sec" aria-labelledby="adm-users-h">
      <h2 id="adm-users-h">계정</h2>
      <ul class="adm-users" id="adm-users">${admUsersHTML()}</ul>
    </section>
    ${admSiteHTML()}
    ${admSearchHTML()}
    <section class="adm-sec" aria-labelledby="adm-posts-h">
      <h2 id="adm-posts-h">글 <small id="adm-count"></small></h2>
      <div id="adm-list"></div>
    </section>`;
  admCountLine();
  admLoadSite();
}
function admRepaint() { if (ADM.thread) admRenderThread(); else admRenderList(); }
/** 임시 비밀번호: 헷갈리는 글자(0·o·1·l·i)를 뺀 12자, 4자씩 -로 */
function tempPassword() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  while (out.length < 12) {
    crypto.getRandomValues(new Uint8Array(32)).forEach(b => { if (b < 248 && out.length < 12) out += abc[b % abc.length]; });
  }
  return out.match(/.{4}/g).join('-');
}
async function admAct(act, el) {
  const card = el.closest('.adm-post');
  const id = card ? +card.dataset.pid : 0;
  const uid = el.dataset.uid != null ? +el.dataset.uid : 0;
  const u = uid ? admUser(uid) : null;
  try {
    if (act === 'logout') {
      const t = ADM.token;
      admStore.set('');
      admLoginView();
      try { await call('apiAdminLogout', t); } catch (e) { /* 이미 끊김 */ }
      return;
    }
    if (act === 'site-theme') { admThemeView(); return; }
    if (act === 'theme-back') { await admThemeBack(); return; }
    if (act === 'search-rebuild') {
      if (!(await confirmBox('검색 색인을 처음부터 다시 만드시겠습니까? 예전 글은 하루에 2만 개씩 다시 색인하므로, 그동안은 오래된 글이 검색되지 않습니다.', '다시 만들기'))) return;
      el.disabled = true;
      ADM.st.search = await call('apiAdminSearchRebuild', ADM.token);
      $('#adm-search').outerHTML = admSearchHTML();
      toast('검색 색인을 다시 만들기 시작했습니다.');
      return;
    }
    if (act === 'lock') {
      const on = !ADM.st.locked;
      if (on && !(await confirmBox('사이트를 잠그시겠습니까? 두 사람 모두 글을 읽을 수만 있게 됩니다.', '사이트 잠그기'))) return;
      el.disabled = true;
      const r = await call('apiAdminLock', ADM.token, on);
      ADM.st.locked = r.locked;
      $('#adm-lock').outerHTML = admLockHTML();
      toast(on ? '사이트를 잠갔습니다.' : '잠금을 풀었습니다.');
      return;
    }
    if (act === 'temp-pw') {
      if (!(await confirmBox(`@${u.handle} 계정의 비밀번호를 임시 비밀번호로 바꾸시겠습니까? 지금 로그인된 모든 기기에서 로그아웃됩니다.`, '임시 비밀번호 만들기'))) return;
      el.disabled = true;
      el.textContent = '만드는 중…';
      const pw = tempPassword();
      await call('apiAdminResetPassword', ADM.token, uid, await pwNew(pw, ADM.st.cfg.pwIt || CFG.pwIt || 600000));
      admShowTemp(u, pw);
      admRefreshState();
      return;
    }
    if (act === 'logout-user') {
      if (!(await confirmBox(`@${u.handle} 계정을 모든 기기에서 로그아웃하시겠습니까?`, '로그아웃'))) return;
      el.disabled = true;
      const r = await call('apiAdminLogoutUser', ADM.token, uid);
      toast(r.ended ? `@${r.handle} 계정을 기기 ${r.ended}곳에서 로그아웃했습니다.` : `@${r.handle} 계정은 로그인된 기기가 없었습니다.`);
      admRefreshState();
      return;
    }
    if (act === 'more') { admLoadPosts(false, el); return; }
    if (act === 'back') { admBack(); return; }
    if (act === 'thread') { admOpenThread(id); return; }
    if (act === 'hide') {
      const p = ADM.posts.get(id);
      if (!p) return;
      el.disabled = true;
      const r = await call('apiAdminHide', ADM.token, id, !p.hidden);
      ADM.posts.set(id, r);
      if (ADM.thread && ADM.thread.posts) ADM.thread.posts = ADM.thread.posts.map(x => (x.id === id ? r : x));
      if (ADM.hidden && !r.hidden) removeId(ADM.list.ids, id); // '숨긴 글만'에서 다시 보이게 한 글은 목록에서 뺌
      ADM.st.counts.hidden = Math.max(0, (ADM.st.counts.hidden || 0) + (r.hidden ? 1 : -1));
      ADM.st.counts.posts = Math.max(0, (ADM.st.counts.posts || 0) + (r.hidden ? -1 : 1));
      admCountLine();
      admRepaint();
      toast(r.hidden ? '글을 숨겼습니다. 두 사람에게는 삭제된 글처럼 보입니다.' : '글을 다시 보이게 했습니다.');
      return;
    }
    if (act === 'delete') {
      if (!(await confirmBox('이 글을 삭제하시겠습니까? 되돌릴 수 없습니다. 답글이 달린 글은 타래에 ‘삭제된 글’ 자리만 남습니다.', '삭제'))) return;
      const p = ADM.posts.get(id);
      await call('apiAdminDelete', ADM.token, id);
      ADM.posts.delete(id);
      removeId(ADM.list.ids, id);
      if (ADM.thread && ADM.thread.posts) ADM.thread.posts = ADM.thread.posts.map(x => (x.id === id ? Object.assign({}, x, { deleted: true, hidden: false }) : x));
      if (p) { if (p.hidden) ADM.st.counts.hidden = Math.max(0, ADM.st.counts.hidden - 1); else ADM.st.counts.posts = Math.max(0, ADM.st.counts.posts - 1); }
      admCountLine();
      admRepaint();
      toast('글을 삭제했습니다.');
    }
  } catch (e) {
    if (!admFail(e) && el.isConnected) { el.disabled = false; if (act === 'temp-pw') el.textContent = '임시 비밀번호 만들기'; }
  }
}
function admShowTemp(u, pw) {
  openModal(modalHead('임시 비밀번호') + `<div class="adm-temp">
      <p>@${esc(u.handle)} 계정의 임시 비밀번호입니다. 본인에게 직접 전해 주세요.</p>
      <div class="adm-pw"><input readonly value="${esc(pw)}" aria-label="임시 비밀번호" spellcheck="false"><button type="button" class="btn" data-adm-copy>복사</button></div>
      <p class="hint-line">이 창을 닫으면 다시 볼 수 없습니다. 이 비밀번호로 로그인하면 새 비밀번호로 바꾸라는 안내가 나옵니다.</p>
      <div class="row adm-temp-acts"><button type="button" class="btn btn-primary" data-act="close">닫기</button></div>
    </div>`, card => {
    const inp = $('.adm-pw input', card);
    $('[data-adm-copy]', card).addEventListener('click', () => copyText(pw, inp, '임시 비밀번호를 복사했습니다.'));
    inp.addEventListener('focus', () => inp.select());
    inp.focus();
  });
}
function bindAdmin() {
  ADM.bound = true;
  const root = $('#admin');
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-adm]');
    if (b && !b.disabled) admAct(b.dataset.adm, b);
  });
  root.addEventListener('change', e => {
    const t = e.target;
    if (t.matches('[data-adm-user]')) { ADM.user = Number(t.value) || 0; admLoadPosts(true); }
    else if (t.matches('[data-adm-hidden]')) { ADM.hidden = t.checked; admLoadPosts(true); }
  });
}
