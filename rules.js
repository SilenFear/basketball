const SIDES = ['home', 'away'];

export function periodLabel(index) {
  return index < 4 ? `第 ${index + 1} 節` : `OT${index - 3}`;
}

export function canApply(state, action) {
  if (state.finished) return '比賽已結束，請先重開並復原最後一次結束。';
  if (action?.type === 'endPeriod') return '';
  if (action?.type === 'score' && SIDES.includes(action.side) && [1, 2, 3].includes(action.points)) return '';
  return '得分必須是主隊或客隊的 1、2 或 3 分。';
}

export function replay(events = []) {
  const periods = Array.from({ length: 4 }, () => ({ home: 0, away: 0 }));
  const totals = { home: 0, away: 0 };
  let period = 0;
  let winner = null;

  for (const action of events) {
    if (canApply({ finished: Boolean(winner) }, action)) continue;
    if (action.type === 'score') {
      periods[period][action.side] += action.points;
      totals[action.side] += action.points;
    } else if (period >= 3 && totals.home !== totals.away) {
      winner = totals.home > totals.away ? 'home' : 'away';
    } else {
      period += 1;
      if (period >= periods.length) periods.push({ home: 0, away: 0 });
    }
  }

  return {
    periods, totals, period, finished: Boolean(winner), winner,
    method: winner ? (period > 3 ? '延長賽取勝' : '正規時間取勝') : null,
  };
}

export function describe(state) {
  return state.finished ? `比賽結束 · ${state.method}` : periodLabel(state.period);
}

export function roundRobin(teams) {
  const [a, b, c, d] = teams.map(team => team.id);
  return [[a, b], [c, d], [a, c], [b, d], [a, d], [b, c]]
    .map(([home, away], index) => ({
      id: `m${index + 1}`, order: index + 1, stage: 'round', home, away, status: 'scheduled',
    }));
}

export function standings(teams, matches) {
  const rows = teams.map(({ id, name }) => ({ id, name, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }));
  const byId = new Map(rows.map(row => [row.id, row]));
  for (const match of matches) {
    if (match.stage !== 'round' || match.status !== 'finished' || !match.summary?.winner) continue;
    const home = byId.get(match.home);
    const away = byId.get(match.away);
    if (!home || !away) continue;
    const totals = match.summary.totals;
    home.pointsFor += totals.home;
    home.pointsAgainst += totals.away;
    away.pointsFor += totals.away;
    away.pointsAgainst += totals.home;
    const [winner, loser] = match.summary.winner === 'home' ? [home, away] : [away, home];
    winner.wins += 1;
    loser.losses += 1;
  }

  for (const row of rows) row.difference = row.pointsFor - row.pointsAgainst;
  return rows
    .sort((a, b) => b.wins - a.wins || b.difference - a.difference || b.pointsFor - a.pointsFor || a.id.localeCompare(b.id))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}
