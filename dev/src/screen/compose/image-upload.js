// 글 이미지 줄이기와 올리기
import { API_BASE } from '../core/config.js';
import { call, helperPost } from '../core/rpc.js';
import { S } from '../core/state.js';
import { mediaMax } from '../post/media.js';

// 이미지 파일은 구글 드라이브(도우미) 또는 Cloudflare R2에 그대로 올리고, 글에는 주소 목록만 붙입니다.
// 주소 목록은 서버에서 글처럼 암호화하지만, 이미지 파일 자체는 암호화하지 않습니다.
const MEDIA_DIM = 2048;              // 긴 쪽 최대 픽셀
const MEDIA_BYTES = 3.9 * 1048576;   // 서버·도우미 한도(4MB)보다 조금 작게
const GIF_BYTES = 3.5 * 1048576;

export function loadImageEl(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('이미지를 읽지 못했습니다.')); };
    img.src = url;
  });
}
export function canvasBlob(c, type, q) {
  return new Promise(resolve => c.toBlob(b => resolve(b), type, q));
}
/** 그림판에 투명한 점이 하나라도 있는지. 없으면 PNG 대신 JPEG로 저장합니다(화면 캡처 같은 PNG는 보통 몇 배 작아짐) */
/**
 * 큰 그림을 w×h 캔버스로 줄입니다. 한 번에 크게 줄이면 브라우저가 픽셀을 건너뛰어 가는 선이 끊겨 보이므로
 * 반씩 여러 번 줄인 뒤 마지막에 맞춥니다. crop = [sx, sy, sw, sh](원본에서 쓸 부분, 없으면 전체)
 * 다른 사이트의 이미지(교차 출처)도 그릴 수 있습니다(그 캔버스는 읽을 수 없고 보여 주기만 함)
 */
