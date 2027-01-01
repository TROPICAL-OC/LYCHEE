// 화면 요소 찾기

export const $ = (s, el) => (el || document).querySelector(s);
export const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
// 휴대폰 폭: 홈 위의 작성창 대신 하단 메뉴의 작성 단추로 씁니다
export const narrow = () => { try { return matchMedia('(max-width: 720px)').matches; } catch (e) { return false; } };
