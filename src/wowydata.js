/**
 * WOWY data: turns an ESPN game summary into lineup "segments" (one per stretch where a team's
 * five stayed the same), each carrying both teams' counting stats for that stretch.
 * Completed games are cached (memory + localStorage). Live games are never cached.
 *
 * Same stint logic as computeLineups in GameLineups.jsx, plus FGA/FGM/3PA/3PM/FTA/FTM/TOV/OREB/DREB.
 */

const SUMMARY_URL = id => `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${id}`;
const PREFIX = 'wowy:v1:';
const KEYS = ['pts', 'fga', 'fgm', 'fg3a', 'fg3m', 'fta', 'ftm', 'tov', 'oreb', 'dreb'];
const mem = new Map();
const pending = new Map();

// swap these if your app already has its own image helpers
export const headshotUrl = id => `https://a.espncdn.com/i/headshots/nba/players/full/${id}.png`;

// team colors that vanish on a black background fall back to Slate blue
export const ringColor = hex => {
  const h = String(hex || '').replace('#', '');
  if (h.length !== 6) return '#2563eb';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.22 ? '#2563eb' : `#${h}`;
};

const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
const clockSecs = v => {
  const p = String(v || '0:00').split(':');
  return p.length === 2 ? parseFloat(p[0]) * 60 + parseFloat(p[1]) : parseFloat(p[0]) || 0;
};
const elapsed = (period, clock) => {
  const n = period || 1;
  const before = n <= 4 ? (n - 1) * 720 : 4 * 720 + (n - 5) * 300;
  return before + ((n > 4 ? 300 : 720) - clockSecs(clock));
};
const isGarbage = (period, clock, a, h) => {
  if (period !== 4) return false;
  const left = clockSecs(clock);
  const m = Math.abs(a - h);
  return (m >= 20 && left <= 360) || (m >= 15 && left <= 240) || (m >= 10 && left <= 120);
};
const possOf = c => c.fga + 0.44 * c.fta - c.oreb + c.tov;
const r1 = v => Math.round(v * 10) / 10;

