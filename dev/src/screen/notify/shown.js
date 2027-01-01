// 이 기기의 알림창에 떠 있는 글 알림
import { CF } from '../core/config.js';
import { S } from '../core/state.js';

/** 보고 있는 타래의 알림을 알림창에서 지웁니다. 알림의 tag는 rp-<타래 첫 글>-<글>(src/notify.js) */
export async function clearShownNotifs() {
  const root = S.view && S.view.name === 'thread' && S.thread ? S.thread.rootId : 0;
  if (!CF || !root || document.hidden || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg || !reg.getNotifications) return;
    const tag = 'rp-' + root;
    (await reg.getNotifications()).forEach(n => { if (n.tag === tag || n.tag.startsWith(tag + '-')) n.close(); });
  } catch (e) { /* 지원하지 않는 브라우저 */ }
}
