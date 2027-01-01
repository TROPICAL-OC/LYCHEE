// 글쓰기 상자에 붙이는 이미지
import { expired } from '../app/auth.js';
import { readPostImage, uploadPostImage } from './image-upload.js';
import { $ } from '../core/dom.js';
import { errMsg, isAuthErr, isNetErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { toast, toastBad } from '../core/ui.js';
import { mediaMax, mediaOn, mediaSrc } from '../post/media.js';
import { markDirty } from '../ui/unsaved.js';

let MEDIA_SEQ = 0;
export function nextMediaId() { return 'm' + (++MEDIA_SEQ); }

// 글쓰기 칸: 이미지 고르기·붙여넣기·끌어 놓기 → 줄여서 바로 올리고, 글을 올릴 때 주소만 함께 보냅니다
export function mediaToolHTML() {
  if (!mediaOn()) return '';
  return `<button type="button" class="media-btn" data-media-pick aria-label="이미지 첨부" title="이미지 첨부 (최대 ${mediaMax()}장)"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="8.5" cy="9.5" r="1.7" fill="currentColor"/><path d="M4.5 17.5l4.8-4.8 3.4 3.4 2.4-2.4 4.4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/></svg></button>` +
    '<input type="file" accept="image/jpeg,image/png,image/gif,image/webp" multiple hidden data-media-file>';
}
export function bindMedia(form, ctx) {
  ctx.media = [];
  const tray = $('.media-tray', form), pick = $('[data-media-pick]', form), file = $('[data-media-file]', form);
  if (!tray || !pick || !file) return;
  ctx.mediaTray = tray;
  const ta = form.elements.content;
  pick.addEventListener('click', () => {
    if (!S.media.store) { toast('이미지를 업로드하려면 설정에서 구글 도우미를 먼저 연결하세요.'); return; }
    if (ctx.media.length >= mediaMax()) { toast(`이미지는 글 하나에 ${mediaMax()}장까지 첨부할 수 있습니다.`); return; }
    file.click();
  });
  file.addEventListener('change', () => { addMediaFiles(ctx, Array.from(file.files || [])); file.value = ''; });
  ta.addEventListener('paste', e => {
    const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter(f => /^image\//.test(f.type));
    if (files.length) { e.preventDefault(); addMediaFiles(ctx, files); }
  });
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0;
  form.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); form.classList.add('is-drop'); } });
  form.addEventListener('dragleave', e => { if (!form.contains(e.relatedTarget)) form.classList.remove('is-drop'); });
  form.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    form.classList.remove('is-drop');
    addMediaFiles(ctx, Array.from(e.dataTransfer.files || []).filter(f => /^image\//.test(f.type)));
  });
  tray.addEventListener('click', e => {
    const b = e.target.closest('[data-media-del]');
    if (!b) return;
    const k = ctx.media.findIndex(x => x.id === b.dataset.mediaDel);
    if (k >= 0) ctx.media.splice(k, 1);
    if (ctx.editId) markDirty(form);
    renderTray(ctx);
    ta.focus();
  });
}
export function renderTray(ctx) {
  const tray = ctx.mediaTray;
  if (!tray) return;
  tray.hidden = !ctx.media.length;
  tray.innerHTML = ctx.media.map((it, i) => `<div class="mt-item${it.state === 'ok' ? '' : ' is-busy'}">` +
    (it.preview ? `<img src="${esc(it.preview)}" alt="${esc(it.a || '')}" referrerpolicy="no-referrer">` : '') +
    (it.state === 'ok' ? '' : `<span class="mt-busy" role="status">${it.state === 'read' ? '준비 중…' : it.state === 'wait' ? '올릴 때 업로드' : '업로드 중…'}</span>`) +
    `<button type="button" class="mt-del" data-media-del="${it.id}" aria-label="${i + 1}번째 이미지 제거">✕</button></div>`).join('');
  if (ctx.refresh) ctx.refresh();
}
/** 이미 올린 이미지(글 수정, 되돌린 글)를 입력칸에 다시 놓기 */
export function mediaItemFrom(m) {
  const v = { u: m.u, w: m.w || 0, h: m.h || 0 };
  if (m.a) v.a = m.a;
  return { id: nextMediaId(), state: 'ok', preview: m.preview || mediaSrc(m), u: m.u, w: v.w, h: v.h, a: m.a || '', done: Promise.resolve(v) };
}
const UPLOAD_KEEP = 12 * 3600e3; // 글에 붙지 않은 사진은 서버가 정리하므로, 오래 기다린 글의 사진은 다시 올립니다
async function uploadItem(it) {
  it.u = await uploadPostImage(it.img, 'post');
  it.upAt = Date.now();
  it.state = 'ok';
  const v = { u: it.u, w: it.w, h: it.h };
  if (it.a) v.a = it.a;
  return v;
}
/** 글에 붙일 값. 연결이 끊겨 올리지 못했던 사진은 한 번 더 올립니다 */
export async function mediaReady(it) {
  try {
    const v = await it.done;
    if (!(it.img && it.upAt && Date.now() - it.upAt > UPLOAD_KEEP)) return v;
  } catch (e) { if (!it.img || !isNetErr(e)) throw e; }
  it.done = uploadItem(it);
  return it.done;
}
export function addMediaFiles(ctx, files) {
  if (!files.length || !ctx.mediaTray) return;
  if (!S.media || !S.media.store) { toast('이미지를 업로드하려면 설정에서 구글 도우미를 먼저 연결하세요.'); return; }
  const room = mediaMax() - ctx.media.length;
  if (files.length > room) toast(`이미지는 글 하나에 ${mediaMax()}장까지 첨부할 수 있습니다.`);
  files.slice(0, Math.max(0, room)).forEach(f => {
    const it = { id: nextMediaId(), state: 'read', preview: '', u: '', w: 0, h: 0, a: '' };
    ctx.media.push(it);
    markDirty(ctx.mediaTray.closest('form'));
    it.done = (async () => {
      it.read = readPostImage(f);
      const img = await it.read;
      Object.assign(it, { img, preview: URL.createObjectURL(img.blob), w: img.w, h: img.h, state: 'up' });
      renderTray(ctx);
      return uploadItem(it).then(v => { renderTray(ctx); return v; });
    })();
    it.done.catch(e => {
      const k = ctx.media.indexOf(it);
      if (k < 0) return; // 이미 글과 함께 보냈으면 글 쪽에서 알립니다
      // 연결이 끊긴 것이면 그대로 두고, 글을 올릴 때 다시 업로드합니다
      if (it.img && isNetErr(e)) { it.state = 'wait'; renderTray(ctx); return; }
      ctx.media.splice(k, 1);
      renderTray(ctx);
      if (isAuthErr(e)) { expired(); return; }
      toastBad('이미지를 업로드하지 못했습니다. ' + errMsg(e));
    });
  });
  renderTray(ctx);
}
