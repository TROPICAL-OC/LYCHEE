// 비밀번호(Cloudflare 서버): 비밀번호 원문 대신 계산한 값을 보냄
import { CFG } from './config.js';
import { rpc } from './rpc.js';
import { S } from './state.js';

// 비밀번호는 서버로 보내지 않고, 이 브라우저가 PBKDF2-SHA256(비밀번호, 솔트, 60만 번)을 계산해 결과만 보냅니다.
// 솔트·반복 횟수는 apiLoginSalt로 받습니다(없는 아이디도 늘 같은 가짜 값이라 아이디가 있는지 알 수 없음).
const b64u8 = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
const u8b64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));
async function pwProof(pw, saltB64, it) {
  if (!(window.crypto && crypto.subtle)) throw new Error('올바른 인증서가 확인되지 않습니다. https 주소인지 확인하세요.');
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: u8b64(saltB64), iterations: it }, key, 256);
  return b64u8(new Uint8Array(bits));
}
export async function pwNew(pw, it) {
  if (pw.length < 6 || pw.length > 100) throw new Error('비밀번호는 6자 이상 100자 이하만 가능합니다.');
  const salt = b64u8(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, it, proof: await pwProof(pw, salt, it) };
}
/** 지금 비밀번호의 증명값(+ 서버의 반복 횟수 설정이 올라갔으면 새 횟수로 계산한 값) */
async function pwCurrent(handle, pw) {
  const s = await rpc('apiLoginSalt', { handle });
  const out = { proof: await pwProof(pw, s.salt, s.it) };
  if (s.upgrade) out.next = await pwNew(pw, s.nextIt || CFG.pwIt || s.it);
  return out;
}
/** 메일로 받은 임시 비밀번호(서버 recover.js)의 모양. 이 모양이면 로그인할 때 확인할 값을 함께 보냅니다 */
const MAIL_PW_RE = /^[a-z2-9]{4}(?:-[a-z2-9]{4}){3}$/;
async function pwMailTemp(handle, pw) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('lychee-temp|' + handle.toLowerCase() + '|' + pw));
  return { proof: b64u8(new Uint8Array(h)), next: await pwNew(pw, CFG.pwIt || 600000) };
}
/** @type {Record<string, (...args: any[]) => Promise<any[]>>} */
export const PW_PREP = {
  async apiLogin(form) {
    const handle = String(form.handle || '').trim().replace(/^@/, '');
    if (!handle || !form.password) throw new Error('아이디와 비밀번호를 입력해 주세요.');
    const cur = await pwCurrent(handle, String(form.password));
    const typed = String(form.password).trim(); // 메일에서 복사하면 앞뒤에 빈칸이 붙기 쉬움
    if (MAIL_PW_RE.test(typed)) cur.temp = await pwMailTemp(handle, typed);
    return [Object.assign({ handle }, cur)];
  },
  async apiSignup(form) {
    return [Object.assign({ handle: String(form.handle || '').trim(), invite: form.invite || '' }, await pwNew(String(form.password || ''), CFG.pwIt || 600000))];
  },
  async apiChangePassword(token, oldPw, newPw) {
    const next = await pwNew(String(newPw || ''), CFG.pwIt || 600000);
    const cur = await pwCurrent(S.me.handle, String(oldPw || ''));
    return [token, cur.proof, next];
  },
  async apiSaveRecover(token, pw, email) {
    return [token, (await pwCurrent(S.me.handle, String(pw || ''))).proof, email];
  },
  async apiShowKey(token, pw) {
    return [token, (await pwCurrent(S.me.handle, String(pw || ''))).proof];
  },
};
