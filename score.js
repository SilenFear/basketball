import { configured, explainError, signIn, signOut, submitCommand, watchAuth, watchTournament } from './db.js';
import { periodLabel } from './rules.js';
import { COURTS, orderedMatches } from './tournament.js';
import { matchTitle, safe, scoreboard, scoreTable, stateLabels, teamName, updateHeader } from './ui.js';

const login = document.querySelector('#login');
const loginPanel = document.querySelector('#login-panel');
const signInButton = document.querySelector('#sign-in');
const operator = document.querySelector('#operator');
const desk = document.querySelector('#desk');
const feedback = document.querySelector('#feedback');

let user;
let data;
let ready = false;
let connected = false;
let pending = false;
let selected = '';
let courtChoice = 'c1';
let confirmation = '';

function notify(text = '') {
  feedback.textContent = text;
  feedback.hidden = !text;
}

function render() {
  updateHeader(data, connected);
  loginPanel.hidden = Boolean(user);
  operator.hidden = !user;
  if (!user) {
    desk.textContent = '';
    return;
  }
  const matches = orderedMatches(data);
  const match = matches.find(item => item.id === selected) ?? matches.find(item => item.status === 'live') ?? matches[0];
  const disabled = !ready || !connected || pending ? ' disabled' : '';
  const canShowFinal = matches.length === 6 && matches.every(game => game.status === 'finished');
  const canSeed = ready && !Object.keys(data?.events ?? {}).length;

  desk.innerHTML = `<div class="stack">
    <div class="panel">
      <div class="actions">
        <button type="button" data-command="reset"${disabled}>重設示範資料</button>
        ${canSeed ? `<button type="button" data-command="seed"${disabled}>載入示範進度</button>` : ''}
        ${canShowFinal ? `<button type="button" data-command="final" class="primary"${disabled}>產生決賽</button>` : ''}
      </div>
      ${confirmation ? `<p class="notice">確定${confirmation === 'reset' ? '清除計分紀錄並重設六場賽程' : '載入兩場已結束與一場進行中的示範資料'}？</p>
        <div class="actions"><button type="button" data-command="confirm" class="primary"${disabled}>確定</button>
        <button type="button" data-command="cancel">取消</button></div>` : ''}
    </div>
    ${match ? `<div class="panel stack">
      <label>選擇比賽<select id="match-select" aria-label="選擇比賽">${matches.map(game =>
        `<option value="${safe(game.id)}" ${game.id === match.id ? 'selected' : ''}>${game.stage === 'final' ? '決賽' : `第 ${game.order} 場`}
          · ${safe(teamName(data, game.home))} vs ${safe(teamName(data, game.away))} · ${stateLabels[game.status]}</option>`).join('')}</select></label>
      ${matchPanel(match, disabled)}
    </div>` : '<p class="muted">使用「重設示範資料」建立賽程。</p>'}
  </div>`;
}

function matchPanel(match, disabled) {
  if (match.status === 'scheduled' || match.status === 'finished') {
    const courtList = Object.entries(COURTS);
    const available = courtList.filter(([id]) => !data?.courts?.[id]?.matchId);
    if (!available.some(([id]) => id === courtChoice)) courtChoice = available[0]?.[0] ?? '';
    const type = match.status === 'scheduled' ? 'start' : 'reopen';
    return `<h2>${matchTitle(data, match)}</h2>
      ${match.status === 'finished' ? scoreboard(data, match) + scoreTable(data, match) : ''}
      <label>球場<select id="court-select"${disabled}>${courtList.map(([id, name]) => {
        const occupied = data?.courts?.[id]?.matchId;
        return `<option value="${id}" ${id === courtChoice ? 'selected' : ''} ${occupied ? 'disabled' : ''}>${name}${occupied ? '（使用中）' : ''}</option>`;
      }).join('')}</select></label>
      <button class="primary" type="button" data-command="${type}" data-id="${safe(match.id)}"${available.length ? disabled : ' disabled'}>${type === 'start' ? '開始比賽' : '重開比賽'}</button>`;
  }

  const state = match.summary;
  const blocked = state.finished ? ' disabled' : disabled;
  return `<h2>${matchTitle(data, match)}</h2>${scoreboard(data, match)}${scoreTable(data, match)}
    <p class="muted">${COURTS[match.court]} · ${state.finished ? '先復原上一筆結束事件，再繼續計分。' : periodLabel(state.period)}</p>
    <div class="grid">${['home', 'away'].map(side => `<section><h3>${safe(teamName(data, match[side]))}</h3>
      <div class="control-group">${[1, 2, 3].map(points => `<button type="button" aria-label="${safe(teamName(data, match[side]))}加 ${points} 分"
        data-command="score" data-id="${safe(match.id)}" data-side="${side}" data-points="${points}" data-period="${state.period}"${blocked}>＋${points}</button>`).join('')}</div></section>`).join('')}</div>
    <div class="actions"><button type="button" data-command="endPeriod" data-id="${safe(match.id)}" data-period="${state.period}" class="primary"${blocked}>本節結束</button>
    <button type="button" data-command="undo" data-id="${safe(match.id)}" data-last="${safe(match.lastEvent)}"${match.lastEvent ? disabled : ' disabled'}>復原上一步</button></div>`;
}

async function commit(command) {
  if (!ready || !connected || pending || !user) return;
  pending = true;
  notify();
  render();
  try {
    await submitCommand(command);
    if (command.type === 'reset' || command.type === 'seed') selected = '';
  } catch (error) {
    notify(explainError(error));
  } finally {
    pending = false;
    render();
  }
}

desk.addEventListener('change', event => {
  if (event.target.id === 'match-select') {
    selected = event.target.value;
    render();
  }
  if (event.target.id === 'court-select') courtChoice = event.target.value;
});
desk.addEventListener('click', event => {
  const button = event.target.closest('button[data-command]');
  if (!button || button.disabled) return;
  const { command, id, side, points, period, last } = button.dataset;
  switch (command) {
    case 'reset':
    case 'seed':
      confirmation = command;
      render();
      break;
    case 'cancel':
      confirmation = '';
      render();
      break;
    case 'confirm': {
      const type = confirmation;
      confirmation = '';
      commit({ type });
      break;
    }
    case 'score':
    case 'endPeriod':
      commit({ type: 'action', id, period: Number(period), action: command === 'score'
        ? { type: 'score', side, points: Number(points) } : { type: 'endPeriod' } });
      break;
    case 'undo':
      commit({ type: command, id, lastEvent: last });
      break;
    case 'start':
    case 'reopen':
      selected = id;
      commit({ type: command, id, court: courtChoice });
      break;
    case 'final':
      commit({ type: command });
      break;
  }
});

login.addEventListener('submit', async event => {
  event.preventDefault();
  const fields = new FormData(login);
  signInButton.disabled = true;
  notify();
  try {
    await signIn(String(fields.get('email')).trim(), String(fields.get('password')));
    login.reset();
  } catch (error) {
    notify(explainError(error));
  } finally {
    signInButton.disabled = !configured;
  }
});
document.querySelector('#sign-out').addEventListener('click', () => {
  notify();
  signOut().catch(error => notify(explainError(error)));
});

render();
if (!configured) notify('等待管理員完成 Firebase 設定。');
else {
  signInButton.disabled = false;
  const onError = error => notify(explainError(error));
  watchAuth(value => {
    user = value;
    confirmation = '';
    render();
  }, onError).catch(onError);
  watchTournament({
    onData(value) { data = value; ready = true; render(); },
    onConnection(value) { connected = value; render(); },
    onError,
  }).catch(onError);
}
