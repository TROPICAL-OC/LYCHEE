// @ts-check
// 플러그인에 주는 기능(lychee.plugin의 api)
import { expired } from '../app/auth.js';
import { forgetArchive } from '../archive/imported.js';
import { auList, auName, auView } from '../core/aus.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { download, downloadBlob } from '../core/download.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { store } from '../core/store.js';
import { esc, safeName } from '../core/text.js';
import { fullTime, relTime } from '../core/time.js';
import { emptyHTML, toast } from '../core/ui.js';
import { botUser, isMine, isMyBot, npcsFor, persona, user } from '../core/users.js';
import { resetFeedLists } from '../feed/more.js';
import { applyChanges } from '../live/poll.js';
import { back, go } from '../nav/router.js';
import { pluginExtensions, renderPluginExtensions, updatePluginBadges } from './pages.js';
import { pluginLoadImage } from './runtime.js';
import { SKIN_ACTS } from './skins.js';
import { toggleBookmark, toggleLike } from '../post/actions.js';
import { avatar } from '../post/avatar.js';
import { mediaUrl, openPostMedia, thumbSrc } from '../post/media.js';
import { plainText, renderText, splitCw } from '../post/text.js';
import { openShareImage, shareImageCard } from '../share/image-editor.js';
import { siteTitle } from '../theme/apply.js';
import { fallbackFor, findFont, fontStack, loadFont } from '../theme/fonts.js';
import { BUILTIN_FONTS, SANS_FALLBACK, THEME_DEFAULT } from '../theme/presets.js';
import { uploadImage, whileUploading } from '../ui/image-field.js';
import { closeModal, confirmBox, modalHead, openModal } from '../ui/modal.js';

let plErr = ''; // 플러그인이 마지막으로 받은 오류 문구(그대로 안내하면 오류 모양으로)

// ───── 코드 플러그인(리치 GitHub판) ─────
// 배포할 때 묶인 public/plugins.js가 app.js보다 먼저 lychee.plugin(id, setup)으로 줄을 세워 두면, 여기서 하나씩 시작합니다.
// 훅마다 try/catch로 감싸서 한 플러그인이 오류를 내도 그 플러그인만 빠지고 사이트는 그대로 돕니다.
/** @type {{ list: import('../../../../types/plugin').ClientPlugin[], off: Set<string>, started?: boolean }} */
export const PLUG = { list: [], off: new Set() };
async function pluginImportPosts(meta, posts, onProgress) {
  const out = { added: 0, skipped: 0 };
  const m = { actorUri: String(meta.actorUri || ''), src: String(meta.src || ''), au: Number(meta.au) || 0, gap: meta.gap };
  try {
    for (let i = 0; i < posts.length; i += 300) {
      const chunk = posts.slice(i, i + 300);
      const send = () => call('apiImportMastodon', S.token, m, chunk);
      let r;
      try { r = await send(); } catch (e) { if (isAuthErr(e)) throw e; r = await send(); } // 이미 들어간 글은 건너뛰므로 다시 보내도 됩니다
      out.added += r.added;
      out.skipped += r.skipped;
      if (onProgress) onProgress(Math.min(posts.length, i + 300), posts.length);
    }
    await call('apiImportFinish', S.token);
  } catch (e) {
    if (isAuthErr(e)) expired();
    e.added = out.added;
    throw e;
  } finally {
    forgetArchive();
    resetFeedLists();
  }
  return out;
}
/**
 * 플러그인의 api 중 글 그리기·다루기(보기 방식 스킨 등)
 * @param {string} id
 * @param {import('../../../../types/plugin').ClientApi} api
 * @returns {import('../../../../types/plugin').ClientPostApi}
 */
