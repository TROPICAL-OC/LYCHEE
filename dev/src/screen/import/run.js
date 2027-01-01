// 가져오기 실행: 이미지와 글 올리기
import { expired } from '../app/auth.js';
import { forgetArchive } from '../archive/imported.js';
import { readPostImage, uploadPostImage } from '../compose/image-upload.js';
import { CFG } from '../core/config.js';
import { $ } from '../core/dom.js';
import { call, errMsg, isAuthErr } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc, nf } from '../core/text.js';
import { handleErr } from '../core/ui.js';
import { resetFeedLists } from '../feed/more.js';
import { scanTar, scanZip } from './files.js';
import { composeImported, IMP, mediaArchKey } from './model.js';
import { importProfile } from './options.js';
import { mediaOn } from '../post/media.js';

/** 가져오기 화면(GitHub판): 지금까지 가져온 글 수와 '내가 가져온 글 삭제' */
export async function loadImportCount() {
  const box = $('#imp-count');
  if (!box) return;
  try {
    const r = await call('apiImportCount', S.token);
    S.impCount = r;
    if (!$('#imp-count')) return;
    box.innerHTML = r.posts
      ? `<p class="hint-line">지금까지 가져온 글 ${nf(r.posts)}개(내 글 ${nf(r.mine)}개)</p>` +
        (r.mine ? `<p class="arch-clear"><button type="button" class="link-btn" data-act="clear-import">내가 가져온 글 ${nf(r.mine)}개 삭제</button></p>` : '')
      : '';
  } catch (e) { handleErr(e, true); }
}

/** 가져오기 설정의 ‘이미지도 가져오기’ */
export function importImagesHTML(m) {
  const n = m.posts.reduce((a, p) => a + (p.pics ? p.pics.length : 0), 0);
  if (!n || !mediaOn()) return '';
  const arch = (IMP.src || []).some(f => !/\.(json|js)$/i.test(f.name));
  const where = S.media.store === 'r2' ? 'Cloudflare R2' : '구글 드라이브';
  const note = !S.media.store ? '이미지를 업로드하려면 설정에서 구글 도우미를 먼저 연결하세요.'
    : !arch ? (m.kind === 'x' ? '압축을 푼 tweets.js로는 이미지를 가져올 수 없습니다. 받은 zip 파일을 선택하세요.' : '압축을 푼 outbox.json으로는 이미지를 가져올 수 없습니다. 아카이브 파일(tar.gz·zip)을 선택하세요.')
    : `이미지 ${nf(n)}장을 ${where}에 업로드합니다. 이미 가져온 글의 이미지는 건너뛰며, 이미지가 많으면 시간이 걸립니다.`;
  const on = S.media.store && arch;
  return `<label class="check"><input type="checkbox" name="images"${on ? ' checked' : ' disabled'}><span>이미지도 가져오기 <small>${esc(note)}</small></span></label>`;
}
/**
 * 아카이브를 한 번 더 읽으며 필요한 이미지만 하나씩 꺼내 줄이고 올립니다(한 번에 3개까지 나란히).
 * need: 경로 → 첨부 정보. 돌려주는 값: { map: 경로 → { u, w, h }, failed }
 */
async function importImages(need, onProgress) {
  const map = new Map(), started = new Set(), inflight = new Set();
  const base = new Map();
  need.forEach((_, key) => base.set(key.split('/').pop(), key));
  const keyOf = name => { const k = mediaArchKey(name); return need.has(k) ? k : base.get(k.split('/').pop()) || ''; };
  const types = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
  let done = 0, fatal = null;
  const handle = async (key, name, data) => {
    try {
      const ext = (name.split('.').pop() || '').toLowerCase();
      const img = await readPostImage(new File([data], name.split('/').pop(), { type: types[ext] || '' }));
      map.set(key, { u: await uploadPostImage(img, 'import'), w: img.w, h: img.h });
    } catch (e) {
      if (isAuthErr(e) || /너무 많습니다/.test(errMsg(e))) fatal = fatal || e; // 로그인이 풀렸거나 한도에 걸리면 멈춤
      console.warn('이미지 가져오기', name, e);
    }
    if (onProgress) onProgress(++done, need.size);
  };
  const onFile = async (name, data) => {
    if (fatal) throw fatal;
    const key = keyOf(name);
    if (!key || started.has(key)) return;
    started.add(key);
    const t = handle(key, name, data).finally(() => inflight.delete(t));
    inflight.add(t);
    if (inflight.size >= 3) await Promise.race(inflight);
  };
  const want = name => !!keyOf(name);
  for (const f of IMP.src || []) {
    if (/\.(json|js)$/i.test(f.name)) continue;
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) await scanZip(f, want, onFile);
    else {
      let stream = f.stream();
      if (head[0] === 0x1f && head[1] === 0x8b) stream = stream.pipeThrough(new DecompressionStream('gzip'));
      await scanTar(stream, want, null, onFile);
    }
  }
  await Promise.all(inflight);
  if (fatal) throw fatal;
  return { map, failed: need.size - map.size };
}

