// 아카이브 파일 읽기(tar.gz, zip)
import { TD } from './model.js';

// 트위터(X) 데이터 보관 파일(zip) 안의 data/… 파일
const X_FILE = /^(tweets?|tweets?-part\d+|account|profile|like(-part\d+)?|note-tweet(-part\d+)?|twitter-circle-tweet(-part\d+)?|community-tweet(-part\d+)?)\.js$/i;
const ARCH_WANT = name => {
  const parts = String(name).replace(/^\.\//, '').split('/').filter(Boolean);
  if (!parts.length) return false;
  const base = parts[parts.length - 1];
  if (parts.length <= 3 && X_FILE.test(base)) return true;
  if (parts.length <= 4 && parts[parts.length - 2] === 'profile_media' && /\.(png|jpe?g|gif|webp)$/i.test(base)) return true;
  if (parts.length > 2) return false;
  return /^(outbox|actor|likes)\.json$/i.test(base) || /^(avatar|header)\.(png|jpe?g|gif|webp)$/i.test(base);
};

export async function readArchiveFiles(files, onProgress) {
  const raw = {};
  for (const f of files) {
    if (/\.(json|js)$/i.test(f.name)) { raw[f.name] = new Uint8Array(await f.arrayBuffer()); continue; }
    const head = new Uint8Array(await f.slice(0, 4).arrayBuffer());
    if (head[0] === 0x50 && head[1] === 0x4b) {
      Object.assign(raw, await scanZip(f, ARCH_WANT));
    } else {
      let stream = f.stream();
      if (head[0] === 0x1f && head[1] === 0x8b) {
        if (typeof DecompressionStream === 'undefined') {
          throw new Error('이 브라우저는 압축 파일을 바로 읽을 수 없습니다. 압축을 풀고 outbox.json과 actor.json을 선택해 주세요.');
        }
        stream = stream.pipeThrough(new DecompressionStream('gzip'));
      }
      Object.assign(raw, await scanTar(stream, ARCH_WANT, onProgress));
    }
  }
  const pick = re => {
    const keys = Object.keys(raw).filter(k => re.test(k.split('/').pop())).sort((a, b) => a.length - b.length);
    return keys.length ? { name: keys[0], data: raw[keys[0]] } : null;
  };
  const names = Object.keys(raw);
  if (names.some(k => /^(tweets?|tweets?-part\d+)\.js$/i.test(k.split('/').pop()))) {
    // 트위터: 파일 이름별로 모두(나뉜 파일 tweets-part1.js 등 포함)
    const all = re => names.filter(k => re.test(k.split('/').pop())).sort().map(k => raw[k]);
    const one = re => all(re)[0] || null;
    return {
      kind: 'x', tweets: all(/^(tweets?|tweets?-part\d+)\.js$/i), account: one(/^account\.js$/i), profile: one(/^profile\.js$/i),
      likes: all(/^like(-part\d+)?\.js$/i), notes: all(/^note-tweet(-part\d+)?\.js$/i),
      circle: all(/^twitter-circle-tweet(-part\d+)?\.js$/i), community: all(/^community-tweet(-part\d+)?\.js$/i),
      media: names.filter(k => k.split('/').slice(-2)[0] === 'profile_media').map(k => ({ name: k, data: raw[k] })),
    };
  }
  const o = pick(/^outbox\.json$/i), a = pick(/^actor\.json$/i), lk = pick(/^likes\.json$/i);
  return { kind: 'masto', outbox: o && o.data, actor: a && a.data, likes: lk && lk.data, avatar: pick(/^avatar\./i), header: pick(/^header\./i) };
}

function tarStr(h, a, n) {
  const s = TD.decode(h.subarray(a, a + n));
  const i = s.indexOf('\0');
  return i >= 0 ? s.slice(0, i) : s;
}

/**
 * tar를 앞에서부터 흘려 읽으며 필요한 파일만 메모리에 담습니다(첨부 미디어는 건너뜀).
 * onFile을 주면 담지 않고 파일마다 넘겨 줍니다(이미지 가져오기: 하나씩 올리고 다음 파일을 읽음)
 */
export async function scanTar(stream, want, onProgress, onFile) {
  const reader = stream.getReader();
  const chunks = [];
  let avail = 0, total = 0, done = false, tick = 0;
  const fill = async n => {
    while (avail < n && !done) {
      const r = await reader.read();
      if (r.done) { done = true; break; }
      chunks.push(r.value);
      avail += r.value.length;
      total += r.value.length;
      if (onProgress && total - tick > 16 * 1048576) { tick = total; onProgress(total); }
    }
    return avail >= n;
  };
  const take = n => {
    const out = new Uint8Array(n);
    let o = 0;
    while (o < n) {
      const c = chunks[0];
      const k = Math.min(c.length, n - o);
      out.set(c.subarray(0, k), o);
      o += k;
      if (k === c.length) chunks.shift(); else chunks[0] = c.subarray(k);
    }
    avail -= n;
    return out;
  };
  const skip = async n => {
    while (n > 0) {
      if (!avail && !(await fill(1))) return;
      const c = chunks[0];
      const k = Math.min(c.length, n);
      if (k === c.length) chunks.shift(); else chunks[0] = c.subarray(k);
      avail -= k;
      n -= k;
    }
  };
  const files = {};
  let longName = null, paxName = null, first = true;
  while (await fill(512)) {
    const h = take(512);
    if (h.every(b => b === 0)) break;
    let uns = 0, sig = 0;
    for (let i = 0; i < 512; i++) {
      const b = i >= 148 && i < 156 ? 32 : h[i];
      uns += b;
      sig += b > 127 ? b - 256 : b;
    }
    const chk = parseInt(tarStr(h, 148, 8).trim(), 8);
    if (chk !== uns && chk !== sig) {
      if (first) throw new Error('아카이브 형식을 읽지 못했습니다. 마스토돈에서 받은 .tar.gz 파일인지 확인해 주세요.');
      break;
    }
    first = false;
    let name = tarStr(h, 0, 100);
    const size = parseInt(tarStr(h, 124, 12).trim() || '0', 8) || 0;
    const type = h[156] ? String.fromCharCode(h[156]) : '0';
    if (tarStr(h, 257, 5) === 'ustar') {
      const prefix = tarStr(h, 345, 155);
      if (prefix) name = prefix + '/' + name;
    }
    const padded = Math.ceil(size / 512) * 512;
    if (type === 'L' || type === 'x') {
      if (!(await fill(padded))) break;
      const meta = TD.decode(take(padded).subarray(0, size));
      if (type === 'L') longName = meta.replace(/\0[\s\S]*$/, '');
      else { const mm = meta.match(/(?:^|\n)\d+ path=([^\n]*)\n/); if (mm) paxName = mm[1]; }
      continue;
    }
    if (longName) { name = longName; longName = null; }
    if (paxName) { name = paxName; paxName = null; }
    if ((type === '0' || type === '7') && want(name, size)) {
      if (!(await fill(padded))) { if (!onFile) files[name] = take(Math.min(avail, size)); break; }
      const data = take(padded).subarray(0, size);
      if (onFile) { await onFile(name, data); continue; }
      files[name] = data;
      const got = Object.keys(files).map(k => k.split('/').pop().split('.')[0]);
      if (['outbox', 'actor', 'avatar', 'header'].every(k => got.indexOf(k) >= 0)) break;
    } else {
      await skip(padded);
    }
  }
  if (onProgress) onProgress(total);
  reader.cancel().catch(() => {});
  return files;
}

/** zip은 끝의 목차만 읽고 필요한 파일만 꺼냅니다(onFile을 주면 하나씩 넘겨 줌) */
export async function scanZip(file, want, onFile) {
  const tailLen = Math.min(file.size, 65557);
  const tail = new Uint8Array(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip 파일을 읽지 못했습니다.');
  const tv = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let count = tv.getUint16(eocd + 10, true);
  let cdSize = tv.getUint32(eocd + 12, true);
  let cdOff = tv.getUint32(eocd + 16, true);
  const BIG = 0xffffffff;
  if (count === 0xffff || cdSize === BIG || cdOff === BIG) {
    // ZIP64(4GB가 넘거나 파일이 65535개 넘는 아카이브): 끝 목차 바로 앞의 안내(20바이트)가 64비트 목차 자리를 알려 줌
    const at = file.size - tailLen + eocd - 20;
    const loc = at >= 0 ? new DataView(await file.slice(at, at + 20).arrayBuffer()) : null;
    if (loc && loc.getUint32(0, true) === 0x07064b50) {
      const ro = Number(loc.getBigUint64(8, true));
      const rec = new DataView(await file.slice(ro, ro + 56).arrayBuffer());
      if (rec.getUint32(0, true) === 0x06064b50) {
        count = Number(rec.getBigUint64(32, true));
        cdSize = Number(rec.getBigUint64(40, true));
        cdOff = Number(rec.getBigUint64(48, true));
      }
    }
  }
  const cd = new Uint8Array(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
  const files = {};
  let p = 0;
  for (let i = 0; i < count && p + 46 <= cd.length; i++) {
    if (cv.getUint32(p, true) !== 0x02014b50) break;
    const method = cv.getUint16(p + 10, true);
    let csize = cv.getUint32(p + 20, true);
    let usize = cv.getUint32(p + 24, true);
    const nlen = cv.getUint16(p + 28, true), xlen = cv.getUint16(p + 30, true), clen = cv.getUint16(p + 32, true);
    let lho = cv.getUint32(p + 42, true);
    const name = TD.decode(cd.subarray(p + 46, p + 46 + nlen));
    if (csize === BIG || usize === BIG || lho === BIG) {
      // ZIP64 덧붙임 칸(0x0001): 넘친 값만 이 순서로 8바이트씩
      for (let e = p + 46 + nlen, end = e + xlen; e + 4 <= end;) {
        const tag = cv.getUint16(e, true), sz = cv.getUint16(e + 2, true);
        if (tag === 1) {
          let o = e + 4;
          if (usize === BIG) { usize = Number(cv.getBigUint64(o, true)); o += 8; }
          if (csize === BIG) { csize = Number(cv.getBigUint64(o, true)); o += 8; }
          if (lho === BIG) lho = Number(cv.getBigUint64(o, true));
          break;
        }
        e += 4 + sz;
      }
    }
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/') || !want(name, usize)) continue;
    const lh = new DataView(await file.slice(lho, lho + 30).arrayBuffer());
    const start = lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
    const blob = file.slice(start, start + csize);
    let data = null;
    if (method === 0) data = new Uint8Array(await blob.arrayBuffer());
    else if (method === 8) {
      if (typeof DecompressionStream === 'undefined') throw new Error('이 브라우저는 zip을 바로 읽을 수 없습니다. 압축을 풀고 outbox.json을 선택해 주세요.');
      data = new Uint8Array(await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    }
    if (!data) continue;
    if (onFile) await onFile(name, data); else files[name] = data;
  }
  return files;
}
