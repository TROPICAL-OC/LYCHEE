// 가져오기 선택 사항과 미리 보기
import { renderPresence } from '../app/presence.js';
import { auLabel } from '../compose/persona-chip.js';
import { auOptions } from '../core/aus.js';
import { $, $$ } from '../core/dom.js';
import { setStrands } from '../core/ingest.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, nf } from '../core/text.js';
import { dateRange } from '../core/time.js';
import { toast, toastBad } from '../core/ui.js';
import { NPC_BASE, npcOn } from '../core/users.js';
import { composeImported, IMP, isoDay, keepForPartner, VIS_LABEL, VIS_LABEL_X } from './model.js';
import { importImagesHTML } from './run.js';
import { postHTML } from '../post/card.js';
import { openNpcEditor } from '../settings/npc.js';
import { readImage } from '../ui/image-field.js';

function importOptions() {
  const f = $('#imp-form').elements;
  return {
    vis: new Set($$('#imp-form input[name=vis]:checked').map(i => i.value)),
    from: f.from.value ? new Date(f.from.value + 'T00:00:00').getTime() : 0,
    to: f.to.value ? new Date(f.to.value + 'T23:59:59.999').getTime() : Infinity,
    partner: f.partner.value,
    strip: f.strip.checked,
    profile: !!(f.profile && f.profile.checked),
    images: !!(f.images && f.images.checked && !f.images.disabled),
    au: f.au ? Number(f.au.value) || 0 : 0,
    npc: f.npc ? Number(f.npc.value) || 0 : 0,
    npcMove: !!(f.npc && f.npc.value !== '0' && f.npcMove.checked),
  };
}

function selectImport(m, opt) {
  let list = m.posts.filter(p => opt.vis.has(p.vis) && p.createdAt >= opt.from && p.createdAt <= opt.to);
  if (opt.partner) {
    const keep = keepForPartner(m, opt.partner);
    list = list.filter(p => keep.has(p.uri));
  }
  return list.map(p => ({
    uri: p.uri, createdAt: p.createdAt, content: composeImported(p, opt), cw: String(p.cw || '').replace(/\s+/g, ' ').trim().slice(0, 500),
    replyUri: p.replyUri, mentions: p.mentions.map(x => x.href), visibility: p.vis, src: p,
  })).filter(x => x.content.trim());
}

/** 가져온 글을 올릴 이름(GitHub판): 내 이름 또는 함께 쓰는 NPC */
function importNpcOptions(sel) {
  return `<option value="0">내 이름 (@${esc(S.me.handle)})</option>` +
    Array.from(S.npcs.values()).filter(n => !n.deleted).map(n => `<option value="${n.id}"${n.id === sel ? ' selected' : ''}>${esc(n.name)} (NPC${n.au ? ', ' + esc(auLabel(n.au)) + ' 전용' : ''})</option>`).join('');
}
function importNpcHTML() {
  if (!npcOn()) return '';
  return `<fieldset class="fs"><legend>올릴 이름</legend>
        <select name="npc" aria-label="올릴 이름">${importNpcOptions(0)}</select>
        <button type="button" class="link-btn" data-imp-npc-new>NPC 만들기</button>
        <div class="imp-npc" hidden>
          <p class="hint-line">선택한 NPC의 글로 올라갑니다. 다른 멤버에게는 가져온 사람이 보이지 않으며, 수정과 삭제는 가져온 사람만 할 수 있습니다. 좋아요 기록과 프로필은 가져오지 않습니다.</p>
          <label class="check"><input type="checkbox" name="npcMove"><span>이미 가져온 내 글도 이 NPC로 변경 <small>선택한 기간과 공개 범위의 글만 변경합니다. 특정 구분 전용 NPC면 그 구분의 글만 변경합니다</small></span></label>
        </div>
      </fieldset>`;
}
/** NPC와 구분 맞추기: 구분 전용 NPC를 고르면 구분도 그것으로, 구분을 바꿔 쓸 수 없게 되면 내 이름으로 */
function syncImportNpc(form, changed) {
  const f = form.elements;
  if (!f.npc) return;
  const n = S.npcs.get(Number(f.npc.value));
  if (n && n.au && f.au && Number(f.au.value) !== n.au) {
    if (changed === 'au') { f.npc.value = '0'; toast('고른 NPC는 이 구분에서 쓸 수 없어 내 이름으로 바꿨습니다.'); } else f.au.value = String(n.au);
  }
  const on = f.npc.value !== '0';
  $('.imp-npc', form).hidden = !on;
  if (f.profile) { f.profile.disabled = on; if (on) f.profile.checked = false; }
}

