import React, { useEffect, useMemo, useRef, useState } from 'react';
import Wowy from './wowy';
import { getGameWowy, headshotUrl, ringColor } from './wowydata';

const DROP_GARBAGE = true;      // set false to include garbage-time segments
const CONCURRENCY = 4;

const logoOf = (abbr) => `https://a.espncdn.com/i/teamlogos/nba/500/${abbr}.png`;
const SUFFIX = /^(jr\.?|sr\.?|ii|iii|iv)$/i;
const shortName = (full) => {
  const p = String(full).split(' ');
  while (p.length > 1 && SUFFIX.test(p[p.length - 1])) p.pop();
  return p[p.length - 1];
};
const pickTeam = (teams, teamId, abbr) =>
  teams.find((t) => t.id === String(teamId)) || teams.find((t) => t.abbr === abbr) || null;
const buildPlayers = (map) =>
  Object.entries(map).map(([id, name]) => ({ id, name, short: shortName(name), headshot: headshotUrl(id) }));
const cleanSegs = (segs) => (DROP_GARBAGE ? segs.filter((s) => !s.gt) : segs);

const Msg = ({ children }) => (
  <div className="mx-3 my-4 rounded-2xl border border-zinc-800 bg-zinc-900 px-4 py-6 text-center text-sm text-zinc-500">
    {children}
  </div>
);

/* ---------- one game (live or final) ---------- */
export function GameWowy({ gameId, teamId, abbr, isLive }) {
  const [team, setTeam] = useState(null);
  const [state, setState] = useState('loading'); // loading | ok | error

  useEffect(() => {
    let dead = false;
    const load = () =>
      getGameWowy(gameId)
        .then((teams) => {
          if (dead) return;
          const t = pickTeam(teams, teamId, abbr);
          setTeam(t);
          setState(t ? 'ok' : 'error');
        })
        .catch(() => { if (!dead) setState((s) => (s === 'ok' ? s : 'error')); });
    setState('loading');
    load();
    if (!isLive) return () => { dead = true; };
    const iv = setInterval(() => { if (!document.hidden) load(); }, 30000);
    return () => { dead = true; clearInterval(iv); };
  }, [gameId, teamId, abbr, isLive]);

  const segments = useMemo(() => (team ? cleanSegs(team.segs) : []), [team]);
  const players = useMemo(() => (team ? buildPlayers(team.players) : []), [team]);

  if (state === 'loading') return <Msg>Loading WOWY…</Msg>;
  if (state === 'error') return <Msg>WOWY unavailable for this game.</Msg>;
  return (
    <Wowy
      segments={segments}
      players={players}
      teamAbbr={abbr}
      teamLogo={logoOf(abbr)}
      teamColor={ringColor(team.color)}
    />
  );
}

/* ---------- team page: season or pick games ---------- */
export function TeamWowy({ teamId, abbr, games = [] }) {
  const [started, setStarted] = useState(false);
  const [data, setData] = useState({});          // gameId -> team object
  const dataRef = useRef({});
  const gameKey = games.map((g) => g.id).join(',');

  useEffect(() => {
    if (!started) return undefined;
    let dead = false;
    const queue = games.map((g) => String(g.id)).filter((id) => !dataRef.current[id]);
    const worker = async () => {
      while (!dead && queue.length) {
        const id = queue.shift();
        try {
          const t = pickTeam(await getGameWowy(id), teamId, abbr);
          if (t && !dead) {
            dataRef.current[id] = t;
            setData((prev) => ({ ...prev, [id]: t }));
          }
        } catch (e) { /* skip this game */ }
      }
    };
    Array.from({ length: CONCURRENCY }, worker);
    return () => { dead = true; };
  }, [started, gameKey, teamId, abbr]);

  const loaded = useMemo(() => games.filter((g) => data[String(g.id)]), [games, data]);

  const segments = useMemo(
    () => loaded.flatMap((g) => cleanSegs(data[String(g.id)].segs)),
    [loaded, data]
  );
  const players = useMemo(() => {
    const merged = {};
    loaded.forEach((g) => Object.assign(merged, data[String(g.id)].players));
    return buildPlayers(merged);
  }, [loaded, data]);
  const pickerGames = useMemo(
    () =>
      [...loaded].reverse().map((g) => ({
        id: String(g.id),
        label: `${g.isHome ? 'vs' : '@'} ${g.opponent} · ${new Date(g.date).toLocaleDateString('en-US', {
          month: 'short', day: 'numeric',
        })} · ${g.win ? 'W' : 'L'} ${g.myScore}-${g.oppScore}`,
      })),
    [loaded]
  );

  if (!started) {
    return (
      <div className="mx-3 my-4">
        <button
          onClick={() => setStarted(true)}
          disabled={!games.length}
          className="w-full rounded-2xl border border-zinc-800 bg-zinc-900 py-4 text-sm font-bold text-white disabled:opacity-40"
          style={{ fontFamily: 'Rajdhani, sans-serif' }}
        >
          Load WOWY ({games.length} games)
        </button>
      </div>
    );
  }

  return (
    <>
      {loaded.length < games.length && (
        <div className="mx-3 mt-4 text-center text-xs text-zinc-500">
          Loading games {loaded.length}/{games.length}…
        </div>
      )}
      {loaded.length === 0 ? (
        <Msg>Loading WOWY…</Msg>
      ) : (
        <Wowy
          key={`${abbr}-${loaded.length === games.length ? 'full' : 'partial'}`}
          segments={segments}
          players={players}
          teamAbbr={abbr}
          teamLogo={logoOf(abbr)}
          teamColor={ringColor(undefined)}
          games={pickerGames}
        />
      )}
    </>
  );
}