// 글을 이미지로 그리기: 타래 읽기·글 공유 창의 [이미지로 공유]와 SNS 미리보기 카드(플러그인의 api.shareImage)
import { S } from '../core/state.js';
import { clock, fmtDate } from '../core/time.js';
import { $ } from '../core/dom.js';
import { pluginLoadImage } from '../plugins/runtime.js';

export const RATIOS = {
  square: { w: 1080, h: 1080, label: '정사각', note: '1:1' },
  portrait: { w: 1080, h: 1350, label: '세로', note: '4:5' },
  story: { w: 1080, h: 1920, label: '스토리', note: '9:16' },
  wide: { w: 1200, h: 630, label: 'SNS 카드', note: '1.91:1' },
};
export const MAX_PAGES = 10;
const SIZE_K = [0.038, 0.045, 0.053, 0.062, 0.072]; // 글자 크기 1~5(그림 폭에 대한 비율)

// ── 색·이미지 도우미 ──
function hexRgb(h) { const n = parseInt(String(h || '#000000').slice(1), 16) || 0; return [n >> 16, (n >> 8) & 255, n & 255]; }
/** 배경에 잘 보이는 글자색 */
function inkFor(hex) {
  const [r, g, b] = hexRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? '#231f22' : '#fbf8f3';
}
const sizeOf = img => [img.naturalWidth || img.width || 1, img.naturalHeight || img.height || 1];
const imgCache = new Map();
/** 그림판에 그릴 이미지. 못 불러오면 null */
export function loadImg(url) {
  if (!url) return Promise.resolve(null);
  if (!imgCache.has(url)) imgCache.set(url, pluginLoadImage(url).catch(() => null));
  return imgCache.get(url);
}
/** 꾸미기에서 정한 로고. 없으면 기본 그림. 불러오지 못하면 null */
async function siteLogo() {
  const url = S.brand && S.brand.logo;
  if (url) return loadImg(url);
  const m = $('#mark');
  if (!m) return null;
  const box = m.getAttribute('viewBox'), [, , w, h] = box.split(' ');
  const img = new Image();
  img.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w}" height="${h}">${m.innerHTML}</svg>`);
  return img.decode().then(() => img, () => null);
}
function drawCover(g, img, x, y, w, h) {
  const [iw, ih] = sizeOf(img), k = Math.max(w / iw, h / ih);
  g.drawImage(img, x + (w - iw * k) / 2, y + (h - ih * k) / 2, iw * k, ih * k);
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
/** 쓰는 글꼴. 웹 글꼴은 쓰는 글자의 조각만 받으므로 그릴 글자로 미리 불러 둠(늦으면 있는 글꼴로) */
async function fontsFor(o) {
  const css = getComputedStyle(document.documentElement);
  const v = k => css.getPropertyValue('--font-' + k).trim();
  const f = { body: v('body') || 'serif', ui: v('ui') || 'sans-serif', display: v('display') || v('body') || 'serif' };
  const text = o.items.map(it => it.paras.map(r => r.map(x => x.t).join('')).join('')).join('') || '가';
  const small = o.items.map(it => it.name).join('') + [o.title, o.auName, o.site, o.label].join('') + '0123456789.:― ';
  const fam = f[o.font] || f.body;
  const want = [[`400 44px ${fam}`, text], [`600 40px ${f.ui}`, small], [`400 40px ${f.ui}`, small], [`500 40px ${f.ui}`, small], [`700 44px ${f.display}`, '“']];
  if (o.items.some(it => it.paras.some(r => r.some(x => x.b)))) want.push([`700 44px ${fam}`, text]);
  await Promise.race([
    Promise.all(want.map(([font, t]) => document.fonts.load(font, t).catch(() => null))),
    new Promise(res => setTimeout(res, 4000)),
  ]).catch(() => { /* 기본 글꼴로 */ });
  return f;
}

// ── 글자 ──
/** 폭 w에 맞춰 자름(넘치면 …) */
function fitText(g, t, w) {
  if (g.measureText(t).width <= w) return t;
  const a = Array.from(t);
  while (a.length && g.measureText(a.join('') + '…').width > w) a.pop();
  return a.join('') + '…';
}
/** 글자를 줄로: 띄어쓰기에서만 바꿈(한 줄보다 긴 낱말은 가운데서). runs: [{ t, b, i, s }] */
function breakLines(g, runs, width, font) {
  const units = [];
  runs.forEach(r => {
    const f = font(r);
    (r.t.match(/\s+|[^\s]+/gu) || []).forEach(t => {
      const last = units[units.length - 1];
      const x = { t, f, s: r.s };
      // 굵게·기울임·취소선으로 나뉘어도 띄어쓰기가 없으면 한 낱말
      if (last && !last.sp && t.trim()) last.p.push(x); else units.push({ sp: !t.trim(), p: [x] });
    });
  });
  const wOf = u => u.p.reduce((n, x) => { g.font = x.f; return n + g.measureText(x.t).width; }, 0);
  const lines = [];
  let cur = [], cw = 0;
  const flush = last => {
    while (cur.length && cur[cur.length - 1].sp) cw -= cur.pop().w;
    if (cur.length) lines.push({ u: cur, w: cw, last });
    cur = []; cw = 0;
  };
  units.forEach(u => {
    u.w = wOf(u);
    if (cw + u.w > width && !u.sp && cur.length) flush(false);
    if (u.sp && !cur.length) return; // 줄 처음의 빈칸
    if (u.w > width) { // 한 줄보다 긴 낱말·주소
      u.p.forEach(x => Array.from(x.t).forEach(ch => {
        const c = { p: [{ t: ch, f: x.f, s: x.s }] };
        c.w = wOf(c);
        if (cw + c.w > width) flush(false);
        cur.push(c); cw += c.w;
      }));
      return;
    }
    cur.push(u); cw += u.w;
  });
  flush(true);
  return lines;
}
/** 잘린 곳의 마지막 줄 끝에 … */
function addEllipsis(g, line, width) {
  const f = line.u[line.u.length - 1].p[0].f;
  g.font = f;
  const w = g.measureText('…').width;
  while (line.u.length > 1 && (line.w + w > width || line.u[line.u.length - 1].sp)) line.w -= line.u.pop().w;
  line.u.push({ p: [{ t: '…', f }], w });
  line.w += w;
  line.last = true;
}

// ── 그리기. L: { g, o, f(글꼴), W, H, wide, center, pad, tx, tw, ink, nameSize, subSize, logo } ──
/** 배경: 사진은 어둡게 깔고, 색은 그대로 */
function drawBg({ g, o: { bg }, W, H }) {
  if (bg.img) {
    g.fillStyle = '#16131c';
    g.fillRect(0, 0, W, H);
    drawCover(g, bg.img, 0, 0, W, H);
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(16,13,22,0.42)');
    grad.addColorStop(1, 'rgba(16,13,22,0.62)');
    g.fillStyle = grad;
  } else g.fillStyle = bg.color;
  g.fillRect(0, 0, W, H);
}
/** 둥근 인장(사진이 없으면 색과 첫 글자) */
function drawAvatar({ g, f }, it, x, y, d) {
  g.save();
  g.beginPath();
  g.arc(x + d / 2, y + d / 2, d / 2, 0, Math.PI * 2);
  g.closePath();
  g.clip();
  if (it.avatar) drawCover(g, it.avatar, x, y, d, d);
  else {
    g.fillStyle = it.color || '#8456c2';
    g.fillRect(x, y, d, d);
    g.fillStyle = '#fff';
    g.font = `700 ${Math.round(d * 0.44)}px ${f.ui}`;
    g.textAlign = 'center';
    g.fillText(Array.from(it.name || '?')[0], x + d / 2, y + d * 0.64);
  }
  g.restore();
}
/** 작성자 한 줄: 이름 바로 옆에 흐린 글씨로 '― 날짜 시간'. 이름이 없으면 날짜·시간만. 폭이 모자라면 이름을 줄임. 돌려주는 것: 폭 */
function byline({ g, f, ink }, r, x, y, max, measure) {
  const stamp = r.stamp && r.name ? ' ― ' + r.stamp : r.stamp || '';
  const nameFont = `${r.weight} ${r.size}px ${f.ui}`, stampFont = `400 ${Math.round(r.size * 0.82)}px ${f.ui}`;
  g.font = stampFont;
  const sw = stamp ? g.measureText(stamp).width : 0;
  g.font = nameFont;
  const name = r.name ? fitText(g, r.name, max - sw) : '';
  const nw = name ? g.measureText(name).width : 0;
  if (measure) return nw + sw;
  g.textAlign = 'left';
  g.fillStyle = ink;
  g.globalAlpha = r.alpha;
  if (name) g.fillText(name, x, y);
  g.font = stampFont;
  g.globalAlpha = 0.5;
  if (stamp) g.fillText(stamp, x + nw, y);
  g.globalAlpha = 1;
  return nw + sw;
}
/** 로고 크기: 가운데 정렬이면 조금 작게 */
function logoBox({ W, center, nameSize, logo }) {
  const [iw, ih] = sizeOf(logo), k = Math.min(W * 0.24 / iw, nameSize * (center ? 1.5 : 1.9) / ih);
  return [iw * k, ih * k];
}
const siteText = o => (o.show.site !== false && o.site ? o.site : '');
/** 사이트 이름이나 로고. footH: 아래 정보의 높이, baseY: 왼쪽 정렬일 때 글자 밑줄 위치 */
function drawSite(L, footH, baseY) {
  const { g, o, f, W, H, center, pad, subSize, ink } = L;
  if (L.logo) {
    const [w, h] = logoBox(L);
    const cy = center ? (footH ? H - pad * 0.45 : H - pad - h / 2) : footH ? H - pad - footH / 2 : H - pad - h / 2;
    g.imageSmoothingQuality = 'high';
    g.drawImage(L.logo, center ? (W - w) / 2 : W - pad - w, cy - h / 2, w, h);
  } else if (siteText(o)) {
    g.fillStyle = ink;
    g.globalAlpha = 0.5;
    g.font = `500 ${subSize}px ${f.ui}`;
    g.textAlign = center ? 'center' : 'right';
    g.fillText(fitText(g, o.site, W - pad * 2), center ? W / 2 : W - pad, center ? (footH ? H - Math.round(pad * 0.42) : H - pad) : baseY);
    g.globalAlpha = 1;
  }
}
/** 아래 정보의 내용과 크기. 글이 하나면 (인장) 이름 ― 날짜 시간 / 제목·구분 이름, 여럿이면 제목·구분 이름만 */
function footOf(L) {
  const { g, o, f, W, H, center, pad, nameSize, subSize } = L;
  const it = o.items.length === 1 ? o.items[0] : null;
  const showAv = !!it && o.show.avatar !== false;
  const AV = Math.round(nameSize * 2.3), rows = [];
  const name = it && o.show.name !== false ? it.name || '' : '', stamp = it ? L.stamps[0] : '';
  if (name || stamp) rows.push({ name, stamp, size: nameSize, weight: 600, alpha: 1 });
  const sub = [o.show.title !== false && o.title, o.show.au !== false && o.auName].filter(Boolean).join(' · ');
  if (sub) rows.push(rows.length ? { name: sub, size: subSize, weight: 400, alpha: 0.66 } : { name: sub, size: nameSize, weight: 500, alpha: 1 });
  const textH = rows.reduce((h, r, i) => h + (i ? r.size * 1.35 : r.size), 0);
  const footH = Math.max(showAv ? AV : 0, textH);
  // 이름이 길면 줄임: 인장 자리와, 왼쪽 정렬일 때 오른쪽 아래의 사이트 표시 자리를 비움
  g.font = `500 ${subSize}px ${f.ui}`;
  const siteW = center ? 0 : L.logo ? logoBox(L)[0] : siteText(o) ? g.measureText(o.site).width : 0;
  const max = Math.max(nameSize * 4, W - pad * 2 - (showAv ? AV + nameSize * 0.6 : 0) - (siteW ? siteW + nameSize : 0));
  return { it, showAv, AV, rows, textH, footH, footY: H - pad - footH, max };
}
function drawFoot(L) {
  const { W, H, center, pad, nameSize, foot } = L;
  const { it, showAv, AV, rows, textH, footH, footY, max } = foot;
  const widths = rows.map(r => byline(L, r, 0, 0, max, true));
  const groupW = (showAv ? AV + (rows.length ? nameSize * 0.6 : 0) : 0) + Math.max(0, ...widths);
  let fx = center ? (W - groupW) / 2 : pad;
  if (showAv) {
    drawAvatar(L, it, fx, footY + (footH - AV) / 2, AV);
    fx += AV + nameSize * 0.6;
  }
  let ly = footY + (footH - textH) / 2, lastY = H - pad;
  rows.forEach((r, i) => {
    ly += (i ? r.size * 0.35 : 0) + r.size * 0.86;
    byline(L, r, fx, ly, max);
    lastY = ly;
    ly += r.size * 0.14;
  });
  drawSite(L, footH, lastY);
}
/** 위: 큰 따옴표 또는 딱지(열람 주의). measure면 그리지 않음. 돌려주는 것: 본문이 시작할 수 있는 위치 */
function drawHead(L, measure) {
  const { g, o, f, W, H, wide, center, pad, tx, ink, subSize } = L;
  const quoted = o.items.length === 1 && o.items[0].paras.length > 0;
  g.fillStyle = ink;
  if (o.label) {
    const ls = Math.round(subSize * 1.05);
    g.font = `600 ${ls}px ${f.ui}`;
    const lw = g.measureText(o.label).width + ls * 1.4, lh = ls * 1.9, lx = center ? (W - lw) / 2 : pad;
    if (!measure) {
      g.strokeStyle = ink;
      g.lineWidth = Math.max(2, ls * 0.08);
      roundRect(g, lx, pad, lw, lh, lh / 2);
      g.stroke();
      g.textAlign = 'left';
      g.fillText(o.label, lx + ls * 0.7, pad + lh * 0.68);
    }
    return pad + lh + ls;
  }
  if (quoted) {
    const qs = Math.round(Math.min(W, H * 1.4) * (wide ? 0.12 : 0.15));
    if (!measure) {
      g.textAlign = center ? 'center' : 'left';
      g.globalAlpha = 0.3;
      g.font = `700 ${qs}px ${f.display}`;
      g.fillText('“', tx - (center ? 0 : qs * 0.04), pad + qs * 0.72);
      g.globalAlpha = 1;
    }
    return pad + Math.round(qs * 0.62);
  }
  return pad;
}

// ── 본문: 줄로 나누고 장으로 나눔 ──
/** 본문의 줄들: { l: 줄 } 또는 { by: 글쓴이 줄 }, h: 높이, gap: 앞 간격(장 맨 위에서는 버림) */
function rowsOf(L, size) {
  const { g, o, f, tw, nameSize, stamps } = L;
  const family = f[o.font] || f.body, lh = Math.round(size * 1.62);
  const font = r => `${r.i ? 'italic ' : ''}${r.b ? 700 : 400} ${size}px ${family}`;
  const rows = [];
  o.items.forEach((it, i) => {
    let gap = i ? size * 1.1 : 0;
    if (o.items.length > 1) { // 글이 여럿이면 글마다 위에 글쓴이
      const name = o.show.name !== false ? it.name : '', av = o.show.avatar !== false ? Math.round(nameSize * 1.5) : 0;
      if (name || av || stamps[i]) {
        rows.push({ by: { name, stamp: stamps[i], size: Math.round(nameSize * 0.92), weight: 600, alpha: 1 }, it, av, h: Math.max(av, nameSize) + size * 0.35, gap, keep: true });
        gap = 0;
      }
    }
    it.paras.forEach(r => {
      if (!r.length) { gap += size * 0.6; return; }
      breakLines(g, r, tw, font).forEach(l => { rows.push({ l, h: lh, gap }); gap = 0; });
    });
  });
  return rows;
}
const heightOf = rows => rows.reduce((n, r, i) => n + r.h + (i ? r.gap : 0), 0);
/** 장으로 나눔(글쓴이 줄만 홀로 아래에 남지 않게) */
function paginate(rows, areas) {
  const sheets = [[]];
  let h = 0;
  rows.forEach((r, i) => {
    let cur = sheets[sheets.length - 1];
    const need = r.gap + r.h + (r.keep && rows[i + 1] ? rows[i + 1].h : 0);
    if (cur.length && h + need > areas[Math.min(sheets.length, 2) - 1]) { cur = []; sheets.push(cur); h = 0; }
    h += (cur.length ? r.gap : 0) + r.h;
    cur.push(r);
  });
  return sheets;
}
/** 고른 크기에서 한 장에 다 들어갈 때까지 줄임. 가장 작은 크기에서도 넘치면 one(한 장만)은 …로 자르고, 아니면 고른 크기로 여러 장 */
function layoutText(L, areas, one) {
  const { g, o, W, wide, tw } = L;
  const big = Math.round(W * SIZE_K[(o.size || 3) - 1] * (wide ? 0.95 : 1)), min = Math.round(W * (wide ? 0.03 : 0.034));
  let size = big, rows;
  for (;;) {
    rows = rowsOf(L, size);
    if (heightOf(rows) <= areas[0]) return { size, sheets: [rows], cut: false };
    if (size <= min) break;
    size = Math.max(min, Math.round(size * 0.92));
  }
  if (!one) return { size: big, sheets: paginate(rowsOf(L, big), areas), cut: false };
  const sheet = paginate(rows, areas)[0], last = sheet[sheet.length - 1];
  if (last && last.l) addEllipsis(g, last.l, tw);
  return { size, sheets: [sheet], cut: true };
}
function drawLine(L, l, size, y) {
  const { g, o, W, pad, tw, ink, center } = L;
  const gaps = l.u.filter(u => u.sp).length;
  const add = o.align === 'justify' && !l.last && gaps ? (tw - l.w) / gaps : 0;
  let x = center ? (W - l.w) / 2 : pad;
  g.fillStyle = ink;
  g.textAlign = 'left';
  l.u.forEach(u => {
    u.p.forEach((q, qi) => {
      g.font = q.f;
      g.fillText(q.t, x, y);
      const w = g.measureText(q.t).width;
      // 취소선(양쪽 정렬로 벌어진 빈칸까지 이어서)
      if (q.s) g.fillRect(x, y - size * 0.34, w + (u.sp && qi === u.p.length - 1 ? add : 0), Math.max(2, size / 16));
      x += w;
    });
    if (u.sp) x += add;
  });
}
function drawRows(L, rows, size, y) {
  const { W, pad, tw, center, nameSize } = L;
  rows.forEach((r, i) => {
    if (i) y += r.gap;
    if (r.l) drawLine(L, r.l, size, y + size);
    else {
      const skip = r.av ? r.av + nameSize * 0.45 : 0, w = skip + byline(L, r.by, 0, 0, tw - skip, true), x = center ? (W - w) / 2 : pad, h = Math.max(r.av, nameSize);
      if (r.av) drawAvatar(L, r.it, x, y, r.av);
      byline(L, r.by, x + skip, y + h / 2 + r.by.size * 0.36, tw - skip);
    }
    y += r.h;
  });
}

/** 글마다 적을 날짜·시간. 날짜는 앞 글과 같으면 다시 적지 않음 */
function stampsOf(o) {
  let last = '';
  return o.items.map(it => {
    const day = o.show.date && it.at ? fmtDate(it.at) : '', fresh = day !== last;
    last = day;
    return [fresh ? day : '', o.show.time && it.at ? clock(it.at) : ''].filter(Boolean).join(' ');
  });
}
/**
 * 이미지 그리기
 * o: { w, h, items: [{ name, color, avatarUrl, at, paras: [[{ t, b, i, s }]] }], label(열람 주의 등), title(타래 제목), auName, site,
 *      bg: { color, img }, ink, font, size(1~5), align(left·center·justify), one(한 장만), preview(여러 장이면 작게 그림),
 *      show: { avatar, name, date, time, title, au, site, logo } } — show.logo가 참이면 사이트 이름 대신 로고
 * 돌려주는 것: { pages: [그림판], cut(한 장에 다 못 넣어 잘렸는지), more(열 장을 넘었는지), noLogo(로고를 못 불러와 이름을 넣었는지) }
 */
export async function drawImages(o) {
  const f = await fontsFor(o);
  const W = o.w, H = o.h, wide = W / H > 1.4, center = o.align === 'center';
  const pad = Math.round(wide ? H * 0.13 : W * 0.1), nameSize = Math.round(wide ? H * 0.048 : W * 0.036);
  const wantLogo = o.show.site !== false && !!o.show.logo;
  const [logo] = await Promise.all([
    wantLogo ? siteLogo() : null,
    ...o.items.map(async it => { it.avatar = o.show.avatar !== false ? await loadImg(it.avatarUrl) : null; }),
  ]);
  const L = {
    g: document.createElement('canvas').getContext('2d'), o, f, W, H, wide, center, pad, nameSize, subSize: Math.round(nameSize * 0.8), logo, stamps: stampsOf(o),
    tx: center ? W / 2 : pad, tw: W - pad * 2, ink: o.ink || (o.bg.img ? '#fbf8f3' : inkFor(o.bg.color)),
  };
  L.foot = footOf(L);
  const siteH = logo ? logoBox(L)[1] + nameSize * 0.6 : siteText(o) ? L.subSize * 2 : 0;
  const top = drawHead(L, true), bottom = L.foot.footH ? L.foot.footY - Math.round(pad * (wide ? 0.35 : 0.55)) : H - pad - siteH;
  const text = layoutText(L, [Math.max(10, bottom - top), Math.max(10, bottom - pad)], o.one);
  const sheets = text.sheets.slice(0, MAX_PAGES), k = o.preview && sheets.length > 1 ? 0.5 : 1;
  const pages = sheets.map((rows, i) => {
    const cv = document.createElement('canvas');
    cv.width = W * k; cv.height = H * k;
    L.g = cv.getContext('2d');
    L.g.scale(k, k);
    L.g.textBaseline = 'alphabetic';
    drawBg(L);
    drawFoot(L);
    const from = i ? pad : drawHead(L);
    // 짧은 글은 가운데에. 가로 카드·딱지 글·여러 장은 위에서부터
    drawRows(L, rows, text.size, from + (wide || o.label || sheets.length > 1 ? 0 : Math.max(0, (bottom - from - heightOf(rows)) / 2)));
    return cv;
  });
  return { pages, cut: text.cut, more: text.sheets.length > MAX_PAGES, noLogo: wantLogo && !logo };
}
