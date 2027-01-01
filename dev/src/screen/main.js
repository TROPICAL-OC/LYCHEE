// 화면의 시작 파일: 시작할 때 걸어 둘 것과 처음 할 일의 순서만 둡니다
import { isAdminHash, showAdmin } from './admin/admin.js';
import { bindAuth } from './app/auth.js';
import { bootOrAuth } from './app/boot.js';
import { bindGlobal } from './app/events.js';
import { watchOffline } from './app/offline.js';
import { canonicalRedirect, initPwa, readPub } from './app/pwa.js';
import { watchSnapshot } from './app/snapshot.js';
import { watchOutbox } from './compose/send.js';
import { startAu } from './core/aus.js';
import { API_OK, CFG, GAS, STATIC } from './core/config.js';
import { $ } from './core/dom.js';
import { setStrands } from './core/ingest.js';
import { S } from './core/state.js';
import { K, store } from './core/store.js';
import { clone } from './core/text.js';
import { watchScroll } from './nav/scroll.js';
import { initPlugins } from './plugins/runtime.js';
import { watchImageErrors } from './post/media.js';
import { watchTextPick } from './share/image-entry.js';
import { publicRef, showPublic } from './share/public.js';
import { applyTheme } from './theme/apply.js';
import { loadBaseFonts } from './theme/fonts.js';
import { shownTheme, storedMine } from './theme/mine.js';
import { MQ_DARK } from './theme/palette.js';
import { THEME_DEFAULT } from './theme/presets.js';
import { watchPull } from './ui/pull.js';
import { trackViewport } from './ui/viewport.js';

// 시작할 때 걸어 두는 것
watchImageErrors();
watchOutbox();
trackViewport();
watchOffline();
watchSnapshot();
watchPull();
watchScroll();
watchTextPick();

async function start() {
  if (STATIC && canonicalRedirect()) return;
  initPlugins();
  const cached = STATIC ? readPub() : null;
  if (cached && cached.cfg) Object.assign(CFG, cached.cfg);
  const injected = window.APP_THEME || (cached ? { theme: cached.theme, v: cached.themeV } : {});
  S.theme = injected.theme || clone(THEME_DEFAULT);
  S.themeV = Number(injected.v) || 0;
  S.mine = S.token ? storedMine() : null; // 내 꾸미기는 이 기기에 적어 둔 것부터(서버 답이 오면 맞춤)
  S.homeAu = startAu();
  loadBaseFonts();
  applyTheme(shownTheme());
  if (STATIC && 'scrollRestoration' in history) history.scrollRestoration = 'manual'; // 보던 자리는 직접 되찾습니다
  bindGlobal();
  bindAuth();
  setStrands();
  if (STATIC) initPwa();
  // 기기의 밝게·어둡게가 바뀌면(‘기기 설정 따라가기’) 내 색 조합도 그 밝기로
  if (MQ_DARK) {
    const onScheme = () => { if (S.themeShown) applyTheme(S.themeShown); };
    if (MQ_DARK.addEventListener) MQ_DARK.addEventListener('change', onScheme); else if (MQ_DARK.addListener) MQ_DARK.addListener(onScheme);
  }
  if (!GAS && !API_OK) {
    $('#boot').innerHTML = '<div style="text-align:center;padding:24px;max-width:420px"><p><b>config.js</b>에 서버 주소(Cloudflare Worker 주소 또는 Apps Script 웹 앱 주소 …/exec)를 입력해 주세요.</p></div>';
    return;
  }
  S.cwOpenAll = !!store.get(K.cwOpenAll);
  const pub = publicRef();
  if (pub) { showPublic(pub); return; }
  if (isAdminHash()) { showAdmin(); return; }
  await bootOrAuth();
}

start();