export function renderImportOptions() {
  const m = IMP.model;
  const box = $('#imp-options');
  if (!m || !box) return;
  const first = m.posts[0].createdAt;
  const last = m.posts[m.posts.length - 1].createdAt;
  const counts = { public: 0, unlisted: 0, private: 0, direct: 0 };
  m.posts.forEach(p => { counts[p.vis]++; });
  const isX = m.kind === 'x';
  const visLabel = isX ? VIS_LABEL_X : VIS_LABEL;
  const acct = m.prof && m.prof.handle ? '@' + m.prof.handle + (m.host && !isX ? '@' + m.host : '') : m.actorUri;
  box.innerHTML = `
    <div class="imp-card">
      <p class="imp-who"><b>${esc((m.prof && m.prof.name) || acct)}</b> <span class="handle">${esc(acct)}</span></p>
      <p class="imp-facts">${isX ? '트윗' : '글'} ${nf(m.posts.length)}개, ${esc(dateRange(first, last))}${m.boosts ? ` (${isX ? '리트윗' : '부스트'} ${nf(m.boosts)}개는 제외)` : ''}${m.likes && m.likes.length ? `<br>좋아요 ${nf(m.likes.length)}개: 가져온 상대 글에 누른 좋아요는 마음으로 들어갑니다(상대가 나중에 가져와도 이어집니다).` : ''}</p>
    </div>
    <form id="imp-form" class="stack" novalidate>
      <fieldset class="fs"><legend>기간</legend>
        <div class="row"><input type="date" name="from" value="${isoDay(first)}" min="${isoDay(first)}" max="${isoDay(last)}"><span>부터</span>
        <input type="date" name="to" value="${isoDay(last)}" min="${isoDay(first)}" max="${isoDay(last)}"><span>까지</span></div>
      </fieldset>
      <fieldset class="fs"><legend>공개 범위</legend>
        <div class="checks">${Object.keys(visLabel).map(v => `<label class="check"><input type="checkbox" name="vis" value="${v}"${counts[v] ? '' : ' disabled'}${counts[v] && v !== 'direct' ? ' checked' : ''}><span>${visLabel[v]} <small>${nf(counts[v])}</small></span></label>`).join('')}</div>
        <p class="hint-line">${isX ? '서클에 올린 트윗도 가져오면 이 사이트의 멤버 모두에게 보입니다. DM(쪽지)은 가져오지 않습니다.' : '‘멘션한 사람만’ 글(DM)은 당사자(나와 그 글에서 멘션된 멤버)에게만 보이고, 다른 계정하고만 나눈 것은 나만 봅니다. 상대와 나눈 DM을 가져오려면 체크하세요.'}</p>
      </fieldset>
      <fieldset class="fs"><legend>함께 역극한 상대</legend>
        <select name="partner"><option value="">선택 안 함 (모두 가져오기)</option>${m.partners.map(pt => `<option value="${esc(pt.href)}">${esc(pt.acct)} (멘션 ${nf(pt.n)}번)</option>`).join('')}</select>
        <p class="hint-line">선택하면 그 계정과 관계없이 다른 계정과만 나눈 대화는 제외합니다. 혼자 작성한 글은 그대로 가져옵니다.</p>
      </fieldset>
      ${S.aus.size ? `<label>가져온 타래의 구분 <small>나중에 타래별로 변경할 수도 있습니다. 상대 기록과 이어진 타래는 첫 글의 구분을 따릅니다</small>
        <select name="au">${auOptions(0)}</select></label>` : ''}
      ${importNpcHTML()}
      <label class="check"><input type="checkbox" name="strip" checked><span>답글 맨 앞에 자동으로 붙은 @멘션 삭제</span></label>
      ${m.prof ? `<label class="check"><input type="checkbox" name="profile"><span>${isX ? '트위터 프로필(이름, 소개, 이미지)' : '마스토돈 프로필(이름, 소개, 프로필 항목, 이미지)'}로 내 프로필 변경</span></label>` : ''}
      ${importImagesHTML(m)}
      <div id="imp-preview"></div>
      <div class="row"><button type="button" class="btn btn-primary" data-act="run-import" id="imp-go">가져오기</button></div>
      <progress id="imp-progress" max="1" value="0" hidden></progress>
      <p class="result" id="imp-result" role="status"></p>
    </form>`;
  const form = $('#imp-form');
  form.addEventListener('input', updateImportPreview);
  form.addEventListener('change', e => { syncImportNpc(form, e.target.name); updateImportPreview(); });
  form.addEventListener('click', e => {
    if (!e.target.closest('[data-imp-npc-new]')) return;
    openNpcEditor(0, n => {
      if (!document.body.contains(form)) return;
      form.elements.npc.innerHTML = importNpcOptions(n.id);
      syncImportNpc(form, 'npc');
      updateImportPreview();
    });
  });
  updateImportPreview();
}

