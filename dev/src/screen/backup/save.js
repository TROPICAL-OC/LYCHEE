// 내보내기: 이미지까지 묶어 저장
import { buildExport } from './export.js';
import { makeZip } from './zip.js';
import { auList } from '../core/aus.js';
import { API_BASE, CF } from '../core/config.js';
import { $ } from '../core/dom.js';
import { download, downloadBlob } from '../core/download.js';
import { call } from '../core/rpc.js';
import { S } from '../core/state.js';
import { esc } from '../core/text.js';
import { handleErr, toast } from '../core/ui.js';
import { mediaUrl } from '../post/media.js';
import { threadPosts } from '../view/thread.js';

/** 이미지 파일 받기: R2는 이 사이트 서버에서 바로, 드라이브는 서버가 대신 받아 넘김(다른 사이트 화면이 바로 읽지 못하게 막혀 있을 수 있어서) */
export async function fetchMediaBytes(m) {
  const u = String(m.u || '');
  const r = u.indexOf('r2:') === 0
    ? await fetch(mediaUrl(m), { credentials: 'omit' })
    : await fetch(API_BASE + '/media/proxy', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: S.token, url: u }) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const type = (r.headers.get('content-type') || '').toLowerCase();
  const ext = /png/.test(type) ? 'png' : /gif/.test(type) ? 'gif' : /webp/.test(type) ? 'webp' : 'jpg';
  return { data: new Uint8Array(await r.arrayBuffer()), ext };
}
/** 일을 n개씩 나란히 */
async function pool(list, n, fn) {
  let i = 0;
  const run = async () => { while (i < list.length) { const x = list[i++]; await fn(x); } };
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, run));
}
/**
 * 내려받기: 이미지가 있으면 글 파일과 이미지를 zip 하나로(파일 안의 이미지 자리는 images/번호-순서.확장자).
 * 받지 못한 이미지는 원래 주소로 남깁니다. 돌려주는 값: { name, zip, got, failed }
 */
async function saveExport(fmt, data, opts, onProgress) {
  const list = [];
  data.posts.filter(p => !p.deleted).forEach(p => (p.media || []).forEach((m, i) => list.push({ p, i, m })));
  if (!list.length || !CF) {
    const f = buildExport(fmt, data, opts);
    download(f.name, f.content, f.mime);
    return { name: f.name, zip: false, got: 0, failed: 0 };
  }
  const got = new Map(), files = [];
  let k = 0, failed = 0;
  await pool(list, 4, async x => {
    try {
      const r = await fetchMediaBytes(x.m);
      const path = `images/${x.p.id}-${x.i + 1}.${r.ext}`;
      got.set(x.p.id + ':' + x.i, path);
      files.push({ name: path, data: r.data });
    } catch (e) { failed++; }
    if (onProgress) onProgress(++k, list.length);
  });
  const f = buildExport(fmt, data, Object.assign({}, opts, { ref: (p, i) => got.get(p.id + ':' + i) }));
  files.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const text = new TextEncoder().encode((f.mime === 'text/csv' ? '\ufeff' : '') + f.content);
  const name = f.name.replace(/\.[^.]+$/, '') + '.zip';
  downloadBlob(name, makeZip([{ name: f.name, data: text }].concat(files)));
  return { name, zip: true, got: files.length, failed };
}
function exportNote(r, n) {
  if (!r.zip) return `${r.name} 내려받기를 시작했습니다. 글 ${n}개.`;
  return `${r.name} 내려받기를 시작했습니다. 글 ${n}개, 이미지 ${r.got}장.` + (r.failed ? ` 받지 못한 이미지 ${r.failed}장은 원래 주소로 남겼습니다.` : '');
}

export async function doExport(fmt, to, btn) {
  const out = $('#export-result');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = '준비 중…';
  try {
    const data = await call('apiExport', S.token);
    const pics = data.posts.some(p => !p.deleted && p.media && p.media.length);
    if (to === 'drive') {
      const file = buildExport(fmt, data);
      const r = await call('apiSaveBackupFile', S.token, file.name, file.content, file.mime);
      out.innerHTML = `드라이브에 저장했습니다: <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a>` +
        (pics ? ' 이미지는 주소로 들어갑니다. 이미지 파일까지 받으려면 ‘내려받기’를 이용하세요.' : '');
    } else {
      const r = await saveExport(fmt, data, {}, (k, n) => { btn.textContent = `이미지 받는 중 ${k}/${n}`; });
      out.textContent = exportNote(r, data.posts.length);
    }
  } catch (e) {
    handleErr(e);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

export async function exportThread(fmt) {
  if (!S.thread) return;
  const posts = threadPosts().filter(p => !p.deleted);
  const data = { users: Array.from(S.users.values()), aus: auList(), posts };
  try {
    const r = await saveExport(fmt, data, { label: '타래 ' + S.thread.rootId }, (k, n) => { if (k === 1 || k === n) toast(`이미지 받는 중 ${k}/${n}`); });
    toast(r.zip ? exportNote(r, posts.length) : '내려받기를 시작했습니다.');
  } catch (e) { handleErr(e); }
}
