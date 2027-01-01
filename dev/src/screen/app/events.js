// 화면 전체의 단추와 주소 변화 받기(data-act)
import { logout } from './auth.js';
import { openInstallHelp } from './install.js';
import { offPaint, offSet } from './offline.js';
import { installNow, takePendingOpen } from './pwa.js';
import { checkUpdate, UPD } from './update.js';
import { openBulkSave } from '../archive/bulk-save.js';
import { clearMyImport, loadArchive } from '../archive/imported.js';
import { loadSaved, unsaveFromList } from '../archive/saved.js';
import { doExport, exportThread } from '../backup/save.js';
import { sheetBackup } from '../backup/view.js';
import { closeAuMenu } from '../compose/persona-chip.js';
import { schedAction } from '../compose/schedule.js';
import { isTemp, unsend } from '../compose/send.js';
import { openCompose, openEdit, replyTo } from '../compose/windows.js';
import { $, $$ } from '../core/dom.js';
import { S } from '../core/state.js';
import { K, store } from '../core/store.js';
import { postTime, relTime } from '../core/time.js';
import { toast } from '../core/ui.js';
import { BOT_ID, NPC_BASE } from '../core/users.js';
import { jumpTo, unfoldFeed } from '../feed/list.js';
import { loadMoreList } from '../feed/more.js';
import { runImport } from '../import/run.js';
import { pollNow, pollPaused } from '../live/poll.js';
import { liveVisible } from '../live/socket.js';
import { back, go, navTo } from '../nav/router.js';
import { disablePush, enablePush } from '../notify/push.js';
import { testNotify } from '../notify/settings.js';
import { clearShownNotifs } from '../notify/shown.js';
import { runPluginProfButton } from '../plugins/pages.js';
import { runPluginAct } from '../plugins/runtime.js';
import { openSkinWriter, skinWriter } from '../plugins/skins.js';
import { deletePost, openPostMenu, toggleBookmark, toggleLike, togglePin } from '../post/actions.js';
import { watchAvatar } from '../post/avatar.js';
import { openLightbox } from '../post/lightbox.js';
import { openMedia } from '../post/media.js';
import { expandText, plainText, splitCw, toggleCw } from '../post/text.js';
import { openReader } from '../reader/reader.js';
import { botInfo } from '../settings/bot.js';
import { deleteNpc, npcInfo, openNpcEditor } from '../settings/npc.js';
import { SETTINGS_SECS } from '../settings/settings.js';
import { leavePublic } from '../share/public.js';
import { copyText, openShare } from '../share/share.js';
import { saveTheme, themeDefault, themeReset } from '../theme/editor.js';
import { exportThemeFile, loadThemeText, themeCode } from '../theme/file.js';
import { addFont } from '../theme/font-add.js';
import { editorBase } from '../theme/mine.js';
import { closeModal, dismissModal, trapTab } from '../ui/modal.js';
import { onFormInput } from '../ui/unsaved.js';
import { deleteAu, openAuOrder, openAuRename, openPersona } from '../view/aus.js';
import { chatJump } from '../view/chat.js';
import { loadMoreHome, setHomeAu } from '../view/home.js';
import { clearNotifs, hideNotif, setNotifTab, todoClear, todoDone } from '../view/notifications.js';
import { clearSearchOpts, runSearch, toggleSearchOpts } from '../view/search.js';
import { openAuMove } from '../view/thread-au.js';
import { threadTarget, updateThreadTarget } from '../view/thread-composer.js';
import { openThreadNote, toggleThreadSave } from '../view/thread-save.js';

