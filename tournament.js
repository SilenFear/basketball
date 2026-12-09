import { canApply, replay, roundRobin, standings } from './rules.js';

export const COURTS = { c1: '一號球場', c2: '二號球場' };
export const TITLE = '景文籃球盃';

const teams = [
  { id: 't1', name: '北港浪潮', players: ['林海', '杜宇', '方岳', '江禾', '許星'] },
  { id: 't2', name: '石城飛鷹', players: ['陳羽', '吳辰', '高原', '何明', '林川'] },
  { id: 't3', name: '南丘雷霆', players: ['徐楓', '周雲', '鄭森', '馬嶺', '張風'] },
  { id: 't4', name: '青原獵豹', players: ['王青', '黃曜', '梁安', '沈陽', '趙泉'] },
];

const byId = items => Object.fromEntries(items.map(item => [item.id, item]));
export const orderedMatches = data => Object.values(data?.matches ?? {}).sort((a, b) => a.order - b.order);
export const rankings = data => standings(Object.values(data?.teams ?? {}), orderedMatches(data));

export function newTournament(updatedAt) {
  return {
    meta: { title: TITLE, sport: 'basketball', version: 1, updatedAt },
    teams: byId(teams),
    matches: byId(roundRobin(teams)),
    courts: { c1: { name: COURTS.c1 }, c2: { name: COURTS.c2 } },
  };
}

export function changeTournament(data, command, updatedAt) {
  if (command.type === 'reset') return newTournament(updatedAt);
  if (!data?.meta) throw new Error('請先建立示範賽事。');
  const next = structuredClone(data);
  next.meta.updatedAt = updatedAt;

  if (command.type === 'final') {
    const round = orderedMatches(next).filter(match => match.stage === 'round');
    if (next.matches.m7 || round.length !== 6 || round.some(match => match.status !== 'finished')) {
      throw new Error('六場循環賽結束後才能產生決賽。');
    }
    const [first, second] = rankings(next);
    next.matches.m7 = { id: 'm7', order: 7, stage: 'final', home: first.id, away: second.id, status: 'scheduled' };
    return next;
  }

  const match = next.matches?.[command.id];
  if (!match) throw new Error('找不到這場比賽。');
  next.events ??= {};
  const log = next.events[match.id] ?? {};
  const keys = Object.keys(log).sort((a, b) => Number(a) - Number(b));
  const state = replay(keys.map(key => log[key]));
  let summary = state;

  switch (command.type) {
    case 'start':
      if (match.status !== 'scheduled') throw new Error('這場比賽已經開始。');
      reserveCourt(next, match, command.court);
      match.status = 'live';
      break;
    case 'reopen':
      if (match.status !== 'finished') throw new Error('只能重開已結束的比賽。');
      if (match.stage === 'round' && next.matches.m7) {
        if (next.matches.m7.status !== 'scheduled') throw new Error('決賽已開始，循環賽成績已鎖定。');
        delete next.matches.m7;
      }
      reserveCourt(next, match, command.court ?? match.court);
      match.status = 'live';
      break;
    case 'undo':
      if (match.status !== 'live' || !keys.length) throw new Error('目前沒有可復原的計分紀錄。');
      if (keys.at(-1) !== command.lastEvent) throw new Error('比分已變更，請確認紀錄後再復原。');
      delete log[keys.pop()];
      summary = replay(keys.map(key => log[key]));
      break;
    case 'action': {
      if (match.status !== 'live') throw new Error('這場比賽目前無法計分。');
      if (state.period !== command.period) throw new Error('節次已變更，請確認節次後再計分。');
      const reason = canApply(state, command.action);
      if (reason) throw new Error(reason);
      match.eventSequence = Number(match.eventSequence ?? keys.at(-1) ?? 0) + 1;
      const key = String(match.eventSequence);
      log[key] = { ...command.action, time: updatedAt };
      summary = replay([...keys.map(oldKey => log[oldKey]), log[key]]);
      if (summary.finished) {
        match.status = 'finished';
        delete next.courts[match.court].matchId;
      }
      break;
    }
    default:
      throw new Error('不支援這個操作。');
  }

  match.summary = summary;
  const lastEvent = Object.keys(log).sort((a, b) => Number(a) - Number(b)).at(-1);
  if (lastEvent) {
    next.events[match.id] = log;
    match.lastEvent = lastEvent;
  } else {
    delete next.events[match.id];
    delete match.lastEvent;
  }
  return next;
}

function reserveCourt(data, match, courtId) {
  const court = data.courts?.[courtId];
  if (!court || court.matchId) throw new Error('該場地已有比賽，請選擇空閒場地。');
  court.matchId = match.id;
  match.court = courtId;
}

export function demoInProgress(updatedAt) {
  let data = newTournament(updatedAt);
  for (const [id, side] of [['m1', 'home'], ['m2', 'away'], ['m3', 'home']]) {
    data = changeTournament(data, { type: 'start', id, court: 'c1' }, updatedAt);
    for (let period = 0; period < (id === 'm3' ? 2 : 4); period += 1) {
      for (const points of [3, 2, 2, 1, 3]) {
        data = changeTournament(data, { type: 'action', id, period, action: { type: 'score', side, points } }, updatedAt);
      }
      const other = side === 'home' ? 'away' : 'home';
      for (const points of [2, 2, 3, 1]) {
        data = changeTournament(data, { type: 'action', id, period, action: { type: 'score', side: other, points } }, updatedAt);
      }
      data = changeTournament(data, { type: 'action', id, period, action: { type: 'endPeriod' } }, updatedAt);
    }
  }
  return data;
}