function pluginPostApi(id, api) {
  return {
    /** 글의 내용 경고와 본문(굵게·기울임·취소선 기호 그대로, renderText에 넣는 값): { cw, body } */
    splitCw: p => { const sp = splitCw(p || {}); return { cw: sp.cw, body: sp.body }; },
    /** '3분 전' 같은 시간. <time data-ts="…">에 넣으면 30초마다 저절로 고쳐집니다 */
    relTime: ts => relTime(Number(ts) || 0),
    fullTime: ts => fullTime(Number(ts) || 0),
    /** 타임라인용으로 줄인 이미지 주소(크게 볼 때는 mediaUrl) */
    thumbUrl: m => thumbSrc(m),
    /** 그 글의 이미지를 화면 가득히(i번째부터) */
    openMedia: (pid, i) => openPostMedia(Number(pid), Number(i) || 0),
    /** 내용 경고를 펼쳐 둔 글인지(설정의 '항상 펼치기' 포함)와 펼침 기억 */
    cwOpen: pid => !!(S.cwOpenAll || S.cwOpen.has(Number(pid))),
    setCwOpen: (pid, on) => { if (on) S.cwOpen.add(Number(pid)); else S.cwOpen.delete(Number(pid)); },
    /** 내가 쓴 글인지, 내가 지울 수 있는 글인지(내 봇이 쓴 글 포함) */
    isMine: p => isMine(p),
    canDelete: p => !!(S.me && p && (isMine(p) || isMyBot(p))),
    isBookmarked: pid => !!(S.bookmarks && S.bookmarks.has(Number(pid))),
    /** 북마크 넣기·빼기. 끝나면 북마크했는지(true·false) */
    bookmark: async pid => { await toggleBookmark(Number(pid)); return !!(S.bookmarks && S.bookmarks.has(Number(pid))); },
    /** 글에 하는 일: reply(타래 화면이면 입력칸이 그 글에 답글, 아니면 답글 창), thread(타래 열기), edit, delete, share, jump(타래 안의 그 글로 옮겨 가 강조) */
    postAction: (name, pid, opts) => { const f = SKIN_ACTS[name]; if (f) f(Number(pid), opts); },
    /** 이 타래에서 받아 둔 글 수(첫 글·지운 글 빼고) */
    threadCount: rootId => { let n = 0; rootId = Number(rootId); S.posts.forEach(p => { if (p.rootId === rootId && p.id !== rootId && !p.deleted && !p.pending) n++; }); return Math.max(n, S.kids.get(rootId) || 0); },
    /** 이 기기에만 두는 값(보기 방식 같은 것) */
    local: {
      get: k => { try { return JSON.parse(store.get('rp.pl.' + id + '.' + k) || 'null'); } catch (e) { return null; } },
      set: (k, v) => store.set('rp.pl.' + id + '.' + k, JSON.stringify(v)),
    },
    // ── 화면을 만들 때 되풀이되는 일(플러그인 형식 2부터) ──
    /** 볼 구분: 화면 주소의 구분(params.au), 없으면 이 기기에서 마지막에 본 구분. 없는 구분이면 0. 고른 구분을 기억합니다 */
    pickAu: params => {
      const v = params && params.au != null ? params.au : api.local.get('au');
      const au = auList().some(a => a.id === Number(v)) ? Number(v) : 0;
      api.local.set('au', au);
      return au;
    },
    /** 구분 고르는 칸(select)의 <option>들. withAll이면 맨 앞에 '모든 구분'(값 'all') */
    auOptions: (cur, withAll) => (withAll ? [/** @type {{ id: any, name: string }} */ ({ id: 'all', name: '모든 구분' })] : []).concat({ id: 0, name: '기본 구분' }, auList())
      .map(a => `<option value="${a.id}"${String(a.id) === String(cur) ? ' selected' : ''}>${esc(a.name)}</option>`).join(''),
    /** 폼 저장: 보내는 동안 [type=submit]을 막고, work(폼 칸들)가 던진 오류를 폼의 오류 칸(role="alert")에 보입니다 */
    onSubmit: (form, work) => form.addEventListener('submit', async e => {
      e.preventDefault();
      const err = $('[role="alert"]', form), btn = $('[type=submit]', form);
      err.textContent = '';
      btn.disabled = true;
      try { await work(form.elements); } catch (ex) {
        err.textContent = errMsg(ex);
        if (ex && ex.field) ex.field.focus();
      } finally { btn.disabled = false; }
    }),
    /** onSubmit 안에서 던질 입력 오류. field를 주면 그 칸으로 옮겨 갑니다 */
    formError: (msg, field) => Object.assign(new Error(msg), { field }),
    /** 이미지 업로드 단추(.file-btn 안의 input[type=file]): 고르면 올리고 done(주소). opt는 uploadImage와 같음 */
    onUpload: (input, opt, done) => input.addEventListener('change', () => whileUploading(input, async file => done(await api.uploadImage(file, opt)))),
    /** 글 주소나 번호('123', '#/post/123', 'https://…/#/post/123') → 글 번호. 비었으면 0, 알 수 없으면 -1 */
    postId: v => {
      const s = String(v == null ? '' : v).trim();
      if (!s) return 0;
      const m = s.match(/^(\d{1,9})$/) || s.match(/#\/post\/(\d{1,9})\/?$/) || s.match(/[?&]post=(\d{1,9})/);
      return m ? Number(m[1]) : -1;
    },
  };
}
/**
 * 플러그인에 주는 api. 모양은 types/plugin.d.ts
 * @param {string} id
 * @returns {import('../../../../types/plugin').ClientApi}
 */
export function pluginApi(id) {
  /** @type {import('../../../../types/plugin').ClientCoreApi} */
  const core = {
    id,
    call: (fn, ...args) => call('apiPluginCall', S.token, id, fn, args),
    esc, renderText,
    user: uid => user(Number(uid)),
    me: () => (S.me ? { id: S.me.id, handle: S.me.handle } : null),
    post: pid => S.posts.get(Number(pid)) || null,
    /** 글의 내용 경고와 본문 글자(굵게·기울임·취소선 기호 없이): { cw, text } */
    postText: p => { const sp = splitCw(p || {}); return { cw: sp.cw, text: plainText(sp.body) }; },
    /** 글에 붙은 사진의 주소(R2 사진도 바로 열 수 있는 https 주소로) */
    mediaUrl: m => mediaUrl(m),
    /** 서버가 돌려준 글(예: 투표 뒤 새 집계)을 바로 화면에 반영 */
    applyPost: p => {
      const old = p && p.id ? S.posts.get(Number(p.id)) : null;
      if (!old) return;
      // 플러그인 자료(ext)는 플러그인끼리 겹쳐 쓰지 않도록 합칩니다
      applyChanges([], [Object.assign({}, old, p, { ext: Object.assign({}, old.ext, p.ext) })]);
    },
    /** 서버의 ctx.send가 돌려준 새 글({ post })을 바로 화면에 */
    addPost: p => { if (p && p.id) applyChanges([p], []); },
    /** 그 구분의 글에 쓸 수 있는 NPC [{ id, name, handle, avatarUrl, color }] */
    npcs: au => npcsFor(au).map(n => ({ id: n.id, name: n.name, handle: n.handle || '', avatarUrl: n.avatarUrl || '', color: n.color || '' })),
    /** 글 한 개의 최대 글자 수 */
    maxPost: () => CFG.maxPost,
    toast: msg => toast(String(msg), String(msg) === plErr),
    confirm: (msg, ok) => confirmBox(String(msg), ok || '확인'),
    // ── 화면·구분·멤버 ──
    /** 구분 목록 [{ id, name, chat, view }]. view: 보기 방식(''·'chat'·'skin:<플러그인>.<스킨>'). 구분 번호 0은 '기본 구분'(구분을 고르지 않은 글) */
    aus: () => auList().map(a => ({ id: a.id, name: a.name, chat: !!a.chat, view: auView(a.id) })),
    auName: au => (Number(au) ? auName(Number(au)) : '기본 구분'),
    /** 사이트 멤버 [{ id, handle, displayName, avatarUrl, color }](봇 빼고) */
    members: () => Array.from(S.users.values()).filter(u => u.id > 0).map(u => ({ id: u.id, handle: u.handle, displayName: u.displayName, avatarUrl: u.avatarUrl || '', color: u.color })),
    /** 그 구분에서의 모습(구분 프로필이 없으면 기본 프로필) */
    persona: (uid, au) => { const p = persona(Number(uid), Number(au) || 0); return { id: p.id, handle: p.handle, displayName: p.displayName, avatarUrl: p.avatarUrl || '', color: p.color }; },
    avatarHTML: (uid, au, size) => avatar(persona(Number(uid), Number(au) || 0), size && ['xs', 'sm', 'lg'].indexOf(size) >= 0 ? size : 'sm'),
    /** 이 플러그인의 화면으로 이동. params: { au, id }, opts: { replace: true }(뒤로 가기 기록을 남기지 않고 바꿈) */
    go: (page, params, opts) => {
      const prm = { pl: id, page: String(page) };
      if (params && params.au != null) prm.au = Number(params.au) || 0;
      if (params && params.id) prm.id = String(params.id);
      go('plugin', prm, opts && opts.replace ? { replace: true } : {});
    },
    back: () => back(),
    /** 멤버 프로필 열기. tab을 주면 이 플러그인의 그 프로필 탭으로 */
    openProfile: (uid, au, tab) => {
      const prm = { uid: Number(uid) };
      if (au != null) prm.au = Number(au) || 0;
      if (tab) prm.tab = 'x:' + id + ':' + String(tab);
      go('profile', prm);
    },
    setTitle: t => { if (S.view && S.view.name === 'plugin' && S.view.params.pl === id) $('#view-title').textContent = String(t || ''); },
    /** 창 열기: html은 창 안 내용(api.modalHead(제목)로 머리를 붙일 수 있음). onOpen(상자)에서 이벤트를 연결 */
    openModal: (html, onOpen, onClose) => openModal(`<div class="pl-modal" data-plugin-page="${esc(id)}">${html}</div>`, card => { if (onOpen) onOpen($('.pl-modal', card)); }, onClose),
    closeModal: () => closeModal(),
    modalHead: t => modalHead(String(t || '')),
    emptyHTML: (t, sub) => emptyHTML(t, sub),
    errMsg: e => (plErr = errMsg(e)),
    // ── 이미지·파일 ──
    /** 이미지 파일을 올리고 https 주소를 돌려줍니다(구글 도우미). opt: { max: 긴 변 픽셀, kind: 'avatar'|'header'|'background' } */
    uploadImage: async (file, opt) => {
      opt = opt || {};
      const kind = opt.kind && ['avatar', 'header', 'background'].indexOf(opt.kind) >= 0 ? opt.kind : 'background';
      return uploadImage(file, Math.min(Math.max(Number(opt.max) || 1600, 64), 2400), kind);
    },
    /** 그림판(canvas)에 그릴 수 있게 이미지를 불러옵니다. 못 불러오면 null(다른 사이트가 막은 이미지 등) */
    loadImage: url => pluginLoadImage(url),
    /** 파일로 내려받기: data는 글자 또는 Blob */
    download: (name, data, mime) => {
      if (data instanceof Blob) downloadBlob(safeName(String(name || 'file')), data);
      else download(safeName(String(name || 'file.txt')), String(data == null ? '' : data), mime || 'text/plain');
    },
    // ── 확장 칸: 다른 플러그인(plugin.json의 requires에 이 플러그인을 적은 것)이 이 플러그인 화면에 더하는 칸 ──
    /** 이 플러그인의 name 칸을 채우는 켜진 확장 [{ id, hook }] */
    extensions: name => pluginExtensions(id, name),
    /** name 칸의 확장들을 box 안에 하나씩 그립니다. 돌려주는 것: [{ id, result }](각 render가 돌려준 값) */
    renderExtensions: (name, box, ctx) => renderPluginExtensions(id, name, box, ctx),
    /** 메뉴의 숫자(menu[].badge)를 다시 셉니다. 자료가 바뀐 뒤 부릅니다 */
    updateMenu: () => updatePluginBadges(),
    /** 사이트 이름(꾸미기에서 정한 것) */
    siteTitle: () => siteTitle(),
    // ── 글을 이미지로(플러그인 형식 4부터). 본체의 [이미지로 공유]와 같은 화면 ──
    /**
     * [이미지로 공유] 화면 열기. opt: { text: 처음 고를 글자(없으면 앞 문장들),
     * action: { key, label, title, disabled, run(그림판, 모양) } 더할 단추(가로 카드 한 장과 꾸민 모양을 받음) }
     */
    shareImage: (post, opt) => { opt = opt || {}; openShareImage([{ post, text: opt.text || '' }], { actions: opt.action ? [opt.action] : [] }); },
    /** 화면 없이 한 장만 그리기. o: { post, quote, label, ratio, bg: { color, img }, ink, font, size, align, show }. 돌려주는 것: { cv, cut } */
    shareImageCard: o => shareImageCard(o),
    // ── 글꼴 ──
    /** 고를 수 있는 글꼴 [{ key, name, added }]: 기본으로 있는 것과 사이트 관리에서 추가한 것(added) */
    fonts: () => Object.keys(BUILTIN_FONTS).map(k => ({ key: k, name: BUILTIN_FONTS[k].name, added: false }))
      .concat((S.theme && S.theme.fonts || []).map(f => ({ key: 'u:' + f.id, name: f.name, added: true }))),
    /** 그 글꼴을 불러오고 CSS font-family 값을 돌려줍니다. 없는 글꼴(제거한 것 등)이면 빈 글자 */
    useFont: key => {
      const t = S.theme || THEME_DEFAULT;
      key = String(key || '');
      if (!Object.prototype.hasOwnProperty.call(BUILTIN_FONTS, key) && !findFont(t, key)) return '';
      loadFont(key, t);
      return fontStack(key, t, fallbackFor(key, t, SANS_FALLBACK));
    },
    /** 사이트 관리의 [글꼴 추가]로 이동 */
    openFonts: () => {
      closeModal();
      go('siteadmin');
      requestAnimationFrame(() => { const f = $('#theme-page [name="font-src"]'); if (f) $('.font-add').scrollIntoView({ block: 'center' }); });
    },
    /** 타래 첫 글의 장소·날짜 바꾸기(멤버 누구나). ev가 false면 지움. 끝나면 바뀐 글 */
    setPostEvent: async (pid, ev) => { const p = await call('apiSetPostEvent', S.token, Number(pid), ev || false); applyChanges([], [p]); return p; },
    /**
     * 다른 곳에서 쓴 내 글을 원래 쓴 날짜로 넣기(기록 가져오기와 같음). 같은 uri의 글은 건너뜁니다.
     * meta: { actorUri: 원래 계정 주소, src: 'discord' 등, au: 구분, gap: 타래를 나누는 시간(0이면 나누지 않음) }
     * posts: [{ uri, createdAt, content, cw, visibility, mentions: [계정 주소], replyUri, channel }]
     *   replyUri가 있으면 그 글의 답글로, channel이 있으면 같은 channel의 글을 쓴 시각 순으로 잇습니다
     * onProgress(보낸 수, 모두). 돌려주는 것: { added, skipped }. 도중에 실패하면 오류에 그때까지 넣은 수(added)
     */
    importPosts: (meta, posts, onProgress) => pluginImportPosts(meta || {}, posts || [], onProgress),
    /** 글(타래) 열기 */
    openPost: pid => go('thread', { id: Number(pid) }),
    /** 마음(멤버 모두에게 보이는 ♥)이 있는 판인지 */
    likesOn: () => !!CFG.likes,
    /** 마음 찍기(on true)·취소(false)·바꾸기(없음). 끝나면 마음을 찍은 멤버 번호 목록(실패하면 null) */
    like: (id, on) => toggleLike(Number(id), on),
    /** 자동봇: { handle, name }(글에서 @handle로 부름) */
    bot: () => { const b = botUser(); return { handle: b.handle, name: b.displayName }; },
    /** 글쓰기 칸(textarea)이 올릴 구분(새 글은 고른 구분, 답글·이어 쓰기는 타래의 구분) */
    composerAu: ta => {
      const f = /** @type {HTMLFormElement & { elements: any } | null} */ (ta && ta.closest ? ta.closest('form.composer') : null);
      if (!f) return 0;
      const inp = f.elements.au;
      return Number(inp ? inp.value : f.dataset.au) || 0;
    },
  };
  // 글 쪽 함수들은 같은 api의 다른 함수를 쓰므로 합쳐질 것을 먼저 넘깁니다
  return Object.assign(core, pluginPostApi(id, /** @type {import('../../../../types/plugin').ClientApi} */ (core)));
}