export function bindGlobal() {
  document.addEventListener('click', e => {
    const t = e.target;
    const pact = t.closest('[data-plugin-act]');
    if (pact && pact.closest('[data-plugin]')) { runPluginAct(pact); return; }
    const nav = t.closest('[data-nav]');
    if (nav) { closeModal(); navTo(nav.dataset.nav, nav.dataset.au, nav.dataset.id); return; }
    // 설정 분류: 뒤로 가기가 분류 목록으로 오도록 쌓아서 엽니다
    const set = t.closest('[data-set]');
    if (set) {
      const sec = SETTINGS_SECS.find(x => x.id === set.dataset.set);
      if (sec) go(sec.nav || 'settings', sec.nav ? {} : { section: sec.id });
      return;
    }
    const act = t.closest('[data-act]');
    if (act) { onAct(act.dataset.act, act); return; }
    const msg = t.closest('#thread-list .msg[data-id]');
    if (msg && !t.closest('a, textarea, input')) {
      if (String(window.getSelection() || '').length) return;
      const was = msg.classList.contains('acts-on');
      $$('#thread-list .msg.acts-on').forEach(m => m.classList.remove('acts-on'));
      if (!was) msg.classList.add('acts-on');
      return;
    }
    const post = t.closest('.post[data-id]');
    // 단추(플러그인 단추 포함)·입력칸을 누른 것은 글 열기가 아님
    if (post && !post.closest('.compact') && !post.classList.contains('is-deleted') && !t.closest('a, textarea, input, select, button, label')) {
      if (String(window.getSelection() || '').length) return;
      const id = +post.dataset.id;
      if (!id || isTemp(id)) return;
      if (S.view && S.view.name === 'thread' && S.thread && S.thread.ids.indexOf(id) >= 0) return;
      go('thread', { id });
    }
  });
  // 바깥을 누르면 닫힘. 창 안에서 글자를 끌어 고르다 바깥에서 뗀 것은 아님
  let downOn = null;
  $('#modal').addEventListener('pointerdown', e => { downOn = e.target; });
  $('#modal').addEventListener('click', e => { if (e.target.id === 'modal' && downOn === e.target) dismissModal(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#modal').hidden) dismissModal(); else trapTab(e); });
  document.addEventListener('input', onFormInput);
  document.addEventListener('change', onFormInput);
  $('#toast').addEventListener('click', e => { e.currentTarget.hidden = true; });
  document.addEventListener('error', e => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.closest('.av, .p-header')) img.remove();
  }, true);
  document.addEventListener('load', e => {
    const img = e.target;
    if (img && img.tagName === 'IMG' && img.parentElement && img.parentElement.classList.contains('av')) watchAvatar(img);
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { pollNow(); takePendingOpen(); clearShownNotifs(); if (UPD.at) checkUpdate(); } // 다시 보면 바로 한 번 확인(밀린 글·수정·삭제를 한꺼번에)
    else if (pollPaused()) clearTimeout(S.pollTimer); // 안 보는 동안은 쉼
    liveVisible();
  });
  setInterval(() => {
    $$('time[data-ts]').forEach(t => { t.textContent = ('clock' in t.dataset ? postTime : relTime)(+t.dataset.ts); });
  }, 30000);
}

/** 프로필·헤더 이미지 크게 보기(불러오지 못한 이미지는 지워져 있으므로 열지 않음) */
function openProfImage(el) {
  const im = $('img', el);
  if (!im || !im.complete || !im.naturalWidth) return;
  const av = $('.av', el);
  return openLightbox([{ src: im.dataset.full || im.currentSrc || im.src, alt: el.dataset.alt || '', noCap: true }], 0, { cls: el.dataset.kind === 'av' ? 'is-av' : '', color: av ? av.style.getPropertyValue('--c') : '' });
}
/** 프로필에서 구분 바꾸기 */
function goProfileAu(el) {
  const prm = { uid: +el.dataset.uid };
  if (el.dataset.au !== '') prm.au = +el.dataset.au;
  if (S.prof && S.prof.tab) prm.tab = S.prof.tab;
  return go('profile', prm, { replace: true, noHistory: false });
}
/** 프로필 탭 바꾸기 */
function goProfileTab(el) {
  const cur = S.view && S.view.params || {};
  const prm = { uid: cur.uid };
  if (cur.au != null) prm.au = cur.au;
  if (el.dataset.tab) prm.tab = el.dataset.tab;
  const y = window.scrollY;
  go('profile', prm, { replace: true, noHistory: false });
  // 탭을 바꿔도 머리글 위치는 그대로
  window.scrollTo(0, Math.min(y, ($('.p-tabs') || {}).offsetTop || 0));
}
/** 테마 코드 칸 펼치기·접기 */
function toggleThemeCode(el) {
  const box = $('#theme-code-box');
  box.hidden = !box.hidden;
  el.setAttribute('aria-expanded', String(!box.hidden));
  if (!box.hidden) { $('#theme-code').value = themeCode(S.themeDraft); $('#theme-code').select(); }
}
/** 글·목록에서 누른 사람의 프로필(봇·NPC는 안내 창) */
function openProfOf(el) {
  closeModal();
  if (+el.dataset.uid === BOT_ID) return botInfo();
  if (+el.dataset.uid <= NPC_BASE) return npcInfo(+el.dataset.uid);
  const prm = { uid: +el.dataset.uid };
  if (el.dataset.au) prm.au = +el.dataset.au;
  return go('profile', prm);
}
/** 타래에서 스킨의 글쓰기 창(편지 등) 열기 */
function writeInThread() {
  const t = S.thread && threadTarget();
  const w = t && skinWriter(S.thread.au);
  return w ? openSkinWriter(w, { au: S.thread.au || 0, replyTo: t.id, rootId: S.thread.rootId }) : undefined;
}
function onAct(act, el) {
  const id = +el.dataset.id;
  switch (act) {
    case 'back': return back();
    case 'compose': return openCompose();
    case 'skin-write': return writeInThread();
    case 'close': return dismissModal();
    case 'reply': return replyTo(id);
    case 'thread': closeModal(); return go('thread', { id });
    case 'feed-unfold': return unfoldFeed(el);
    case 'img-view': return openProfImage(el);
    case 'profile': return openProfOf(el);
    case 'profile-au': return goProfileAu(el);
    case 'pl-run': runPluginProfButton(el); break;
    case 'profile-tab': return goProfileTab(el);
    case 'home-au':
      S.auNew.delete(Number(el.dataset.au));
      return setHomeAu(el.dataset.au);
    case 'home-au-go': return setHomeAu(el.dataset.au);
    case 'thread-au': return S.thread && openAuMove(S.thread.rootId);
    case 'post-au': return openAuMove(id);
    case 'au-order': return openAuOrder();
    case 'au-rename': return openAuRename(+el.dataset.au);
    case 'au-delete': return deleteAu(+el.dataset.au);
    case 'au-persona': closeModal(); return openPersona(+el.dataset.au);
    case 'push-on': return enablePush(el);
    case 'push-off': return disablePush(el);
    case 'install-now': return installNow();
    case 'share': return openShare(id);
    case 'bookmark': return toggleBookmark(id);
    case 'pin': return togglePin(id);
    case 'notif-hide': return hideNotif(id);
    case 'like': return toggleLike(id);
    case 'unsend': return unsend(id);
    case 'offline-on': offSet(true); offPaint(); return toast('보관한 타래를 이 기기에 저장합니다. 설정의 ‘이 기기’에서 끌 수 있습니다.');
    case 'post-menu': return openPostMenu(el, id);
    case 'copy-post': { const p = S.posts.get(id); return p && copyText(plainText(splitCw(p).body).trim(), null, '글을 복사했습니다.'); }
    case 'npc-new': return openNpcEditor(0);
    case 'sched-edit': return schedAction('edit', id);
    case 'sched-now': return schedAction('now', id);
    case 'sched-new': return schedAction('new', id);
    case 'sched-cancel': return schedAction('cancel', id);
    case 'npc-edit': return openNpcEditor(id);
    case 'npc-del': return deleteNpc(id);
    case 'npc-manage': closeAuMenu(); closeModal(); S.toNpcs = true; return navTo('aus');
    case 'todo-done': return todoDone(id);
    case 'todo-clear': return todoClear();
    case 'notif-tab': return setNotifTab(el.dataset.tab);
    case 'notif-clear': return clearNotifs();
    case 'cw-toggle': return toggleCw(el);
    case 'media': return openMedia(el);
    case 'chat-jump': return chatJump(id);
    case 'jump': return jumpTo(id);
    case 'more-text': return expandText(el);
    case 'public-open': return leavePublic();
    case 'edit': return openEdit(id);
    case 'delete': return deletePost(id);
    case 'more-home': return loadMoreHome(el);
    case 'more-list': return loadMoreList(el.dataset.kind, el);
    case 'search-opts': return toggleSearchOpts(el);
    case 'search-clear': return clearSearchOpts();
    case 'search-more': return runSearch(true);
    case 'totop':
      S.newCount = 0;
      el.hidden = true;
      return window.scrollTo({ top: 0, behavior: 'smooth' });
    case 'reply-last':
      if (S.thread) { S.thread.replyTo = 0; updateThreadTarget(); }
      return;
    case 'logout': return logout();
    case 'bot-settings': closeModal(); return go('settings', { section: 'bot' });
    case 'export': return doExport(el.dataset.fmt, el.dataset.to, el);
    case 'thread-export': return exportThread(el.dataset.fmt);
    case 'sheet-backup': return sheetBackup(el);
    case 'ver-close': return el.closest('.ver-bar').remove();
    case 'ver-apply':
    case 'retry': return location.reload();
    case 'open-import': return go('import');
    case 'key-copy': return copyText($('#key-text').textContent, null, '키를 복사했습니다.');
    case 'arch-order':
      if (S.arch) { S.arch.order = el.dataset.order; loadArchive(true); }
      return;
    case 'arch-filter':
      if (S.arch) { S.archChoice = el.dataset.filter; S.arch.filter = el.dataset.filter; loadArchive(true); }
      return;
    case 'more-arch': return loadArchive(false, el);
    case 'saved-order':
      if (S.sv) { S.sv.order = el.dataset.order; loadSaved(true); }
      return;
    case 'more-saved': return loadSaved(false, el);
    case 'thread-save': return toggleThreadSave();
    case 'unsave-thread': return unsaveFromList(id, el);
    case 'bulk-save': return openBulkSave();
    case 'thread-note': return openThreadNote(id);
    case 'read-book': return openReader(id);
    case 'clear-import': return clearMyImport();
    case 'run-import': return runImport(el);
    case 'theme-save': return saveTheme(el);
    case 'theme-revert': S.followSite = false; return themeReset(editorBase(), false);
    case 'theme-default': return themeDefault();
    case 'go-settings-site': return go('settings', { section: 'site' });
    case 'font-add': return addFont();
    case 'theme-export': return exportThemeFile(false, el);
    case 'theme-export-drive': return exportThemeFile(true, el);
    case 'theme-code': return toggleThemeCode(el);
    case 'theme-code-load': return loadThemeText($('#theme-code').value);
    case 'install-help': closeModal(); return openInstallHelp();
    case 'update-tip-close':
      if (UPD.v) store.set(K.updClosed, UPD.v.latest);
      el.closest('.update-tip').remove();
      return;
    case 'install-tip-close':
      store.set('rp.installTipClosed', '1');
      el.closest('.install-tip').remove();
      return;
    case 'copy-url': return copyText($('#install-url').value, $('#install-url'));
    case 'notify-test': return testNotify(el);
  }
}
