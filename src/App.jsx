import React, { useState, useEffect, useLayoutEffect, useRef, lazy, Suspense } from 'react';
import { useWebHaptics } from 'web-haptics/react';

import logo from './assets/slate-logo.png';
import { Search, Star } from 'lucide-react';
import MLBApp from './MLBApp';
import Betting from './Betting';
import SlateBot from "./SlateBot";
import GameTicker from './GameTicker';
import PlayerGameBreakdown from './PlayerGameBreakdown';
import PlayerComparison from './PlayerComparison';
import PlayerStatsPage from './PlayerStatsPage';
import TeamSchedule from './TeamSchedule';
import TeamStatsPage from './TeamStatsPage';
import SalaryCap from './SalaryCap';
import Leaderboards from './Leaderboards';
import GameLineups from './GameLineups';
import RecentMatchups from './RecentMatchups';
import PlayerAverages, { sortByAverages } from './PlayerAverages';
import Momentum from './Momentum';
import BackButton from './BackButton';
import useOnCourt from './useOnCourt';
import NetRatingView from './NetRatingView';
import ShotChart from './ShotChart';
import { GameWowy, TeamWowy } from './WowyPanel';
import Wowy from './wowy';
import { warmOnOff } from './usePlayerOnOff';
import SplashIntro from './SplashIntro';
const GameReplay = lazy(() => import('./GameReplay'));

const fmtAmerican = (v) => {
  if (v == null || v === '') return null;
  const n = parseInt(String(v).replace('+', ''), 10);
  if (Number.isNaN(n)) return null;
  return n > 0 ? `+${n}` : `${n}`;
};
const fmtLine = (n) => (n === 0 ? 'PK' : n > 0 ? `+${n}` : `${n}`);

// Fallback only: used when ESPN lists no channel for a game. Primary local outlet per team, 2026-27.
// Teams not listed (ATL, IND, LAL, MEM, MIL, MIN, SA) stay blank until ESPN supplies one.
const LOCAL_TV = {
  BKN: 'YES Network', BOS: 'NBC Sports Boston', CHA: 'WAXN-TV', CHI: 'Chicago Sports Network',
  CLE: 'WOIO', DAL: 'MavsTV', DEN: 'Altitude Sports', DET: 'WMYD', GS: 'NBC Sports Bay Area',
  HOU: 'Space City Home Network', LAC: 'ClipperVision', MIA: 'WPLG', NO: 'Gulf Coast Sports',
  NY: 'MSG Network', OKC: 'Thunder Gameday Network', ORL: 'WRDQ', PHI: 'NBC Sports Philadelphia',
  PHX: "Arizona's Family Sports", POR: 'Rip City TV Network', SAC: 'NBC Sports California',
  TOR: 'Sportsnet', UTAH: 'KJZZ-TV', WSH: 'Monumental Sports Network',
};

const NATIONAL_TV = /^(espn2?|abc|nbc|nbcsn|peacock|prime video|amazon.*|nba tv|tnt|tbs)$/i;

// Every channel ESPN lists for a game, from any field it uses
const broadcastNames = (competition) => {
  const out = [];
  const add = (n) => { if (n && !out.includes(n)) out.push(n); };
  (competition?.broadcasts || []).forEach((b) => {
    (b.names || []).forEach(add);
    add(b.media?.shortName);
  });
  (competition?.geoBroadcasts || []).forEach((b) => add(b.media?.shortName));
  if (!out.some((n) => NATIONAL_TV.test(n))) {
    // Not a national game: add each team's local outlet after ESPN's own list (away, then home)
    const side = (ha) => competition?.competitors?.find((c) => c.homeAway === ha)?.team?.abbreviation;
    [side('away'), side('home')].forEach((abbr) => add(LOCAL_TV[abbr]));
  }
  return out;
};

const OddsCell = ({ line, price, dim }) => (
  <div className="text-center whitespace-nowrap leading-tight">
    <div className={`text-base font-semibold ${dim ? 'text-gray-500' : 'text-white'}`}>
      {price ?? '—'}
    </div>
    <div className="text-[10px] text-gray-500 h-3">{line || '\u00A0'}</div>
  </div>
);

function OddsTable({ game, odds, awayProb, homeProb }) {
  if (!odds) return null;

  const awayWins = awayProb != null && homeProb != null && awayProb > homeProb;
  const homeWins = awayProb != null && homeProb != null && homeProb > awayProb;

  const rows = [
    {
      abbr: game.awayTeam,
      spread: fmtLine(odds.awaySpread),
      spreadPx: fmtAmerican(odds.awaySpreadPrice),
      total: odds.total != null ? `O ${odds.total}` : null,
      totalPx: fmtAmerican(odds.overPrice),
      ml: fmtAmerican(odds.awayML),
      prob: awayProb != null ? `${awayProb}%` : null,
      winning: awayWins,
    },
    {
      abbr: game.homeTeam,
      spread: fmtLine(odds.homeSpread),
      spreadPx: fmtAmerican(odds.homeSpreadPrice),
      total: odds.total != null ? `U ${odds.total}` : null,
      totalPx: fmtAmerican(odds.underPrice),
      ml: fmtAmerican(odds.homeML),
      prob: homeProb != null ? `${homeProb}%` : null,
      winning: homeWins,
    },
  ];

  const cols = 'grid-cols-[2.5rem_repeat(4,minmax(0,1fr))]';

  return (
    <div className="mt-2 pt-2 border-t border-zinc-800">
      <div className={`grid ${cols} text-[10px] uppercase tracking-widest text-gray-500 pb-1`}>
        <span />
        <span className="text-center">Spread</span>
        <span className="text-center">Total</span>
        <span className="text-center">ML</span>
        <span className="text-center">Win</span>
      </div>
      {rows.map((r, i) => (
        <div
          key={r.abbr}
          className={`grid ${cols} items-center py-1.5 ${i > 0 ? 'border-t border-zinc-800/60' : ''}`}
        >
          <span className="text-sm font-bold" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{r.abbr}</span>
          <OddsCell line={r.spread} price={r.spreadPx} />
          <OddsCell line={r.total} price={r.totalPx} />
          <OddsCell price={r.ml} />
          <OddsCell price={r.prob} dim={!r.winning} />
        </div>
      ))}
    </div>
  );
}

function SportsApp() {

  // Store API key safely (in production, use environment variables)
 

  const [sport, setSport] = useState(() => localStorage.getItem('lastSport') || 'NBA');
  const [activeFilter, setActiveFilter] = useState('All');
  const [liveGames, setLiveGames] = useState([]);
  const [loading, setLoading] = useState(true);
const [appReady, setAppReady] = useState(false);
  const [bettingOdds, setBettingOdds] = useState(() => {
    // Load cached odds from localStorage on initial load
    const cached = localStorage.getItem('bettingOdds');
    return cached ? JSON.parse(cached) : {};
  });
  const [selectedGame, setSelectedGame] = useState(null);
  const [gameDetails, setGameDetails] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  
  const [showSearchResults, setShowSearchResults] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState(null);
  const [playerStats, setPlayerStats] = useState(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState('away');
  const [showStandings, setShowStandings] = useState(false);
  const [standings, setStandings] = useState({ eastern: [], western: [] });
  const [loadingStandings, setLoadingStandings] = useState(false);
  const [selectedConference, setSelectedConference] = useState('Eastern');
  const [standingsView, setStandingsView] = useState('standings');
  const [selectedTeamInfo, setSelectedTeamInfo] = useState(null);
  const [teamStats, setTeamStats] = useState(null);
  const [loadingTeamStats, setLoadingTeamStats] = useState(false);
  const [previousTeamInfo, setPreviousTeamInfo] = useState(null);
  const [navigationStack, setNavigationStack] = useState([]); // NEW: Track navigation history
  const [isSwipeClosing, setIsSwipeClosing] = useState(false);
const [swipeOffset, setSwipeOffset] = useState(0);
const [teamSwipeOffset, setTeamSwipeOffset] = useState(0);
const [isTransitioning, setIsTransitioning] = useState(false);
const [showSearch, setShowSearch] = useState(false);
const [slideDirection, setSlideDirection] = useState('right'); // 'right' = coming in, 'left' = going out
const [favoriteTeams, setFavoriteTeams] = useState(() => {
  const saved = localStorage.getItem('favoriteTeams');
  return saved ? JSON.parse(saved) : [];
});
const [openingOdds, setOpeningOdds] = useState(() => {
  const cached = localStorage.getItem('openingOdds');
  return cached ? JSON.parse(cached) : {};
});
const [selectedNBAPlayer, setSelectedNBAPlayer] = useState(null);
const [nbaPlayerStats, setNbaPlayerStats] = useState(null);
const [loadingNBAStats, setLoadingNBAStats] = useState(false);
// ADD THESE TWO LINES:
const [selectedStatSeason, setSelectedStatSeason] = useState(null);
const [availableSeasons, setAvailableSeasons] = useState([]);
const [noPlayerAnim, setNoPlayerAnim] = useState(false);
const [compareTeam, setCompareTeam] = useState(null);
const [isCompareMode, setIsCompareMode] = useState(false);
const [compareTeamStats, setCompareTeamStats] = useState(null);
const [showAllUpcoming, setShowAllUpcoming] = useState(false);
const [selectedGamePlayer, setSelectedGamePlayer] = useState(null);
const [showFavorites, setShowFavorites] = useState(false);
const [showRoster, setShowRoster] = useState(false);
const [showSalary, setShowSalary] = useState(false);
const [leaderboard, setLeaderboard] = useState(null);   // { scope, statKey, season?, highlightId? }
const [rosterData, setRosterData] = useState(null);
const [pregameMatchupStats, setPregameMatchupStats] = useState(null);
const [winProbabilities, setWinProbabilities] = useState(() => {
  const cached = localStorage.getItem('winProbabilities');
  return cached ? JSON.parse(cached) : {};
});
const gameDetailScrollRef = useRef(null);
const [gameTeamRecords, setGameTeamRecords] = useState(null);
const [currentGameIndex, setCurrentGameIndex] = useState(0);
const [scoreboardSwipeX, setScoreboardSwipeX] = useState(0);
const [isScoreboardSwiping, setIsScoreboardSwiping] = useState(false);
const scoreboardSwipeStart = useRef(null);
const scoreboardRef = useRef(null);
const [showPlayerComparison, setShowPlayerComparison] = useState(false);
const [playerCache, setPlayerCache] = useState({});
const favoritesRef = useRef(null);
const standingsRef = useRef(null);
const gameDetailRef = useRef(null);
const teamStatsRef = useRef(null);
const nbaPlayerRef = useRef(null);
const rosterRef = useRef(null);
const salaryRef = useRef(null);
const leaderboardRef = useRef(null);
const lbStandingsRef = useRef(null);
const { trigger } = useWebHaptics();
const [showReplay, setShowReplay] = useState(false);
const [gameOverTeam, setGameOverTeam] = useState(false);
useEffect(() => { setShowReplay(false); }, [selectedGame?.id]);
useEffect(() => {
  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 3000));
  idle(() => warmOnOff());
}, []);

const liveOnCourt = useOnCourt(gameDetails, !!selectedGame?.isLive);

// ── swipe between AWAY / GAME / HOME tabs ──
const GAME_TABS = ['away', 'game', 'home'];
const tabTrackRef = useRef(null);
const tabClaim = useRef(false);   // true while the tab swipe owns a gesture
const selectedTeamRef = useRef(selectedTeam);
selectedTeamRef.current = selectedTeam;
const [peek, setPeek] = useState(null);   // 'next' | 'prev' while a swipe is in progress

useLayoutEffect(() => {
  if (peek) return;
  const el = tabTrackRef.current;
  if (el) { el.style.transition = 'none'; el.style.transform = ''; }
}, [peek, selectedTeam]);

useEffect(() => {
  const el = tabTrackRef.current;
  if (!el) return undefined;
  const wrap = el.parentElement;
  let sx = null, sy = null, mode = null, dir = null, sc = null, busy = false, t0 = 0, timer = null;

  const hScroller = (node) => {
    while (node && node !== wrap) {
      if (node.scrollWidth > node.clientWidth + 1) {
        const ox = getComputedStyle(node).overflowX;
        if (ox === 'auto' || ox === 'scroll') return node;
      }
      node = node.parentElement;
    }
    return null;
  };

  const onStart = (e) => {
    if (busy || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 30) return;   // left edge belongs to swipe-back
    sx = t.clientX; sy = t.clientY; mode = null; dir = null; t0 = Date.now();
    sc = hScroller(e.target);
  };

  const onMove = (e) => {
    if (sx === null) return;
    const t = e.touches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (mode === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) { sx = null; return; }
      if (sc) {   // wide tables scroll first; swipe tabs only when the table is at its edge
        const atLeft = sc.scrollLeft <= 1;
        const atRight = sc.scrollLeft >= sc.scrollWidth - sc.clientWidth - 1;
        if ((dx > 0 && !atLeft) || (dx < 0 && !atRight)) { sx = null; return; }
      }
      mode = 'h';
      const i = GAME_TABS.indexOf(selectedTeamRef.current);
      const n = dx < 0 ? i + 1 : i - 1;
      if (n < 0 || n >= GAME_TABS.length) { sx = null; mode = null; return; }   // edge tab: game swipe takes over
      dir = dx < 0 ? 'next' : 'prev'; setPeek(dir); tabClaim.current = true;
    }
    if (e.cancelable) e.preventDefault();
    if (dir && el.children.length < 2) return;   // neighbor pane not rendered yet
    const W = wrap.clientWidth || window.innerWidth;
    let off;
    if (dir === 'next') off = Math.max(-W, Math.min(0, dx));
    else if (dir === 'prev') off = Math.max(0, Math.min(W, dx));
    else off = dx * 0.2;   // no tab in that direction: rubber-band
    el.style.transition = 'none';
    el.style.transform = `translateX(${dir === 'prev' ? off - W : off}px)`;
  };

  const settle = (commit, target, W) => {
    tabClaim.current = false;
    const end = dir === 'prev' ? (commit ? 0 : -W) : (commit ? -W : 0);
    busy = true;
    el.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.transform = `translateX(${end}px)`;
    timer = setTimeout(() => {
      if (commit && target) { trigger('selection'); setSelectedTeam(target); }
      setPeek(null);
      dir = null; busy = false;
    }, 290);
  };

  const onEnd = (e) => {
    if (sx === null || mode !== 'h') { sx = null; mode = null; return; }
    const dx = e.changedTouches[0].clientX - sx;
    const W = wrap.clientWidth || window.innerWidth;
    const fast = Math.abs(dx) / Math.max(Date.now() - t0, 1) > 0.5;
    const i = GAME_TABS.indexOf(selectedTeamRef.current);
    const target = dir === 'next' ? GAME_TABS[i + 1] : dir === 'prev' ? GAME_TABS[i - 1] : null;
    const rightWay = dir === 'next' ? dx < 0 : dx > 0;
    const commit = !!dir && rightWay && Math.abs(dx) > 30 && (Math.abs(dx) > W * 0.3 || fast);
    sx = null; mode = null;
    settle(commit, target, W);
  };

  const onCancel = () => {
    if (mode !== 'h') { sx = null; mode = null; return; }
    const W = wrap.clientWidth || window.innerWidth;
    sx = null; mode = null;
    settle(false, null, W);
  };

  el.addEventListener('touchstart', onStart, { passive: true });
  el.addEventListener('touchmove', onMove, { passive: false });
  el.addEventListener('touchend', onEnd);
  el.addEventListener('touchcancel', onCancel);
  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onCancel);
    clearTimeout(timer);
  };
}, [selectedGame?.id, !!gameDetails, loadingDetails]);

// ── swipe between GAMES (slides the whole page) ──
const gameTrackRef = useRef(null);
const goGameRef = useRef(null);
const gamesLenRef = useRef(0);
const gameIdxRef = useRef(0);
gamesLenRef.current = liveGames.length;
gameIdxRef.current = currentGameIndex;
const [gamePeek, setGamePeek] = useState(null);

useEffect(() => {
  const i = liveGames.findIndex(g => g.id === selectedGame?.id);
  if (i !== currentGameIndex) setCurrentGameIndex(i);
}, [selectedGame?.id, liveGames]);

useLayoutEffect(() => {
  if (gamePeek) return;
  const el = gameTrackRef.current;
  if (el) { el.style.transition = 'none'; el.style.transform = ''; }
}, [gamePeek, selectedGame?.id]);

useEffect(() => {
  const el = gameTrackRef.current;
  if (!el) return undefined;
  const wrap = el.parentElement;
  let sx = null, sy = null, mode = null, dir = null, sc = null, busy = false, t0 = 0, timer = null;

  const hScroller = (node) => {
    while (node && node !== wrap) {
      if (node.scrollWidth > node.clientWidth + 1) {
        const ox = getComputedStyle(node).overflowX;
        if (ox === 'auto' || ox === 'scroll') return node;
      }
      node = node.parentElement;
    }
    return null;
  };

  const onStart = (e) => {
    if (busy || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (t.clientX <= 30) return;   // left edge belongs to swipe-back
    sx = t.clientX; sy = t.clientY; mode = null; dir = null; t0 = Date.now();
    sc = hScroller(e.target);
  };

  const onMove = (e) => {
    if (sx === null) return;
    const t = e.touches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (mode === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) { sx = null; return; }
      if (tabClaim.current) { sx = null; return; }   // the tab swipe has this one
      if (e.target.closest && e.target.closest('[data-no-swipe]')) { sx = null; return; }   // chart owns its touches
      if (sc) {
        const atLeft = sc.scrollLeft <= 1;
        const atRight = sc.scrollLeft >= sc.scrollWidth - sc.clientWidth - 1;
        if ((dx > 0 && !atLeft) || (dx < 0 && !atRight)) { sx = null; return; }
      }
      mode = 'h';
      const i = gameIdxRef.current;
      const n = dx < 0 ? i + 1 : i - 1;
      if (i >= 0 && n >= 0 && n < gamesLenRef.current) { dir = dx < 0 ? 'next' : 'prev'; setGamePeek(dir); }
    }
    if (e.cancelable) e.preventDefault();
    if (dir && el.children.length < 2) return;   // neighbor pane not rendered yet
    const W = wrap.clientWidth || window.innerWidth;
    let off;
    if (dir === 'next') off = Math.max(-W, Math.min(0, dx));
    else if (dir === 'prev') off = Math.max(0, Math.min(W, dx));
    else off = dx * 0.2;   // first/last game: rubber-band
    el.style.transition = 'none';
    el.style.transform = `translateX(${dir === 'prev' ? off - W : off}px)`;
  };

  const settle = (commit, W) => {
    const end = dir === 'prev' ? (commit ? 0 : -W) : (commit ? -W : 0);
    busy = true;
    el.style.transition = 'transform 0.28s cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.transform = `translateX(${end}px)`;
    const d = dir;
    timer = setTimeout(() => {
      if (commit && d && goGameRef.current) goGameRef.current(d);
      setGamePeek(null);
      dir = null; busy = false;
    }, 290);
  };

  const onEnd = (e) => {
    if (sx === null || mode !== 'h') { sx = null; mode = null; return; }
    const dx = e.changedTouches[0].clientX - sx;
    const W = wrap.clientWidth || window.innerWidth;
    const fast = Math.abs(dx) / Math.max(Date.now() - t0, 1) > 0.5;
    const rightWay = dir === 'next' ? dx < 0 : dx > 0;
    const commit = !!dir && rightWay && Math.abs(dx) > 30 && (Math.abs(dx) > W * 0.3 || fast);
    sx = null; mode = null;
    settle(commit, W);
  };

  const onCancel = () => {
    if (mode !== 'h') { sx = null; mode = null; return; }
    const W = wrap.clientWidth || window.innerWidth;
    sx = null; mode = null;
    settle(false, W);
  };

  el.addEventListener('touchstart', onStart, { passive: true });
  el.addEventListener('touchmove', onMove, { passive: false });
  el.addEventListener('touchend', onEnd);
  el.addEventListener('touchcancel', onCancel);
  return () => {
    el.removeEventListener('touchstart', onStart);
    el.removeEventListener('touchmove', onMove);
    el.removeEventListener('touchend', onEnd);
    el.removeEventListener('touchcancel', onCancel);
    clearTimeout(timer);
  };
}, [!!selectedGame]);

// Lightweight preview of the neighboring game while you drag
const renderGamePreview = (g) => (
  <div>
   <div className="bg-black rounded-2xl px-1 pt-0 pb-3 mb-2">
      {renderScoreBug(g, false)}
      <div className="hidden">
        <div className="flex flex-col items-center flex-1">
          <img src={g.awayLogo} alt={g.awayTeam} className="w-10 h-10 mb-1" />
          <span className="text-base font-bold whitespace-nowrap" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{teamCities[g.awayTeam] || g.awayTeam}</span>
          {g.awayRecord && <span className="text-xs text-gray-400">{g.awayRecord}</span>}
          {!g.isPreGame && <span className="text-4xl font-bold mt-3 text-white">{g.awayScore}</span>}
        </div>
        <div className="flex flex-col items-center px-4 pt-2 min-w-[90px] text-center">
          {g.isLive && <span className="text-red-500 font-bold text-xs tracking-widest uppercase">Live</span>}
          {g.isLive && <span className="text-xs text-gray-400">Q{g.period} • {g.clock}</span>}
          {g.isPreGame && <span className="text-gray-300 text-sm font-semibold">{formatGameTime(g.gameTime)}</span>}
          {g.isFinal && <span className="text-gray-400 text-xs font-bold tracking-widest uppercase">Final</span>}
        </div>
        <div className="flex flex-col items-center flex-1">
          <img src={g.homeLogo} alt={g.homeTeam} className="w-10 h-10 mb-1" />
          <span className="text-base font-bold whitespace-nowrap" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{teamCities[g.homeTeam] || g.homeTeam}</span>
          {g.homeRecord && <span className="text-xs text-gray-400">{g.homeRecord}</span>}
          {!g.isPreGame && <span className="text-4xl font-bold mt-3 text-white">{g.homeScore}</span>}
        </div>
      </div>
    </div>
    <div className="flex gap-2 mb-3 mt-3">
      {[g.awayTeam, 'Game', g.homeTeam].map((l, i) => (
        <div key={i} className={`flex-1 py-2 rounded-xl font-bold text-base text-center ${i === 0 ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-gray-300'}`} style={{ fontFamily: 'Rajdhani, sans-serif' }}>{l}</div>
      ))}
    </div>
    <div className="skeleton rounded-2xl" style={{ height: 260 }} />
  </div>
);