function updateImportPreview() {
  const m = IMP.model;
  if (!m || !$('#imp-form')) return;
  const opt = importOptions();
  const list = selectImport(m, opt);
  IMP.selected = list;
  IMP.opt = opt;
  const sample = list.slice(-3).reverse();
  $('#imp-preview').innerHTML = `<p class="imp-count">가져올 글 <b>${nf(list.length)}</b>개${sample.length ? ', 가장 최근 글 미리보기' : ''}</p>` +
    (sample.length ? `<div class="imp-sample compact">${sample.map(x => postHTML({
      id: 0, userId: opt.npc ? NPC_BASE - opt.npc : S.me.id, content: x.content, cw: x.cw, createdAt: x.createdAt, replyToId: 0, rootId: 0, mentions: [], editedAt: 0,
    }, { inThread: true })).join('')}</div>` : '');
  const btn = $('#imp-go');
  btn.disabled = !list.length;
  btn.textContent = list.length ? `${nf(list.length)}개 가져오기` : '가져올 글이 없습니다';
}

export async function importProfile(m) {
  const f = IMP.files || {};
  const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
  const up = async (entry, kind, max) => {
    if (!entry) return '';
    const ext = (entry.name.split('.').pop() || '').toLowerCase();
    if (!types[ext]) return '';
    const file = new File([entry.data], kind + '.' + ext, { type: types[ext] });
    return call('apiUploadImage', S.token, await readImage(file, max), kind);
  };
  let avatarUrl = S.me.avatarUrl, headerUrl = S.me.headerUrl;
  try {
    avatarUrl = (await up(f.avatar, 'avatar', 480)) || avatarUrl;
    headerUrl = (await up(f.header, 'header', 1600)) || headerUrl;
  } catch (e) {
    if (isAuthErr(e)) throw e;
    toastBad('이미지는 가져오지 못했습니다. ' + errMsg(e));
  }
  const me = await call('apiUpdateProfile', S.token, {
    displayName: (m.prof.name || S.me.displayName).replace(/\s+/g, ' ').trim().slice(0, 30) || S.me.displayName,
    bio: (m.prof.bio || '').slice(0, 300),
    // 마스토돈에 프로필 항목이 없으면 보내지 않아 지금 것을 그대로 둡니다
    fields: m.prof.fields && m.prof.fields.length ? m.prof.fields : undefined,
    avatarUrl, headerUrl, color: S.me.color,
  });
  S.me = me;
  S.users.set(me.id, me);
  S.usersSig = '';
  setStrands();
  renderPresence();
}
