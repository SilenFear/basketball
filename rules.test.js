import { canApply, describe, replay, roundRobin, standings } from './rules.js';

const home = points => ({ type: 'score', side: 'home', points });
const away = points => ({ type: 'score', side: 'away', points });
const end = { type: 'endPeriod' };
const four = [end, end, end, end];
const teams = ['a', 'b', 'c', 'd'].map(id => ({ id, name: id }));
const match = (homeId, awayId, homePoints, awayPoints, stage = 'round') => ({
  home: homeId, away: awayId, stage, status: 'finished',
  summary: { winner: homePoints > awayPoints ? 'home' : 'away', totals: { home: homePoints, away: awayPoints } },
});

const cases = [
  ['每節得分表各節的數字加起來等於總分', { home: 5, away: 7 }, () => {
    const game = replay([home(2), away(3), end, away(1), end, away(3), end, home(3), end]);
    return Object.fromEntries(Object.keys(game.totals).map(side => [
      side, game.periods.reduce((sum, period) => sum + period[side], 0) === game.totals[side] ? game.totals[side] : null,
    ]));
  }],
  ['四節結束同分時不能結束比賽，會多出 OT1', [false, 'OT1', 5], () => {
    const game = replay([home(2), away(2), ...four]);
    return [game.finished, describe(game), game.periods.length];
  }],
  ['第二節得的分數不會算到第一節', [2, 3], () => replay([home(2), end, home(3)]).periods.slice(0, 2).map(p => p.home)],
  ['四節結束分出勝負', ['away', true], () => {
    const game = replay([away(3), ...four]);
    return [game.winner, game.finished];
  }],
  ['比賽結束後不能再計分', [true, 0], () => {
    const game = replay([home(2), ...four, away(3)]);
    return [Boolean(canApply(game, away(3))), game.totals.away];
  }],
  ['復原得分後重新計算', 2, () => replay([home(2), home(3)].slice(0, -1)).totals.home],
  ['復原結束事件後回到第四節', [false, '第 4 節'], () => {
    const game = replay([home(2), ...four].slice(0, -1));
    return [game.finished, describe(game)];
  }],
  ['OT1 同分可以開 OT2，OT2 分出勝負', ['OT2', 'away', 6], () => {
    const live = replay([...four, end]);
    const final = replay([...four, end, away(1), end]);
    return [describe(live), final.winner, final.periods.length];
  }],
  ['拒絕不合法的得分', [true, 0], () => {
    const game = replay([home(4)]);
    return [Boolean(canApply(game, home(4))), game.totals.home];
  }],
  ['四隊單循環只有六組且沒有重複', 6, () => new Set(roundRobin(teams).map(game => [game.home, game.away].sort().join())).size],
  ['排名先看勝場，忽略決賽和進行中的比賽', ['a', 2], () => {
    const games = [match('a', 'b', 11, 10), match('a', 'c', 11, 10), match('b', 'c', 30, 10),
      match('b', 'a', 100, 0, 'final'), { ...match('d', 'a', 50, 0), status: 'live' }];
    const [first] = standings(teams, games);
    return [first.id, first.wins];
  }],
  ['同勝場先看總得失分差', ['a', 'b', 7, 2], () => {
    const rows = standings(teams, [match('a', 'c', 10, 3), match('b', 'd', 20, 18)]);
    return [rows[0].id, rows[1].id, rows[0].difference, rows[1].difference];
  }],
  ['同勝場同分差再看總得分', ['b', 'a'], () => standings(teams, [
    match('a', 'c', 10, 3), match('b', 'd', 20, 13),
  ]).slice(0, 2).map(row => row.id)],
  ['資料完全相同以隊伍代號排序', ['a', 'b', 'c', 'd'], () => standings([...teams].reverse(), []).map(row => row.id)],
];

export const results = cases.map(([name, expected, run]) => {
  let actual;
  try {
    actual = run();
  } catch (error) {
    actual = error.message;
  }
  return { name, expected, actual, pass: JSON.stringify(actual) === JSON.stringify(expected) };
});

if (typeof document !== 'undefined') {
  const passed = results.filter(result => result.pass).length;
  document.querySelector('#test-summary').textContent = `${passed} / ${results.length} 項通過`;
  const list = document.querySelector('#test-results');
  for (const result of results) {
    const row = document.createElement('li');
    row.textContent = result.pass
      ? `通過 · ${result.name}`
      : `沒通過 · ${result.name}（預期 ${JSON.stringify(result.expected)}，實際 ${JSON.stringify(result.actual)}）`;
    row.className = result.pass ? 'pass' : 'fail';
    list.append(row);
  }
}