/** ESPN summary JSON -> [{ id, abbr, color, label, players: {id: displayName}, segs: compact[] }] (away first) */
export function computeWowy(j) {
  const sorted = [...(j?.plays || [])].sort((a, b) => num(a.sequenceNumber) - num(b.sequenceNumber));
  const teamOf = {};
  const teams = {};
  const starters = {};

  (j?.boxscore?.players || []).forEach(t => {
    const tid = String(t.team?.id);
    teams[tid] = { id: tid, abbr: t.team?.abbreviation || tid, color: t.team?.color || '', players: {}, segs: [] };
    starters[tid] = [];
    (t.statistics?.[0]?.athletes || []).forEach(a => {
      const id = String(a.athlete?.id);
      teamOf[id] = tid;
      teams[tid].players[id] = String(a.athlete?.displayName || id);
      if (a.starter) starters[tid].push(id);
    });
  });
  const tids = Object.keys(teams);
  if (tids.length !== 2) return [];

  // starters fallback: first five players seen on the floor
  tids.forEach(tid => {
    if (starters[tid].length === 5) return;
    const seen = new Set(), entered = new Set();
    for (const p of sorted) {
      if (seen.size >= 5) break;
      const isSub = p.type?.text === 'Substitution';
      (p.participants || []).forEach((pt, i) => {
        const id = String(pt.athlete?.id);
        if (teamOf[id] !== tid) return;
        if (isSub && i === 0) { entered.add(id); return; }
        if (!entered.has(id) && seen.size < 5) seen.add(id);
      });
    }
    starters[tid] = [...seen];
  });

  // home/away: header first, scoring-play inference as a fallback
  const comp = j?.header?.competitions?.[0];
  const side = {};
  (comp?.competitors || []).forEach(c => { side[String(c.team?.id)] = c.homeAway; });
  if (tids.some(t => !side[t])) {
    let pa = 0, ph = 0;
    for (const p of sorted) {
      const a = num(p.awayScore), h = num(p.homeScore);
      const tid = p.team?.id != null ? String(p.team.id) : null;
      if (p.scoringPlay && tid && !side[tid]) side[tid] = a > pa ? 'away' : h > ph ? 'home' : undefined;
      pa = a; ph = h;
    }
    if (side[tids[0]] && !side[tids[1]]) side[tids[1]] = side[tids[0]] === 'away' ? 'home' : 'away';
    if (side[tids[1]] && !side[tids[0]]) side[tids[0]] = side[tids[1]] === 'away' ? 'home' : 'away';
  }

  const cum = {};
  tids.forEach(tid => { cum[tid] = Object.fromEntries(KEYS.map(k => [k, 0])); });
  const oppOf = tid => tids.find(x => x !== tid);
  const playTeam = p => {
    const t = p.team?.id != null ? String(p.team.id) : null;
    if (t && cum[t]) return t;
    const a = p.participants?.[0]?.athlete?.id;
    return a != null ? teamOf[String(a)] : null;
  };
  const tally = p => {
    const type = String(p.type?.text || '');
    const tid = playTeam(p);
    if (!tid || !cum[tid]) return;
    const c = cum[tid];
    if (/^free throw/i.test(type)) { c.fta++; if (p.scoringPlay) c.ftm++; }
    else if (/turnover/i.test(type)) c.tov++;
    else if (/^offensive.*rebound/i.test(type)) c.oreb++;
    else if (/^defensive.*rebound/i.test(type)) c.dreb++;
    else if (p.shootingPlay && num(p.pointsAttempted) > 0) {
      const three = num(p.pointsAttempted) === 3;
      c.fga++;
      if (three) c.fg3a++;
      if (p.scoringPlay) { c.fgm++; if (three) c.fg3m++; }
    }
  };

  let gtHit = false;
  const state = {};
  tids.forEach(tid => { state[tid] = { on: new Set(starters[tid]) }; });

  const open = (tid, t, a, h) => {
    const s = state[tid];
    s.t0 = t; s.a0 = a; s.h0 = h;
    s.snapT = { ...cum[tid] };
    s.snapO = { ...cum[oppOf(tid)] };
  };
  tids.forEach(tid => open(tid, 0, 0, 0));

  const close = (tid, t, a, h) => {
    const s = state[tid];
    if (s.on.size !== 5 || s.t0 == null) return;
    const away = side[tid] === 'away';
    const mine = away ? a - s.a0 : h - s.h0;
    const opp = away ? h - s.h0 : a - s.a0;
    const dur = t - s.t0;
    const nowT = cum[tid], nowO = cum[oppOf(tid)];
    const tA = KEYS.map(k => (k === 'pts' ? mine : nowT[k] - s.snapT[k]));
    const oA = KEYS.map(k => (k === 'pts' ? opp : nowO[k] - s.snapO[k]));
    const dp = Math.max(((possOf(nowT) - possOf(s.snapT)) + (possOf(nowO) - possOf(s.snapO))) / 2, 0);
    if (dur <= 0 && tA.every(v => !v) && oA.every(v => !v)) return;
    teams[tid].segs.push([r1(Math.max(dur, 0)), gtHit ? 1 : 0, r1(dp), [...s.on].sort(), tA, oA]);
  };

  let last = { t: 0, a: 0, h: 0 };
  for (const p of sorted) {
    const t = elapsed(p.period?.number, p.clock?.displayValue);
    const a = num(p.awayScore), h = num(p.homeScore);
    last = { t, a, h };
    if (!gtHit && isGarbage(p.period?.number, p.clock?.displayValue, a, h)) {
      tids.forEach(tid => close(tid, t, a, h));
      gtHit = true;
      tids.forEach(tid => { if (state[tid].on.size === 5) open(tid, t, a, h); });
    }
    if (p.type?.text !== 'Substitution') { tally(p); continue; }
    const [inn, out] = p.participants || [];
    const tid = teamOf[String(inn?.athlete?.id)];
    if (!tid || !state[tid]) continue;
    const s = state[tid];
    close(tid, t, a, h);
    if (out) s.on.delete(String(out.athlete?.id));
    if (inn) s.on.add(String(inn.athlete?.id));
    if (s.on.size === 5) open(tid, t, a, h); else s.t0 = null;
  }
  tids.forEach(tid => close(tid, last.t, last.a, last.h));

  const when = comp?.date
    ? new Date(comp.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : '';
  return tids
    .map(tid => ({
      id: tid,
      abbr: teams[tid].abbr,
      color: teams[tid].color,
      players: teams[tid].players,
      label: `${side[tid] === 'home' ? 'vs' : '@'} ${teams[oppOf(tid)].abbr}${when ? ` · ${when}` : ''}`,
      segs: teams[tid].segs,
      isHome: side[tid] === 'home',
    }))
    .sort((a, b) => Number(a.isHome) - Number(b.isHome));
}

/* compact [secs, gt, poss, ids, teamStats, oppStats] -> the object shape wowy.jsx reads */
const toSide = (arr, poss) => {
  const o = Object.fromEntries(KEYS.map((k, i) => [k, arr[i]]));
  o.poss = poss;
  return o;
};
const hydrate = (gameId, raw) =>
  raw.map(t => ({
    ...t,
    gameId,
    segs: t.segs.map(([secs, gt, poss, on, ta, oa]) => ({
      gameId, secs, gt: !!gt, on, team: toSide(ta, poss), opp: toSide(oa, poss),
    })),
  }));

function saveLocal(key, d) {
  const s = JSON.stringify(d);
  try { localStorage.setItem(key, s); return; } catch (e) { /* full: evict old WOWY entries */ }
  try {
    Object.keys(localStorage).filter(k => k.startsWith(PREFIX) && k !== key).slice(0, 40).forEach(k => localStorage.removeItem(k));
    localStorage.setItem(key, s);
  } catch (e) { /* give up; it just refetches next time */ }
}

export function getGameWowy(gameId) {
  const key = `${PREFIX}${gameId}`;
  if (mem.has(key)) return Promise.resolve(mem.get(key));
  try {
    const raw = localStorage.getItem(key);
    if (raw) { const d = hydrate(gameId, JSON.parse(raw)); mem.set(key, d); return Promise.resolve(d); }
  } catch (e) { /* ignore */ }
  if (pending.has(key)) return pending.get(key);
  const p = fetch(SUMMARY_URL(gameId))
    .then(r => { if (!r.ok) throw new Error(`ESPN ${r.status}`); return r.json(); })
    .then(j => {
      const raw = computeWowy(j);
      const d = hydrate(gameId, raw);
      const done = j?.header?.competitions?.[0]?.status?.type?.completed === true;
      if (done && raw.length) { mem.set(key, d); saveLocal(key, raw); }   // live games are never cached
      return d;
    })
    .finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}