export async function runImport(btn) {
  const m = IMP.model, list = IMP.selected, opt = IMP.opt;
  if (!m || !list || !list.length) return;
  const prog = $('#imp-progress'), out = $('#imp-result');
  btn.disabled = true;
  prog.hidden = false;
  prog.max = list.length;
  prog.value = 0;
  out.textContent = '';
  let added = 0, skipped = 0, moved = 0, media = new Map(), missed = 0;
  const meta = { actorUri: m.actorUri, au: opt.au || 0, src: m.kind === 'x' ? 'x' : 'masto' };
  if (opt.npc) { meta.npc = { id: opt.npc }; meta.npcMove = opt.npcMove; }
  const send = chunk => call('apiImportMastodon', S.token, meta, chunk).then(x => { forgetArchive(); return x; });
  // 서버로는 글에 필요한 값만(가져온 이미지는 주소 목록으로, 못 가져온 이미지는 [이미지] 표시로)
  const pack = x => {
    const done = new Set((x.src.pics || []).filter(pc => media.has(pc.key)).map(pc => pc.key));
    const o = { uri: x.uri, createdAt: x.createdAt, content: done.size ? composeImported(x.src, opt, done) : x.content, cw: x.cw, replyUri: x.replyUri, mentions: x.mentions, visibility: x.visibility };
    if (done.size) o.media = x.src.pics.filter(pc => done.has(pc.key)).map(pc => Object.assign({}, media.get(pc.key), pc.alt ? { a: pc.alt } : {}));
    return o;
  };
  try {
    if (opt.profile && m.prof) { out.textContent = '프로필 변경 중…'; await importProfile(m); }
    if (opt.images && list.some(x => x.src.pics && x.src.pics.length)) {
      // 이미 들어 있는 글의 이미지는 다시 올리지 않게, 실제로 들어갈 글만 골라서
      out.textContent = '가져올 이미지를 확인하는 중…';
      const pending = new Set();
      for (let i = 0; i < list.length; i += 1000) {
        (await call('apiImportPending', S.token, list.slice(i, i + 1000).map(x => x.uri))).pending.forEach(u => pending.add(u));
      }
      const need = new Map();
      list.forEach(x => { if (pending.has(x.uri)) (x.src.pics || []).forEach(pc => need.set(pc.key, pc)); });
      if (need.size) {
        prog.max = need.size;
        prog.value = 0;
        out.textContent = `이미지 업로드 중… 0 / ${nf(need.size)}`;
        const r = await importImages(need, (k, n) => { prog.value = k; out.textContent = `이미지 업로드 중… ${nf(k)} / ${nf(n)}`; });
        media = r.map;
        missed = r.failed;
        prog.max = list.length;
        prog.value = 0;
      }
    }
    for (let i = 0; i < list.length; i += 300) {
      const chunk = list.slice(i, i + 300).map(pack);
      let r;
      try { r = await send(chunk); } catch (e) { if (isAuthErr(e)) throw e; r = await send(chunk); }
      added += r.added;
      skipped += r.skipped;
      moved += r.moved || 0;
      prog.value = Math.min(list.length, i + chunk.length);
      out.textContent = `보내는 중… ${nf(prog.value)} / ${nf(list.length)}`;
    }
    if (!opt.npc && m.likes && m.likes.length) {
      for (let i = 0; i < m.likes.length; i += 1000) {
        out.textContent = `좋아요 기록을 보내는 중… ${nf(Math.min(m.likes.length, i + 1000))} / ${nf(m.likes.length)}`;
        await call('apiImportLikes', S.token, m.likes.slice(i, i + 1000));
      }
    }
    out.textContent = '타래 연결 중…';
    const fin = await call('apiImportFinish', S.token);
    out.innerHTML = `새로 ${nf(added)}개를 가져왔습니다${skipped ? `. 이미 있던 ${nf(skipped)}개는 건너뛰었습니다` : ''}.` +
      (moved ? ` 이미 가져온 글 ${nf(moved)}개를 NPC로 변경했습니다.` : '') +
      (CFG.importFeed ? (opt.npc ? ' NPC 글로 홈에 원래 쓴 날짜 자리로 들어갔습니다.' : ' 홈과 프로필에 원래 쓴 날짜 자리로 들어갔습니다.') : ` 보관함에는 이제 타래 ${nf(fin.threads)}개가 있습니다.`) +
      (media.size ? ` 이미지 ${nf(media.size)}장을 함께 가져왔습니다.` : '') + (missed ? ` 이미지 ${nf(missed)}장은 가져오지 못해 [이미지] 표시로 남겼습니다.` : '') +
      (CFG.importFeed ? '<br><button type="button" class="btn" data-nav="home">홈에서 보기</button>' + (CFG.threadSaves ? ' <button type="button" class="btn" data-act="bulk-save">가져온 타래 보관함에 넣기</button>' : '') : '<br><button type="button" class="btn" data-nav="archive">보관함에서 보기</button>');
    if (CFG.importFeed) { resetFeedLists(); loadImportCount(); }
  } catch (e) {
    if (isAuthErr(e)) { expired(); return; }
    out.textContent = errMsg(e) + (added ? ` 그 전까지 ${nf(added)}개는 저장되었습니다. 같은 파일로 다시 가져오면 빠진 글만 이어서 저장합니다.` : '');
  } finally {
    btn.disabled = false;
    prog.hidden = true;
  }
}
