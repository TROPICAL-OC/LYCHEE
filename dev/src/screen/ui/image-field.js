// 이미지 하나를 고르는 칸과 색 고르기
import { expired } from '../app/auth.js';
import { hasAlpha, scaleDown } from '../compose/image-upload.js';
import { $, $$ } from '../core/dom.js';
import { call, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { handleErr, toast } from '../core/ui.js';
import { markDirty } from './unsaved.js';

/** 이미지 [삭제]: 저장 단추를 따로 누르지 않아도 바로 반영합니다. 아직 저장하지 않은 다른 칸은 그대로 두고, 실패하면 칸을 되돌립니다 */
export async function clearImage(form, btn, key, saved, save, prev) {
  const input = form.elements[key];
  const old = input.value;
  input.value = '';
  prev();
  if (!saved) return; // 올리기만 하고 저장하지 않은 이미지: 칸만 비움
  const sub = $('[type=submit]', form);
  const err = $('.form-err', form);
  err.textContent = '';
  btn.disabled = sub.disabled = true;
  try {
    await save();
    toast('이미지를 삭제했습니다.');
  } catch (ex) {
    if (isAuthErr(ex)) return expired();
    if (!input.value) input.value = old;
    prev();
    handleErr(ex);
  } finally {
    btn.disabled = sub.disabled = false;
  }
}

/** 이미지 파일을 긴 변 maxDim 픽셀로 줄여 올리고 https 주소를 돌려줍니다 */
export async function uploadImage(file, maxDim, kind) {
  return call('apiUploadImage', S.token, await readImage(file, maxDim), kind);
}
/** 파일 고르는 단추(.file-btn): work(파일)이 끝날 때까지 단추 글자를 '업로드 중…'으로 바꾸고, 실패하면 알립니다 */
export async function whileUploading(inp, work) {
  const file = inp.files && inp.files[0];
  if (!file) return;
  const holder = inp.closest('.file-btn');
  const label = holder.firstChild.textContent;
  holder.firstChild.textContent = '업로드 중…';
  try { await work(file); } catch (e) { handleErr(e); } finally {
    holder.firstChild.textContent = label;
    inp.value = '';
  }
}
/** 색 고르기(.swatch 단추와 직접 선택 칸): 고르면 set(색). 폼에 무엇을 입력하든 prev()로 미리 보기를 다시 그립니다 */
export function bindSwatches(form, set, prev) {
  const press = on => $$('.swatch', form).forEach(x => x.setAttribute('aria-pressed', String(x === on)));
  form.addEventListener('input', e => {
    if (e.target.matches('[data-custom-color]')) {
      const lab = e.target.closest('.swatch');
      set(e.target.value);
      press(lab);
      lab.style.setProperty('--sw', e.target.value);
    }
    prev();
  });
  form.addEventListener('click', e => {
    const sw = e.target.closest('button.swatch');
    if (sw) { set(sw.dataset.color); press(sw); prev(); markDirty(form); }
  });
}
export function readImage(file, maxDim) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type)) return reject(new Error('jpg, png, webp, gif 이미지만 업로드할 수 있습니다.'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    fr.onload = () => {
      if (file.type === 'image/gif') {
        if (file.size > 3.5e6) return reject(new Error('GIF는 3.5MB 이하만 업로드할 수 있습니다.'));
        return resolve(fr.result);
      }
      const img = new Image();
      img.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
      img.onload = () => {
        const s = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = scaleDown(img, Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)));
        // 투명한 부분이 있는 PNG·WEBP만 PNG로(로고 등), 나머지는 JPEG로(훨씬 작음)
        const keep = (file.type === 'image/png' || file.type === 'image/webp') && hasAlpha(c);
        resolve(keep ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.88));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
