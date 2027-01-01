// 내보낼 글 모으기와 형식별 파일 만들기
import { esc, safeName } from '../core/text.js';
import { fileStamp, fullTime } from '../core/time.js';
import { mediaUrl } from '../post/media.js';
import { emHTML, splitCw } from '../post/text.js';
import { siteTitle } from '../theme/apply.js';
import { exportLook } from '../theme/mine.js';

/** 백업 화면의 '파일로 받기' 줄 */
export function exportRows() {
  return FORMATS.map(f => `<tr><td><b>${f.label}</b><small>${f.desc}</small></td>
        <td><button type="button" class="btn" data-act="export" data-fmt="${f.key}" data-to="download">내려받기</button>
            <button type="button" class="btn" data-act="export" data-fmt="${f.key}" data-to="drive">드라이브에 저장</button></td></tr>`).join('');
}
const FORMATS = [
  { key: 'log', label: '역극 로그 (텍스트)', desc: '타래별로 묶어 시간순으로 정리합니다', ext: 'txt', mime: 'text/plain' },
  { key: 'html', label: '역극 로그 (웹 페이지)', desc: '캐릭터 색을 표시하며 브라우저에서 열 수 있습니다', ext: 'html', mime: 'text/html' },
  { key: 'csv', label: '표 (CSV)', desc: '엑셀이나 구글 시트에서 열 수 있습니다', ext: 'csv', mime: 'text/csv' },
  { key: 'json', label: '전체 데이터 (JSON)', desc: '프로필과 글 전체. 다른 곳으로 옮길 때', ext: 'json', mime: 'application/json' },
];

/**
 * CSV 칸 하나. 엑셀·구글 시트는 = + - @ (와 탭·줄바꿈)으로 시작하는 칸을 수식으로 읽기 때문에
 * 글 내용에 수식을 넣어 두면 파일을 연 사람 컴퓨터에서 실행될 수 있습니다. 그런 칸은 앞에 ' 를 붙여 글자로 둡니다.
 * (아이디 칸 '@johndoe'가 #NAME? 으로 깨지던 것도 같이 고쳐집니다)
 */