// Live games: keep the box score and plays fresh (the page only refreshed when you came back to the app)
useEffect(() => {
  if (!selectedGame?.isLive) return undefined;
  const id = setInterval(async () => {
    if (document.hidden) return;
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${selectedGame.id}`);
      const data = await res.json();
      setGameDetails(prev => (prev ? { ...prev, boxscore: data.boxscore, header: data.header, plays: data.plays } : prev));

      // Keep the top scoreboard in step with the box score
      const comp = data.header?.competitions?.[0];
      const home = comp?.competitors?.find(c => c.homeAway === 'home');
      const away = comp?.competitors?.find(c => c.homeAway === 'away');
      if (comp && home && away) {
        setSelectedGame(prev => (prev && prev.id === selectedGame.id ? {
          ...prev,
          homeScore: home.score ?? prev.homeScore,
          awayScore: away.score ?? prev.awayScore,
          period: comp.status?.period ?? prev.period,
          clock: comp.status?.displayClock ?? prev.clock,
        } : prev));
      }
    } catch (e) { /* try again next tick */ }
  }, 10000);
  return () => clearInterval(id);
}, [selectedGame?.id, selectedGame?.isLive]);

useEffect(() => {
  localStorage.setItem('lastSport', sport);
}, [sport]);

const toggleFavorite = (teamAbbr) => {
  setFavoriteTeams(prev => {
    const newFavorites = prev.includes(teamAbbr)
      ? prev.filter(t => t !== teamAbbr)
      : [...prev, teamAbbr];
    
    localStorage.setItem('favoriteTeams', JSON.stringify(newFavorites));
    return newFavorites;
  });
};

const fetchGameTeamRecords = async (awayAbbr, homeAbbr) => {
  try {
    const cacheKey = 'gameTeamRecords_cache';
    const cacheTimeKey = 'gameTeamRecords_cache_time';
    const now = Date.now();
    const cacheTime = localStorage.getItem(cacheTimeKey);

    // Use cache if less than 24 hours old
    if (cacheTime && (now - parseInt(cacheTime)) < 86400000) {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        setGameTeamRecords(JSON.parse(cached));
        return;
      }
    }

    const response = await fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings');
    const data = await response.json();
    
    const records = {};
    data.children.forEach(conf => {
      conf.standings.entries.forEach(entry => {
        const abbr = entry.team.abbreviation;
        const getStat = (name) => entry.stats.find(s => s.name === name)?.displayValue || '-';
        records[abbr] = {
          away: getStat('Road'),
          home: getStat('Home')
        };
      });
    });

    // Cache all 30 teams at once
    localStorage.setItem(cacheKey, JSON.stringify(records));
    localStorage.setItem(cacheTimeKey, now.toString());
    
    setGameTeamRecords(records);
  } catch (error) {
    console.error('Error fetching team records:', error);
  }
};


  
  const filters = [
    { name: 'All', emoji: '🏀' },
    { name: 'Football', emoji: '🏈' },
    { name: 'Basketball', emoji: '🏀' },
    { name: 'Baseball', emoji: '⚾' },
    { name: 'Hockey', emoji: '🏒' },
    { name: 'Soccer', emoji: '⚽' }
  ];
  
  const teamFullNames = {
    'ATL': 'Atlanta Hawks',
    'BOS': 'Boston Celtics',
    'BKN': 'Brooklyn Nets',
    'CHA': 'Charlotte Hornets',
    'CHI': 'Chicago Bulls',
    'CLE': 'Cleveland Cavaliers',
    'DAL': 'Dallas Mavericks',
    'DEN': 'Denver Nuggets',
    'DET': 'Detroit Pistons',
    'GS': 'Golden State Warriors',
    'HOU': 'Houston Rockets',
    'IND': 'Indiana Pacers',
    'LAC': 'LA Clippers',
    'LAL': 'Los Angeles Lakers',
    'MEM': 'Memphis Grizzlies',
    'MIA': 'Miami Heat',
    'MIL': 'Milwaukee Bucks',
    'MIN': 'Minnesota Timberwolves',
    'NO': 'New Orleans Pelicans',
    'NY': 'New York Knicks',
    'OKC': 'Oklahoma City Thunder',
    'ORL': 'Orlando Magic',
    'PHI': 'Philadelphia 76ers',
    'PHX': 'Phoenix Suns',
    'POR': 'Portland Trail Blazers',
    'SAC': 'Sacramento Kings',
    'SA': 'San Antonio Spurs',
    'TOR': 'Toronto Raptors',
    'UTAH': 'Utah Jazz',
    'WSH': 'Washington Wizards'
  };

  const teamColors = {
    'ATL': '#E03A3E',
    'BOS': '#007A33',
    'BKN': '#000000',
    'CHA': '#1D1160',
    'CHI': '#CE1141',
    'CLE': '#860038',
    'DAL': '#00538C',
    'DEN': '#0E2240',
    'DET': '#C8102E',
    'GS': '#1D428A',
    'HOU': '#CE1141',
    'IND': '#002D62',
    'LAC': '#C8102E',
    'LAL': '#552583',
    'MEM': '#5D76A9',
    'MIA': '#98002E',
    'MIL': '#00471B',
    'MIN': '#0C2340',
    'NO': '#0C2340',
    'NY': '#006BB6',
    'OKC': '#007AC1',
    'ORL': '#0077C0',
    'PHI': '#006BB6',
    'PHX': '#1D1160',
    'POR': '#E03A3E',
    'SAC': '#5A2D81',
    'SA': '#C4CED4',
    'TOR': '#CE1141',
    'UTAH': '#002B5C',
    'WSH': '#002B5C'
  };
  const teamCities = {
    'ATL': 'Atlanta', 'BOS': 'Boston', 'BKN': 'Brooklyn', 'CHA': 'Charlotte',
    'CHI': 'Chicago', 'CLE': 'Cleveland', 'DAL': 'Dallas', 'DEN': 'Denver',
    'DET': 'Detroit', 'GS': 'Golden St.', 'HOU': 'Houston', 'IND': 'Indiana',
    'LAC': 'LA Clippers', 'LAL': 'LA Lakers', 'MEM': 'Memphis', 'MIA': 'Miami',
    'MIL': 'Milwaukee', 'MIN': 'Minnesota', 'NO': 'New Orleans', 'NY': 'New York',
    'OKC': 'OKC', 'ORL': 'Orlando', 'PHI': 'Philadelphia', 'PHX': 'Phoenix',
    'POR': 'Portland', 'SAC': 'Sacramento', 'SA': 'San Antonio', 'TOR': 'Toronto',
    'UTAH': 'Utah', 'WSH': 'Washington'
  };
  const espnTeamIds = {
    'ATL': '1',
    'BOS': '2',
    'BKN': '17',
    'CHA': '30',
    'CHI': '4',
    'CLE': '5',
    'DAL': '6',
    'DEN': '7',
    'DET': '8',
    'GS': '9',
    'HOU': '10',
    'IND': '11',
    'LAC': '12',
    'LAL': '13',
    'MEM': '29',
    'MIA': '14',
    'MIL': '15',
    'MIN': '16',
    'NO': '3',
    'NY': '18',
    'OKC': '25',
    'ORL': '19',
    'PHI': '20',
    'PHX': '21',
    'POR': '22',
    'SAC': '23',
    'SA': '24',
    'TOR': '28',
    'UTAH': '26',
    'WSH': '27'
  };
  
  // Add this line RIGHT BEFORE your useEffects
  

  const [leagueRankings, setLeagueRankings] = useState(() => {
    const cached = localStorage.getItem('leagueRankings');
    const cacheTime = localStorage.getItem('leagueRankings_time');
    const now = Date.now();
    if (cached && cacheTime && (now - parseInt(cacheTime)) < 86400000) {
      return JSON.parse(cached);
    }
    return null;
  });

  useEffect(() => {
    if (!showSalary || !salaryRef.current) return;
    const el = salaryRef.current;
    const onClose = () => setShowSalary(false);
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [showSalary, salaryRef.current]);
  useEffect(() => {
    if (!leaderboard || !leaderboardRef.current) return;
    const el = leaderboardRef.current;
    const onClose = () => setLeaderboard(null);
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [!!leaderboard]);
  // Handle app visibility changes - refresh data when user returns
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (!document.hidden) {
        // User returned to the app - refresh everything
        console.log('App became visible - refreshing data');
        fetchLiveScores();
        fetchBettingOdds();
        
        // If game details modal is open, refresh that too
        if (selectedGame) {
          fetchGameDetails(selectedGame.id);
        }
        
        // If standings are open, refresh those
        if (showStandings && standings.eastern.length > 0) {
          fetchStandings();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    
    // Also handle focus event (for when app comes to foreground)
    window.addEventListener('focus', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
    };
  }, [selectedGame, showStandings, standings.eastern.length]);

  useEffect(() => {
    if (!showFavorites || !favoritesRef.current) return;
    const el = favoritesRef.current;
    const onClose = () => setShowFavorites(false);
    // attach swipe
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [showFavorites]);

  useEffect(() => {
    if (!showStandings || !standingsRef.current) return;
    const el = standingsRef.current;
    const onClose = () => setShowStandings(false);
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [showStandings, standingsRef.current]);

  useEffect(() => {
    if (!selectedGame || !gameDetailRef.current) return;
    const el = gameDetailRef.current;
    const onClose = () => closeModal();
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [selectedGame, gameDetailRef.current]);

  useEffect(() => {
    if (!selectedTeamInfo || !teamStatsRef.current) return;
    const el = teamStatsRef.current;
    const onClose = () => closeTeamModal();
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [selectedTeamInfo, teamStatsRef.current]);

  useEffect(() => {
    if (!selectedNBAPlayer || !nbaPlayerRef.current) return;
    const el = nbaPlayerRef.current;
    const onClose = () => {
      setSelectedNBAPlayer(null);
      setNbaPlayerStats(null);
      setSelectedStatSeason(null);
      setAvailableSeasons([]);
    };
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [selectedNBAPlayer, nbaPlayerRef.current]);

  useEffect(() => {
    if (!showRoster || !rosterRef.current) return;
    const el = rosterRef.current;
    const onClose = () => { setShowRoster(false); setRosterData(null); };
    let startX = null, startY = null, dragging = false;
    const onTouchStart = (e) => {
      if (e.touches[0].clientX > 30) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      dragging = false;
    };
    const onTouchMove = (e) => {
      if (startX === null) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (!dragging) {
        if (Math.abs(dy) > Math.abs(dx)) { startX = null; return; }
        if (dx > 10) dragging = true;
      }
      if (dragging) {
        e.preventDefault();
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = `${1 - Math.min(dx / window.innerWidth, 1) * 0.3}`;
      }
    };
    const onTouchEnd = (e) => {
      if (!dragging) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (dx / window.innerWidth > 0.35) {
        el.style.transition = 'transform 0.25s cubic-bezier(0.22,1,0.36,1), opacity 0.25s ease';
        el.style.transform = 'translateX(100%)';
        el.style.opacity = '0';
        setTimeout(onClose, 250);
      } else {
        el.style.transition = 'transform 0.3s cubic-bezier(0.22,1,0.36,1), opacity 0.2s ease';
        el.style.transform = 'translateX(0)';
        el.style.opacity = '1';
      }
      setTimeout(() => { el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; }, 320);
      startX = null; dragging = false;
    };
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
    };
  }, [showRoster, rosterRef.current]);

  useEffect(() => {
    fetchLiveScores();
    const rankTimer = setTimeout(fetchLeagueRankings, 3000);

    const interval = setInterval(fetchLiveScores, 30000);
    return () => { clearInterval(interval); clearTimeout(rankTimer); };
  }, [selectedDate]);
// Updated betting odds useEffect with duplicate prevention
useEffect(() => {
  fetchBettingOdds(true);
  const hasLive = liveGames.some(g => g.isLive);
  const oddsInterval = setInterval(() => fetchBettingOdds(), hasLive ? 60000 : 300000);
  return () => clearInterval(oddsInterval);
}, [selectedDate, liveGames.some(g => g.isLive)]);
useEffect(() => {
  const loadAllPlayers = async () => {
    const cached = localStorage.getItem('allPlayersCache');
    const cacheTime = localStorage.getItem('allPlayersCache_time');
    const now = Date.now();
    
    if (cached && cacheTime && (now - parseInt(cacheTime)) < 86400000) {
      setPlayerCache(JSON.parse(cached));
      return;
    }

    const allTeamIds = Object.values(espnTeamIds);
    const players = {};

    for (let i = 0; i < allTeamIds.length; i += 3) {
      const batch = allTeamIds.slice(i, i + 3);
      await Promise.all(batch.map(async (id) => {
        try {
          const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${id}/roster`);
          const data = await res.json();
          (data.athletes || []).forEach(p => {
            players[p.id] = {
              idPlayer: p.id,
              strPlayer: p.displayName,
              strThumb: p.headshot?.href || null,
              strPosition: p.position?.abbreviation || '',
              strTeamAbbr: Object.keys(espnTeamIds).find(k => espnTeamIds[k] === id) || '',
              jersey: p.jersey || null,
            };
          });
        } catch (e) {}
      }));
      await new Promise(r => setTimeout(r, 200));
    }

    localStorage.setItem('allPlayersCache', JSON.stringify(players));
    localStorage.setItem('allPlayersCache_time', now.toString());
    setPlayerCache(players);
  };

  const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 2000));
  idle(loadAllPlayers);
}, []);
  const fetchLiveScores = async () => {
    try {
       // Use local timezone date, not UTC
    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const dateStr = `${year}${month}${day}`;
    
    const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dateStr}`);
    const data = await response.json();
      
      const games = data.events.map(event => {
        const competition = event.competitions[0];
        const homeTeam = competition.competitors.find(c => c.homeAway === 'home');
        const awayTeam = competition.competitors.find(c => c.homeAway === 'away');
        
// ADD THIS DEBUG LOG
console.log('Event data for game:', event);
console.log('Broadcasts:', competition.broadcasts, 'geo:', competition.geoBroadcasts);
        
        return {
          id: event.id,
          homeTeam: homeTeam.team.abbreviation,
          awayTeam: awayTeam.team.abbreviation,
          homeScore: homeTeam.score,
          awayScore: awayTeam.score,
          homeRecord: homeTeam.records?.[0]?.summary || '',
          awayRecord: awayTeam.records?.[0]?.summary || '',
          status: event.status.type.description,
          period: event.status.period,
          clock: event.status.displayClock,
          isLive: event.status.type.state === 'in',
          isPreGame: event.status.type.state === 'pre',
          isFinal: event.status.type.state === 'post',
          gameTime: event.date,
          homeLogo: homeTeam.team.logo,
          awayLogo: awayTeam.team.logo,
          broadcast: (() => {
            const broadcasts = [{ names: broadcastNames(competition) }];
            for (const broadcast of broadcasts) {
              const names = broadcast.names || [];
              // Find first channel that isn't NBA League Pass
              for (const channelName of names) {
                if (channelName && channelName !== 'NBA League Pass') {
                  return channelName;
                }
              }
            }
            return broadcasts.some(b => (b.names || []).includes('NBA League Pass')) ? 'NBA League Pass' : null;
          })(),
          allBroadcasts: broadcastNames(competition)
        };
      });
      
      // SORT GAMES: Favorites first, then Live, then Pre-game, then Final
const sortedGames = games.sort((a, b) => {
  const aIsFavorite = favoriteTeams.includes(a.homeTeam) || favoriteTeams.includes(a.awayTeam);
  const bIsFavorite = favoriteTeams.includes(b.homeTeam) || favoriteTeams.includes(b.awayTeam);
  
  // Favorites always first
  if (aIsFavorite && !bIsFavorite) return -1;
  if (!aIsFavorite && bIsFavorite) return 1;
  
  // Then sort by game status
  if (a.isLive && !b.isLive) return -1;
  if (!a.isLive && b.isLive) return 1;
  if (a.isPreGame && !b.isPreGame && !b.isLive) return -1;
  if (!a.isPreGame && b.isPreGame && !a.isLive) return 1;
  if (a.isFinal && !b.isFinal) return 1;
  if (!a.isFinal && b.isFinal) return -1;
  return 0;
});

setLiveGames(sortedGames);
setLoading(false);
setAppReady(true);
setSelectedGame(prev => {
  if (!prev) return prev;
  const updated = sortedGames.find(g => g.id === prev.id);
  return updated ? { ...prev, ...updated } : prev;
});
} catch (error) {
  console.error('Error fetching scores:', error);
  setLoading(false);
}
};

const fetchLeagueRankings = async () => {
  // Check cache first (also refetch if the cached rankings predate the diff rank)
  const cacheTime = localStorage.getItem('leagueRankings_time');
  const now = Date.now();
  let cachedHasDiff = false;
  try {
    cachedHasDiff = Object.values(JSON.parse(localStorage.getItem('leagueRankings') || '{}'))
      .some(r => Number.isFinite(r?.diff));
  } catch (e) {}
  if (cachedHasDiff && cacheTime && (now - parseInt(cacheTime)) < 86400000) {
    console.log('Using cached league rankings');
    return;
  }

  console.log('Fetching league rankings...');
  
  const allTeamStats = {};
  const teamAbbrs = Object.keys(espnTeamIds);
  const standData = await (await fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings')).json();
  
  // Fetch in batches of 5
  for (let i = 0; i < teamAbbrs.length; i += 5) {
    const batch = teamAbbrs.slice(i, i + 5);
    await Promise.all(batch.map(async (abbr) => {
      try {
        const id = espnTeamIds[abbr];
        const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${id}/statistics`);
const data = await res.json();
const offense = data.results?.stats?.categories?.find(c => c.name === 'offensive');
const defense = data.results?.stats?.categories?.find(c => c.name === 'defensive');


const teamEntry = standData.children?.flatMap(conf => conf.standings.entries).find(e => e.team.abbreviation === abbr);
const oppg = parseFloat(teamEntry?.stats?.find(s => s.name === 'avgPointsAgainst')?.displayValue) || null;
        if (abbr === 'BOS') {
          console.log('=== DEFENSE STATS AVAILABLE ===');
          defense?.stats?.forEach(s => console.log(s.name, ':', s.displayValue));
        }
        if (abbr === 'BOS') {
          console.log('=== OFFENSE STATS AVAILABLE ===');
          offense?.stats?.forEach(s => console.log(s.name, ':', s.displayValue));
        }

        const getStat = (cat, name) => {
          const stat = cat?.stats?.find(s => s.name === name);
          return stat ? parseFloat(stat.displayValue) : null;
        };

        allTeamStats[abbr] = {
          ppg: getStat(offense, 'avgPoints'),
          fgPct: getStat(offense, 'fieldGoalPct'),
          threePct: getStat(offense, 'threePointFieldGoalPct'),
          ftPct: getStat(offense, 'freeThrowPct'),
          ast: getStat(offense, 'avgAssists'),
          oreb: getStat(offense, 'avgOffensiveRebounds'),
          to: getStat(offense, 'avgTurnovers'),
          blk: getStat(defense, 'avgBlocks'),
          stl: getStat(defense, 'avgSteals'),
          dreb: getStat(defense, 'avgDefensiveRebounds'),
          oppg,
        };
        const _t = allTeamStats[abbr];
        _t.diff = (_t.ppg != null && _t.oppg != null) ? _t.ppg - _t.oppg : null;
      } catch (err) {
        console.error(`Error fetching stats for ${abbr}:`, err);
      }
    }));
  }

  // Now calculate rankings
  const rankings = {};
  const statKeys = {
    ppg: false,
    fgPct: false,
    threePct: false,
    ftPct: false,
    ast: false,
    oreb: false,
    to: true,
    blk: false,
    stl: false,
    dreb: false,
    oppg: true,
    diff: false,
  };

  Object.keys(statKeys).forEach(stat => {
    const inverse = statKeys[stat];
    const sorted = Object.entries(allTeamStats)
      .filter(([, stats]) => stats[stat] !== null)
      .sort((a, b) => inverse ? a[1][stat] - b[1][stat] : b[1][stat] - a[1][stat]);
    
    sorted.forEach(([abbr], idx) => {
      if (!rankings[abbr]) rankings[abbr] = {};
      rankings[abbr][stat] = idx + 1;
    });
  });

  // Cache it
  localStorage.setItem('leagueRankings', JSON.stringify(rankings));
  localStorage.setItem('leagueRankings_time', now.toString());
  setLeagueRankings(rankings);
  console.log('League rankings cached!', rankings);
};

// fetchBettingOdds is a SEPARATE function - NOT inside fetchLiveScores
const fetchBettingOdds = async (force = false) => {
  try {
    const lastFetch = localStorage.getItem('lastOddsFetch');
    const now = Date.now();
    
    if (!force && lastFetch && (now - parseInt(lastFetch)) < 30000) {
      return;
    }

    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const dateStr = `${year}${month}${day}`;

    const scoreboardRes = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard?dates=${dateStr}`
    );
    const scoreboardData = await scoreboardRes.json();
    const events = scoreboardData.events || [];

    if (events.length === 0) return;

    const results = await Promise.all(
      events.map(async (event) => {
        const gameId = event.id;
        const competition = event.competitions[0];
        const homeTeam = competition.competitors.find(c => c.homeAway === 'home');
        const awayTeam = competition.competitors.find(c => c.homeAway === 'away');
        const homeAbbr = homeTeam.team.abbreviation;
        const awayAbbr = awayTeam.team.abbreviation;
        const gameKey = `${awayAbbr}-${homeAbbr}`;

        try {
          const [oddsRes, probRes] = await Promise.all([
            fetch(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${gameId}/competitions/${gameId}/odds`),
            fetch(`https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba/events/${gameId}/competitions/${gameId}/probabilities`)
          ]);

          const oddsData = await oddsRes.json();
          const probData = await probRes.json();

       // Use first provider (DraftKings)
const provider = Array.isArray(oddsData) ? oddsData[0] : oddsData.items?.[0];
let oddsEntry = null;

if (provider) {
  const homeSpread = parseFloat(provider.spread ?? 0);
  const spread = Math.abs(homeSpread);
  const favoriteTeam = homeSpread < 0 ? homeAbbr : homeSpread > 0 ? awayAbbr : null;
  const total = provider.overUnder ? parseFloat(provider.overUnder) : null;

  const openingHomeSpread = parseFloat(
    provider.homeTeamOdds?.open?.pointSpread?.american ?? provider.spread ?? 0
  );

  
  const h = provider.homeTeamOdds || {};
  const a = provider.awayTeamOdds || {};
  const px = (v) => (v == null || v === '' ? null : v);

  oddsEntry = {
    favoriteTeam,
    spread,
    homeSpread,
    awaySpread: -homeSpread,
    total,
    homeML: px(h.moneyLine ?? h.current?.moneyLine?.american),
    awayML: px(a.moneyLine ?? a.current?.moneyLine?.american),
    homeSpreadPrice: px(h.spreadOdds ?? h.current?.spread?.american),
    awaySpreadPrice: px(a.spreadOdds ?? a.current?.spread?.american),
    overPrice: px(provider.overOdds ?? provider.current?.over?.american),
    underPrice: px(provider.underOdds ?? provider.current?.under?.american),
    openingSpread: Math.abs(openingHomeSpread),
    openingFavoriteTeam: openingHomeSpread < 0 ? homeAbbr : openingHomeSpread > 0 ? awayAbbr : null
  };

  console.log('Odds for', gameKey, ':', oddsEntry);
}

