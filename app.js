import { configured, explainError, watchTournament } from './db.js';
import { COURTS, orderedMatches, rankings } from './tournament.js';
import { matchTitle, safe, scoreboard, scoreTable, stateLabels, teamName, updateHeader } from './ui.js';

const sections = { home: '首頁', schedule: '賽程', courts: '場地', live: '即時分數', results: '成績', standings: '排名', search: '查詢' };
const view = document.querySelector('#view');
const tabs = document.querySelector('#tabs');
const notice = document.querySelector('#notice');
const gameId = new URLSearchParams(location.search).get('match');
let data;
let connected = false;
let query = '';

function message(text) {
  notice.textContent = text;
  notice.hidden = !text;
}

function matchLine(match) {
  const summary = match.summary;
  const details = match.status === 'scheduled'
    ? stateLabels[match.status]
    : `${summary.totals.home} : ${summary.totals.away} · ${stateLabels[match.status]}`;
  const title = matchTitle(data, match);
  const link = match.status === 'live' ? `<a href="?match=${encodeURIComponent(match.id)}">${title}</a>` : `<span>${title}</span>`;
  return `<li>${link}<span class="muted">${details}</span></li>`;
}

const list = (matches, empty) => matches.length
  ? `<ul class="entries">${matches.map(matchLine).join('')}</ul>`
  : `<p class="muted">${empty}</p>`;

function matchCard(match) {
  const winner = match.summary?.winner;
  return `<article class="panel match-card">
    <h3>${match.stage === 'final' ? '決賽' : `第 ${safe(match.order)} 場`} · ${safe(COURTS[match.court] ?? '')}</h3>
    ${scoreboard(data, match)}${scoreTable(data, match)}
    ${match.status === 'finished' && winner ? `<p>勝方：${safe(teamName(data, match[winner]))}</p>` : ''}
    ${match.status === 'live' && !gameId ? `<a href="?match=${encodeURIComponent(match.id)}">開啟單場大字模式</a>` : ''}
  </article>`;
}

function rankingTable() {
  const rows = rankings(data);
  if (!rows.length) return '<p class="muted">等待賽事資料。</p>';
  return `<div class="table-scroll"><table><caption class="sr-only">循環賽排名</caption>
    <thead><tr><th>隊伍</th><th>名次</th><th>勝</th><th>敗</th><th>得分</th><th>失分</th><th>分差</th><th>晉級</th></tr></thead>
    <tbody>${rows.map(row => `<tr><th scope="row">${safe(row.name)}</th><td>${row.rank}</td>
    <td>${row.wins}</td><td>${row.losses}</td><td>${row.pointsFor}</td><td>${row.pointsAgainst}</td><td>${row.difference}</td>
    <td class="qualify">${row.rank <= 2 ? '晉級' : '—'}</td></tr>`).join('')}</tbody></table></div>`;
}

function renderSearchResults() {
  const target = document.querySelector('#search-results');
  if (!target) return;
  const search = query.toLocaleLowerCase().trim();
  if (!search) {
    target.textContent = '輸入隊名或選手名開始查詢。';
    return;
  }
  const matching = Object.values(data?.teams ?? {}).filter(team =>
    [team.name, ...Object.values(team.players ?? {})].some(name => name.toLocaleLowerCase().includes(search)));
  target.innerHTML = matching.map(team => {
    const rank = rankings(data).find(row => row.id === team.id)?.rank;
    const games = orderedMatches(data).filter(match => [match.home, match.away].includes(team.id));
    return `<article class="panel"><h2>${safe(team.name)} · 第 ${rank} 名</h2>${list(games, '沒有相關比賽。')}</article>`;
  }).join('') || '<p>找不到符合的隊伍或選手。</p>';
}

function render() {
  updateHeader(data, connected);
  const matches = orderedMatches(data);
  if (gameId) {
    tabs.hidden = true;
    const match = matches.find(game => game.id === gameId);
    view.innerHTML = `<div class="projector"><div class="section-head"><h1>單場比分</h1><a href="./index.html#live">回到全部</a></div>
      ${match ? matchCard(match) : '<p class="muted">等待比賽資料或找不到此場比賽。</p>'}</div>`;
    return;
  }

  const hash = location.hash.slice(1);
  const page = Object.hasOwn(sections, hash) ? hash : 'home';
  for (const tab of tabs.querySelectorAll('a')) {
    if (tab.hash === `#${page}`) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  if (page === 'search' && document.querySelector('#search')) {
    renderSearchResults();
    return;
  }
  if (page === 'home') {
    view.innerHTML = `<div class="hero"><h1>${safe(data?.meta?.title ?? '景文籃球盃')}</h1>
      <p>五人制籃球賽 · 四隊循環與決賽</p><a class="button primary" href="#live">查看即時分數</a></div>
      <div class="grid">${Object.entries(sections).slice(1).map(([id, label]) =>
        `<a class="button" href="#${id}">${label}</a>`).join('')}</div>`;
    return;
  }

  const live = matches.filter(match => match.status === 'live');
  const finished = matches.filter(match => match.status === 'finished');
  const upcoming = matches.filter(match => match.status === 'scheduled');
  let content;
  switch (page) {
    case 'schedule': {
      const final = matches.find(match => match.stage === 'final');
      const round = matches.filter(match => match.stage === 'round');
      content = `<div class="stack"><article class="panel"><h2>循環賽</h2>${list(round, '等待賽程資料。')}</article>
        <article class="panel"><h2>決賽</h2>${list(final ? [final] : [], '待定')}</article></div>`;
      break;
    }
    case 'courts':
      content = `<div class="grid">${Object.entries(COURTS).map(([id, name], index) => {
        const current = live.find(match => match.court === id);
        const next = upcoming[index];
        return `<article class="panel"><h2>${name}</h2><p>目前</p>${list(current ? [current] : [], '空場')}
          <p>下一場</p>${list(next ? [next] : [], '待定')}</article>`;
      }).join('')}</div>`;
      break;
    case 'live':
      content = live.length ? `<div class="stack">${live.map(matchCard).join('')}</div>` : '<p class="muted">目前沒有進行中的比賽。</p>';
      break;
    case 'results':
      content = finished.length ? `<div class="stack">${finished.map(matchCard).join('')}</div>` : '<p class="muted">目前沒有已結束的比賽。</p>';
      break;
    case 'standings':
      content = rankingTable();
      break;
    case 'search':
      content = '<label for="search">隊伍或選手名稱</label><input type="search" id="search" placeholder="輸入名稱"><div class="stack" id="search-results"></div>';
      break;
  }
  view.innerHTML = `<h1>${sections[page]}</h1>${content}`;
  if (page === 'search') {
    const input = document.querySelector('#search');
    input.value = query;
    input.addEventListener('input', () => {
      query = input.value;
      renderSearchResults();
    });
    renderSearchResults();
  }
}

window.addEventListener('hashchange', render);
render();
if (!configured) message('等待管理員完成 Firebase 設定。');
else watchTournament({
  onData(value) {
    data = value;
    message(value ? '' : '等待計分員建立賽程。');
    render();
  },
  onConnection(value) {
    connected = value;
    updateHeader(data, connected);
  },
  onError(error) { message(explainError(error)); },
}).catch(error => message(explainError(error)));
