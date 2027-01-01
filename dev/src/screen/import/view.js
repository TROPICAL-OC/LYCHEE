// 가져오기 화면
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { errMsg } from '../core/rpc.js';
import { nf } from '../core/text.js';
import { readArchiveFiles } from './files.js';
import { parseOutbox } from './mastodon.js';
import { IMP, TD } from './model.js';
import { renderImportOptions } from './options.js';
import { loadImportCount } from './run.js';
import { parseTwitter } from './twitter.js';

export function renderImport(el) {
  el.innerHTML = `<div class="page">
    ${CFG.importFeed
    ? '<p class="lead">마스토돈이나 트위터(X)에서 받은 아카이브 파일을 선택하면 <b>내 글</b>을 이 계정의 글로 가져와 홈과 프로필에 원래 쓴 날짜 순서대로 넣습니다. 마스토돈의 ‘멘션한 사람만’ 공개한 글(DM)은 당사자(가져온 사람과 그 글에서 멘션된 멤버)에게만 보입니다. 상대도 자신의 계정으로 로그인해 자신의 아카이브를 가져오면, 두 사람이 주고받은 답글이 하나의 타래로 이어집니다. 누가 먼저 가져와도 괜찮습니다.</p>'
    : '<p class="lead">마스토돈이나 트위터(X)에서 받은 아카이브 파일을 선택하면 <b>내 글</b>을 이 계정의 보관함으로 가져옵니다. 마스토돈의 ‘멘션한 사람만’ 공개한 글(DM)은 당사자(가져온 사람과 그 글에서 멘션된 멤버)에게만 보입니다. 상대도 자신의 계정으로 로그인해 자신의 아카이브를 가져오면, 두 사람이 주고받은 답글이 하나의 타래로 이어집니다. 누가 먼저 가져와도 괜찮습니다.</p>'}
    <ul class="imp-how">
      <li><b>마스토돈</b>: 설정의 ‘가져오기 및 내보내기 → 데이터 내보내기’에서 요청해 받는 <b>.tar.gz</b> 파일. 압축을 풀었다면 <b>outbox.json</b>과 <b>actor.json</b>을 함께 선택해도 됩니다.</li>
      <li><b>트위터(X)</b>: ‘설정 및 개인정보 → 내 계정 → 데이터 아카이브 다운로드’에서 요청해 받는 <b>.zip</b> 파일. 압축을 풀었다면 data 폴더의 <b>tweets.js</b>와 <b>account.js</b>를 함께 선택해도 됩니다(이미지는 zip 파일로만 가져올 수 있습니다).</li>
    </ul>
    <p class="lead">파일은 이 브라우저 안에서만 읽고 선택한 글만 보내며, 사이트에는 암호화하여 저장합니다.</p>
    <label class="drop">
      <input type="file" id="imp-file" multiple accept=".gz,.tgz,.tar,.zip,.json,.js,application/gzip,application/x-gzip,application/zip,application/json,text/javascript,application/javascript">
      <span class="btn btn-primary">아카이브 파일 선택</span>
      <span class="drop-hint" id="imp-file-name">tar.gz, zip, outbox.json 또는 tweets.js</span>
    </label>
    <p class="result" id="imp-status" role="status"></p>
    <div id="imp-options"></div>
    ${CFG.importFeed ? '<div id="imp-count"></div>' : ''}
  </div>`;
  $('#imp-file').addEventListener('change', e => onImportFiles(Array.from(e.target.files || [])));
  if (IMP.model) renderImportOptions();
  if (CFG.importFeed) loadImportCount();
}

async function onImportFiles(files) {
  if (!files.length) return;
  const status = $('#imp-status');
  $('#imp-options').innerHTML = '';
  IMP.model = null;
  $('#imp-file-name').textContent = files.map(f => f.name).join(', ');
  status.textContent = '파일을 읽는 중…';
  try {
    const found = await readArchiveFiles(files, bytes => {
      if ($('#imp-status')) $('#imp-status').textContent = `파일을 읽는 중… ${nf(Math.round(bytes / 1048576))}MB`;
    });
    if (found.kind === 'x') {
      const model = parseTwitter(found);
      if (!model.posts.length) throw new Error('가져올 트윗이 없습니다. 리트윗만 있거나 빈 아카이브입니다.');
      if (!CFG.likes) model.likes = [];
      IMP.model = model;
      IMP.files = { avatar: model.avatar, header: model.header };
      IMP.src = files;
      status.textContent = '';
      renderImportOptions();
      return;
    }
    if (!found.outbox) throw new Error('가져올 기록을 찾지 못했습니다. 마스토돈에서 받은 아카이브(tar.gz)나 트위터에서 받은 데이터 보관 파일(zip)이 맞는지 확인해 주세요.');
    let outbox, actor = null;
    try { outbox = JSON.parse(TD.decode(found.outbox)); } catch (e) { throw new Error('outbox.json을 읽지 못했습니다. 파일이 손상되었을 수 있습니다.'); }
    try { if (found.actor) actor = JSON.parse(TD.decode(found.actor)); } catch (e) { actor = null; }
    const model = parseOutbox(outbox, actor);
    model.kind = 'masto';
    if (!model.actorUri) throw new Error('어느 계정의 아카이브인지 알 수 없습니다. actor.json도 함께 선택해 주세요.');
    if (!model.posts.length) throw new Error('가져올 글이 없습니다. 부스트만 있거나 빈 아카이브입니다.');
    // 좋아요(likes.json): 내가 좋아요를 누른 글 주소. 가져온 상대 글이면 마음으로 바꿉니다
    model.likes = [];
    if (CFG.likes && found.likes) {
      try {
        const lj = JSON.parse(TD.decode(found.likes));
        const items = Array.isArray(lj.orderedItems) ? lj.orderedItems : [];
        model.likes = Array.from(new Set(items.map(x => (typeof x === 'string' ? x : x && (x.id || x.object))).filter(u => typeof u === 'string' && /^https?:\/\//.test(u))));
      } catch (e) { model.likes = []; }
    }
    IMP.model = model;
    IMP.files = found;
    IMP.src = files; // 이미지를 가져올 때 아카이브를 한 번 더 읽습니다
    status.textContent = '';
    renderImportOptions();
  } catch (e) {
    console.warn(e);
    status.textContent = errMsg(e);
  }
}
