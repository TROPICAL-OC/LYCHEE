// 실시간 연결(Cloudflare 서버)
import { offBack } from '../app/offline.js';
import { outKick } from '../compose/send.js';
import { API_BASE, CF, CFG } from '../core/config.js';
import { S } from '../core/state.js';
import { pollNow, schedulePoll } from './poll.js';

// 서버의 실시간 방(Durable Object)에 연결해 두면, 글이 바뀌는 순간 신호(rev)가 오고 그때만 바뀐 것을 받아 옵니다.
// 연결이 끊기면 다시 이을 때까지 주기적으로 확인합니다(2초에서 시작해 조용하면 30초까지, poll.js). 연결돼 있을 때도 30초마다 한 번은 확인합니다(혹시 놓친 신호 대비).
export const LIVE = { ws: null, on: false, tries: 0, timer: 0, ping: 0 };
/** 실시간 연결을 쓰는 사이트인지(지금 연결돼 있는지는 LIVE.on) */
export function liveWanted() { return !!(CF && CFG.live && 'WebSocket' in window); }
export function liveStart() {
  if (!liveWanted() || !S.token || !S.me || LIVE.ws) return;
  clearTimeout(LIVE.timer);
  LIVE.timer = 0;
  let ws;
  try { ws = new WebSocket(API_BASE.replace(/^http/i, 'ws') + '/ws'); } catch (e) { liveRetry(); return; }
  LIVE.ws = ws;
  ws.onopen = () => { try { ws.send(JSON.stringify({ t: 'auth', token: S.token, vis: !document.hidden })); } catch (e) { /* noop */ } };
  ws.onmessage = e => {
    if (LIVE.ws !== ws || e.data === 'pong') return;
    let m = null;
    try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m.t === 'ok') {
      LIVE.on = true;
      outKick();
      if (S.view && S.view.off) offBack();
      LIVE.tries = 0;
      clearInterval(LIVE.ping);
      LIVE.ping = setInterval(() => { if (LIVE.on && !document.hidden) { try { ws.send('ping'); } catch (x) { /* noop */ } } }, 30000);
      schedulePoll(0); // 연결되는 사이에 바뀐 것
    } else if (m.t === 'rev' && m.rev !== S.rev) {
      if (!document.hidden) schedulePoll(0); // 안 보고 있으면 다시 볼 때 한 번에 받습니다
    }
  };
  ws.onclose = e => {
    if (LIVE.ws !== ws) return;
    const was = LIVE.on;
    LIVE.ws = null;
    LIVE.on = false;
    clearInterval(LIVE.ping);
    if (!S.token) return;
    // 끊긴 동안은 주기적 확인으로(로그인이 풀렸으면 여기서 로그인 화면으로). 다시 잇기에 실패한 것이면 하던 확인을 그대로 둡니다
    if (was || e.code === 4001) pollNow();
    if (e.code !== 4001) liveRetry();
  };
}
function liveRetry() {
  clearTimeout(LIVE.timer);
  if (!S.token || document.hidden) { LIVE.timer = 0; return; } // 안 보는 동안은 다시 볼 때 잇습니다
  LIVE.timer = setTimeout(liveStart, Math.min(30000, 1000 * Math.pow(2, LIVE.tries++)));
}
export function liveStop() {
  clearTimeout(LIVE.timer);
  clearInterval(LIVE.ping);
  LIVE.timer = 0;
  const ws = LIVE.ws;
  LIVE.ws = null;
  LIVE.on = false;
  if (ws) { try { ws.close(1000); } catch (e) { /* noop */ } }
}
export function liveVisible() {
  if (!CF) return;
  if (LIVE.ws && LIVE.on) { try { LIVE.ws.send(JSON.stringify({ t: 'vis', v: !document.hidden })); } catch (e) { /* noop */ } }
  else if (!document.hidden && !LIVE.ws) { LIVE.tries = 0; liveStart(); }
}
