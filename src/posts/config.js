// 브라우저로 보내는 사이트 설정, 사이트 주소 기억하기
import { ARCHIVE_BASE, IMPORT_MAX_LENGTH, DEFAULT_COLORS, normSite, looksLikeSite } from '../util.js';
import { setMetaStmt, q, batch, takeRate } from '../db.js';
import { helperReady } from '../helper.js';
import { parseTheme } from '../theme.js';
import { auth } from '../accounts.js';

export function publicConfig(c, storedSite) {
  const C = c.conf;
  const site = C.siteUrl || normSite(storedSite);
  return {
    title: C.title, maxPost: C.maxPost, pageSize: C.pageSize,
    pollMs: 2000, pollHiddenMs: 0, livePollMs: 30000,
    needInvite: true, // 가입 코드는 늘 필요(없거나 약하면 가입이 막힘)
    colors: DEFAULT_COLORS,
    importMax: IMPORT_MAX_LENGTH, archiveBase: ARCHIVE_BASE,
    importFeed: true, threadSaves: true, // 가져온 글을 홈·프로필에 보여 주고, 보관함은 고른 타래를 보관(lite는 예전대로)
    appUrl: site, siteUrl: site, gasUrl: '', siteFixed: !!C.siteUrl, maxAus: C.maxAus,
    bot: true, plugins: true, edition: 'github', // 자동봇·플러그인(설정형+코드형)
    likes: true, unanswered: true, // 마음, 답하지 않은 멘션 대기열
    npc: true, // NPC로 글쓰기
    gone: true, // 삭제된 계정 반영하기(gone.js)
    postEvent: true, // 타래 첫 글의 장소·날짜(연표)
    schedule: true, // 예약 글
    search: true, // 글 검색(search.js)
    savedCopy: true, // 보관한 타래 오프라인 저장(apiSavedIndex·apiSavedCopy)
    sendOnce: true, // 같은 표(nonce)로 다시 보낸 글은 한 번만 올림(apiCreatePost의 마지막 칸)
    backend: 'cf', live: true, pwIt: C.pwIterations,
  };
}

/** 사이트 주소 기억하기: 처음 들어온 주소, 또는 *.pages.dev에서 내 도메인으로 옮겼을 때 */
export function rememberSiteStmt(c, client, stored) {
  if (c.conf.siteUrl || !client) return null;
  const https = v => (/^https:/.test(v) ? v : '');
  const cur = normSite(stored);
  const explicit = https(normSite(client.siteUrl));
  if (explicit) return cur !== explicit ? setMetaStmt(c.env, 'site_url', explicit) : null;
  const origin = https(normSite(client.origin));
  if (!origin || origin === cur) return null;
  const pagesDev = u => /\.pages\.dev\/$/.test(u);
  return !cur || (pagesDev(cur) && !pagesDev(origin)) ? setMetaStmt(c.env, 'site_url', origin) : null;
}

/** 코드 플러그인 자료의 변경 번호 { <플러그인 id>: n } (counters의 pl:<id>) */
export function plugRevs(rows) {
  const o = {};
  rows.forEach(r => { if (String(r.k).indexOf('pl:') === 0) o[String(r.k).slice(3)] = Number(r.n) || 0; });
  return o;
}
export function counterMap(rows) {
  const m = {};
  rows.forEach(r => { m[r.k] = Number(r.n) || 0; });
  return m;
}
export function metaMap(rows) {
  const m = {};
  rows.forEach(r => { m[r.k] = r.v; });
  return m;
}

export async function apiPublic(c) {
  const [cnt, meta] = await batch(c.env, [
    q(c.env, "SELECT k, n FROM counters WHERE k = 'theme_v'"),
    q(c.env, "SELECT k, v FROM meta WHERE k IN ('theme', 'site_url')"),
  ]);
  const M = metaMap(meta);
  return { cfg: Object.assign(publicConfig(c, M.site_url), { forgot: await helperReady(c.env) }), theme: parseTheme(M.theme), themeV: counterMap(cnt).theme_v || 0 };
}

// ───── 사이트 주소 ─────
export async function apiSaveSiteUrl(c, token, url) {
  const me = await auth(c, token);
  const env = c.env;
  if (c.conf.siteUrl) throw new Error('사이트 주소는 서버 설정(wrangler.toml의 SITE_URL)으로 지정되어 있습니다. 변경하려면 그 값을 수정한 뒤 다시 배포하세요.');
  url = String(url || '').trim();
  if (!url) {
    await q(env, "DELETE FROM meta WHERE k = 'site_url'").run();
    return publicConfig(c, '');
  }
  if (!/^[a-z]+:\/\//i.test(url)) url = 'https://' + url;
  url = url.replace(/^(https:\/\/[^/?#]+)[/?#].*$/i, '$1/');
  const v = /^https:/.test(url) ? normSite(url) : '';
  if (!v) throw new Error('https://로 시작하는 도메인 주소를 입력해 주세요. 예: https://rp.example.com');
  await takeRate(env, 'site_' + me.id, 10, 3600);
  // 지금 이 서버가 열려 있는 주소면 확인할 것 없이 저장합니다(같은 Worker를 부르는 fetch는 Routes 연결에서 막힐 수 있음)
  let here = '';
  try { here = c.req && c.req.url ? normSite(new URL(c.req.url).origin + '/') : ''; } catch (e) { here = ''; }
  let found = v === here;
  if (!found) {
    try {
      const r = await fetch(v, { redirect: 'follow', headers: { 'User-Agent': 'rp-api site check' } });
      found = looksLikeSite(r.status, await r.text());
    } catch (e) { found = false; }
  }
  if (!found) {
    throw new Error('그 주소에서 이 사이트를 찾지 못했습니다. Cloudflare에서 도메인 연결이 완료되어 https로 열리는지 확인하세요. ' +
      '확인이 계속 되지 않으면 서버 설정(wrangler.toml 또는 대시보드의 변수)의 SITE_URL에 주소를 넣어 다시 배포해도 됩니다.');
  }
  await setMetaStmt(env, 'site_url', v).run();
  return publicConfig(c, v);
}