export function scaleDown(src, w, h, crop) {
  let [sx, sy, sw, sh] = crop || [0, 0, src.naturalWidth || src.width, src.naturalHeight || src.height];
  let cur = src;
  const pen = c => { const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; return g; };
  while (sw >= w * 2 && sh >= h * 2) {
    const c = document.createElement('canvas');
    c.width = Math.max(w, Math.round(sw / 2));
    c.height = Math.max(h, Math.round(sh / 2));
    pen(c).drawImage(cur, sx, sy, sw, sh, 0, 0, c.width, c.height);
    cur = c; sx = 0; sy = 0; sw = c.width; sh = c.height;
  }
  // 남은 배율이 1~2배면 그대로 줄여도 픽셀을 건너뛰므로, 목표의 두 배로 늘렸다가 반으로(아이폰 캔버스 한도 1600만 화소 안에서만)
  if ((sw > w * 1.05 || sh > h * 1.05) && w * h * 4 <= 16e6) {
    const c = document.createElement('canvas');
    c.width = w * 2; c.height = h * 2;
    pen(c).drawImage(cur, sx, sy, sw, sh, 0, 0, c.width, c.height);
    cur = c; sx = 0; sy = 0; sw = c.width; sh = c.height;
  }
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  pen(out).drawImage(cur, sx, sy, sw, sh, 0, 0, w, h);
  return out;
}
export function hasAlpha(c) {
  try {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
    return false;
  } catch (e) { return true; } // 읽을 수 없으면 원래대로(PNG)
}
/** 긴 쪽 2048px까지 줄이고 4MB 안으로. 투명한 부분이 있는 PNG·WEBP는 투명을 살리고(없으면 JPEG로), GIF는 움직임을 살려 그대로(GIF에는 위치 정보가 없음) */
export async function readPostImage(file) {
  const type = String(file.type || '').toLowerCase();
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new Error('jpg, png, webp, gif 이미지만 업로드할 수 있습니다.');
  const img = await loadImageEl(file);
  const W = img.naturalWidth, H = img.naturalHeight;
  if (type === 'image/gif') {
    if (file.size > GIF_BYTES) throw new Error('GIF는 3.5MB 이하만 업로드할 수 있습니다.');
    return { blob: file, type, w: W, h: H };
  }
  // 언제나 새로 그려서 저장합니다: 사진에 든 촬영 위치(GPS) 같은 정보가 함께 올라가지 않게
  let alpha = type !== 'image/jpeg';
  let scale = Math.min(1, MEDIA_DIM / Math.max(W, H));
  let out = alpha ? 'image/png' : 'image/jpeg';
  for (let k = 0; k < 8; k++) {
    const c = scaleDown(img, Math.max(1, Math.round(W * scale)), Math.max(1, Math.round(H * scale)));
    if (k === 0 && alpha && !hasAlpha(c)) { alpha = false; out = 'image/jpeg'; }
    let b = await canvasBlob(c, out, 0.88);
    // 투명한 이미지가 PNG로 너무 크면 WEBP로(지원하는 브라우저만)
    if (b && b.size > MEDIA_BYTES && out === 'image/png') {
      const w = await canvasBlob(c, 'image/webp', 0.9);
      if (w && w.type === 'image/webp' && w.size < b.size) { b = w; out = 'image/webp'; }
    }
    if (b && b.size <= MEDIA_BYTES) return { blob: b, type: b.type || out, w: c.width, h: c.height };
    scale *= 0.8;
  }
  throw new Error('이미지가 너무 커서 줄이지 못했습니다.');
}
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result);
    fr.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    fr.readAsDataURL(blob);
  });
}
// 드라이브 허가증은 한 번에 여러 장 받아 두고 하나씩 씁니다(10분 안에 써야 함)
const TICKETS = { post: [], import: [] };
async function nextTicket(purpose) {
  const box = TICKETS[purpose] || (TICKETS[purpose] = []);
  while (box.length && Date.now() - box[0].got > 8 * 60e3) box.shift();
  if (!box.length) {
    const r = await call('apiMediaTickets', S.token, purpose === 'import' ? 20 : mediaMax(), purpose);
    const got = Date.now();
    r.tickets.forEach(t => box.push(Object.assign({ got }, t)));
  }
  return box.shift();
}
/** 이미지 하나 올리기 → 글에 붙일 주소(드라이브: https://lh3…, R2: r2:m/…) */
export async function uploadPostImage(img, purpose) {
  if (!S.media) throw new Error('NetworkError: 서버 정보를 아직 받지 못함'); // 저장해 둔 화면으로 막 연 참
  const store = S.media && S.media.store;
  if (store === 'r2') {
    const r = await fetch(API_BASE + '/media/upload?purpose=' + (purpose === 'import' ? 'import' : 'post'), {
      method: 'POST', headers: { 'X-Token': S.token, 'Content-Type': img.type }, body: img.blob, credentials: 'omit', cache: 'no-store',
    }).catch(() => { throw new Error('NetworkError: Failed to fetch'); });
    const j = await r.json().catch(() => null);
    if (!j) throw new Error('서버 응답을 읽지 못했습니다.');
    if (!j.ok) throw new Error(j.error || '이미지를 업로드하지 못했습니다.');
    return j.value.u;
  }
  if (store === 'drive') {
    const t = await nextTicket(purpose === 'import' ? 'import' : 'post');
    const j = await helperPost(t, { image: await blobToDataUrl(img.blob) }, true);
    // 새 도우미는 영수증을 줍니다: 서버에 기록해 두면 글을 지우거나 사진을 뺄 때 드라이브에서도 정리됩니다.
    // 기록이 끝난 뒤에 글에 붙여야 하므로 기다립니다(기록하지 못해도 글쓰기는 그대로 됨)
    if (j.receipt) await call('apiMediaRegister', S.token, [{ u: j.value, rc: j.receipt }]).catch(() => {});
    return j.value;
  }
  throw new Error('이미지를 업로드하려면 설정에서 구글 도우미를 먼저 연결하세요.');
}
