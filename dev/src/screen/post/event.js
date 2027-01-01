// 장소·날짜(타래 첫 글, GitHub판): 입력 칸과 표시
import { CF } from '../core/config.js';
import { esc } from '../core/text.js';

const PIN_SVG = '<svg aria-hidden="true"><use href="#i-pin"/></svg>';
export function eventFieldHTML(ev) {
  const d = ev || { title: '', place: '', era: '', year: '', month: 0, day: 0 };
  const months = ['월 없음'].concat(Array.from({ length: 12 }, (_, i) => `${i + 1}월`));
  const days = ['일 없음'].concat(Array.from({ length: 31 }, (_, i) => `${i + 1}일`));
  return `<div class="ev-field"${ev ? '' : ' hidden'}>
    <div class="ev-row"><label class="ev-place"><span>장소</span><input name="evPlace" maxlength="40" value="${esc(d.place || '')}" placeholder="장소 이름" autocomplete="off"></label>
      <label class="ev-title"><span>사건 이름 <small>비우면 글 첫 줄</small></span><input name="evTitle" maxlength="60" value="${esc(d.title || '')}" autocomplete="off"></label></div>
    <div class="ev-row ev-date"><label class="ev-era"><span>수식어</span><input name="evEra" maxlength="12" value="${esc(d.era || '')}" placeholder="연도 앞" autocomplete="off"></label>
      <label class="ev-year"><span>연도</span><input name="evYear" type="number" step="1" inputmode="numeric" value="${d.year == null ? '' : esc(String(d.year))}"></label>
      <label class="ev-month"><span class="sr-only">월</span><select name="evMonth">${months.map((m, i) => `<option value="${i}"${Number(d.month) === i ? ' selected' : ''}>${m}</option>`).join('')}</select></label>
      <label class="ev-day"><span class="sr-only">일</span><select name="evDay">${days.map((m, i) => `<option value="${i}"${Number(d.day) === i ? ' selected' : ''}>${m}</option>`).join('')}</select></label></div>
    <p class="hint-line">${CF ? '타래 첫 글 위에 보입니다. 연도까지 적으면 연표에 이 타래가 올라갑니다(타래에 글을 쓴 멤버 기준).' : '타래 첫 글 위에 보입니다.'}</p>
  </div>`;
}
export function readEventField(form) {
  const el = form.elements;
  const ev = { title: el.evTitle.value.trim(), place: el.evPlace.value.trim(), era: el.evEra.value.trim(), year: el.evYear.value.trim() === '' ? '' : Number(el.evYear.value), month: Number(el.evMonth.value) || 0, day: Number(el.evDay.value) || 0 };
  return ev.title || ev.place || ev.year !== '' || ev.era || ev.month || ev.day ? ev : null;
}
export function eventProblem(ev) {
  if (!ev) return '';
  if (ev.year !== '' && !Number.isInteger(ev.year)) return '연도는 숫자로 입력해 주세요.';
  if ((ev.month || ev.day || ev.era) && ev.year === '') return '날짜를 적으려면 연도를 입력해 주세요.';
  if (ev.day && !ev.month) return '일을 적으려면 월도 골라 주세요.';
  return '';
}
/** '제국력 1023년 3월 5일' */
function eventWhen(ev) {
  if (!ev || ev.year == null || ev.year === '') return '';
  return `${ev.era ? ev.era + ' ' : ''}${ev.year}년${ev.month ? ` ${ev.month}월` : ''}${ev.month && ev.day ? ` ${ev.day}일` : ''}`;
}
export function postEventHTML(ev) {
  const bits = [ev.place, eventWhen(ev)].filter(Boolean);
  if (!bits.length && !ev.title) return '';
  return `<p class="post-event">${PIN_SVG}${ev.title ? `<strong>${esc(ev.title)}</strong>` : ''}${bits.length ? `<span>${esc(bits.join(' · '))}</span>` : ''}</p>`;
}