// Probabilities - use last snapshot (most current)
let probEntry = null;
const probItems = probData.items || [];
if (probItems.length > 0) {
  const latest = probItems[probItems.length - 1];
  probEntry = {
    awayWinPct: Math.round((latest.awayWinPercentage || 0) * 100),
    homeWinPct: Math.round((latest.homeWinPercentage || 0) * 100)
  };
  console.log('PROB DATA for', gameKey, ':', probEntry, 'total snapshots:', probItems.length);
}

          return { gameKey, oddsEntry, probEntry };
        } catch (err) {
          console.error(`Error fetching odds for ${gameKey}:`, err);
          return { gameKey, oddsEntry: null, probEntry: null };
        }
      })
    );

    const oddsMap = {};
    const probMap = {};

    results.forEach(({ gameKey, oddsEntry, probEntry }) => {
      if (oddsEntry) {
        oddsMap[gameKey] = oddsEntry;
     // Save opening odds if we don't have them yet
if (!openingOdds[gameKey]) {
  setOpeningOdds(prev => {
    const openingEntry = {
      ...oddsEntry,
      spread: oddsEntry.openingSpread,
      favoriteTeam: oddsEntry.openingFavoriteTeam
    };
    const newOpening = { ...prev, [gameKey]: openingEntry };
    localStorage.setItem('openingOdds', JSON.stringify(newOpening));
    return newOpening;
  });
}
      }
if (probEntry) {
  probMap[gameKey] = probEntry;
}
    });

console.log('Odds Map:', oddsMap);
console.log('Prob Map:', probMap);
setBettingOdds(oddsMap);
setWinProbabilities(probMap);
localStorage.setItem('bettingOdds', JSON.stringify(oddsMap));
localStorage.setItem('winProbabilities', JSON.stringify(probMap));
localStorage.setItem('lastOddsFetch', now.toString());
  } catch (error) {
    console.error('Error fetching ESPN odds:', error);
  }
};

// Convert betting odds to win probability
const calculateWinProbability = (spread, favoriteTeam, team, game) => {
  // Use ESPN's live win probability if available (live & pregame)
  const gameKey = game ? `${game.awayTeam}-${game.homeTeam}` : null;
  const espnProb = gameKey ? winProbabilities[gameKey] : null;

  if (espnProb) {
    return team === game.awayTeam ? espnProb.awayWinPct : espnProb.homeWinPct;
  }

  // Fallback: calculate from spread if ESPN probs haven't loaded yet
  if (spread === null || spread === undefined) return null;
  if (spread === 0) return 50;

  const isFavorite = favoriteTeam === team;
  let baseProbability;
  if (isFavorite) {
    baseProbability = 50 + Math.pow(spread, 0.85) * 3.3;
    baseProbability = Math.min(baseProbability, 98);
  } else {
    baseProbability = 50 - Math.pow(spread, 0.85) * 3.3;
    baseProbability = Math.max(baseProbability, 2);
  }

  return Math.round(baseProbability);
};


const searchPlayers = (query) => {
  if (!query || query.trim().length < 2) {
    setSearchResults([]);
    setShowSearchResults(false);
    return;
  }
  setShowSearchResults(true);
  const q = query.toLowerCase();
  const results = Object.values(playerCache)
    .filter(p => p.strPlayer?.toLowerCase().includes(q))
    .slice(0, 10);
  setSearchResults(results);
};

const handleSearchChange = (e) => {
  const query = e.target.value;
  setSearchQuery(query);
  searchPlayers(query);
};



const handlePlayerClick = (player) => {
  setShowSearchResults(false);
  setSearchQuery('');
  setShowSearch(false);
  const teamLogo = `https://a.espncdn.com/i/teamlogos/nba/500/${player.strTeamAbbr}.png`;
  handlePlayerStatsClick(
    player.strPlayer,
    player.idPlayer,
    player.strThumb,
    player.strTeamAbbr,
    teamLogo,
    player.jersey,
    player.strPosition
  );
};

  const fetchNBAPlayerStats = async (playerName, playerId, specificSeason = null) => {
    setLoadingNBAStats(true);
    
    try {
      // Check cache first (only if not requesting specific season)
      const cacheKey = `espn_stats_${playerId}`;
      const cached = localStorage.getItem(cacheKey);
      const cacheTime = localStorage.getItem(`${cacheKey}_time`);
      const now = Date.now();
      
     // Use cache if less than 24 hours old AND no specific season requested
if (!specificSeason && cached && cacheTime && (now - parseInt(cacheTime)) < 86400000) {
        console.log('Using cached stats for', playerName);
        const cachedData = JSON.parse(cached);
        setNbaPlayerStats(cachedData);
        setAvailableSeasons(cachedData.allSeasons || []);
        setSelectedStatSeason(cachedData.currentSeason.year);
        setLoadingNBAStats(false);
        return;
      }
      
      // Fetch from ESPN API
      const response = await fetch(
        `https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/athletes/${playerId}/stats`
      );
      
      if (!response.ok) {
        throw new Error('Failed to fetch stats');
      }
      
      const data = await response.json();
      
      // Find the averages category
      const averagesCategory = data.categories?.find(cat => cat.name === 'averages');
      
      if (!averagesCategory) {
        throw new Error('No averages data found');
      }
      
      // Get all available seasons
      const allSeasons = [];
const seenYears = new Set();
averagesCategory.statistics?.forEach(stat => {
  if (!seenYears.has(stat.season.year)) {
    seenYears.add(stat.season.year);
    allSeasons.push({
      year: stat.season.year,
      displayName: stat.season.displayName
    });
  }
});
      
      // Sort seasons by year descending (newest first)
      allSeasons.sort((a, b) => b.year - a.year);
      
      // Determine which season to show
      let targetYear = specificSeason || allSeasons[0]?.year; // Default to most recent
      
      // Get the stats for target season
      const seasonStats = averagesCategory.statistics?.find(
        stat => stat.season?.year === targetYear
      );
      
      if (!seasonStats) {
        throw new Error('No stats found for selected season');
      }
      
     // Map the stats array to readable format using the labels
const stats = seasonStats.stats;
const labels = averagesCategory.labels;

// Automatically map ALL stats
const allStats = {};
labels.forEach((label, index) => {
  // Convert label to camelCase key (e.g., "FG%" -> "fg_pct", "3P%" -> "three_pct")
  const key = label
    .replace(/\%/g, '_pct')
    .replace(/3P/g, 'three_p')
    .replace(/\+\/-/g, 'plus_minus')
    .replace(/[^a-zA-Z0-9]/g, '_')
    .toLowerCase()
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  
  allStats[key] = stats[index] || '0';
});

// Build all seasons data upfront, combining traded player stats
const allSeasonsData = {};
const seasonCounts = {}; // track how many entries per season for averaging

averagesCategory.statistics?.forEach(stat => {
  const year = stat.season.year;
  const seasonAllStats = {};
  const seasonLabels = averagesCategory.labels;
  
  seasonLabels.forEach((label, index) => {
    const key = label
      .replace(/\%/g, '_pct')
      .replace(/3P/g, 'three_p')
      .replace(/\+\/-/g, 'plus_minus')
      .replace(/[^a-zA-Z0-9]/g, '_')
      .toLowerCase()
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    seasonAllStats[key] = stat.stats[index] || '0';
  });

  if (allSeasonsData[year]) {
    // Season already exists — this is a trade, combine the stats
    seasonCounts[year]++;
    const existing = allSeasonsData[year];
    const combined = { ...existing };

    // Stats that should be AVERAGED (per game rates)
    const avgStats = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'pf', 'min', 'or', 'dr', 'fg_pct', 'three_p_pct', 'ft_pct'];
    // Stats that should be SUMMED (totals)
    const sumStats = [];

    const gp1 = parseFloat(existing.gp) || 1;
    const gp2 = parseFloat(seasonAllStats.gp) || 1;
    const totalGP = gp1 + gp2;
    
    avgStats.forEach(key => {
      if (existing[key] !== undefined && seasonAllStats[key] !== undefined) {
        const weighted = ((parseFloat(existing[key]) * gp1) + (parseFloat(seasonAllStats[key]) * gp2)) / totalGP;
        combined[key] = weighted.toFixed(1);
      }
    });
    
    combined.gp = Math.max(parseInt(existing.gp) || 0, parseInt(seasonAllStats.gp) || 0).toString();
    combined.gs = Math.max(parseInt(existing.gs) || 0, parseInt(seasonAllStats.gs) || 0).toString();
    // For FG/3PT/FT - sum the made and attempted, then recalculate as per-game
['fg', 'three_pt', 'ft'].forEach(key => {
  const parts1 = (existing[key] || '0-0').split('-');
  const parts2 = (seasonAllStats[key] || '0-0').split('-');
  const made1 = parseFloat(parts1[0]) || 0;
  const att1 = parseFloat(parts1[1]) || 0;
  const made2 = parseFloat(parts2[0]) || 0;
  const att2 = parseFloat(parts2[1]) || 0;
  
  const totalMade = ((made1 * gp1) + (made2 * gp2)) / totalGP;
  const totalAtt = ((att1 * gp1) + (att2 * gp2)) / totalGP;
  
  combined[key] = `${totalMade.toFixed(1)}-${totalAtt.toFixed(1)}`;
});

    allSeasonsData[year] = combined;
  } else {
    // First entry for this season
    seasonCounts[year] = 1;
    allSeasonsData[year] = {
      year: stat.season.year,
      displayName: stat.season.displayName,
      ...seasonAllStats
    };
  }
});

const formattedStats = {
  playerName,
  playerId,
  allSeasons,
  allSeasonsData,
  currentSeason: allSeasonsData[targetYear]
};

// Log to see what stats we got
console.log('All available stats:', Object.keys(allStats));
console.log('Sample stats:', allStats);

      
      console.log('Formatted stats:', formattedStats);
      
      // Cache the results (only cache the full data, not specific season requests)
      if (!specificSeason) {
        localStorage.setItem(cacheKey, JSON.stringify(formattedStats));
        localStorage.setItem(`${cacheKey}_time`, now.toString());
      }
      
      setNbaPlayerStats(formattedStats);
      setAvailableSeasons(allSeasons);
      setSelectedStatSeason(targetYear);
      
    } catch (error) {
      console.error('Error fetching ESPN stats:', error);
      setNbaPlayerStats({ error: 'Could not load stats' });
    }
    
    setLoadingNBAStats(false);
  };

  const handlePlayerStatsClick = (playerName, playerId, headshotUrl = null, teamAbbr = null, teamLogo = null, jersey = null, position = null) => {
    if (!playerId) {
      console.log('No player ID available');
      return;
    }
    setSlideDirection('right');
    setNoPlayerAnim(false);
    setSelectedNBAPlayer({ name: playerName, id: playerId, headshot: headshotUrl, teamAbbr, teamLogo, jersey, position });
    fetchNBAPlayerStats(playerName, playerId);
  };

  const formatDate = () => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const now = new Date();
    return `${days[now.getDay()]}, ${months[now.getMonth()]} ${now.getDate()}`;
  };

  const formatGameTime = (dateString) => {
    const gameDate = new Date(dateString);
    const hours = gameDate.getHours();
    const minutes = gameDate.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    const displayHours = hours % 12 || 12;
    const displayMinutes = minutes < 10 ? `0${minutes}` : minutes;
    return `${displayHours}:${displayMinutes} ${ampm}`;
  };

 // Put these OUTSIDE the component so they're built once.
 const CHANNEL_EXACT = Object.fromEntries(Object.entries({
  // National
  'ESPN': 'ESPN', 'ESPN2': 'ESPN2', 'ABC': 'ABC', 'NBC': 'NBC', 'NBCSN': 'NBCSN', 'Peacock': 'PEA',
  'Prime Video': 'AMZN', 'NBA TV': 'NBATV', 'NBA League Pass': 'NBALP', 'TNT': 'TNT', 'TBS': 'TBS',
  // Streaming / team apps
  'DAZN': 'DAZN', 'Jazz+': 'JAZZ+', 'BlazerVision': 'BV', 'Pelicans.com': 'Pel+',
  // Regional networks (2026-27)
  'Chicago Sports Network': 'CHSN', 'CHSN': 'CHSN',
  'Rock Entertainment Sports Network': 'ROCK', 'RESN': 'ROCK',
  'Peachtree Sports Network': 'PTSN',
  'Monumental Sports Network': 'MSN', 'MNMT': 'MSN',
  'Rip City TV Network': 'RCTV', 'Rip City Television Network': 'RCTV',
  "Arizona's Family Sports": 'AFS',
  'Space City Home Network': 'SCHN',
  'Thunder Gameday Network': 'TGN',
  'Gulf Coast Sports & Entertainment Network': 'GCS', 'GCSEN': 'GCS',
  'Altitude Sports': 'ALT', 'Altitude': 'ALT', 'ALT2/KTVD': 'ALT2',
  'MSG': 'MSG', 'MSG Network': 'MSG', 'YES': 'YES', 'YES Network': 'YES',
  'Spectrum SportsNet': 'SSN', 'SportsNet LA': 'SN-LA', 'Sportsnet': 'SN', 'TSN': 'TSN',
  'NBC Sports': 'NBCS', 'NBC Sports Boston': 'NBCS', 'NBC Sports Bay Area': 'NBCS',
  'NBC Sports California': 'NBCS', 'NBC Sports Philadelphia': 'NBCS', 'NBC Sports Chicago': 'NBCS',
  'FOX Sports': 'FS', 'CBS Sports': 'CBSS',
  // Legacy FanDuel names (network shut down; harmless to keep)
  'FanDuel Sports Network - Indiana': 'FDSI', 'FanDuel Sports Network - Sun': 'FDSS',
  'FanDuel SN Sun': 'FDSS', 'FanDuel Sports Network - Southeast': 'FDSS', 'FanDuel SN SE': 'FDSS',
   // Names ESPN is sending this season
   'ClipperVision': 'CV', 'Thunder App': 'OKC+', 'Bucks App': 'MIL+', 'Suns Live': 'SUNS',
   'MavsTV': 'MAVS', 'MyMi': 'MYMI',
   'Spectrum Sports Net': 'SSN', 'Spectrum Sports Net +': 'SSN+',
   'KTLA': 'KTLA', 'KSBI': 'KSBI',
  // Stations
  'KFAA-TV': 'KFAA', 'KUNP 16': 'KUNP', 'KJZZ-TV': 'KJZZ',
}).map(([k, v]) => [k.toLowerCase(), v]));

const WARNED_CHANNELS = new Set();

