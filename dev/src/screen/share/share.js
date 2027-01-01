// 글 링크 공유
import { platform } from '../app/install.js';
import { API_BASE, CF, CFG, STATIC } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { persona } from '../core/users.js';
import { applyChanges } from '../live/poll.js';
import { livePlugins } from '../plugins/runtime.js';
import { siteTitle } from '../theme/apply.js';
import { modalHead, openModal } from '../ui/modal.js';
import { bindImageSection, imageSectionHTML } from './image-entry.js';

export function copyText(text, input, msg) {
  const done = () => toast(msg || '주소를 복사했습니다.');
  const fallback = () => {
    if (!input) return;
    input.focus();
    input.select();
    try { if (document.execCommand('copy')) { done(); return; } } catch (e) { /* noop */ }
    toast('주소를 길게 눌러 복사해 주세요.');
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
  else fallback();
}

// 링크는 저장해 둔 사이트 주소(내 도메인)로 만듭니다. 열면 로그인 화면이 먼저 나오고, 로그인하면 그 글로 갑니다.
function siteBase() { return CFG.siteUrl || (STATIC ? location.origin + '/' : ''); }
function shareLink(id) {
  const base = siteBase();
  if (base) return base + '#/post/' + id;
  return (CFG.gasUrl || CFG.appUrl || '') + '?post=' + id;
}
function publicLink(p) {
  const ref = p.id + '-' + p.pubKey;
  // GitHub판: 서버가 답하는 /p/ 주소(SNS·메신저가 미리보기를 만들 수 있음). 열면 사이트의 #/p/ 화면으로 넘어갑니다
  if (CF) return API_BASE + '/p/' + ref;
  const base = siteBase();
  return base ? base + '#/p/' + ref : (CFG.gasUrl || CFG.appUrl || '') + '?p=' + ref;
}
/**
 * 공유 창에 플러그인이 더하는 것. change: 'on' | 'off' | ''
 * - share.render(box, ctx): 공개 링크 칸 안(SNS 미리보기 설정 등)
 * - share.section(box, ctx): 공개 링크 아래의 따로 된 칸. 칸 제목(h4)은 플러그인이 씁니다
 * - share.imageAction(ctx): [이미지로 공유] 화면에 더하는 단추(image-entry.js)
 */
function renderShareExtras(card, p, mine, change) {
  const slot = (host, attr, cls, tag) => (pl) => {
    let box = host.querySelector(`[${attr}="${pl.id}"]`);
    if (!box) {
      box = document.createElement(tag);
      box.className = cls;
      box.setAttribute(attr, pl.id);
      host.appendChild(box);
    }
    return box;
  };
  const run = (pl, fn, box) => {
    try {
      const r = fn(box, { post: p, mine, change: change || '' });
      if (r && typeof r.catch === 'function') r.catch(e => console.error('플러그인 공유 창 오류: ' + pl.id, e));
    } catch (e) { console.error('플러그인 공유 창 오류: ' + pl.id, e); }
  };
  const inPub = $('#pub-plugins', card), below = $('#share-sections', card);
  livePlugins().forEach(pl => {
    const sh = pl.hooks.share;
    if (!sh) return;
    if (inPub && typeof sh.render === 'function') run(pl, sh.render, slot(inPub, 'data-plugin-share', 'pl-share', 'div')(pl));
    if (below && typeof sh.section === 'function') run(pl, sh.section, slot(below, 'data-plugin-share-sec', 'share-opt pl-share-sec', 'section')(pl));
  });
}
/** 공유 창: 로그인한 사람만 여는 링크 / 글마다 켜고 끄는 공개 링크 */
export function openShare(id) {
  const p = S.posts.get(id);
  if (!p) return;
  const mine = S.me && p.userId === S.me.id;
  const send = navigator.share && platform().mobile ? '보내기' : '복사';
  openModal(modalHead('링크 공유') + `<div class="share">
      <section class="share-opt">
        <h4>로그인한 사람만</h4>
        <p class="hint-line">두 사람이 주고받을 때 사용하세요. 링크를 받아도 로그인해야 열립니다.</p>
        <div class="url-row"><input readonly id="share-login" value="${esc(shareLink(id))}" aria-label="로그인한 사람만 여는 링크"><button type="button" class="btn" data-share="share-login">${send}</button></div>
      </section>
      <section class="share-opt">
        <h4>공개 링크 <small>로그인 없이 이 글 하나만 열람</small></h4>
        ${p.priv ? '<p class="hint-line">보낸 멤버와 받는 멤버만 볼 수 있는 글이라 공개 링크를 켤 수 없습니다.</p>' : mine ? `<label class="check"><input type="checkbox" id="pub-toggle"${p.pub ? ' checked' : ''}><span>공개 링크 켜기</span></label>`
          : (p.pub ? '' : '<p class="hint-line">공개 링크는 글쓴이만 켤 수 있습니다.</p>')}
        <div id="pub-row"${p.pub ? '' : ' hidden'}>
          <div class="url-row"><input readonly id="share-pub" value="${p.pub ? esc(publicLink(p)) : ''}" aria-label="공개 링크"><button type="button" class="btn" data-share="share-pub">${send}</button></div>
          <p class="hint-line">링크를 아는 누구나 로그인 없이 이 글 하나를 열람할 수 있습니다. 타래의 다른 글은 표시되지 않습니다. 끄면 링크가 바로 차단되며, 다시 켜면 새 링크가 만들어집니다.</p>
        </div>
        <div id="pub-plugins"></div>
      </section>
      ${imageSectionHTML(p)}
      <div id="share-sections"></div>
    </div>`, card => {
    renderShareExtras(card, p, mine, '');
    bindImageSection(card, id);
    card.querySelector('.share').addEventListener('click', e => {
      const b = e.target.closest('[data-share]');
      if (b) sendLink($('#' + b.dataset.share, card).value, p);
    });
    const tg = $('#pub-toggle', card);
    if (tg) tg.addEventListener('change', async () => {
      tg.disabled = true;
      try {
        const np = await call('apiSetPublic', S.token, id, tg.checked);
        applyChanges([], [np]);
        $('#pub-row', card).hidden = !np.pub;
        $('#share-pub', card).value = np.pub ? publicLink(np) : '';
        renderShareExtras(card, np, mine, np.pub ? 'on' : 'off');
        toast(np.pub ? '공개 링크를 켰습니다. 링크를 아는 사람은 로그인 없이 이 글을 열람할 수 있습니다.' : '공개 링크를 껐습니다. 이전 링크는 더 이상 열리지 않습니다.');
      } catch (ex) {
        tg.checked = !tg.checked;
        handleErr(ex);
      } finally { tg.disabled = false; }
    });
  });
}
async function sendLink(url, p) {
  if (!url) return;
  const who = p ? persona(p.userId, p.au).displayName : '';
  if (navigator.share && platform().mobile) {
    try {
      await navigator.share({ title: siteTitle(), text: who ? `${who} 님의 글` : '', url });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return; // 공유 창을 닫음
    }
  }
  copyLink(url);
}
async function copyLink(url) {
  const done = () => toast(/#\/p\/|\?p=|\/p\/\d/.test(url) ? '공개 링크를 복사했습니다. 링크를 아는 누구나 이 글을 열람할 수 있습니다.' : '링크를 복사했습니다. 로그인한 사람만 열람할 수 있습니다.');
  try { await navigator.clipboard.writeText(url); done(); return; } catch (e) { /* 아래 방법으로 */ }
  const ta = document.createElement('textarea');
  ta.value = url;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  ta.remove();
  if (ok) { done(); return; }
  openModal(modalHead('링크 공유') + `<div class="install"><p class="lead">아래 링크를 길게 눌러 복사하세요. 로그인한 사람만 열람할 수 있습니다.</p>
      <div class="url-row"><input id="share-url" readonly value="${esc(url)}" aria-label="글 링크"></div></div>`, card => {
    const i = $('#share-url', card);
    i.focus();
    i.select();
  });
}
