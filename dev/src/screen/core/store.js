// 이 기기의 저장소(localStorage)와 저장 이름

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* 저장소 막힘 */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* noop */ } },
};
export const K = {
  token: 'rp.token',
  pub: 'rp.pub',
  homeAu: 'rp.homeAu',
  homeStart: 'rp.homeStart',
  lastAu: 'rp.lastAu',
  push: 'rp.push',
  cwOpenAll: 'rp.cwOpenAll',
  snap: 'rp.snap',
  pos: 'rp.pos',
  fastStart: 'rp.fastStart',
  offline: 'rp.offline',
  offlinePics: 'rp.offline.pics',
  updClosed: 'rp.updClosed',
  mine: 'rp.myTheme',
  notifRead: uid => 'rp.notifRead.' + uid,
  notifHide: uid => 'rp.notifHide.' + uid,
  notifTab: 'rp.notifTab',
  draft: key => 'rp.draft.' + key,
};