function csvCell(v) {
  let t = String(v == null ? '' : v);
  if (/^[=+\-@\t\r\n]/.test(t)) t = "'" + t;
  return '"' + t.replace(/"/g, '""') + '"';
}
export function buildExport(fmt, data, opts) {
  opts = opts || {};
  // 이미지 자리: 묶음(zip)으로 받으면 그 안의 images/… 경로, 아니면 원래 주소
  const ref = (p, i, m) => (opts.ref && opts.ref(p, i, m)) || mediaUrl(m);
  const pics = p => (p.media || []).map((m, i) => ({ m, r: ref(p, i, m) }));
  const users = new Map(data.users.map(u => [u.id, u]));
  const aus = new Map((data.aus || []).map(a => [a.id, a]));
  const U = (id, au) => {
    const u = users.get(id) || { displayName: '알 수 없음', handle: 'unknown', color: '#888' };
    const pr = au && aus.get(au) && aus.get(au).profiles ? aus.get(au).profiles[id] : null;
    return pr ? Object.assign({}, u, { displayName: pr.name || u.displayName, avatarUrl: pr.avatarUrl || u.avatarUrl, color: pr.color || u.color }) : u;
  };
  const W = au => (au && aus.get(au) ? aus.get(au).name : '');
  const posts = data.posts.filter(p => !p.deleted).sort((a, b) => (a.createdAt - b.createdAt) || (a.id - b.id));
  const base = safeName(siteTitle() + (opts.label ? ' ' + opts.label : '') + ' ' + fileStamp());
  const F = FORMATS.find(f => f.key === fmt);
  const name = base + '.' + F.ext;

  if (fmt === 'json') {
    const clean = posts.map(p => {
      const o = Object.assign({}, p);
      delete o.pubKey; // 공개 링크 열쇠는 빼고
      if (o.media) o.media = pics(p).map(x => Object.assign({}, x.m, { url: mediaUrl(x.m) }, x.r !== mediaUrl(x.m) ? { file: x.r } : {}));
      return o;
    });
    return { name, mime: F.mime, content: JSON.stringify({ format: 'rp-sns-backup', version: 2, site: siteTitle(), exportedAt: Date.now(), users: data.users, aus: data.aus || [], posts: clean }, null, 2) };
  }
  if (fmt === 'csv') {
    const q = csvCell;
    const rows = [['번호', '작성 시각', '아이디', '이름', '구분', 'CW', '내용', '답글 대상', '타래', '수정 시각', '원래 주소', '이미지']];
    posts.forEach(p => {
      const u = U(p.userId, p.au);
      const sp = splitCw(p);
      rows.push([p.id, fullTime(p.createdAt), '@' + u.handle, u.displayName, W(p.au), sp.cw, sp.body, p.replyToId || '', p.rootId, p.editedAt ? fullTime(p.editedAt) : '', p.sourceUri || '',
        pics(p).map(x => x.r).join('\n')]);
    });
    return { name, mime: F.mime, content: rows.map(r => r.map(q).join(',')).join('\r\n') };
  }

  // 타래별 묶기
  const groups = new Map();
  posts.forEach(p => { if (!groups.has(p.rootId)) groups.set(p.rootId, []); groups.get(p.rootId).push(p); });
  const threads = Array.from(groups.values()).sort((a, b) => (a[0].createdAt - b[0].createdAt) || (a[0].id - b[0].id));
  const people = data.users.map(u => `${u.displayName} (@${u.handle})`).join(', ');

  if (fmt === 'log') {
    const line = '━'.repeat(28);
    let out = `${siteTitle()}${opts.label ? ' — ' + opts.label : ''}\n내보낸 시각: ${fullTime(Date.now())}\n참여: ${people}\n`;
    threads.forEach(list => {
      out += `\n${line}\n타래 #${list[0].rootId}${W(list[0].au) ? '   [' + W(list[0].au) + ']' : ''}   ${fullTime(list[0].createdAt)} 시작, 글 ${list.length}개\n${line}\n`;
      list.forEach((p, i) => {
        const u = U(p.userId, p.au);
        const prev = list[i - 1];
        const note = p.replyToId && (!prev || prev.id !== p.replyToId) ? `   (#${p.replyToId}에 답글)` : '';
        const sp = splitCw(p);
        const im = pics(p).map(x => `[이미지] ${x.r}${x.m.a ? ' — ' + x.m.a : ''}`).join('\n');
        out += `\n[${fullTime(p.createdAt)}] ${u.displayName} (@${u.handle})${note}\n${sp.cw ? '[CW] ' + sp.cw + '\n' : ''}${sp.body}${im ? (sp.body ? '\n' : '') + im : ''}\n`;
      });
    });
    return { name, mime: F.mime, content: out };
  }

  // html
  const look = exportLook();
  const css = `:root{${look.vars}}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.55 var(--ui)}
main{max-width:660px;margin:0 auto;padding:44px 18px 80px}h1{font:700 28px/1.3 var(--display);margin:0 0 6px}
.meta{color:var(--muted);margin:0 0 32px}section{background:var(--surface);border:1px solid var(--rule);border-radius:14px;margin:0 0 28px;overflow:hidden}
section h2{font-size:13.5px;font-weight:500;color:var(--muted);margin:0;padding:12px 20px;border-bottom:1px solid var(--rule)}
.p{position:relative;display:grid;grid-template-columns:40px 1fr;gap:12px;padding:14px 20px}
.p+.p{border-top:1px solid var(--rule)}.p.lt{border-top-color:transparent}
.p.lt:before,.p.lb:after{content:'';position:absolute;left:38.5px;width:3px;background:var(--c);border-radius:2px}
.p.lt:before{top:-1px;height:10px}.p.lb:after{top:60px;bottom:-1px}
.av{position:relative;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;overflow:hidden;font:700 17px var(--display);
color:var(--c);background:color-mix(in srgb,var(--c) 18%,var(--surface))}
.av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.av:has(>img){color:transparent}
.n{font-weight:600;color:color-mix(in srgb,var(--c) 72%,var(--ink))}.h,.t,.r{color:var(--muted);font-size:13px}.t{float:right}
.x{margin-top:3px;font:var(--size)/var(--line) var(--body);letter-spacing:var(--track);white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}
.w summary{margin-top:4px;cursor:pointer;color:var(--muted);font-size:13.5px}
.m{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.m a{display:block}.m img{display:block;max-width:100%;max-height:360px;border-radius:8px;border:1px solid var(--rule)}
${look.fontCss}`;
  let body = '';
  threads.forEach(list => {
    body += `<section><h2>타래 #${list[0].rootId}${W(list[0].au) ? ' [' + esc(W(list[0].au)) + ']' : ''} — ${esc(fullTime(list[0].createdAt))} 시작, 글 ${list.length}개</h2>`;
    list.forEach((p, i) => {
      const u = U(p.userId, p.au);
      const prev = list[i - 1], next = list[i + 1];
      const cls = ['p'];
      if (prev && p.replyToId === prev.id) cls.push('lt');
      if (next && next.replyToId === p.id) cls.push('lb');
      const ini = esc(Array.from(u.displayName || '?')[0]);
      const img = u.avatarUrl ? `<img src="${esc(u.avatarUrl)}" alt="">` : '';
      const note = p.replyToId && (!prev || prev.id !== p.replyToId) ? `<div class="r">#${p.replyToId}에 답글</div>` : '';
      body += `<div class="${cls.join(' ')}" style="--c:${esc(u.color)}"><div class="av">${ini}${img}</div><div>
        <span class="n">${esc(u.displayName)}</span> <span class="h">@${esc(u.handle)}</span><span class="t">${esc(fullTime(p.createdAt))}</span>
        ${note}${(() => {
          const sp = splitCw(p);
          const im = pics(p).length ? `<div class="m">${pics(p).map(x => `<a href="${esc(x.r)}"><img src="${esc(x.r)}" alt="${esc(x.m.a || '')}" loading="lazy"></a>`).join('')}</div>` : '';
          const inner = (sp.body ? `<div class="x">${emHTML(sp.body)}</div>` : '') + im;
          return sp.cw ? `<details class="w"><summary>CW: ${esc(sp.cw)}</summary>${inner}</details>` : inner;
        })()}</div></div>`;
    });
    body += '</section>';
  });
  const title = esc(siteTitle() + (opts.label ? ' — ' + opts.label : ''));
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>${look.links}
<style>${css}</style></head><body><main><h1>${title}</h1><p class="meta">${esc(people)}<br>내보낸 시각 ${esc(fullTime(Date.now()))}</p>
${body || '<p>글이 없습니다.</p>'}</main></body></html>`;
  return { name, mime: F.mime, content: html };
}
