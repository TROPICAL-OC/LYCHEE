// 프로필 고치기 폼
import { expired } from '../app/auth.js';
import { renderPresence } from '../app/presence.js';
import { $ } from '../core/dom.js';
import { setStrands } from '../core/ingest.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { now } from '../core/time.js';
import { toast } from '../core/ui.js';
import { go } from '../nav/router.js';
import { avatar } from '../post/avatar.js';
import { postHTML } from '../post/card.js';
import { bindSwatches, clearImage, uploadImage, whileUploading } from '../ui/image-field.js';
import { formSaved } from '../ui/unsaved.js';
import { FIELDS_MAX } from '../view/profile.js';

function profileFormUser(form) {
  return Object.assign({}, S.me, {
    displayName: form.elements.displayName.value.trim() || S.me.handle,
    color: form.dataset.color || S.me.color,
    avatarUrl: form.elements.avatarUrl.value.trim(),
  });
}

export function bindProfileForm(form, onboarding) {
  const applyMe = me => {
    S.me = me;
    S.users.set(me.id, me);
    S.usersSig = '';
    setStrands();
    renderPresence();
  };
  const prev = () => {
    const u = profileFormUser(form);
    form.style.setProperty('--c', u.color);
    $('#pf-preview').innerHTML = postHTML({
      id: 0, userId: u.id, content: '이렇게 표시됩니다. 타래 선도 이 색으로 이어집니다.',
      createdAt: now(), replyToId: 0, rootId: 0, mentions: [], editedAt: 0,
    }, { user: u, inThread: true });
    $('#pf-av').innerHTML = avatar(u);
    const hd = form.elements.headerUrl.value.trim();
    $('#pf-hd').style.backgroundImage = /^https:\/\//.test(hd) ? `url("${hd.replace(/["\\]/g, '')}")` : '';
  };
  bindSwatches(form, c => { form.dataset.color = c; }, prev);
  form.addEventListener('click', e => {
    const clr = e.target.closest('[data-clear]');
    if (clr) {
      const key = clr.dataset.clear, m = S.me;
      clearImage(form, clr, key, m[key], async () => applyMe(await call('apiUpdateProfile', S.token, {
        displayName: m.displayName, bio: m.bio, fields: m.fields || [], avatarUrl: m.avatarUrl, headerUrl: m.headerUrl, color: m.color, [key]: '',
      })), prev);
    }
  });
  form.addEventListener('change', e => {
    const inp = e.target.closest('[data-upload]');
    if (!inp) return;
    const header = inp.dataset.upload === 'header';
    whileUploading(inp, async file => {
      form.elements[header ? 'headerUrl' : 'avatarUrl'].value = await uploadImage(file, header ? 1600 : 480, inp.dataset.upload);
      prev();
    });
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('.form-err', form);
    const btn = $('[type=submit]', form);
    err.textContent = '';
    btn.disabled = true;
    try {
      const me = await call('apiUpdateProfile', S.token, {
        displayName: form.elements.displayName.value,
        bio: form.elements.bio.value,
        fields: Array.from({ length: FIELDS_MAX }, (_, i) => ({ name: form.elements['fieldName' + i].value, value: form.elements['fieldValue' + i].value })),
        avatarUrl: form.elements.avatarUrl.value,
        headerUrl: form.elements.headerUrl.value,
        color: form.dataset.color,
      });
      applyMe(me);
      formSaved(form);
      if (onboarding) { go('home', {}, { root: true }); toast('프로필을 저장했습니다.'); }
      else toast('프로필을 저장했습니다.');
    } catch (ex) {
      if (isAuthErr(ex)) return expired();
      err.textContent = errMsg(ex);
    } finally {
      btn.disabled = false;
    }
  });
  prev();
}
