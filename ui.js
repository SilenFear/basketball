import { describe, periodLabel, replay } from './rules.js';
import { TITLE } from './tournament.js';

export const stateLabels = { scheduled: '未開始', live: '進行中', finished: '已結束' };
export const safe = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export const teamName = (data, id) => data?.teams?.[id]?.name ?? '待定';

export function updateHeader(data, connected) {
  document.querySelector('#event-title').textContent = data?.meta?.title ?? TITLE;
  const indicator = document.querySelector('#connection');
  indicator.textContent = connected ? '已連線' : '離線';
  indicator.dataset.online = String(connected);
  const timestamp = data?.meta?.updatedAt;
  document.querySelector('#updated').textContent = Number.isFinite(timestamp)
    ? `更新於 ${new Intl.DateTimeFormat('zh-TW', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Taipei' }).format(timestamp)}`
    : '等待資料更新';
  document.querySelector('#offline').hidden = connected;
}

export function scoreTable(data, match) {
  const state = match.summary ?? replay();
  return `<div class="table-scroll"><table><caption class="sr-only">每節得分</caption>
    <thead><tr><th scope="col">隊伍</th>${state.periods.map((_, index) => `<th scope="col">${periodLabel(index)}</th>`).join('')}<th scope="col">總分</th></tr></thead>
    <tbody>${['home', 'away'].map(side => `<tr>
      <th scope="row">${safe(teamName(data, match[side]))}</th>
      ${state.periods.map(period => `<td>${safe(period[side])}</td>`).join('')}
      <td><strong>${safe(state.totals[side])}</strong></td>
    </tr>`).join('')}</tbody></table></div>`;
}

export function matchTitle(data, match) {
  return `${safe(teamName(data, match.home))} <span class="versus">vs</span> ${safe(teamName(data, match.away))}`;
}

export function scoreboard(data, match) {
  const state = match.summary ?? replay();
  return `<div class="board">
    <div><span>${safe(teamName(data, match.home))}</span><strong>${safe(state.totals.home)}</strong></div>
    <div class="board-period">${safe(describe(state))}</div>
    <div><span>${safe(teamName(data, match.away))}</span><strong>${safe(state.totals.away)}</strong></div>
  </div>`;
}