const abbreviateChannel = (channel) => {
  if (!channel) return null;
  const raw = String(channel);
  const name = raw.replace(/\([^)]*\)/g, ' ').replace(/\bHD\b/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!/[a-z0-9]/i.test(name)) return null;
  const low = name.toLowerCase();
  const flat = low.replace(/[’']/g, '');

  if (CHANNEL_EXACT[low]) return CHANNEL_EXACT[low];

  // Brand rules (catch variants of names ESPN may spell differently)
  if (flat.includes('dazn')) return 'DAZN';
  if (flat.includes('chicago sports network')) return 'CHSN';
  if (flat.includes('rock entertainment')) return 'ROCK';
  if (flat.includes('peachtree')) return 'PTSN';
  if (flat.includes('monumental')) return 'MSN';
  if (flat.includes('rip city')) return 'RCTV';
  if (flat.includes('arizonas family')) return 'AFS';
  if (flat.includes('space city')) return 'SCHN';
  if (flat.includes('gameday network')) return 'TGN';
  if (flat.includes('gulf coast')) return 'GCS';
  if (flat.includes('spectrum sportsnet')) return 'SSN';
  if (flat.includes('altitude')) return 'ALT';
  if (flat.includes('fanduel')) {
    if (/sun|southeast|\bse\b/.test(flat)) return 'FDSS';
    if (flat.includes('indiana')) return 'FDSI';
    const region = flat.replace(/fanduel|sports network|\bsn\b|[-–—]/g, ' ').trim().split(/\s+/)[0];
    return region ? `FDS${region[0].toUpperCase()}` : 'FDS';
  }
  if (flat.includes('nbc sports')) return 'NBCS';
  if (flat.includes('msg')) return 'MSG';
  if (flat.startsWith('fox sports')) return 'FS';
  if (flat.startsWith('cbs sports')) return 'CBSS';
  if (flat.includes('prime video') || flat.includes('amazon')) return 'AMZN';
  if (/\bnba tv\b|^nbatv$/.test(flat)) return 'NBATV';
  if (flat.includes('league pass')) return 'NBALP';
  if (flat.startsWith('sportsnet')) return 'SN';

  // Local station call letters: KTVK, WSOC-TV, WAXN-TV, KUNP 16, WFTV ...
  const station = name.match(/^([kw][a-z]{2,3})(?:[-\s]?(?:tv|hd|dt\d?|ld|lp))?(?:[-\s]?\d+)?$/i);
  if (station) return station[1].toUpperCase();

  if (name.length <= 4) return name.toUpperCase();

  // Fallback: initials of real words only
  const words = name.replace(/[^A-Za-z0-9+\s]/g, ' ').split(/\s+/)
    .filter((w) => w && !/^(the|of|tv|network)$/i.test(w));
  let out = words.map((w) => w[0].toUpperCase()).join('');
  if (out.length < 2) out = words.join('').slice(0, 4).toUpperCase();
  out = out.slice(0, 5);

  if (!WARNED_CHANNELS.has(raw)) {
    WARNED_CHANNELS.add(raw);
    console.warn('[channels] unmapped:', JSON.stringify(raw), '->', out);
  }
  return out || null;
};

  const getOrdinalSuffix = (num) => {
    const j = num % 10;
    const k = num % 100;
    if (j === 1 && k !== 11) return num + 'st';
    if (j === 2 && k !== 12) return num + 'nd';
    if (j === 3 && k !== 13) return num + 'rd';
    return num + 'th';
  };

  const fetchGameDetails = async (gameId) => {
    setLoadingDetails(prev => gameDetails ? false : true);
    try {
      const response = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=${gameId}`);
      const data = await response.json();
      
      console.log('🏀 GAME DATA LINEUPS:', data.gameInfo?.attendance);
console.log('🏀 BOXSCORE LINEUPS:', data.boxscore);
console.log('🏀 FULL DATA:', data);

      const homeTeamId = data.boxscore?.teams?.[1]?.team?.id;
      const awayTeamId = data.boxscore?.teams?.[0]?.team?.id;
      
      let homeRoster = null;
      let awayRoster = null;
      
      if (homeTeamId) {
        const homeResponse = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${homeTeamId}/roster`);
        const homeData = await homeResponse.json();
        homeRoster = homeData.athletes;
      }
      
      if (awayTeamId) {
        const awayResponse = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${awayTeamId}/roster`);
        const awayData = await awayResponse.json();
        awayRoster = awayData.athletes;
      }
      
      
      // ADD THESE DEBUG LOGS
      console.log('=== INJURY DEBUG ===');
      console.log('Full game data injuries:', data.injuries);
      console.log('Away team abbr:', data.header?.competitions?.[0]?.competitors?.find(c => c.homeAway === 'away')?.team?.abbreviation);
      console.log('Home team abbr:', data.header?.competitions?.[0]?.competitors?.find(c => c.homeAway === 'home')?.team?.abbreviation);
      console.log('Away roster IDs:', awayRoster?.map(p => p.id));
      console.log('Home roster IDs:', homeRoster?.map(p => p.id));
      
      // Kick off pregame matchup stats fetch in parallel (non-blocking)
      if (data.header?.competitions?.[0]?.competitors) {
        const competitors = data.header.competitions[0].competitors;
        const awayAbbr = competitors.find(c => c.homeAway === 'away')?.team?.abbreviation;
        const homeAbbr = competitors.find(c => c.homeAway === 'home')?.team?.abbreviation;
        if (awayAbbr && homeAbbr) {
          setPregameMatchupStats(null);
          Promise.all([
            getTeamStatsData(awayAbbr),
            getTeamStatsData(homeAbbr)
          ]).then(([awayStats, homeStats]) => {
            setPregameMatchupStats({ away: awayStats, home: homeStats, awayAbbr, homeAbbr });
          });
        }
      }

      const scrollPos = gameDetailScrollRef.current?.scrollTop || 0;
      setGameDetails(prev => {
        if (!prev) return {
          ...data,
          homeRoster,
          awayRoster
        };
        // Only update live data, never touch rosters or injuries after first load
        return {
          ...prev,
          boxscore: data.boxscore,
          header: data.header,
          plays: data.plays,
        };
      });
      setTimeout(() => {
        if (gameDetailScrollRef.current) {
          gameDetailScrollRef.current.scrollTop = scrollPos;
        }
      }, 100);
    } catch (error) {
      console.error('Error fetching game details:', error);
    }
    setLoadingDetails(false);
  };
  const handleGameClick = (game) => {
    setNavigationStack(prev => [...prev, { type: 'home' }]);
    setSlideDirection('right');
    setSelectedGame(game);
    setSelectedTeam('away');
    setCurrentGameIndex(liveGames.findIndex(g => g.id === game.id));
    fetchGameDetails(game.id);
    fetchGameTeamRecords(game.awayTeam, game.homeTeam);
  };

  const closeModal = () => {
    setSlideDirection('left');
    
    if (navigationStack.length > 0) {
      const previous = navigationStack[navigationStack.length - 1];
      setNavigationStack(prev => prev.slice(0, -1));
      
      if (previous.type === 'teamOverlay') {
        setGameOverTeam(false);
        setSelectedGame(previous.game || null);
        setGameDetails(previous.game ? previous.details : null);
        setSelectedTeam(previous.selectedTeam || 'away');
        setPregameMatchupStats(previous.matchupStats || null);
      } else if (previous.type === 'teamStats') {
        // First set the team info BEFORE closing the game modal
        setSelectedTeamInfo(previous.teamInfo);
        setTeamStats(null); // Clear old stats
        fetchTeamStats(previous.teamInfo.abbr);
        
        // Then close game modal after a brief delay
        setTimeout(() => {
          setSelectedGame(null);
          setGameDetails(null);
        }, 50);
      } else if (previous.type === 'game') {
        // back from a past matchup: restore the pregame game as it was
        setSelectedGame(previous.data);
        setGameDetails(previous.details);
        setSelectedTeam(previous.selectedTeam || 'away');
        setPregameMatchupStats(previous.matchupStats || null);
        setTimeout(() => {
          if (gameDetailScrollRef.current) gameDetailScrollRef.current.scrollTop = previous.scrollTop || 0;
        }, 50);
      } else if (previous.type === 'home') {
        setSelectedGame(null);
        setGameDetails(null);
      }
    } else {
      setSelectedGame(null);
      setGameDetails(null);
    }
  };

  const handleScoreboardSwipe = (direction) => {
    trigger('selection');
    const newIndex = direction === 'next'
      ? Math.min(currentGameIndex + 1, liveGames.length - 1)
      : Math.max(currentGameIndex - 1, 0);
  
    if (newIndex === currentGameIndex) return; // edge — do nothing
  
    const nextGame = liveGames[newIndex];
    setCurrentGameIndex(newIndex);
    setSelectedGame(nextGame);
    setSelectedTeam('away');
    setGameDetails(null);
    setPregameMatchupStats(null);
    fetchGameDetails(nextGame.id);
    fetchGameTeamRecords(nextGame.awayTeam, nextGame.homeTeam);
  };

  goGameRef.current = handleScoreboardSwipe;

  const openGameFromTicker = (game) => {
    if (game.id === selectedGame?.id) return;
    setCurrentGameIndex(liveGames.findIndex(g => g.id === game.id));
    setSelectedGame(game);
    setSelectedTeam('away');
    setGameDetails(null);
    setPregameMatchupStats(null);
    gameDetailScrollRef.current?.scrollTo(0, 0);
    fetchGameDetails(game.id);
    fetchGameTeamRecords(game.awayTeam, game.homeTeam);
  };

  const onScoreboardTouchStart = (e) => {
    scoreboardSwipeStart.current = e.changedTouches[0].clientX;
    setIsScoreboardSwiping(true);
  };
  
  const onScoreboardTouchMove = (e) => {
    if (!isScoreboardSwiping || scoreboardSwipeStart.current === null) return;
    const delta = e.changedTouches[0].clientX - scoreboardSwipeStart.current;
    const atStart = currentGameIndex === 0 && delta > 0;
    const atEnd = currentGameIndex === liveGames.length - 1 && delta < 0;
    // Rubber-band: resist at edges
    setScoreboardSwipeX(atStart || atEnd ? delta * 0.1 : delta);
  };
  
  const onScoreboardTouchEnd = (e) => {
    if (!isScoreboardSwiping) return;
    const delta = e.changedTouches[0].clientX - scoreboardSwipeStart.current;
    if (Math.abs(delta) > 50) {
      handleScoreboardSwipe(delta < 0 ? 'next' : 'prev');
    }
    setScoreboardSwipeX(0);
    setIsScoreboardSwiping(false);
    scoreboardSwipeStart.current = null;
  };
  
  // Mouse drag support
  const onScoreboardMouseDown = (e) => {
    scoreboardSwipeStart.current = e.clientX;
    setIsScoreboardSwiping(true);
  };
  
  const onScoreboardMouseMove = (e) => {
    if (!isScoreboardSwiping || scoreboardSwipeStart.current === null) return;
    const delta = e.clientX - scoreboardSwipeStart.current;
    const atStart = currentGameIndex === 0 && delta > 0;
    const atEnd = currentGameIndex === liveGames.length - 1 && delta < 0;
    setScoreboardSwipeX(atStart || atEnd ? delta * 0.2 : delta);
  };
  
  const onScoreboardMouseUp = (e) => {
    if (!isScoreboardSwiping) return;
    const delta = e.clientX - scoreboardSwipeStart.current;
    if (Math.abs(delta) > 50) {
      handleScoreboardSwipe(delta < 0 ? 'next' : 'prev');
    }
    setScoreboardSwipeX(0);
    setIsScoreboardSwiping(false);
    scoreboardSwipeStart.current = null;
  };

  const closePlayerModal = () => {
    setSelectedPlayer(null);
    setPlayerStats(null);
  };

  const fetchStandings = async () => {
    setLoadingStandings(true);
    try {
      // Use the CDN endpoint that has tiebreakers already calculated
      const response = await fetch('https://cdn.espn.com/core/nba/standings?xhr=1');
      const data = await response.json();
      
      const eastern = [];
      const western = [];
      
      // The data structure is: data.content.standings.groups
      const conferences = data.content.standings.groups;
      
      conferences.forEach(conference => {
        const isEastern = conference.name === 'Eastern Conference';
        const targetArray = isEastern ? eastern : western;
        
        conference.standings.entries.forEach(entry => {
          const team = entry.team;
          const stats = entry.stats;
          
          const getStat = (name) => {
            const stat = stats.find(s => s.name === name);
            return stat ? stat.displayValue : '-';
          };
          
          targetArray.push({
            rank: parseInt(team.seed), // USE ESPN'S SEED - this has tiebreakers applied!
            team: team.abbreviation,
            logo: team.logos?.[0]?.href,
            gb: getStat('gamesBehind'),
            wins: getStat('wins'),
            losses: getStat('losses'),
            pct: getStat('winPercent'),
            l10: getStat('Last Ten Games'),
            streak: getStat('streak'),
            home: getStat('Home'),
            away: getStat('Road'),
            ppg: getStat('avgPointsFor'),
            oppg: getStat('avgPointsAgainst')
          });
        });
      });
      
      // Sort by ESPN's seed (which has tiebreakers already applied)
      eastern.sort((a, b) => a.rank - b.rank);
      western.sort((a, b) => a.rank - b.rank);
      
      setStandings({ eastern, western });
    } catch (error) {
      console.error('Error fetching standings:', error);
    }
    setLoadingStandings(false);
  };
  
  const openStandings = () => {
    setShowStandings(true);
    if (standings.eastern.length === 0) {
      fetchStandings();
    }
  };
  
  const closeStandings = () => {
    setShowStandings(false);
  };

  const handleTeamClick = (teamAbbr, teamLogo) => {
    // If we're already on a team page, remember that team. Otherwise remember the game.
    if (selectedTeamInfo && !gameOverTeam) {
      setNavigationStack(prev => [...prev, { type: 'team', teamInfo: selectedTeamInfo }]);
    } else if (selectedGame) {
      setNavigationStack(prev => [...prev, { type: 'game', data: selectedGame, details: gameDetails, prevTeam: gameOverTeam ? selectedTeamInfo : null }]);
      setGameOverTeam(false);
    }
    
    // Clear comparison state when navigating to a new team
    setCompareTeam(null);
    setCompareTeamStats(null);
    setIsCompareMode(false);
    
    setSlideDirection('right');
    setSelectedTeamInfo({ abbr: teamAbbr, logo: teamLogo });
    setShowAllUpcoming(false); // ADD THIS LINE - reset the expand state
    fetchTeamStats(teamAbbr);
  };
  
  const getTeamStatsData = async (teamAbbr) => {
    try {
      const fullName = teamFullNames[teamAbbr];
      
      const standingsResponse = await fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings');
      const standingsData = await standingsResponse.json();
      
      let teamId = null;
      let teamRecord = null;
      let conference = null;
      let conferenceRank = null;
      
      // Build a map of team abbreviations to records
      const teamRecordsMap = {};
      standingsData.children.forEach(conf => {
        conf.standings.entries.forEach(entry => {
          const abbr = entry.team.abbreviation;
          const wins = entry.stats.find(s => s.name === 'wins')?.displayValue || '0';
          const losses = entry.stats.find(s => s.name === 'losses')?.displayValue || '0';
          teamRecordsMap[abbr] = `${wins}-${losses}`;
        });
      });
      
      standingsData.children.forEach(conf => {
        const teamEntry = conf.standings.entries.find(entry => entry.team.abbreviation === teamAbbr);
        
        if (teamEntry) {
          teamId = teamEntry.team.id;
          conference = conf.name.replace(' Conference', '');
          
          const sortedTeams = [...conf.standings.entries].sort((a, b) => {
            const aWins = parseInt(a.stats.find(s => s.name === 'wins')?.displayValue || 0);
            const bWins = parseInt(b.stats.find(s => s.name === 'wins')?.displayValue || 0);
            return bWins - aWins;
          });
          
          conferenceRank = sortedTeams.findIndex(entry => entry.team.abbreviation === teamAbbr) + 1;
          
          const getStat = (name) => {
            const stat = teamEntry.stats.find(s => s.name === name);
            return stat ? stat.displayValue : '-';
          };
          
          teamRecord = {
            wins: getStat('wins'),
            losses: getStat('losses'),
            pct: getStat('winPercent'),
            gb: getStat('gamesBehind'),
            home: getStat('Home'),
            away: getStat('Road'),
            l10: getStat('Last Ten Games'),
            streak: getStat('streak'),
            oppg: getStat('avgPointsAgainst')
          };
        }
      });
      
      if (!teamId) {
        throw new Error('Team not found');
      }
      
      const statsResponse = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/statistics`);
      const statsData = await statsResponse.json();
  
      const scheduleResponse = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/schedule`);
      const scheduleData = await scheduleResponse.json();
      console.log('First upcoming game full data:', scheduleData.events?.find(e => !e.competitions?.[0]?.status?.type?.completed));
      const recentGames = scheduleData.events
        .filter(event => event.competitions?.[0]?.status?.type?.completed)
        .slice(-10)
        .map(event => {
          try {
            const competition = event.competitions[0];
            const teamScore = competition.competitors.find(c => c.team?.id === teamId);
            const opponentScore = competition.competitors.find(c => c.team?.id !== teamId);
            
            if (!teamScore || !opponentScore) {
              console.log('Could not find team or opponent in:', competition);
              return null;
            }
            
            const opponent = opponentScore.team.abbreviation;
            const isHome = teamScore.homeAway === 'home';
            
            const teamScoreValue = teamScore.score?.value || teamScore.score || 0;
            const opponentScoreValue = opponentScore.score?.value || opponentScore.score || 0;
            const differential = parseInt(teamScoreValue) - parseInt(opponentScoreValue);
            
            const teamLogo = teamScore.team?.logo || teamScore.team?.logos?.[0]?.href || null;
            const opponentLogo = opponentScore.team?.logo || opponentScore.team?.logos?.[0]?.href || null;
            
            return {
              gameId: event.id,
              opponent,
              opponentLogo,
              teamAbbr: teamScore.team.abbreviation,
              teamLogo,
              isHome,
              differential,
              teamScore: teamScoreValue,
              opponentScore: opponentScoreValue
            };
          } catch (err) {
            console.error('Error processing game:', err, event);
            return null;
          }
        })
        .filter(game => game !== null);
        
      const upcomingGames = scheduleData.events
        .filter(event => !event.competitions?.[0]?.status?.type?.completed)
        .map(event => {
          try {
            const competition = event.competitions[0];
            const teamCompetitor = competition.competitors.find(c => c.team?.id === teamId);
            const opponentCompetitor = competition.competitors.find(c => c.team?.id !== teamId);
            
            if (!teamCompetitor || !opponentCompetitor) {
              return null;
            }
            
            const isHome = teamCompetitor.homeAway === 'home';
            const opponentAbbr = opponentCompetitor.team.abbreviation;
            
            return {
              gameId: event.id,
              opponent: opponentAbbr,
              opponentLogo: opponentCompetitor.team.logo || opponentCompetitor.team.logos?.[0]?.href,
              opponentRecord: teamRecordsMap[opponentAbbr] || null, // Look up from our map
              isHome,
              date: event.date,
              time: new Date(event.date).toLocaleTimeString('en-US', { 
                hour: 'numeric', 
                minute: '2-digit' 
              }),
              broadcast: (() => {
                const broadcasts = competition.broadcasts || [];
                for (const broadcast of broadcasts) {
                  const names = broadcast.names || [];
                  for (const channelName of names) {
                    if (channelName && channelName !== 'NBA League Pass') {
                      return channelName;
                    }
                  }
                }
                return broadcasts.some(b => (b.names || []).includes('NBA League Pass')) ? 'NBA League Pass' : null;
              })(),
            };
          } catch (err) {
            console.error('Error processing upcoming game:', err, event);
            return null;
          }
        })
        .filter(game => game !== null);
      
        // Full schedule (preseason + regular season) for the schedule view
        let preEvents = [];
        try {
          const preRes = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${teamId}/schedule?seasontype=1`);
          preEvents = (await preRes.json()).events || [];
        } catch (e) {}
  
        const scoreOf = (c) => Number(c?.score?.value ?? c?.score?.displayValue ?? c?.score) || 0;
        const toGame = (event, isPre) => {
          try {
            const comp = event.competitions[0];
            const me = comp.competitors.find(c => c.team?.id === teamId);
            const opp = comp.competitors.find(c => c.team?.id !== teamId);
            if (!me || !opp) return null;
            const completed = !!comp.status?.type?.completed;
            const myScore = scoreOf(me);
            const oppScore = scoreOf(opp);
const names = broadcastNames(comp);
            const channel = names.find(n => n !== 'NBA League Pass') || names[0] || null;
            return {
              id: event.id,
              date: event.date,
              isPre,
              completed,
              isHome: me.homeAway === 'home',
              opponent: opp.team.abbreviation,
              opponentLogo: opp.team.logo || opp.team.logos?.[0]?.href || null,
              opponentRecord: teamRecordsMap[opp.team.abbreviation] || null,
              broadcast: abbreviateChannel(channel),
              win: me.winner ?? myScore > oppScore,
              myScore,
              oppScore,
            };
          } catch (err) {
            return null;
          }
        };
  
        const seen = new Set();
        const fullSchedule = [
          ...preEvents.map(e => toGame(e, true)),
          ...(scheduleData.events || []).map(e => toGame(e, String(e.seasonType?.id) === '1')),
        ]
          .filter(g => g && !seen.has(g.id) && seen.add(g.id))
          .sort((a, b) => new Date(a.date) - new Date(b.date));
  
        return {
          record: teamRecord,
          conference,
          conferenceRank,
          stats: statsData.results?.stats?.categories || [],
          recentGames,
          upcomingGames,
          fullSchedule
        };
    } catch (error) {
      console.error('Error fetching team stats:', error);
      return null;
    }
  };
  
  const fetchTeamStats = async (teamAbbr) => {
    setLoadingTeamStats(true);
    const data = await getTeamStatsData(teamAbbr);
    setTeamStats(data);
    setLoadingTeamStats(false);
  };
  
  const fetchTeamStatsForComparison = async (teamAbbr) => {
    const data = await getTeamStatsData(teamAbbr);
    setCompareTeamStats(data);
  };
  
  
  const closeTeamModal = () => {
    setShowSalary(false);
    // team page was opened from a player page: go straight back to that player
    if (selectedTeamInfo?.returnTo) {
      const r = selectedTeamInfo.returnTo;
      setSlideDirection('right'); // player page is pushed off-screen when this is 'left'
      setCompareTeam(null);
      setCompareTeamStats(null);
      setIsCompareMode(false);
      setShowRoster(false);
      setRosterData(null);
      setTeamStats(null);
      if (r.prevInfo) {
        setSelectedTeamInfo(r.prevInfo);
        fetchTeamStats(r.prevInfo.abbr);
      } else {
        setSelectedTeamInfo(null);
      }
      setNoPlayerAnim(true);
      setSelectedNBAPlayer(r.player);
      fetchNBAPlayerStats(r.player.name, r.player.id);
      return;
    }
    setSlideDirection('left');
    
    if (navigationStack.length > 0) {
      const previous = navigationStack[navigationStack.length - 1];
      setNavigationStack(prev => prev.slice(0, -1));
      
          if (previous.type === 'game' && previous.prevTeam) {
        // back to a game that was opened over a team page: put it back over that team
        setGameOverTeam(true);
        setSelectedGame(previous.data);
        setGameDetails(previous.details);
        setCompareTeam(null); setCompareTeamStats(null); setIsCompareMode(false);
        setShowRoster(false); setRosterData(null);
        setSelectedTeamInfo(previous.prevTeam);
        setTeamStats(null);
        fetchTeamStats(previous.prevTeam.abbr);
      } else if (previous.type === 'team') {
        setCompareTeam(null);
        setCompareTeamStats(null);
        setIsCompareMode(false);
        setShowRoster(false);
        setRosterData(null);
        setSelectedTeamInfo(previous.teamInfo);
        setTeamStats(null);
        fetchTeamStats(previous.teamInfo.abbr);
      } else if (previous.type === 'game') {
        setSelectedGame(previous.data);
        setGameDetails(previous.details);
        
        setTimeout(() => {
          setSelectedTeamInfo(null);
          setTeamStats(null);
          setShowRoster(false);
          setRosterData(null);
        }, 50);
      } else if (previous.type === 'home') {
        setSelectedTeamInfo(null);
        setTeamStats(null);
        setShowRoster(false);
        setRosterData(null);
      } else {
        setSelectedTeamInfo(null);
        setTeamStats(null);
        setShowRoster(false);
        setRosterData(null);
      }
    } else {
      setSelectedTeamInfo(null);
      setTeamStats(null);
      setShowRoster(false);
      setRosterData(null);
    }
  };
  
  const handleRecentGameClick = (recentGame) => {
    // Add current team stats to navigation stack
    setNavigationStack(prev => [...prev, {
      type: 'teamOverlay',
      game: selectedGame,
      details: gameDetails,
      selectedTeam,
      matchupStats: pregameMatchupStats,
    }]);
    setGameOverTeam(true);
    
    setSlideDirection('right'); // ADD THIS LINE


    // team page stays mounted underneath the game
    setGameDetails(null);
    setPregameMatchupStats(null);
    setSelectedTeam('away');
    
    // Create and open game
    const gameObj = {
      id: recentGame.gameId,
      awayTeam: recentGame.isHome ? recentGame.opponent : recentGame.teamAbbr,
      homeTeam: recentGame.isHome ? recentGame.teamAbbr : recentGame.opponent,
      awayLogo: recentGame.isHome ? recentGame.opponentLogo : recentGame.teamLogo,
      homeLogo: recentGame.isHome ? recentGame.teamLogo : recentGame.opponentLogo,
      awayScore: String(recentGame.isHome ? recentGame.opponentScore : recentGame.teamScore),
      homeScore: String(recentGame.isHome ? recentGame.teamScore : recentGame.opponentScore),
      awayRecord: '',
      homeRecord: '',
      period: 4,
      isFinal: true,
      isPreGame: false,
      isLive: false
    };
    
    setSelectedGame(gameObj);
    fetchGameDetails(recentGame.gameId);
  };
  
  // Open a past matchup from the pregame Game tab. Back returns to the pregame game exactly as it was.
  const handleMatchupClick = (past) => {
    setNavigationStack(prev => [...prev, {
      type: 'game',
      data: selectedGame,
      details: gameDetails,
      selectedTeam,
      matchupStats: pregameMatchupStats,
      scrollTop: gameDetailScrollRef.current?.scrollTop || 0,
    }]);
    setSlideDirection('right');
    gameDetailScrollRef.current?.scrollTo(0, 0);
    setSelectedGame({ ...past, awayRecord: '', homeRecord: '', isFinal: true, isPreGame: false, isLive: false });
    setSelectedTeam('away');
    setGameDetails(null);          // fresh rosters/box score for the new game (same as the scoreboard swipe)
    setPregameMatchupStats(null);
    fetchGameDetails(past.id);
  };

  const generateDateRange = () => {
    const dates = [];
    const today = new Date();
    for (let i = -3; i <= 10; i++) {
      const date = new Date(today);
      date.setDate(today.getDate() + i);
      dates.push(date);
    }
    return dates;
  };

  const formatDateHeader = (date) => {
    const month = date.toLocaleDateString('en-US', { month: 'short' });
    const day = date.getDate();
    const dayOfWeek = date.toLocaleDateString('en-US', { weekday: 'short' });
    return { month, day, dayOfWeek };
  };

  const isSameDay = (date1, date2) => {
    return date1.getDate() === date2.getDate() &&
           date1.getMonth() === date2.getMonth() &&
           date1.getFullYear() === date2.getFullYear();
  };

  /* ───── Leaderboards ───── */
  const openLeaderboard = (scope, statKey, opts = {}) => setLeaderboard({ scope, statKey, ...opts });

  // ESPN season year = the year the season ends (2026-27 -> 2027); a new season starts in October
  const nbaSeasonYear = (() => { const d = new Date(); return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear(); })();
  const leaderboardSeasons = Array.from({ length: 12 }, (_, i) => {
    const y = nbaSeasonYear - i;
    return { year: y, displayName: `${y - 1}-${String(y).slice(2)}` };
  });

  // Light team loader for the Teams list: 1 request per team + one shared standings call
  const loadTeamStatsLite = async (abbr) => {
    if (!lbStandingsRef.current) {
      lbStandingsRef.current = fetch('https://site.api.espn.com/apis/v2/sports/basketball/nba/standings')
        .then(r => r.json())
        .catch(e => { lbStandingsRef.current = null; throw e; });
    }
    const [standData, statsData] = await Promise.all([
      lbStandingsRef.current,
      fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${espnTeamIds[abbr]}/statistics`).then(r => r.json()),
    ]);
    const entry = standData.children?.flatMap(c => c.standings.entries).find(e => e.team.abbreviation === abbr);
    return {
      stats: statsData.results?.stats?.categories || [],
      record: { oppg: entry?.stats?.find(s => s.name === 'avgPointsAgainst')?.displayValue },
    };
  };

  const openPlayerFromLeaderboard = (p) => {
    setLeaderboard(null);
    handlePlayerStatsClick(p.name, p.id, p.headshot, p.teamAbbr, p.teamLogo, null, p.position);
  };

  const openTeamFromLeaderboard = (teamAbbr, teamLogo) => {
    setLeaderboard(null);
    const logo = teamLogo || `https://a.espncdn.com/i/teamlogos/nba/500/${teamAbbr}.png`;
    if (selectedNBAPlayer) {
      // opened from a player page: same hand-off the player page's own team button uses
      const returnTo = { player: selectedNBAPlayer, prevInfo: selectedTeamInfo };
      setSelectedNBAPlayer(null);
      setNbaPlayerStats(null);
      setSelectedStatSeason(null);
      setAvailableSeasons([]);
      setShowRoster(false);
      setRosterData(null);
      setCompareTeam(null);
      setCompareTeamStats(null);
      setIsCompareMode(false);
      setSlideDirection('right');
      setSelectedTeamInfo({ abbr: teamAbbr, logo, returnTo });
      setTeamStats(null);
      fetchTeamStats(teamAbbr);
    } else {
      handleTeamClick(teamAbbr, logo);
    }
  };

  const chanCodes = (g) => {
    const codes = [...new Set((g.allBroadcasts || []).map((ch) => abbreviateChannel(ch)).filter(Boolean))];
    const shown = codes.filter((c) => c !== 'NBALP');
    return shown.length > 0 ? shown : codes;
  };

  // Channels, two per line so the center column stays narrow (max 4)
  const chanGrid = (g) => {
    const list = chanCodes(g).slice(0, 4);
    if (list.length === 0) return null;
    return (
      <div className="grid grid-cols-2 gap-x-2 justify-items-center text-xs text-gray-500 mt-0.5">
        {list.map((c) => <span key={c} className="last:odd:col-span-2">{c}</span>)}
      </div>
    );
  };

  // Score bug used by the game page and by the neighbor-game preview while swiping
  const renderScoreBug = (g, interactive) => {
    const gameKey = `${g.awayTeam}-${g.homeTeam}`;
    const aS = parseInt(g.awayScore);
    const hS = parseInt(g.homeScore);

    // Pregame only: "7-4 away" / "9-3 home" under the overall record
    const splitRec = (abbr, kind) => {
      if (!g.isPreGame) return null;
      const v = gameTeamRecords?.[abbr]?.[kind];
      return v && v !== '-' ? `${v} ${kind}` : null;
    };

    const teamBlock = (abbr, logo, record, score, mine, theirs, rightSide, extra) => {
const logoEl = <img src={logo} alt={abbr} className="w-9 h-9 min-[414px]:w-10 min-[414px]:h-10 flex-shrink-0" />;
      const text = (
        <div className="flex flex-col items-center min-w-0">
          {!g.isPreGame && (
            <span className={`text-3xl font-bold leading-none ${mine > theirs ? 'text-white' : 'text-gray-500'}`}>{score}</span>
          )}
          <span className="text-sm font-bold whitespace-nowrap mt-1" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{teamCities[abbr] || abbr}</span>
          {record && <span className="text-xs text-gray-400">{record}</span>}
          {extra && <span className="text-xs text-gray-600">{extra}</span>}
        </div>
      );
      return (
        <div
        className={`flex-1 min-w-0 flex items-center gap-1.5 ${rightSide ? 'justify-end' : 'justify-start'} ${interactive ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
          onClick={interactive ? () => handleTeamClick(abbr, logo) : undefined}
        >
          {rightSide ? <>{text}{logoEl}</> : <>{logoEl}{text}</>}
        </div>
      );
    };

    // Final only: the line plus who covered. Live and pregame show no spread here.
    let spreadEl = null;
    if (g.isFinal) {
const odds = bettingOdds[gameKey] || openingOdds[gameKey];
      if (odds && odds.spread !== undefined && odds.spread !== null) {
        const margin = (parseInt(g.homeScore) || 0) - (parseInt(g.awayScore) || 0); // home minus away
        let covered;
        if (odds.spread === 0) {
          covered = margin > 0 ? g.homeTeam : g.awayTeam;
        } else {
          const favMargin = odds.favoriteTeam === g.homeTeam ? margin : -margin;
          if (favMargin === odds.spread) covered = 'Push';
          else covered = favMargin > odds.spread
            ? odds.favoriteTeam
            : (odds.favoriteTeam === g.homeTeam ? g.awayTeam : g.homeTeam);
        }
        spreadEl = (
          <div className="mt-1.5 text-center leading-tight">
            <div className="text-sm font-semibold text-orange-400 whitespace-nowrap">
              {odds.spread === 0 ? "Pick'em" : `${odds.favoriteTeam} -${odds.spread}`}
            </div>
            <div className="text-xs text-gray-400 whitespace-nowrap">{covered === 'Push' ? 'Push' : `${covered} Covered`}</div>
          </div>
        );
      }
    }

    const label = 'text-[11px] tracking-[0.3em] font-semibold uppercase pl-[0.3em]';

    return (
      <div className="flex items-center">
        {teamBlock(g.awayTeam, g.awayLogo, g.awayRecord, g.awayScore, aS, hS, false, splitRec(g.awayTeam, 'away'))}
        <div className="w-px h-14 bg-zinc-700 flex-shrink-0" />
<div className="flex flex-col items-center text-center px-2 flex-shrink-0">
          {g.isLive && (
            <>
              <div className="flex items-center gap-1.5">
                <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                <span className={`${label} text-red-500`}>Live</span>
              </div>
              <div className="text-xs text-gray-400 mt-0.5">
                {g.clock === '0.0' || g.clock === '0:00'
                  ? (g.period === 2 ? 'Half' : `End Q${g.period}`)
                  : `Q${g.period} • ${g.clock}`}
              </div>
                          {chanGrid(g)}
            </>
          )}
          {g.isPreGame && (
            <>
              <div className="text-gray-300 text-sm font-semibold">{formatGameTime(g.gameTime)}</div>
              {chanGrid(g)}
            </>
          )}
          {g.isFinal && <span className={`${label} text-gray-400`}>Final</span>}
          {spreadEl}
        </div>
        <div className="w-px h-14 bg-zinc-700 flex-shrink-0" />
        {teamBlock(g.homeTeam, g.homeLogo, g.homeRecord, g.homeScore, hS, aS, true, splitRec(g.homeTeam, 'home'))}
      </div>
    );
  };

  if (sport === 'MLB') return <MLBApp sport={sport} setSport={setSport} />;

  
  return (
    <div className="min-h-screen bg-black text-white" style={sport === 'Betting' ? undefined : { paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}>

{sport === 'Betting' && (
  <Betting sport={sport} setSport={setSport} onPlayerClick={handlePlayerStatsClick} />
)}

{sport !== 'Betting' && (<>
<div className="px-4 pt-3 pb-4">
      <div className="flex justify-between items-start mb-1"
  style={{ animation: 'dropIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) both' }}>
  <div>
  <img 
      src="/slate-logo.png" 
      alt="Slate" 
        className="h-8"
      data-splash-target="logo"
    />
  </div>
</div>

<div className="flex justify-between items-center mt-2 mb-4"
  style={{ animation: 'fadeUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.1s both' }}>
  <p className="text-gray-400 text-sm">{formatDate()}</p>
  <div className="flex items-center gap-3">
    <button
      onClick={() => { trigger('light'); setShowSearch(true); }}
      className="text-gray-400 hover:text-white"
    >
      <Search className="w-5 h-5" />
    </button>
    <button
      onClick={() => { trigger('light'); setShowFavorites(true); }}
      className="text-gray-400 hover:text-white"
    >
      <Star className="w-5 h-5" />
    </button>
    <button
      onClick={() => { trigger('light'); openStandings(); }}
      className="font-semibold text-sm"
      style={{ color: '#2563eb' }}
    >
      Standings
    </button>
  </div>
</div>

{showSearch && (
  <div className="mt-2 relative bg-black rounded-xl px-4 py-3 flex items-center">
    <Search className="w-5 h-5 text-gray-400 mr-3" />
    <input 
      type="text" 
      placeholder="Search for players..." 
      value={searchQuery}
      onChange={handleSearchChange}
      onFocus={() => searchQuery && setShowSearchResults(true)}
      autoFocus
      className="bg-transparent text-white placeholder-gray-400 outline-none flex-1"
    />
    <button
      onClick={() => {
        setShowSearch(false);
        setSearchQuery('');
        setShowSearchResults(false);
      }}
      className="text-gray-400 hover:text-white ml-2"
    >
      ✕
    </button>
    
    {showSearchResults && (
  <div className="absolute top-full left-0 right-0 mt-2 bg-zinc-900 rounded-xl max-h-96 overflow-y-auto z-50 shadow-lg border border-zinc-800">
    {searchResults.length > 0 ? (
      <div className="py-2">
        {searchResults.map((player) => (
          <div
            key={player.idPlayer}
            className="px-4 py-3 hover:bg-zinc-800 cursor-pointer flex items-center gap-3"
            onClick={() => handlePlayerClick(player)}
          >
            {player.strThumb && (
              <img 
                src={player.strThumb} 
                alt={player.strPlayer}
                className="w-12 h-12 rounded-full object-cover"
              />
            )}
                <div className="flex-1">
                  <div className="font-semibold">{player.strPlayer}</div>
                  <div className="text-sm text-gray-400">
                    {player.strTeam} • {player.strPosition}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : searchQuery ? (
          <div className="p-4 text-center text-gray-400">No players found</div>
        ) : null}
      </div>
    )}
  </div>
)}



<div className="flex mb-1" style={{ animation: 'fadeUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.15s both' }}>
  <div className="flex bg-zinc-900 rounded-full p-0.5 gap-0.5">
  {['NBA', 'Betting'].map(s => (
  <button key={s} onClick={() => { trigger('light'); localStorage.setItem('lastSport', s); setSport(s); }}
        className={`px-4 py-1 rounded-full text-xs font-bold transition-all ${
          sport === s
            ? 'bg-blue-600 text-white shadow-[0_0_12px_rgba(37,99,235,0.7)]'
            : 'text-gray-400'
        }`}>{s}</button>
    ))}
  </div>
</div>
<div className="mt-2 -mx-4 overflow-x-auto scrollbar-hide py-4"
  style={{ animation: 'fadeUp 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.2s both' }}>
  <div className="flex gap-2 px-4 w-max">
    {generateDateRange().map((date, idx) => {
      const { month, day, dayOfWeek } = formatDateHeader(date);
      const isSelected = isSameDay(date, selectedDate);
      
      return (
        <button
          key={idx}
          onClick={() => { setSelectedDate(date); trigger('selection'); }}
          className={`flex flex-col items-center px-4 py-2 rounded-xl min-w-[70px] transition-all ${
            isSelected 
              ? 'bg-blue-600 shadow-[0_0_25px_rgba(37,99,235,0.7)]' 
              : 'bg-zinc-900'
          }`}
        >
          <span className="text-xs text-gray-400 whitespace-nowrap">{month} {day}</span>
          <span className={`text-base font-semibold ${isSelected ? 'text-white' : 'text-gray-300'}`}>
            {dayOfWeek}
          </span>
        </button>
      );
    })}
  </div>
</div>
      </div>

      {showSearchResults && !selectedPlayer && (
        <div 
          className="fixed inset-0 z-40" 
          onClick={() => setShowSearchResults(false)}
        />
      )}

<div className="px-4 -mt-3 pb-8" data-splash-content>
  

  <div className="grid grid-cols-2 gap-3">
  {loading ? (
  <>
    {[0.32, 0.39, 0.46, 0.53].map((delay, i) => (
      <div
        key={i}
        className="bg-zinc-900 rounded-2xl p-3"
        style={{ animation: `fadeUp 0.4s cubic-bezier(0.22, 1, 0.36, 1) ${delay}s both` }}
      >
        <div className="skeleton h-3 w-2/5 mb-3" />
        <div className="flex items-center gap-2 mb-3">
          <div className="skeleton w-8 h-8 rounded-full flex-shrink-0" />
          <div className="skeleton h-3 w-1/2" />
          <div className="skeleton h-8 w-10 rounded-lg ml-auto" />
        </div>
        <div className="flex items-center gap-2 mb-3">
          <div className="skeleton w-8 h-8 rounded-full flex-shrink-0" />
          <div className="skeleton h-3 w-2/5" />
          <div className="skeleton h-8 w-10 rounded-lg ml-auto" />
        </div>
        <div className="skeleton h-2 w-full mt-2" />
      </div>
    ))}
  </>
) : liveGames.length === 0 ? (
  <div className="col-span-2 bg-zinc-900 rounded-2xl p-6 text-center text-gray-400">
    No live games right now
  </div>
    ) : (
      liveGames.map((game, index) => (
        <div 
  key={game.id} 
  className={`bg-zinc-900 rounded-2xl p-3 cursor-pointer ${
    game.isLive ? 'border-2 border-blue-500' : ''
  }`}
  onClick={() => { trigger('light'); handleGameClick(game); }}
  style={{ 
    animation: `fadeIn 0.5s ease-out ${0.1 + index * 0.07}s both`,
    opacity: 0
  }}
>
          <div className="flex flex-col">
            {/* TOP: Status/Time - Left aligned above teams */}
            <div className="mb-2">
            {game.isLive && (
  <div className="flex items-center gap-2">
    <span className="text-red-500 text-xs font-semibold">LIVE</span>
    <span className="text-gray-400 text-xs">
      {game.clock === '0.0' || game.clock === '0:00' 
        ? (game.period === 2 ? 'Half' : `End Q${game.period}`)
        : `${game.period}Q ${game.clock}`}
    </span>
  </div>
)}
   {game.isPreGame && (
  <div className="text-gray-400 text-xs">
    {formatGameTime(game.gameTime)}{game.broadcast && ` • ${abbreviateChannel(game.broadcast)}`}
  </div>
)}
              {game.isFinal && (
                <div className="text-gray-300 text-xs font-semibold">FINAL</div>
              )}
            </div>
      
            {/* MIDDLE: Teams + Scores in rows */}
            <div className="space-y-1 mb-3">
            {/* Away Team Row */}
<div className={`flex items-center justify-between ${
  game.isFinal && parseInt(game.awayScore) > parseInt(game.homeScore) 
    ? 'border-l-2 border-blue-500 -ml-3 pl-3' 
    : ''
}`}>
 <div className="flex items-center gap-2">
 <img src={game.awayLogo} alt={game.awayTeam} className="w-8 h-8" />
                  <div className="flex flex-col">
                 <span className={`font-semibold text-sm ${favoriteTeams.includes(game.awayTeam) ? 'text-blue-500' : ''}`}>
  {game.awayTeam}
</span>
                    {game.awayRecord && (
                      <span className="text-xs text-gray-400">{game.awayRecord}</span>
                    )}
                  </div>
                </div>
                {!game.isPreGame && (
  <span className={`text-3xl font-bold ${
    parseInt(game.awayScore) > parseInt(game.homeScore) 
      ? 'text-white' 
      : parseInt(game.awayScore) < parseInt(game.homeScore)
      ? 'text-gray-500'
      : 'text-white'
  }`}>
    {game.awayScore}
  </span>
)}
              </div>
      
            {/* Home Team Row */}
<div className={`flex items-center justify-between ${
  game.isFinal && parseInt(game.homeScore) > parseInt(game.awayScore) 
    ? 'border-l-2 border-blue-500 -ml-3 pl-3' 
    : ''
}`}>
<div className="flex items-center gap-2">
<img src={game.homeLogo} alt={game.homeTeam} className="w-8 h-8" />
                  <div className="flex flex-col">
                 <span className={`font-semibold text-sm ${favoriteTeams.includes(game.homeTeam) ? 'text-blue-500' : ''}`}>
  {game.homeTeam}
</span>
                    {game.homeRecord && (
                      <span className="text-xs text-gray-400">{game.homeRecord}</span>
                    )}
                  </div>
                </div>
                {!game.isPreGame && (
  <span className={`text-3xl font-bold ${
    parseInt(game.homeScore) > parseInt(game.awayScore) 
      ? 'text-white' 
      : parseInt(game.homeScore) < parseInt(game.awayScore)
      ? 'text-gray-500'
      : 'text-white'
  }`}>
    {game.homeScore}
  </span>
)}
              </div>
            </div>
      
            {/* BOTTOM: Betting Odds - Below teams */}

{(() => {
  const gameKey = `${game.awayTeam}-${game.homeTeam}`;
  const odds = bettingOdds[gameKey] || openingOdds[gameKey];
if (odds && odds.spread !== undefined && odds.spread !== null) {
    console.log('Game:', game.awayTeam, '@', game.homeTeam, 'Odds object:', odds);
    const awayProb = calculateWinProbability(odds.spread, odds.favoriteTeam, game.awayTeam, game);
    const homeProb = calculateWinProbability(odds.spread, odds.favoriteTeam, game.homeTeam, game);
    return (
      <div className="flex items-start justify-between text-xs pt-2 border-t border-zinc-800">
        <div className="flex flex-col text-orange-400">
          <span>{odds.spread === 0 ? 'Pick\'em' : `${odds.favoriteTeam} by ${odds.spread}`}</span>
          {odds.total && <span>o{odds.total}</span>}
        </div>
        <div className="flex flex-col items-end">
          <span className={awayProb > homeProb ? 'text-green-500' : 'text-red-500'}>
            {game.awayTeam} {awayProb}%
          </span>
          <span className={homeProb > awayProb ? 'text-green-500' : 'text-red-500'}>
            {game.homeTeam} {homeProb}%
          </span>
        </div>
      </div>
    );
  }
  return null;
})()}
          </div>
        </div>
      ))
    )}
    </div>
  </div>
  </>)}
  
  {/* Black transitioning overlay */}
{isTransitioning && (
  <div className="fixed inset-0 bg-black z-[60]" />
)}

{selectedPlayer && (
  <div 
    className="fixed inset-0 bg-black bg-opacity-100 z-[100] overflow-y-auto transition-transform duration-300 ease-out"
    style={{ transform: `translateX(${swipeOffset}px)` }}
  >
          <div className="min-h-screen px-4 pt-12 pb-4">
            <div className="max-w-2xl mx-auto">
            <div className="flex items-center mb-6">
  <button 
    onClick={closePlayerModal}
    className="text-gray-400 hover:text-white text-2xl font-light mr-4"
  >
    ‹
  </button>
  <h2 className="text-2xl font-bold" style={{ fontFamily: 'Rajdhani, sans-serif' }}>Player Stats</h2>
</div>

              {loadingPlayer ? (
                <div className="text-center py-12 text-gray-400">Loading player data...</div>
              ) : playerStats ? (
                <div>
                  <div className="bg-zinc-900 rounded-2xl p-6 mb-6 flex items-center gap-6">
                    {playerStats.strThumb && (
                      <img 
                        src={playerStats.strThumb} 
                        alt={playerStats.strPlayer}
                        className="w-24 h-24 rounded-full object-cover"
                      />
                    )}
                    <div className="flex-1">
                      <h3 className="text-2xl font-bold mb-1">{playerStats.strPlayer}</h3>
                      <div className="text-gray-400">
                        <div>{playerStats.strTeam}</div>
                        <div className="text-sm mt-1">
                          {playerStats.strPosition} • #{playerStats.strNumber}
                        </div>
                        <div className="text-sm">
                          Height: {playerStats.strHeight} • Weight: {playerStats.strWeight}
                        </div>
                      </div>
                    </div>
                  </div>

                  

                  {playerStats.strDescriptionEN && (
                    <div className="bg-zinc-900 rounded-2xl p-6">
                      <h4 className="text-xl font-bold mb-4">About</h4>
                      <p className="text-gray-300 text-sm leading-relaxed">
                        {playerStats.strDescriptionEN}
                      </p>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
     {showStandings && (
  <div
    ref={standingsRef}
    className="fixed inset-0 bg-black bg-opacity-100 z-[150] overflow-y-auto transition-transform duration-300 ease-out"
    style={{ 
      animation: 'slideInRight 0.3s ease-out'
    }}
>
<div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-6xl mx-auto">
      <BackButton onClick={() => {
        trigger('light');
        setShowStandings(false);
        if (navigationStack.length > 0) {
          const previous = navigationStack[navigationStack.length - 1];
          setNavigationStack(prev => prev.slice(0, -1));
          if (previous.type === 'teamStats') {
            setSlideDirection('left');
            setSelectedTeamInfo(previous.teamInfo);
            setTeamStats(previous.stats);
          }
        }
      }} />

<div className="flex gap-2 mb-2">
          {[
            { label: 'Eastern', active: standingsView === 'standings' && selectedConference === 'Eastern', go: () => { setStandingsView('standings'); setSelectedConference('Eastern'); } },
            { label: 'Western', active: standingsView === 'standings' && selectedConference === 'Western', go: () => { setStandingsView('standings'); setSelectedConference('Western'); } },
            { label: 'Net Rating', active: standingsView === 'net', go: () => setStandingsView('net') },
            { label: 'Four Factors', active: standingsView === 'factors', go: () => setStandingsView('factors') },
          ].map(t => (
            <button
              key={t.label}
              onClick={() => { trigger('selection'); t.go(); }}
              className={`flex-1 py-3 rounded-xl font-bold text-xs whitespace-nowrap transition-colors ${
                t.active ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-gray-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {standingsView !== 'standings' ? (
          <NetRatingView
            view={standingsView}
            espnTeamIds={espnTeamIds}
            onTeamClick={(abbr, logo) => { trigger('light'); handleTeamClick(abbr, logo); }}
            onHaptic={trigger}
          />
        ) : loadingStandings ? (
          <div className="text-center py-12 text-gray-400">Loading standings...</div>
        ) : (
          <div className="bg-black rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
              <thead className="bg-black sticky top-0 [&_th]:py-2">
                  <tr className="text-gray-400">
                  <th className="text-right py-3 pl-2 pr-1 w-[34px] min-w-[34px] sticky left-0 bg-black z-10">#</th>
                  <th className="text-left py-3 pl-1 pr-3 sticky left-[34px] bg-black z-10">Team</th>
                    <th className="text-center py-3 px-3">GB</th>
                    <th className="text-center py-3 px-3 whitespace-nowrap">W-L</th>
                    <th className="text-center py-3 px-3">PCT</th>
                    <th className="text-center py-3 px-3">L10</th>
                    <th className="text-center py-3 px-3">STRK</th>
                    <th className="text-center py-3 px-3">HOME</th>
                    <th className="text-center py-3 px-3">AWAY</th>
                    <th className="text-center py-3 px-3">PPG</th>
                    <th className="text-center py-3 px-3">OPPG</th>
                  </tr>
                </thead>
                <tbody>
  {(selectedConference === 'Eastern' ? standings.eastern : standings.western).map((team, idx) => (
  <tr 
    key={idx} 
    onClick={() => { trigger('light'); handleTeamClick(team.team, team.logo); }}
    className={`border-t hover:bg-black cursor-pointer transition-colors ${
      idx === 6 ? 'border-gray-400 border-dashed'
      : idx === 10 ? 'border-gray-400 border-solid'
      : 'border-zinc-800'
    }`}
  >
                                          <td className="py-3 pl-2 pr-1 w-[34px] min-w-[34px] text-right sticky left-0 bg-black font-semibold text-blue-500">{idx + 1}</td>
                                          <td className="py-3 pl-1 pr-3 sticky left-[34px] bg-black">
                        <div className="flex items-center gap-2">
                          {team.logo && (
                            <img src={team.logo} alt={team.team} className="w-6 h-6" />
                          )}
                          <span className="font-semibold">{team.team}</span>
                        </div>
                      </td>
                      <td className="text-center py-3 px-3 text-gray-300">{team.gb}</td>
                      <td className="text-center py-3 px-3 font-semibold whitespace-nowrap">{team.wins}-{team.losses}</td>
                      <td className="text-center py-3 px-3">{team.pct}</td>
                  <td className="text-center py-3 px-3 whitespace-nowrap">{team.l10}</td>
                      <td className="text-center py-3 px-3">
                        <span className={team.streak.startsWith('W') ? 'text-green-500' : 'text-red-500'}>
                          {team.streak}
                        </span>
                      </td>
                      <td className="text-center py-3 px-3 whitespace-nowrap">{team.home}</td>
                      <td className="text-center py-3 px-3 whitespace-nowrap">{team.away}</td>
                      <td className="text-center py-3 px-3">{team.ppg}</td>
                      <td className="text-center py-3 px-3">{team.oppg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  </div>
)}

{selectedGame && (
  <div 
    ref={(el) => { gameDetailScrollRef.current = el; gameDetailRef.current = el; }}
    className={`fixed inset-0 bg-black bg-opacity-100 ${gameOverTeam ? 'z-[165]' : 'z-50'} overflow-y-auto ${selectedTeamInfo ? '' : 'transition-transform duration-300 ease-out'}`}
    style={{ 
      transform: `translateX(${selectedTeamInfo ? 0 : swipeOffset}px)`,
      animation: slideDirection === 'right' ? 'slideInRight 0.3s ease-out' : 'none'
    }}
  >
  <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">
      <BackButton
        onClick={() => { trigger('light'); closeModal(); }}
        title={!gameOverTeam && liveGames.length > 1 ? (
          <GameTicker
            games={liveGames}
            selectedId={selectedGame.id}
            onSelect={(g) => { trigger('selection'); openGameFromTicker(g); }}
            formatTime={formatGameTime}
            dateLabel={isSameDay(selectedDate, new Date()) ? 'Today' : `${formatDateHeader(selectedDate).month} ${formatDateHeader(selectedDate).day}`}
            onHaptic={trigger}
          />
        ) : undefined}
      />
<div style={{ overflowX: 'clip', marginLeft: -16, marginRight: -16, paddingLeft: 16, paddingRight: 16, marginTop: -8 }}>
<div ref={gameTrackRef} style={{ display: 'flex', width: '100%' }}>
{gamePeek === 'prev' && currentGameIndex > 0 && liveGames[currentGameIndex - 1] && (
  <div style={{ flex: '0 0 100%', minWidth: 0 }}>{renderGamePreview(liveGames[currentGameIndex - 1])}</div>
)}
<div style={{ flex: '0 0 100%', minWidth: 0 }}>
        <div
className="bg-black rounded-2xl px-1 pt-0 pb-3 mb-2 select-none cursor-grab active:cursor-grabbing"
  style={{
    transform: `translateX(${scoreboardSwipeX}px)`,
    transition: isScoreboardSwiping ? 'none' : 'transform 0.2s cubic-bezier(0.25, 0.46, 0.45, 0.94)',
    touchAction: 'pan-y',
    userSelect: 'none',
  }}
>
{renderScoreBug(selectedGame, true)}
<div className="hidden">
            {/* AWAY TEAM - LEFT SIDE */}
            <div 
              className="flex flex-col items-center flex-1 cursor-pointer hover:opacity-80 transition-opacity"
              onClick={() => handleTeamClick(selectedGame.awayTeam, selectedGame.awayLogo)}
            >
  <img src={selectedGame.awayLogo} alt={selectedGame.awayTeam} className="w-10 h-10 mb-1" />
  <span className="text-base font-bold whitespace-nowrap" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{teamCities[selectedGame.awayTeam] || selectedGame.awayTeam}</span>

  {selectedGame.awayRecord && (
  <span className="text-xs text-gray-400">{selectedGame.awayRecord}</span>
)}
{gameTeamRecords?.[selectedGame.awayTeam]?.away && (
  <span className="text-xs text-gray-600">{gameTeamRecords[selectedGame.awayTeam].away} away</span>
)}
      {!selectedGame.isPreGame && (
  <span className={`text-4xl font-bold mt-3 ${
    parseInt(selectedGame.awayScore) > parseInt(selectedGame.homeScore) ? 'text-white' : 'text-gray-500'
  }`}>
    {selectedGame.awayScore}
  </span>
)}
    </div>

{/* CENTER - TIME/LIVE/ODDS */}
<div className="flex flex-col items-center px-4 pt-2 min-w-[90px]">
{selectedGame.isLive && (
    <div className="text-center">
      <div className="flex items-center gap-1 justify-center mb-1">
        <div className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
        <span className="text-red-500 font-bold text-xs tracking-widest uppercase">Live</span>
      </div>
      <div className="text-xs text-gray-400">
        {selectedGame.clock === '0.0' || selectedGame.clock === '0:00'
          ? (selectedGame.period === 2 ? 'Half' : `End Q${selectedGame.period}`)
          : `Q${selectedGame.period} • ${selectedGame.clock}`}
      </div>
      {selectedGame.allBroadcasts?.length > 0 && (() => {
        const codes = [...new Set(selectedGame.allBroadcasts.map(ch => abbreviateChannel(ch)).filter(Boolean))];
        const shown = codes.filter(c => c !== 'NBALP');
        const list = shown.length > 0 ? shown : codes;
        return (
          <div className="flex flex-col items-center mt-1">
            {list.map((code, idx) => (
              <div key={idx} className="text-xs text-gray-500">{code}</div>
            ))}
          </div>
        );
      })()}
    </div>
  )}

{selectedGame.isPreGame && (
    <div className="text-center">
      <div className="text-gray-300 text-sm font-semibold">{formatGameTime(selectedGame.gameTime)}</div>
      {selectedGame.allBroadcasts?.length > 0 && (() => {
        const codes = [...new Set(selectedGame.allBroadcasts.map(ch => abbreviateChannel(ch)).filter(Boolean))];
        const shown = codes.filter(c => c !== 'NBALP');
        const list = shown.length > 0 ? shown : codes;
        return (
          <div className="text-xs text-gray-500 mt-0.5">
            {list.join(' • ')}
          </div>
        );
      })()}
    </div>
  )}

  {selectedGame.isFinal && (
    <div className="text-center">
      <div className="text-gray-400 text-xs font-bold tracking-widest uppercase">Final</div>
    </div>
  )}

{/* Spread / Covered - Final only */}
{selectedGame.isFinal && (() => {
    const gameKey = `${selectedGame.awayTeam}-${selectedGame.homeTeam}`;
    const odds = openingOdds[gameKey];
    if (!odds || odds.spread === undefined || odds.spread === null) return null;

    const awayScore = parseInt(selectedGame.awayScore) || 0;
    const homeScore = parseInt(selectedGame.homeScore) || 0;
    const actualMargin = homeScore - awayScore;
    let coveredTeam;

    if (odds.spread === 0) {
      coveredTeam = actualMargin > 0 ? selectedGame.homeTeam : selectedGame.awayTeam;
    } else {
      const favoriteCovered = odds.favoriteTeam === selectedGame.homeTeam
        ? actualMargin > odds.spread
        : -actualMargin > odds.spread;
      coveredTeam = favoriteCovered
        ? odds.favoriteTeam
        : (odds.favoriteTeam === selectedGame.homeTeam ? selectedGame.awayTeam : selectedGame.homeTeam);
    }

    return (
      <div className="mt-2 text-center">
        <div className="text-xs text-orange-400">
          {odds.spread === 0 ? "Pick'em" : `${odds.favoriteTeam} -${odds.spread}`}
        </div>
        <div className="text-xs text-orange-400 font-semibold">{coveredTeam} Covered</div>
      </div>
    );
  })()}
</div>

  {/* HOME TEAM - RIGHT SIDE */}
<div 
  className="flex flex-col items-center flex-1 cursor-pointer hover:opacity-80 transition-opacity"
  onClick={() => handleTeamClick(selectedGame.homeTeam, selectedGame.homeLogo)}
>
  <img src={selectedGame.homeLogo} alt={selectedGame.homeTeam} className="w-10 h-10 mb-1" />
  <span className="text-base font-bold whitespace-nowrap" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{teamCities[selectedGame.homeTeam] || selectedGame.homeTeam}</span>

  {selectedGame.homeRecord && (
  <span className="text-xs text-gray-400">{selectedGame.homeRecord}</span>
)}
{gameTeamRecords?.[selectedGame.homeTeam]?.home && (
  <span className="text-xs text-gray-600">{gameTeamRecords[selectedGame.homeTeam].home} home</span>
)}
 {!selectedGame.isPreGame && (
  <span className={`text-4xl font-bold mt-3 ${
    parseInt(selectedGame.homeScore) > parseInt(selectedGame.awayScore) ? 'text-white' : 'text-gray-500'
  }`}>
    {selectedGame.homeScore}
  </span>
)}
</div>
 </div>

 {selectedGame.isPreGame && (() => {
    const odds = bettingOdds[`${selectedGame.awayTeam}-${selectedGame.homeTeam}`];
    if (!odds) return null;
    return (
      <OddsTable
        game={selectedGame}
        odds={odds}
        awayProb={calculateWinProbability(odds.spread, odds.favoriteTeam, selectedGame.awayTeam, selectedGame)}
        homeProb={calculateWinProbability(odds.spread, odds.favoriteTeam, selectedGame.homeTeam, selectedGame)}
      />
    );
  })()}

</div>



{/* Quarter-by-Quarter placeholder (keeps layout from jumping) */}
{!selectedGame.isPreGame && !gameDetails?.header?.competitions?.[0]?.competitors && (
  <div className="px-2 py-0.5 mb-1">
    <div className="skeleton rounded-lg" style={{ height: 112 }} />
  </div>
)}

{/* Quarter-by-Quarter Breakdown */}
{!selectedGame.isPreGame && gameDetails?.header?.competitions?.[0]?.competitors && (
  <div className="bg-transparent rounded-2xl px-2 py-0.5 mb-1">

<table className="w-full text-center">
  <thead>
    {(() => {
      const awayTeam = gameDetails.header.competitions[0].competitors.find(c => c.homeAway === 'away');
      const periods = awayTeam?.linescores || [];
      const totalPeriods = Math.max(periods.length, 4);
      const getPeriodLabel = (idx) => {
        if (idx === 0) return '1st';
        if (idx === 1) return '2nd';
        if (idx === 2) return '3rd';
        if (idx === 3) return '4th';
        if (idx === 4) return 'OT';
        return `${idx - 3}OT`;
      };
      return (
        <tr className="text-gray-400 text-sm">
          <th className="text-left pb-1 w-20">Team</th>
          {Array.from({ length: totalPeriods }, (_, i) => (
            <th key={i} className="pb-1">{getPeriodLabel(i)}</th>
          ))}
        </tr>
      );
    })()}
  </thead>
  <tbody>
    {(() => {
      const awayTeam = gameDetails.header.competitions[0].competitors.find(c => c.homeAway === 'away');
      const homeTeam = gameDetails.header.competitions[0].competitors.find(c => c.homeAway === 'home');
      const awayQuarters = awayTeam?.linescores || [];
      const homeQuarters = homeTeam?.linescores || [];
      const totalPeriods = Math.max(awayQuarters.length, 4);
      const currentPeriod = selectedGame.period;

      return (
        <>
          <tr className="border-t border-zinc-800">
            <td className="text-left py-1">
              <span className="font-semibold">{selectedGame.awayTeam}</span>
            </td>
            {Array.from({ length: totalPeriods }, (_, i) => {
              const awayVal = awayQuarters[i]?.displayValue;
              const homeVal = homeQuarters[i]?.displayValue;
              const hasData = (i + 1) <= currentPeriod && awayVal;
              const awayLosing = hasData && homeVal && parseInt(awayVal) < parseInt(homeVal);
              return (
                <td key={`away-p${i}`} className={`text-lg font-semibold py-2 ${hasData ? (awayLosing ? 'text-gray-500' : 'text-white') : 'text-gray-600'}`}>
                  {hasData ? awayVal : '-'}
                </td>
              );
            })}
          </tr>

          <tr className="border-t border-zinc-800">
          <td className="text-left py-1">
          <span className="font-semibold">{selectedGame.homeTeam}</span>
            </td>
            {Array.from({ length: totalPeriods }, (_, i) => {
              const awayVal = awayQuarters[i]?.displayValue;
              const homeVal = homeQuarters[i]?.displayValue;
              const hasData = (i + 1) <= currentPeriod && homeVal;
              const homeLosing = hasData && awayVal && parseInt(homeVal) < parseInt(awayVal);
              return (
                <td key={`home-p${i}`} className={`text-lg font-semibold py-1 ${hasData ? (homeLosing ? 'text-gray-500' : 'text-white') : 'text-gray-600'}`}>
                  {hasData ? homeVal : '-'}
                </td>
              );
            })}
          </tr>
        </>
      );
    })()}
  </tbody>
</table>
  </div>
)}

<div data-no-swipe>
<Momentum
  action={!selectedGame.isPreGame ? (
    <button
      onClick={() => { trigger('light'); setShowReplay(true); }}
      className="px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-bold shadow-[0_0_12px_rgba(37,99,235,0.7)]"
    >
      {selectedGame.isLive ? 'Watch Live' : 'Watch Replay'}
    </button>
  ) : null}
  gameId={selectedGame.id}
  status={selectedGame.isLive ? 'in' : selectedGame.isPreGame ? 'pre' : selectedGame.isFinal ? 'post' : undefined}
  home={{ abbr: selectedGame.homeTeam, logo: selectedGame.homeLogo, color: teamColors[selectedGame.homeTeam] }}
  away={{ abbr: selectedGame.awayTeam, logo: selectedGame.awayLogo, color: teamColors[selectedGame.awayTeam] }}
/>

</div>

{/* Team Selection Tabs */}
<div className="flex gap-2 mb-3">
<button
onClick={() => { trigger('selection'); setSelectedTeam('away'); }}
className={`flex-1 py-2 rounded-xl font-bold text-base transition-colors ${
selectedTeam === 'away' ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-gray-300'
}`}
style={{ fontFamily: 'Rajdhani, sans-serif' }}
>
{selectedGame.awayTeam}
</button>
<button
onClick={() => { trigger('selection'); setSelectedTeam('game'); }}
className={`flex-1 py-2 rounded-xl font-bold text-base transition-colors ${
selectedTeam === 'game' ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-gray-300'
}`}
style={{ fontFamily: 'Rajdhani, sans-serif' }}
>
    Game
</button>
<button
onClick={() => { trigger('selection'); setSelectedTeam('home'); }}
className={`flex-1 py-2 rounded-xl font-bold text-base transition-colors ${
selectedTeam === 'home' ? 'bg-blue-600 text-white' : 'bg-zinc-800 text-gray-300'
}`}
style={{ fontFamily: 'Rajdhani, sans-serif' }}
>
{selectedGame.homeTeam}
</button>
</div>
              

{loadingDetails ? (
  <div className="space-y-3">
    <div className="skeleton rounded-2xl" style={{ height: 120 }} />
    <div className="skeleton rounded-2xl" style={{ height: 320 }} />
  </div>
) : gameDetails ? (
  <div key={selectedGame.id} style={{ animation: 'fadeSlideUp 0.5s cubic-bezier(0.22, 1, 0.36, 1) both', overflowX: 'clip', marginLeft: -16, marginRight: -16, paddingLeft: 16, paddingRight: 16 }}>
   <div ref={tabTrackRef} style={{ display: 'flex', width: '100%' }}>
    {(() => {
      const renderTab = (selectedTeam) => (
        selectedTeam === 'game' && !selectedGame.isPreGame ? (
      /* TEAM COMPARISON VIEW */
      <div className="bg-black rounded-2xl p-4">
        <div className="space-y-4">
          {(() => {
          const awayStats = gameDetails.boxscore?.teams?.[0]?.statistics || [];
          const homeStats = gameDetails.boxscore?.teams?.[1]?.statistics || [];
          
          // DEBUG: Log all stat names so we can see what's available
          console.log('=== ALL AVAILABLE STAT NAMES ===');
          awayStats.forEach(stat => {
            console.log(`Stat name: "${stat.name}" = ${stat.displayValue}`);
          });
          
         // Helper to find stat by name
const findStat = (stats, name) => {
  const stat = stats.find(s => s.name === name);
  return stat ? stat.displayValue : '0';
};

// ADD THIS NEW FUNCTION - Calculate Offensive Efficiency
const calculateOffensiveEfficiency = (stats, teamIndex) => {
  // Get FGA from the combined stat "fieldGoalsMade-fieldGoalsAttempted" (e.g., "43-93")
  const fgCombined = findStat(stats, 'fieldGoalsMade-fieldGoalsAttempted');
  const fga = parseFloat(fgCombined.split('-')[1]) || 0;
  
  // Get FTA from the combined stat "freeThrowsMade-freeThrowsAttempted" (e.g., "20-25")
  const ftCombined = findStat(stats, 'freeThrowsMade-freeThrowsAttempted');
  const fta = parseFloat(ftCombined.split('-')[1]) || 0;
  
  const oreb = parseFloat(findStat(stats, 'offensiveRebounds')) || 0;
  const turnovers = parseFloat(findStat(stats, 'turnovers')) || 0;
  
  // Get points from the game - use selectedGame scores
  const points = teamIndex === 0 
    ? parseFloat(selectedGame.awayScore) || 0 
    : parseFloat(selectedGame.homeScore) || 0;
  
  // Calculate possessions: FGA + 0.44*FTA - OffensiveRebounds + Turnovers
  const possessions = fga + (0.44 * fta) - oreb + turnovers;
  
  // Calculate offensive efficiency: (Points / Possessions) * 100
  const efficiency = possessions > 0 ? (points / possessions) * 100 : 0;
  
  return efficiency.toFixed(1);
};

// Calculate Defensive Efficiency (points allowed per 100 possessions)
const calculateDefensiveEfficiency = (stats, teamIndex) => {
  // For defensive efficiency, we need the OPPONENT's offensive stats
  // Team 0's defense = Team 1's offense, and vice versa
  const opponentStats = teamIndex === 0 ? homeStats : awayStats;
  
  // Get opponent's FGA from the combined stat
  const fgCombined = findStat(opponentStats, 'fieldGoalsMade-fieldGoalsAttempted');
  const fga = parseFloat(fgCombined.split('-')[1]) || 0;
  
  // Get opponent's FTA from the combined stat
  const ftCombined = findStat(opponentStats, 'freeThrowsMade-freeThrowsAttempted');
  const fta = parseFloat(ftCombined.split('-')[1]) || 0;
  
  // Get opponent's offensive rebounds and turnovers
  const oreb = parseFloat(findStat(opponentStats, 'offensiveRebounds')) || 0;
  const turnovers = parseFloat(findStat(opponentStats, 'turnovers')) || 0;
  
  // Get opponent's points (points this team allowed)
  const points = teamIndex === 0 
    ? parseFloat(selectedGame.homeScore) || 0 
    : parseFloat(selectedGame.awayScore) || 0;
  
  // Calculate opponent's possessions
  const possessions = fga + (0.44 * fta) - oreb + turnovers;
  
  // Calculate defensive efficiency: (Points Allowed / Possessions) * 100
  const efficiency = possessions > 0 ? (points / possessions) * 100 : 0;
  
  return efficiency.toFixed(1);
};

// Helper to parse made/attempted and get percentage
const parseShootingStat = (stats, pctName, combinedName) => {
            const pct = parseFloat(findStat(stats, pctName)) || 0;
            const combined = findStat(stats, combinedName); // e.g., "26-65"
            
            // Split the "26-65" format into made and attempted
            const parts = combined.split('-');
            const made = parts[0] || '0';
            const attempted = parts[1] || '0';
            
            return { pct, made, attempted };
          };

       // Define stats to compare (matching the image order)
const statsToCompare = [
  
  { type: 'shooting', pctName: 'fieldGoalPct', combinedName: 'fieldGoalsMade-fieldGoalsAttempted', label: 'FG' },
          { type: 'shooting', pctName: 'threePointFieldGoalPct', combinedName: 'threePointFieldGoalsMade-threePointFieldGoalsAttempted', label: '3FG' },
          { type: 'shooting', pctName: 'freeThrowPct', combinedName: 'freeThrowsMade-freeThrowsAttempted', label: 'FTS' },
          { name: 'turnovers', label: 'Turnovers', format: 'number', inverse: true },
          { name: 'totalRebounds', label: 'Rebounds', format: 'number' },
          { name: 'assists', label: 'Assists', format: 'number' },
          { name: 'blocks', label: 'Blocks', format: 'number' },
          { name: 'defensiveRebounds', label: 'Defensive rebounds', format: 'number' },
          { name: 'offensiveRebounds', label: 'Offensive rebounds', format: 'number' },
          { name: 'turnoverPoints', label: 'Points off turnovers', format: 'number', swapTeams: true }, // ADD THIS FLAG
          { name: 'pointsInPaint', label: 'Points-in-paint', format: 'number' },
          { name: 'fastBreakPoints', label: 'Fastbreak points', format: 'number' },
          { name: 'steals', label: 'Steals', format: 'number' },
          { name: 'fouls', label: 'Personal fouls', format: 'number', inverse: true },
          { name: 'largestLead', label: 'Largest lead', format: 'number' },
          { name: 'leadPercentage', label: 'Time leading', format: 'percentage' },
          { type: 'efficiency', label: 'Offensive Efficiency' },
          { type: 'defEfficiency', label: 'Defensive Efficiency' },
          { name: 'leadChanges', label: 'Lead changes', format: 'number' }
        ];

        return statsToCompare.map((statDef, idx) => {
         // Handle swapping for stats like turnoverPoints
  let awayStatsToUse = awayStats;
  let homeStatsToUse = homeStats;
  
  if (statDef.swapTeams) {
    // Swap the stats objects for this specific stat
    awayStatsToUse = homeStats;
    homeStatsToUse = awayStats;
  }
          
          
          if (statDef.type === 'efficiency') {
            // Handle offensive efficiency
            console.log('gameDetails.boxscore:', gameDetails.boxscore);
            console.log('Team 0 score:', gameDetails.boxscore?.teams?.[0]?.team?.score);
            console.log('Team 1 score:', gameDetails.boxscore?.teams?.[1]?.team?.score);
            const awayEff = parseFloat(calculateOffensiveEfficiency(awayStats, 0));
            const homeEff = parseFloat(calculateOffensiveEfficiency(homeStats, 1));
            
            const awayBetter = awayEff > homeEff;
            const homeBetter = homeEff > awayEff;
            
            const total = awayEff + homeEff;
            const awayBarPercent = total > 0 ? (awayEff / total) * 100 : 50;
            const homeBarPercent = total > 0 ? (homeEff / total) * 100 : 50;
            
            return (
              <div key={idx}>
                <div className="flex justify-between items-center mb-2">
                  <span className={`text-lg font-bold ${awayBetter ? 'text-white' : 'text-gray-500'}`}>
                    {awayEff}
                  </span>
                  <span className="text-gray-400 text-sm font-semibold">{statDef.label}</span>
                  <span className={`text-lg font-bold ${homeBetter ? 'text-white' : 'text-gray-500'}`}>
                    {homeEff}
                  </span>
                </div>
                <div className="flex h-2 rounded-full overflow-hidden">
  <div 
    style={{ 
      width: `${awayBarPercent}%`,
      backgroundColor: teamColors[selectedGame.awayTeam] || '#CA8A04', opacity: 0.6
    }}
  />
  <div 
    style={{ 
      width: `${homeBarPercent}%`,
      backgroundColor: teamColors[selectedGame.homeTeam] || '#1E3A8A'
    }}
  />
</div>
              </div>
        );
      } else if (statDef.type === 'defEfficiency') {
        // Handle defensive efficiency (LOWER is better)
        const awayDefEff = parseFloat(calculateDefensiveEfficiency(awayStats, 0));
        const homeDefEff = parseFloat(calculateDefensiveEfficiency(homeStats, 1));
        
        const awayBetter = awayDefEff < homeDefEff; // Lower is better for defense
        const homeBetter = homeDefEff < awayDefEff;
        
        const total = awayDefEff + homeDefEff;
        const awayBarPercent = total > 0 ? (awayDefEff / total) * 100 : 50;
        const homeBarPercent = total > 0 ? (homeDefEff / total) * 100 : 50;
        
        return (
          <div key={idx}>
            <div className="flex justify-between items-center mb-2">
              <span className={`text-lg font-bold ${awayBetter ? 'text-white' : 'text-gray-500'}`}>
                {awayDefEff}
              </span>
              <span className="text-gray-400 text-sm font-semibold">{statDef.label}</span>
              <span className={`text-lg font-bold ${homeBetter ? 'text-white' : 'text-gray-500'}`}>
                {homeDefEff}
              </span>
            </div>
            <div className="flex h-2 rounded-full overflow-hidden">
  <div 
    style={{ 
      width: `${awayBarPercent}%`,
      backgroundColor: teamColors[selectedGame.awayTeam] || '#CA8A04', opacity: 0.6
    }}
  />
  <div 
    style={{ 
      width: `${homeBarPercent}%`,
      backgroundColor: teamColors[selectedGame.homeTeam] || '#1E3A8A'
    }}
  />
</div>
          </div>
        );
      } else if (statDef.type === 'shooting') {
                // Handle shooting stats (FG, 3FG, FTS)
                const away = parseShootingStat(awayStats, statDef.pctName, statDef.combinedName);
                const home = parseShootingStat(homeStats, statDef.pctName, statDef.combinedName);
                
                // Log to see what data we're getting
                console.log(`${statDef.label} - Away:`, away, 'Home:', home);
                console.log('All away stats:', awayStats);
                
                const awayBetter = away.pct > home.pct;
                const homeBetter = home.pct > away.pct;
                
                const total = away.pct + home.pct;
                const awayBarPercent = total > 0 ? (away.pct / total) * 100 : 50;
                const homeBarPercent = total > 0 ? (home.pct / total) * 100 : 50;

                return (
                  <div key={idx}>
                    <div className="flex justify-between items-center mb-2">
                      <span className={`text-lg font-bold ${awayBetter ? 'text-white' : 'text-gray-500'}`}>
                        {away.made}/{away.attempted} <span className="text-sm ml-1">{away.pct.toFixed(1)}%</span>
                      </span>
                      <span className="text-gray-400 text-sm font-semibold">{statDef.label}</span>
                      <span className={`text-lg font-bold ${homeBetter ? 'text-white' : 'text-gray-500'}`}>
                        <span className="text-sm mr-1">{home.pct.toFixed(1)}%</span> {home.made}/{home.attempted}
                      </span>
                    </div>
                    <div className="flex h-2 rounded-full overflow-hidden">
  <div 
    style={{ 
      width: `${awayBarPercent}%`,
      backgroundColor: teamColors[selectedGame.awayTeam] || '#CA8A04', opacity: 0.6
    }}
  />
  <div 
    style={{ 
      width: `${homeBarPercent}%`,
      backgroundColor: teamColors[selectedGame.homeTeam] || '#1E3A8A'
    }}
  />
</div>
                  </div>
                );
              } else {
                // Handle regular number stats
                const awayValue = parseFloat(findStat(awayStatsToUse, statDef.name)) || 0;  // Changed from awayStats
                const homeValue = parseFloat(findStat(homeStatsToUse, statDef.name)) || 0;  // Changed from homeStats
                const total = awayValue + homeValue;
                const awayPercent = total > 0 ? (awayValue / total) * 100 : 50;
                const homePercent = total > 0 ? (homeValue / total) * 100 : 50;
              
                const awayBetter = statDef.inverse ? awayValue < homeValue : awayValue > homeValue;
                const homeBetter = statDef.inverse ? homeValue < awayValue : homeValue > awayValue;
              
                return (
                  <div key={idx}>
                    <div className="flex justify-between items-center mb-2">
                      <span className={`text-lg font-bold ${awayBetter ? 'text-white' : 'text-gray-500'}`}>
                        {statDef.format === 'percentage' ? `${awayValue.toFixed(0)}%` : awayValue}
                      </span>
                      <span className="text-gray-400 text-sm font-semibold">{statDef.label}</span>
                      <span className={`text-lg font-bold ${homeBetter ? 'text-white' : 'text-gray-500'}`}>
                        {statDef.format === 'percentage' ? `${homeValue.toFixed(0)}%` : homeValue}
                      </span>
                    </div>
                    <div className="flex h-2 rounded-full overflow-hidden">
                      <div 
                        style={{ 
                          width: `${awayPercent}%`,
                        backgroundColor: teamColors[selectedGame.awayTeam] || '#CA8A04', opacity: 0.6
                        }}
                      />
                      <div 
                        style={{ 
                          width: `${homePercent}%`,
                          backgroundColor: teamColors[selectedGame.homeTeam] || '#1E3A8A'
                        }}
                      />
                    </div>
                  </div>
                );
              }
            });
          })()}
        </div>
      </div>
   ) : selectedTeam === 'game' && selectedGame.isPreGame ? (
    <div className="space-y-3">
      {/* Away Team Injuries */}
      <div className="bg-black rounded-2xl p-3">
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3 flex items-center gap-2" style={{ fontFamily: 'Rajdhani, sans-serif' }}>
          <img src={selectedGame.awayLogo} alt={selectedGame.awayTeam} className="w-5 h-5" />
          {selectedGame.awayTeam} Injuries
        </h4>
        {(() => {
          const awayInjuries = gameDetails?.injuries?.find(
            injData => injData.team?.abbreviation === selectedGame.awayTeam
          );
          
          if (!awayInjuries || awayInjuries.injuries.length === 0) {
            return <div className="text-gray-400 text-xs">No injuries reported</div>;
          }
          
          return (
            <div className="space-y-1">
              {awayInjuries.injuries.map((inj, idx) => (
                <div key={idx} className="flex justify-between items-center py-1.5 border-b border-zinc-800 last:border-0">
                  <div className="flex items-center gap-2">
                    {inj.athlete.headshot && (
                      <img 
                      src={inj.athlete.headshot.href} 
                      alt={inj.athlete.displayName}
                      className="w-8 h-8 rounded-full object-cover"
                    />
                    )}
                    <div>
                      <div className="font-semibold text-xs">{inj.athlete.displayName}</div>
                      <div className="text-xs text-gray-400">
                        {inj.athlete.position?.abbreviation || 'N/A'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-red-500 text-xs font-semibold">{inj.status}</div>
                    <div className="text-xs text-gray-400">{inj.details?.type || 'Injury'}</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
  
      {/* Home Team Injuries */}
      <div className="bg-black rounded-2xl p-3">
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3 flex items-center gap-2" style={{ fontFamily: 'Rajdhani, sans-serif' }}>
          <img src={selectedGame.homeLogo} alt={selectedGame.homeTeam} className="w-5 h-5" />
          {selectedGame.homeTeam} Injuries
        </h4>
        {(() => {
          const homeInjuries = gameDetails?.injuries?.find(
            injData => injData.team?.abbreviation === selectedGame.homeTeam
          );
          
          if (!homeInjuries || homeInjuries.injuries.length === 0) {
            return <div className="text-gray-400 text-xs">No injuries reported</div>;
          }
          
          return (
            <div className="space-y-1">
              {homeInjuries.injuries.map((inj, idx) => (
                <div key={idx} className="flex justify-between items-center py-1.5 border-b border-zinc-800 last:border-0">
                  <div className="flex items-center gap-2">
                    {inj.athlete.headshot && (
                    <img 
                    src={inj.athlete.headshot.href} 
                    alt={inj.athlete.displayName}
                    className="w-8 h-8 rounded-full object-cover"
                  />
                    )}
                    <div>
                      <div className="font-semibold text-xs">{inj.athlete.displayName}</div>
                      <div className="text-xs text-gray-400">
                        {inj.athlete.position?.abbreviation || 'N/A'}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-red-500 text-xs font-semibold">{inj.status}</div>
                    <div className="text-xs text-gray-400">{inj.details?.type || 'Injury'}</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>



    {/* Recent Matchups */}
    <RecentMatchups
      key={selectedGame.id}
      awayAbbr={selectedGame.awayTeam}
      homeAbbr={selectedGame.homeTeam}
      awayId={espnTeamIds[selectedGame.awayTeam]}
      homeId={espnTeamIds[selectedGame.homeTeam]}
      onGameClick={(g) => { trigger('light'); handleMatchupClick(g); }}
    />

    {/* Head-to-Head Matchup Bars */}
    {pregameMatchupStats ? (
      <div className="bg-black rounded-2xl p-4 mt-3">
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-widest mb-3" style={{ fontFamily: 'Rajdhani, sans-serif' }}>
  Head-to-Head
</h4>
        <div className="flex justify-between mb-4 pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <img src={selectedGame.awayLogo} alt={selectedGame.awayTeam} className="w-8 h-8" />
            <div>
              <div className="font-bold">{selectedGame.awayTeam}</div>
              <div className="text-xs text-gray-400">{pregameMatchupStats.away?.record?.wins}-{pregameMatchupStats.away?.record?.losses}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="text-right">
              <div className="font-bold">{selectedGame.homeTeam}</div>
              <div className="text-xs text-gray-400">{pregameMatchupStats.home?.record?.wins}-{pregameMatchupStats.home?.record?.losses}</div>
            </div>
            <img src={selectedGame.homeLogo} alt={selectedGame.homeTeam} className="w-8 h-8" />
          </div>
        </div>

        <div className="mb-5">
          <div className="text-xs text-gray-500 uppercase tracking-widest mb-3 text-center">Offense</div>
          <div className="space-y-3">
            {(() => {
              const awayOff = pregameMatchupStats.away?.stats?.find(cat => cat.name === 'offensive');
              const homeOff = pregameMatchupStats.home?.stats?.find(cat => cat.name === 'offensive');
              const getStat = (cat, name) => parseFloat(cat?.stats?.find(s => s.name === name)?.displayValue) || 0;
              return [
                { name: 'avgPoints', label: 'PPG' },
                { name: 'fieldGoalPct', label: 'FG%' },
                { name: 'threePointFieldGoalPct', label: '3P%' },
                { name: 'freeThrowPct', label: 'FT%' },
                { name: 'avgAssists', label: 'AST' },
                { name: 'avgTurnovers', label: 'TO', inverse: true },
              ].map(({ name, label, inverse }) => {
                const v1 = getStat(awayOff, name);
                const v2 = getStat(homeOff, name);
                const better1 = inverse ? v1 < v2 : v1 > v2;
                const better2 = inverse ? v2 < v1 : v2 > v1;
                const total = v1 + v2;
                const p1 = total > 0 ? (v1 / total) * 100 : 50;
                const p2 = total > 0 ? (v2 / total) * 100 : 50;
                return (
                  <div key={name}>
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-sm font-semibold ${better1 ? 'text-white' : 'text-gray-500'}`}>{v1.toFixed(1)}</span>
                      <span className="text-xs text-gray-400 font-semibold">{label}</span>
                      <span className={`text-sm font-semibold ${better2 ? 'text-white' : 'text-gray-500'}`}>{v2.toFixed(1)}</span>
                    </div>
                    <div className="flex h-1.5 rounded-full overflow-hidden">
                      <div style={{ width: `${p1}%`, backgroundColor: teamColors[selectedGame.awayTeam] || '#3B82F6', opacity: 0.7 }} />
                      <div style={{ width: `${p2}%`, backgroundColor: teamColors[selectedGame.homeTeam] || '#EF4444' }} />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        <div>
          <div className="text-xs text-gray-500 uppercase tracking-widest mb-3 text-center">Defense</div>
          <div className="space-y-3">
            {(() => {
              const awayDef = pregameMatchupStats.away?.stats?.find(cat => cat.name === 'defensive');
              const homeDef = pregameMatchupStats.home?.stats?.find(cat => cat.name === 'defensive');
              const getStat = (cat, name) => parseFloat(cat?.stats?.find(s => s.name === name)?.displayValue) || 0;
              return [
                { label: 'OPPG', getValue: () => [parseFloat(pregameMatchupStats.away?.record?.oppg) || 0, parseFloat(pregameMatchupStats.home?.record?.oppg) || 0], inverse: true },
                { name: 'avgDefensiveRebounds', label: 'DREB' },
                { name: 'avgBlocks', label: 'BLK' },
                { name: 'avgSteals', label: 'STL' },
              ].map(({ name, label, getValue, inverse }) => {
                const v1 = getValue ? getValue()[0] : getStat(awayDef, name);
                const v2 = getValue ? getValue()[1] : getStat(homeDef, name);
                const better1 = inverse ? v1 < v2 : v1 > v2;
                const better2 = inverse ? v2 < v1 : v2 > v1;
                const total = v1 + v2;
                const p1 = total > 0 ? (v1 / total) * 100 : 50;
                const p2 = total > 0 ? (v2 / total) * 100 : 50;
                return (
                  <div key={label}>
                    <div className="flex justify-between items-center mb-1">
                      <span className={`text-sm font-semibold ${better1 ? 'text-white' : 'text-gray-500'}`}>{v1.toFixed(1)}</span>
                      <span className="text-xs text-gray-400 font-semibold">{label}</span>
                      <span className={`text-sm font-semibold ${better2 ? 'text-white' : 'text-gray-500'}`}>{v2.toFixed(1)}</span>
                    </div>
                    <div className="flex h-1.5 rounded-full overflow-hidden">
                      <div style={{ width: `${p1}%`, backgroundColor: teamColors[selectedGame.awayTeam] || '#3B82F6', opacity: 0.7 }} />
                      <div style={{ width: `${p2}%`, backgroundColor: teamColors[selectedGame.homeTeam] || '#EF4444' }} />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>
    ) : (
      <div className="bg-black rounded-2xl p-4 mt-3 flex items-center justify-center gap-2 text-gray-500 text-sm">
        <div className="w-3 h-3 border-2 border-gray-600 border-t-blue-500 rounded-full animate-spin" />
        Loading matchup stats...
      </div>
    )}
    </div>
    ) : selectedGame.isPreGame ? (
      <div>
      <div className="bg-black rounded-2xl p-4">
        <div className="space-y-2">
        {(() => {
  // Get the current team abbreviation and roster
  const currentTeamAbbr = selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam;
  const roster = selectedTeam === 'away' ? gameDetails.awayRoster : gameDetails.homeRoster;
  
  // Find the injury data for this specific team
  const teamInjuryData = gameDetails.injuries?.find(
    injData => injData.team?.abbreviation === currentTeamAbbr
  );
  
  // Create a Set of player IDs already in the roster
  const rosterPlayerIds = new Set(roster?.map(p => p.id) || []);
  
  // Add injured players who aren't in the roster
  const injuredOnlyPlayers = teamInjuryData?.injuries
    ?.filter(inj => !rosterPlayerIds.has(inj.athlete.id))
    .map(inj => ({
      id: inj.athlete.id,
      displayName: inj.athlete.displayName,
      jersey: inj.athlete.jersey || '-',
      position: { abbreviation: inj.athlete.position?.abbreviation || '-' },
      isInjuredOnly: true,
      injury: inj
    })) || [];
  
// Combine roster with injured-only players and sort
const fullRoster = sortByAverages([...(roster || []), ...injuredOnlyPlayers]).sort((a, b) => {
  // Get injury status for both players
  const aInjury = teamInjuryData?.injuries?.find(inj => inj.athlete.id === a.id);
  const bInjury = teamInjuryData?.injuries?.find(inj => inj.athlete.id === b.id);
  
  // If one is injured/out and the other isn't, injured goes to bottom
  if (aInjury && !bInjury) return 1;
  if (!aInjury && bInjury) return -1;
  
  // Both injured or both healthy - maintain original order
  return 0;
});
  
  if (fullRoster.length === 0) {
    return <div className="text-gray-400 text-center py-4">Roster not available</div>;
  }
  
  return fullRoster.map((player, idx) => {
    // Find injury for this specific player
    const playerInjury = teamInjuryData?.injuries?.find(
      inj => inj.athlete.id === player.id
    );
    
    // Find stats for this player if game is not pre-game
    let playerStats = null;
    if (!selectedGame.isPreGame) {
      playerStats = gameDetails.boxscore?.players?.[selectedTeam === 'away' ? 0 : 1]?.statistics?.[0]?.athletes?.find(
        athlete => athlete.athlete.id === player.id
      );
    }
    
    return (
      <div key={idx} className="flex justify-between items-center py-2 border-b border-zinc-800 last:border-0">
                <div className="flex items-center gap-3 flex-1 min-w-0">
        {player.headshot?.href || player.headshot ? (
  <img 
    src={player.headshot?.href || player.headshot}
    alt={player.displayName}
    className={`w-10 h-10 rounded-full object-cover ${!player.isInjuredOnly ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
    loading="lazy"
    onClick={() => !player.isInjuredOnly && handlePlayerStatsClick(
      player.displayName,
      player.id,
      player.headshot?.href || player.headshot,
      currentTeamAbbr,
      null,
      player.jersey,
      player.position?.abbreviation
    )}
    onError={(e) => {
      e.target.style.display = 'none';
      e.target.nextSibling.style.display = 'flex';
    }}
  />
) : null}
<div 
  className={`w-10 h-10 rounded-full bg-zinc-800 items-center justify-center text-gray-400 font-bold text-sm ${!player.isInjuredOnly ? 'cursor-pointer hover:opacity-80 transition-opacity' : ''}`}
  style={{ display: player.headshot?.href || player.headshot ? 'none' : 'flex' }}
  onClick={() => !player.isInjuredOnly && handlePlayerStatsClick(
    player.displayName,
    player.id,
    player.headshot?.href || player.headshot,
    currentTeamAbbr,
    null,
    player.jersey,
    player.position?.abbreviation
  )}
>
  {player.displayName?.split(' ').map(n => n[0]).join('').slice(0, 2)}
</div>
<span className="text-gray-400 text-sm w-6">{player.jersey}</span>
<div className="flex flex-col flex-1 min-w-0">
<span className={`truncate ${player.isInjuredOnly ? 'text-gray-500' : ''}`}>
    {player.displayName}
  </span>
  {playerInjury ? (
    <span className="text-xs text-red-500 truncate">
    {playerInjury.status} - {playerInjury.details?.type || 'Injury'}
  </span>
) : (
  <span className="text-xs text-green-500 truncate">
    Active
  </span>
)}
          </div>
          <div className="flex items-center gap-1">
  <span className="text-gray-400 text-sm">{player.position?.abbreviation}</span>
  {(() => {
    // Check if player is a starter (for live/finished games)
    const boxscorePlayers = gameDetails.boxscore?.players?.[selectedTeam === 'away' ? 0 : 1]?.statistics?.[0]?.athletes;
    const playerInBoxscore = boxscorePlayers?.find(p => p.athlete.id === player.id);
    
   


    if (playerInBoxscore?.starter) {
      return <span className="text-blue-500 text-xs font-bold">S</span>;
    }
    return null;
  })()}
</div>
        </div>
        <PlayerAverages playerId={player.id} dim={!!player.isInjuredOnly} />
        {!selectedGame.isPreGame && playerStats && (
          <div className="flex gap-4 text-sm">
            <span className="text-gray-400">MIN: {playerStats.stats?.[0] || '0'}</span>
            <span className="font-semibold">PTS: {playerStats.stats?.[1] || '0'}</span>
            <span className="text-gray-400">REB: {playerStats.stats?.[5] || '0'}</span>
            <span className="text-gray-400">AST: {playerStats.stats?.[6] || '0'}</span>
          </div>
        )}
      </div>
    );
  });
})()}
        </div>
      </div>
    </div>
                ) : (
                  <div>
  <div className="bg-black rounded-2xl p-4 pr-0">
  <div className="overflow-x-auto -ml-4">
    <table className="w-full text-sm">
      <thead>
        {/* TOTALS ROW - colSpan keeps it independent from column widths */}
        <tr className="border-b border-zinc-700">
          <td colSpan="15" className="bg-black pb-1 px-2">
            {(() => {
              const boxscorePlayers = gameDetails.boxscore?.players?.[selectedTeam === 'away' ? 0 : 1]?.statistics?.[0]?.athletes || [];
              let totalPts = 0, totalReb = 0, totalAst = 0, totalStl = 0, totalBlk = 0, totalTo = 0, totalPf = 0;
              let totalFgMade = 0, totalFgAtt = 0, total3PtMade = 0, total3PtAtt = 0, totalFtMade = 0, totalFtAtt = 0;
              boxscorePlayers.forEach(player => {
                if (player.stats) {
                  totalPts += parseFloat(player.stats[1]) || 0;
                  totalReb += parseFloat(player.stats[5]) || 0;
                  totalAst += parseFloat(player.stats[6]) || 0;
                  totalStl += parseFloat(player.stats[8]) || 0;
                  totalBlk += parseFloat(player.stats[9]) || 0;
                  totalTo += parseFloat(player.stats[7]) || 0;
                  totalPf += parseFloat(player.stats[12]) || 0;
                  const fg = player.stats[2]?.split('-');
                  if (fg) { totalFgMade += parseFloat(fg[0]) || 0; totalFgAtt += parseFloat(fg[1]) || 0; }
                  const threePt = player.stats[3]?.split('-');
                  if (threePt) { total3PtMade += parseFloat(threePt[0]) || 0; total3PtAtt += parseFloat(threePt[1]) || 0; }
                  const ft = player.stats[4]?.split('-');
                  if (ft) { totalFtMade += parseFloat(ft[0]) || 0; totalFtAtt += parseFloat(ft[1]) || 0; }
                }
              });
              const fgPct = totalFgAtt > 0 ? ((totalFgMade / totalFgAtt) * 100).toFixed(1) : '0';
              const threePtPct = total3PtAtt > 0 ? ((total3PtMade / total3PtAtt) * 100).toFixed(1) : '0';
              return (
                <div className="flex items-center gap-4">
                  <img
                    src={selectedTeam === 'away' ? selectedGame.awayLogo : selectedGame.homeLogo}
                    alt={selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam}
                    className="w-6 h-6 flex-shrink-0"
                  />
                  {[
                    { label: 'PTS', value: totalPts },
                    { label: 'REB', value: totalReb },
                    { label: 'AST', value: totalAst },
                    { label: 'FG', value: `${totalFgMade}/${totalFgAtt}` },
                    { label: 'FG%', value: `${fgPct}%` },
                    { label: '3PT', value: `${total3PtMade}/${total3PtAtt}` },
                    { label: '3PT%', value: `${threePtPct}%` },
                    { label: 'FT', value: `${totalFtMade}/${totalFtAtt}` },
                    { label: 'STL', value: totalStl },
                    { label: 'BLK', value: totalBlk },
                    { label: 'TO', value: totalTo },
                    { label: 'PF', value: totalPf },
                  ].map(({ label, value }) => (
                    <div key={label} className="text-center flex-shrink-0">
                      <div className="text-[16px] font-semibold text-white -mb-1.5 whitespace-nowrap">{value}</div>
                      <div className="text-[10px] text-gray-400">{label}</div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </td>
        </tr>
        {/* COLUMN HEADERS - completely unchanged */}
        
      </thead>
      <tbody>
{(() => {
    const boxscorePlayers = gameDetails.boxscore?.players?.[selectedTeam === 'away' ? 0 : 1]?.statistics?.[0]?.athletes || [];
    
    const currentTeamAbbr = selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam;
    
    const teamInjuryData = gameDetails.injuries?.find(
      injData => injData.team?.abbreviation === currentTeamAbbr
    );
    
    const boxscorePlayerIds = new Set(boxscorePlayers.map(p => p.athlete.id));
    
    const injuredOnlyPlayers = teamInjuryData?.injuries
      ?.filter(inj => !boxscorePlayerIds.has(inj.athlete.id))
      .map(inj => ({
        athlete: {
          id: inj.athlete.id,
          shortName: inj.athlete.shortName,
          headshot: inj.athlete.headshot
        },
        stats: null,
        isInjuredOnly: true,
        injury: inj
      })) || [];
    
    const allPlayers = [...boxscorePlayers, ...injuredOnlyPlayers];
    
     // Live games: On court first, then Bench (injured-only stay at the bottom). Otherwise sort by minutes as before.
    const isOn = (p) => !!liveOnCourt && liveOnCourt.has(String(p.athlete.id));
    const groupOf = (p) => (p.isInjuredOnly ? 'out' : !liveOnCourt ? 'all' : isOn(p) ? 'on' : 'bench');
    const groupOrder = { all: 0, on: 0, bench: 1, out: 2 };
    const sorted = [...allPlayers].sort((a, b) =>
      (groupOrder[groupOf(a)] - groupOrder[groupOf(b)]) ||
      ((parseFloat(b.stats?.[0]) || 0) - (parseFloat(a.stats?.[0]) || 0))
    );
    const labelOf = (p) => (!liveOnCourt ? null : groupOf(p) === 'on' ? 'On court' : 'Bench');

    return sorted
      .map((player, idx) => {
        const label = labelOf(player);
        const sectionLabel = label && label !== (idx > 0 ? labelOf(sorted[idx - 1]) : null) ? label : null;
   
    const playerInjury = (player.isInjuredOnly || parseFloat(player.stats?.[0]) === 0) ? teamInjuryData?.injuries?.find(
      inj => inj.athlete.id === player.athlete.id
    ) : null;
        
return (
  <React.Fragment key={idx}>
  {sectionLabel && (
    <tr>
      <td colSpan="15" className="bg-black px-2 pt-3 pb-1">
        <div className="sticky left-0 inline-block text-xs font-semibold text-gray-400 uppercase tracking-widest" style={{ fontFamily: 'Rajdhani, sans-serif' }}>{sectionLabel}</div>
      </td>
    </tr>
  )}
  <tr className="border-b border-zinc-800 last:border-0 relative h-12">
<td className="py-1 sticky left-0 bg-black z-20 -ml-px border-l-0 w-14 min-w-[56px]">
<div className="flex items-center gap-0">
{player.athlete.headshot && (
<img 
src={player.athlete.headshot.href} 
alt={player.athlete.shortName}
className="w-10 h-10 rounded-md object-cover flex-shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
onClick={(e) => {
  e.stopPropagation();
  handlePlayerStatsClick(
    player.athlete.displayName || player.athlete.shortName,
    player.athlete.id,
    player.athlete.headshot?.href,
    selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam
  );
}}
/>
)}
<div className="absolute left-14 top-0 z-30" style={{top: '-1px'}}>
<div className={`text-xs font-normal whitespace-nowrap ${player.isInjuredOnly ? 'text-gray-500' : 'text-gray-400'}`}>
  {!player.isInjuredOnly && player.stats && (
    <span
      onClick={(e) => {
        e.stopPropagation();
        setSelectedGamePlayer({
          id: player.athlete.id,
          name: player.athlete.displayName || player.athlete.shortName,
          headshot: player.athlete.headshot?.href,
          athlete: player.athlete,
        });
      }}
      className="text-blue-500 mr-1 cursor-pointer"
      style={{ fontSize: 9 }}
    >
      📊
    </span>
  )}
  {player.athlete.shortName} {player.athlete.position?.abbreviation && <span className="text-gray-400">• {player.athlete.position.abbreviation}</span>} {player.starter && <span className="text-blue-500 font-bold ml-1">S</span>}
</div>
{playerInjury && (
<div className="text-xs text-red-500 whitespace-nowrap">
{playerInjury.status} - {playerInjury.details?.type || 'Injury'}
</div>
        )}
</div>
</div>
</td>

{player.isInjuredOnly ? (
<td className="text-center px-2" colSpan="15"></td>
) : (
<>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[0] || '-'}</div>
  <div className="text-[10px] text-gray-400">MIN</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[1] || '-'}</div>
  <div className="text-[10px] text-gray-400">PTS</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[5] || '-'}</div>
  <div className="text-[10px] text-gray-400">REB</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[6] || '-'}</div>
  <div className="text-[10px] text-gray-400">AST</div>
</td>
<td className="text-center px-2 pt-2">
  <div className={`text-[16px] font-semibold -mb-1.5 ${
    player.stats?.[13] && player.stats[13] !== '-' 
    ? (parseFloat(player.stats[13]) > 0 ? 'text-green-500' : parseFloat(player.stats[13]) < 0 ? 'text-red-500' : '')
    : ''
  }`}>{player.stats?.[13] || '-'}</div>
  <div className="text-[10px] text-gray-400">+/-</div>
</td>
<td className="text-center px-2 pt-2">
<div className="text-[16px] font-semibold -mb-1.5 whitespace-nowrap">{player.stats?.[2]?.replace('-', '/') || '-'}</div>
  <div className="text-[10px] text-gray-400">FG</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5 whitespace-nowrap">
  {(() => {
    const fgStat = player.stats?.[2];
    if (!fgStat || fgStat === '-') return '-';
    const [made, attempted] = fgStat.split('-').map(n => parseFloat(n));
    if (!attempted || attempted === 0) return '0';
    const percentage = ((made / attempted) * 100);
    return percentage % 1 === 0 ? percentage.toFixed(0) : percentage.toFixed(1);
  })()}
  </div>
  <div className="text-[10px] text-gray-400">FG%</div>
</td>
<td className="text-center px-2 pt-2">
<div className="text-[16px] font-semibold -mb-1.5 whitespace-nowrap">{player.stats?.[3]?.replace('-', '/') || '-'}</div>
  <div className="text-[10px] text-gray-400">3PT</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5 whitespace-nowrap">
  {(() => {
    const threePtStat = player.stats?.[3];
    if (!threePtStat || threePtStat === '-') return '-';
    const [made, attempted] = threePtStat.split('-').map(n => parseFloat(n));
    if (!attempted || attempted === 0) return '0';
    const percentage = ((made / attempted) * 100);
    return percentage % 1 === 0 ? percentage.toFixed(0) : percentage.toFixed(1);
  })()}
  </div>
  <div className="text-[10px] text-gray-400">3PT%</div>
</td>
<td className="text-center px-2 pt-2">
<div className="text-[16px] font-semibold -mb-1.5 whitespace-nowrap">{player.stats?.[4]?.replace('-', '/') || '-'}</div>
  <div className="text-[10px] text-gray-400">FT</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[8] || '-'}</div>
  <div className="text-[10px] text-gray-400">STL</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[9] || '-'}</div>
  <div className="text-[10px] text-gray-400">BLK</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[7] || '-'}</div>
  <div className="text-[10px] text-gray-400">TO</div>
</td>
<td className="text-center px-2 pt-2">
  <div className="text-[16px] font-semibold -mb-1.5">{player.stats?.[12] || '-'}</div>
  <div className="text-[10px] text-gray-400">PF</div>
</td>
</>
)}
</tr>
</React.Fragment>
);
});
})()}
</tbody>
</table>
                      </div>
                    </div>
                 
                    <ShotChart
                      key={`${selectedGame.id}-${selectedTeam}`}
                      gameDetails={gameDetails}
                      side={selectedTeam}
                      onHaptic={trigger}
                                           logo="/slate-logo.png"
                      abbr={selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam}
                      oppAbbr={selectedTeam === 'away' ? selectedGame.homeTeam : selectedGame.awayTeam}
                      />
                                     <div className="mt-4">
                                     
                                     
                   
<div className="mt-4">
 <div data-no-swipe>
  <GameWowy
    key={`wowy-${selectedGame.id}-${selectedTeam}`}
    gameId={selectedGame.id}
    abbr={selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam}
    teamId={espnTeamIds[selectedTeam === 'away' ? selectedGame.awayTeam : selectedGame.homeTeam]}
      isLive={!!selectedGame.isLive}
    game={selectedGame}
  />
</div>
<GameLineups gameId={selectedGame.id} />
</div>
                    </div>
                  </div>
                              )
                            );
                            const i = GAME_TABS.indexOf(selectedTeam);
                            const shown = peek === 'next' && i < 2 ? [GAME_TABS[i], GAME_TABS[i + 1]]
                              : peek === 'prev' && i > 0 ? [GAME_TABS[i - 1], GAME_TABS[i]]
                              : [GAME_TABS[i]];
                            return shown.map(t => (
                              <div key={t} style={{ flex: '0 0 100%', minWidth: 0 }}>{renderTab(t)}</div>
                            ));
                          })()}
                          </div>
                                       </div>
                                     ) : null}
                       </div>
                       {gamePeek === 'next' && liveGames[currentGameIndex + 1] && (
                         <div style={{ flex: '0 0 100%', minWidth: 0 }}>{renderGamePreview(liveGames[currentGameIndex + 1])}</div>
                       )}
                       </div>
                       </div>
            </div>
          </div>
        </div>
      )}
  
  {selectedTeamInfo && (
  <div
    ref={teamStatsRef}
    className={`fixed inset-0 bg-black bg-opacity-100 z-[160] overflow-y-auto ${isSwipeClosing ? '' : 'transition-transform duration-300 ease-out'}`}
    style={{ 
      animation: 'slideInRight 0.3s ease-out'
    }}
  >
     <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="max-w-2xl mx-auto">
        <BackButton onClick={() => { trigger('light'); closeTeamModal(); }} />
  
             <TeamStatsPage
            key={selectedTeamInfo.abbr}
            teamInfo={selectedTeamInfo}
            stats={teamStats}
            loading={loadingTeamStats}
            leagueRankings={leagueRankings}
            isFavorite={favoriteTeams.includes(selectedTeamInfo.abbr)}
            onToggleFavorite={() => toggleFavorite(selectedTeamInfo.abbr)}
            onHaptic={trigger}
            onTeamClick={handleTeamClick}
            onRecentGameClick={handleRecentGameClick}
            loadTeamStats={getTeamStatsData}
                       onOpenSalary={() => setShowSalary(true)}
            wowy={teamStats ? (
              <div data-no-swipe>
                <TeamWowy
                  key={`wowy-team-${selectedTeamInfo.abbr}`}
                  abbr={selectedTeamInfo.abbr}
                  teamId={espnTeamIds[selectedTeamInfo.abbr]}
                  games={(teamStats.fullSchedule || []).filter(g => g.completed && !g.isPre)}
                />
              </div>
            ) : null}
            onOpenLeaderboard={openLeaderboard}
            onOpenRoster={async () => {
              setShowRoster(true);
              if (!rosterData) {
                const id = espnTeamIds[selectedTeamInfo.abbr];
                try {
                  const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/${id}/roster`);
                  const data = await res.json();
                  setRosterData(data.athletes || []);
                } catch (e) {
                  setRosterData([]);
                }
              }
            }}
            onOpenStandings={() => {
              setNavigationStack(prev => [...prev, { type: 'teamStats', teamInfo: selectedTeamInfo, stats: teamStats }]);
              setSelectedConference(teamStats?.conference === 'Eastern' ? 'Eastern' : 'Western');
              setSelectedTeamInfo(null);
              setTeamStats(null);
                          setShowStandings(true);
              if (standings.eastern.length === 0) fetchStandings();
            }}
          />

        
        </div>
      </div>
    </div>
  )}
 
  
  
  {selectedNBAPlayer && (
    <div ref={nbaPlayerRef} className={`fixed inset-0 bg-black bg-opacity-100 z-[180] overflow-y-auto ${noPlayerAnim ? '' : 'animate-[slideInRight_0.3s_ease-out]'}`} style={{
    transform: slideDirection === 'left' ? 'translateX(100%)' : 'translateX(0)',
    transition: 'transform 0.3s ease-out'
  }}>
  <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">

      <BackButton onClick={() => {
          trigger('light');
          setSelectedNBAPlayer(null);
          setNbaPlayerStats(null);
          setSelectedStatSeason(null);
          setAvailableSeasons([]);
        }} />

        <PlayerStatsPage
          player={selectedNBAPlayer}
          selectedGame={selectedGame}
          gameDetails={gameDetails}
          selectedTeam={selectedTeam}
          stats={nbaPlayerStats}
          loading={loadingNBAStats}
          seasons={availableSeasons}
          season={selectedStatSeason}
          onHaptic={trigger}
          onCompare={() => setShowPlayerComparison(true)}
          onOpenLeaderboard={openLeaderboard}
          onSeasonChange={(newSeason) => {
            setSelectedStatSeason(newSeason);
            if (nbaPlayerStats?.allSeasonsData?.[newSeason]) {
              setNbaPlayerStats(prev => ({ ...prev, currentSeason: prev.allSeasonsData[newSeason] }));
            } else {
              fetchNBAPlayerStats(selectedNBAPlayer.name, selectedNBAPlayer.id, newSeason);
            }
          }}
          onTeamClick={(teamAbbr, teamLogo) => {
            const logo = teamLogo || `https://a.espncdn.com/i/teamlogos/nba/500/${teamAbbr}.png`;
            const returnTo = { player: selectedNBAPlayer, prevInfo: selectedTeamInfo };
            setSelectedNBAPlayer(null);
            setNbaPlayerStats(null);
            setSelectedStatSeason(null);
            setAvailableSeasons([]);
            setShowRoster(false);
            setRosterData(null);
            setCompareTeam(null);
            setCompareTeamStats(null);
            setIsCompareMode(false);
            setSlideDirection('right');
            setSelectedTeamInfo({ abbr: teamAbbr, logo, returnTo });
            setTeamStats(null);
            fetchTeamStats(teamAbbr);
          }}
        />

      </div>
    </div>
  </div>
)}

{showFavorites && (
  <div ref={favoritesRef} className="fixed inset-0 bg-black bg-opacity-100 z-[100] overflow-y-auto">
   <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">
      <BackButton
        onClick={() => { trigger('light'); setShowFavorites(false); }}
        title={<h2 className="text-2xl font-bold">Teams</h2>}
      />

        {favoriteTeams.length > 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-semibold text-gray-400 mb-3 uppercase tracking-wide">Your Favorites</h3>
            <div className="grid grid-cols-2 gap-3">
              {Object.entries(teamFullNames)
                .filter(([abbr]) => favoriteTeams.includes(abbr))
                .map(([abbr, fullName]) => (
                  <button
                    key={abbr}
                    onClick={() => toggleFavorite(abbr)}
                    className="bg-black hover:bg-zinc-800 rounded-2xl p-4 flex items-center gap-3 transition-colors"
                  >
                    <img 
                      src={`https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`}
                      alt={abbr}
                      className="w-12 h-12"
                    />
                    <div className="text-left flex-1">
                      <div className="font-semibold">{abbr}</div>
                      <div className="text-xs text-gray-400">{fullName}</div>
                    </div>
                    <Star className="w-5 h-5 fill-white text-white" />
                  </button>
                ))}
            </div>
          </div>
        )}

        <h3 className="text-sm font-semibold text-gray-400 mb-3 uppercase tracking-wide">All Teams</h3>
        <div className="grid grid-cols-2 gap-3">
          {Object.entries(teamFullNames).map(([abbr, fullName]) => (
            <button
              key={abbr}
              onClick={() => toggleFavorite(abbr)}
              className="bg-black hover:bg-zinc-800 rounded-2xl p-4 flex items-center gap-3 transition-colors"
            >
              <img 
                src={`https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`}
                alt={abbr}
                className="w-12 h-12"
              />
              <div className="text-left flex-1">
                <div className="font-semibold">{abbr}</div>
                <div className="text-xs text-gray-400">{fullName}</div>
              </div>
              <Star className={`w-5 h-5 ${favoriteTeams.includes(abbr) ? 'fill-white text-white' : 'text-gray-400'}`} />
            </button>
          ))}
        </div>
      </div>
    </div>
  </div>
)}
{showRoster && (
  <div ref={rosterRef} className="fixed inset-0 bg-black bg-opacity-100 z-[170] overflow-y-auto" style={{ animation: 'slideInRight 0.3s ease-out' }}>
  <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">
      <BackButton
        onClick={() => { trigger('light'); setShowRoster(false); setRosterData(null); }}
        title={
          <h2 className="text-2xl font-bold" style={{ fontFamily: 'Rajdhani, sans-serif' }}>
            {teamFullNames[selectedTeamInfo?.abbr]} Roster
          </h2>
        }
      />

        {!rosterData ? (
          <div className="text-center py-12 text-gray-400">Loading roster...</div>
        ) : rosterData.length === 0 ? (
          <div className="text-center py-12 text-gray-400">No roster data available</div>
        ) : (
          <div className="bg-black rounded-2xl overflow-hidden">
            {rosterData.map((player, idx) => (
              <div
                key={player.id}
                className="flex items-center gap-3 px-4 py-3 border-b border-zinc-800 last:border-0 cursor-pointer hover:bg-zinc-800 transition-colors"
                onClick={() => handlePlayerStatsClick(player.displayName, player.id, player.headshot?.href, selectedTeamInfo.abbr, selectedTeamInfo.logo, player.jersey, player.position?.abbreviation)}
              >
                {player.headshot?.href ? (
                  <img
                    src={player.headshot.href}
                    alt={player.displayName}
                    className="w-10 h-10 rounded-full object-cover flex-shrink-0"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      e.target.nextSibling.style.display = 'flex';
                    }}
                  />
                ) : null}
                <div
                  className="w-10 h-10 rounded-full bg-zinc-700 items-center justify-center text-gray-400 font-bold text-xs flex-shrink-0"
                  style={{ display: player.headshot?.href ? 'none' : 'flex' }}
                >
                  {player.displayName?.split(' ').map(n => n[0]).join('').slice(0, 2)}
                </div>

                <span className="text-gray-500 text-sm w-6 flex-shrink-0">#{player.jersey}</span>

                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">{player.displayName}</div>
                  <div className="text-xs text-gray-400">{player.position?.displayName || player.position?.abbreviation || '—'}</div>
                </div>

                <div className="text-right text-xs text-gray-500 flex-shrink-0">
                <div>{player.weight ? `${player.weight} lbs` : '—'}</div>
              <div>{player.height ? `${Math.floor(player.height / 12)}'${player.height % 12}"` : '—'}</div>
            </div>
          </div>
            ))}
          </div>
        )}
      </div>
    </div>
  </div>
)}

{showReplay && selectedGame && (
  <Suspense fallback={<div className="fixed inset-0 z-[200] bg-black flex items-center justify-center text-gray-400 text-sm">Loading replay…</div>}>
    <GameReplay
      key={selectedGame.id}
      gameId={selectedGame.id}
      live={selectedGame.isLive}
      away={{ abbr: selectedGame.awayTeam, logo: selectedGame.awayLogo, color: teamColors[selectedGame.awayTeam] }}
      home={{ abbr: selectedGame.homeTeam, logo: selectedGame.homeLogo, color: teamColors[selectedGame.homeTeam] }}
      onClose={() => setShowReplay(false)}
      onHaptic={trigger}
    />
  </Suspense>
)}

{showReplay && selectedGame && (
  <Suspense fallback={<div className="fixed inset-0 z-[200] bg-black flex items-center justify-center text-gray-400 text-sm">Loading replay…</div>}>
    <GameReplay
      key={selectedGame.id}
      gameId={selectedGame.id}
      live={selectedGame.isLive}
      away={{ abbr: selectedGame.awayTeam, logo: selectedGame.awayLogo, color: teamColors[selectedGame.awayTeam] }}
      home={{ abbr: selectedGame.homeTeam, logo: selectedGame.homeLogo, color: teamColors[selectedGame.homeTeam] }}
      onClose={() => setShowReplay(false)}
      onHaptic={trigger}
    />
  </Suspense>
)}

{showSalary && selectedTeamInfo && (
  <div ref={salaryRef} className="fixed inset-0 bg-black bg-opacity-100 z-[175] overflow-y-auto" style={{ animation: 'slideInRight 0.3s ease-out' }}>
    <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">
      <BackButton onClick={() => { trigger('light'); setShowSalary(false); }} />
      <SalaryCap teamInfo={selectedTeamInfo} onHaptic={trigger} />
      </div>
    </div>
  </div>
)}

{leaderboard && (
  <div ref={leaderboardRef} className="fixed inset-0 bg-black bg-opacity-100 z-[185] overflow-y-auto" style={{ animation: 'slideInRight 0.3s ease-out' }}>
    <div className="min-h-screen px-4 pb-8" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-2xl mx-auto">
      <BackButton
          onClick={() => { trigger('light'); setLeaderboard(null); }}
        />
        <Leaderboards
          key={`${leaderboard.scope}-${leaderboard.statKey}-${leaderboard.highlightId}`}
          initial={leaderboard}
          seasons={leaderboardSeasons}
          currentSeason={nbaSeasonYear}
          leagueRankings={leagueRankings}
          loadTeamStats={loadTeamStatsLite}
          onPlayerClick={openPlayerFromLeaderboard}
          onTeamClick={openTeamFromLeaderboard}
          onHaptic={trigger}
        />
      </div>
    </div>
  </div>
)}

{/* Player Game Breakdown */}
{selectedGamePlayer && selectedGame && gameDetails && (
  <PlayerGameBreakdown
    player={selectedGamePlayer}
    game={selectedGame}
    gameDetails={gameDetails}
    selectedTeam={selectedTeam}
    onClose={() => setSelectedGamePlayer(null)}
  />
)}
{showPlayerComparison && selectedNBAPlayer && (
  <div className="fixed inset-0 z-[200] overflow-y-auto">
    <PlayerComparison
      basePlayer={selectedNBAPlayer}
      playerCache={playerCache}
      onClose={() => setShowPlayerComparison(false)}
    />
  </div>
)}
    </div>
  );
}
export default function App() {
  const [showSplash, setShowSplash] = useState(true);
  return (
    <>
       {showSplash && <SplashIntro onDone={() => setShowSplash(false)} />}
      <SportsApp />
      <SlateBot league="nba" side="left" bottomOffset={24} />
    </>
  );
}
