// wowy.jsx — "With Or Without You" splits, modeled on databallr's WOWY.
//
// PROPS
//   segments   Array<Segment>  required. Lineup segments from THIS team's perspective (see shape below).
//   players    Array<{ id, name, short?, headshot? }>  roster used for the picker + avatars.
//   teamAbbr   string   e.g. "CLE"
//   teamLogo   string   logo url (optional)
//   teamColor  string   hex used for the "on" ring (default Slate blue)
//   games      Array<{ id, label }>  OPTIONAL. Pass on the team page to show the game filter.
//   defaultSelected  Array<playerId>  OPTIONAL starting selection.
//   onSelectionChange(ids)            OPTIONAL.
//
// Segment shape (any granularity: stint, possession, or whole-game lineup chunk):
//   {
//     gameId: string|number,
//     secs:   number,                 // seconds this exact 10-man group was on the floor
//     on:     Array<playerId>,        // this team's players on the floor
//     team:   { pts, fga, fgm, fg3a, fg3m, fta, ftm, tov, oreb, dreb, poss? },  // this team's counting stats in the segment
//     opp:    { same keys }           // opponent's counting stats in the segment
//   }
//   If `poss` is omitted it is estimated as fga + 0.44*fta - oreb + tov.

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Users, Calendar, ChevronDown, Check, Camera } from "lucide-react";
import { renderWowyImage, warmWowyImage } from "./WowyImage";
import { shareImage } from "./lineupImage";

/* ---------- look & feel (edit these to retheme) ---------- */
const GOOD = "text-emerald-400";
const BAD = "text-rose-400";
const FLAT = "text-zinc-500";
const HEADING = { fontFamily: "Rajdhani, sans-serif" };
// camera color: paste the className your other amber camera buttons use if it differs
const CAM = "text-gray-500 active:text-white disabled:opacity-40 transition-colors";

/* ---------- math ---------- */
const KEYS = ["pts", "fga", "fgm", "fg3a", "fg3m", "fta", "ftm", "tov", "oreb", "dreb", "poss"];
const side0 = () => Object.fromEntries(KEYS.map((k) => [k, 0]));
const acc0 = () => ({ secs: 0, t: side0(), o: side0() });
const estPoss = (s) => (s.fga || 0) + 0.44 * (s.fta || 0) - (s.oreb || 0) + (s.tov || 0);

function addSide(dst, src = {}) {
  for (const k of KEYS) if (k !== "poss") dst[k] += src[k] || 0;
  dst.poss += src.poss ?? estPoss(src);
}
function addSeg(acc, seg) {
  acc.secs += seg.secs || 0;
  addSide(acc.t, seg.team);
  addSide(acc.o, seg.opp);
}

const pct = (n, d) => (d > 0 ? (100 * n) / d : null);
const per100 = (n, p) => (p > 0 ? (100 * n) / p : null);

function derive(a) {
  const { t, o } = a;
  const off = per100(t.pts, t.poss);
  const def = per100(o.pts, o.poss);
  return {
    min: a.secs / 60,
    off,
    def,
    net: off != null && def != null ? off - def : null,
    ts: pct(t.pts, 2 * (t.fga + 0.44 * t.fta)),
    tov: pct(t.tov, t.fga + 0.44 * t.fta + t.tov),
    orb: pct(t.oreb, t.oreb + o.dreb),
    tp: pct(t.fg3m, t.fg3a),
    ots: pct(o.pts, 2 * (o.fga + 0.44 * o.fta)),
    otov: pct(o.tov, o.fga + 0.44 * o.fta + o.tov),
    ooreb: pct(o.oreb, o.oreb + t.dreb),
    otp: pct(o.fg3m, o.fg3a),
  };
}

// dir: +1 = higher is better for us, -1 = lower is better for us
const M = {
  min: { label: "MIN" },
  off: { label: "OFF", dir: 1 },
  def: { label: "DEF", dir: -1 },
  net: { label: "NET", dir: 1 },
  ts: { label: "TS%", dir: 1, pct: true },
  tov: { label: "TOV%", dir: -1, pct: true },
  orb: { label: "ORB%", dir: 1, pct: true },
  ots: { label: "OPP TS%", dir: -1, pct: true },
  otov: { label: "OPP TOV%", dir: 1, pct: true },
  ooreb: { label: "OPP OREB%", dir: -1, pct: true },
};

const TABS = {
  overview: { label: "Overview", cols: ["min", "off", "def", "net"] },
  offense: { label: "Offense", cols: ["min", "off", "ts", "tov", "orb"], sub: { label: "3P%", key: "tp" } },
  defense: { label: "Defense", cols: ["min", "def", "ots", "otov", "ooreb"], sub: { label: "3P%", key: "otp" } },
  exp: { label: "Exp", cols: ["min", "off", "def", "net", "ts", "tov", "orb", "ots", "otov", "ooreb"] },
};

const fmtVal = (id, v) =>
  v == null ? "–" : id === "min" ? (v < 10 ? v.toFixed(1) : String(Math.round(v))) : v.toFixed(1) + (M[id].pct ? "%" : "");

const kindOf = (id, d) => (Math.abs(d) < 0.05 ? "flat" : d * M[id].dir > 0 ? "good" : "bad");
const KIND_CLS = { good: GOOD, bad: BAD, flat: FLAT };
const deltaClass = (id, d) => KIND_CLS[kindOf(id, d)];
const fmtPct = (v) => (v == null ? "–" : v.toFixed(1) + "%");
const fmtDelta = (id, d) => (Math.abs(d) < 0.05 ? "0.0" : (d > 0 ? "+" : "") + d.toFixed(1)) + (M[id].pct ? "%" : "");

/* ---------- small pieces ---------- */
function Avatar({ p, on, size, color, showName }) {
  const initials = (p?.short || p?.name || "?").slice(0, 2).toUpperCase();
  return (
    <div className="flex flex-col items-center" style={{ width: size + 8 }}>
      <div
        className="relative overflow-hidden rounded-full"
        style={{
          width: size,
          height: size,
          background: on ? color + "33" : "#18181b",
          boxShadow: `0 0 0 2px ${on ? color : "#27272a"}`,
        }}
      >
        <span className="absolute inset-0 grid place-items-center text-[10px] font-semibold text-zinc-500">{initials}</span>
        {p?.headshot && (
          <img
            src={p.headshot}
            alt=""
            loading="lazy"
            onError={(e) => (e.currentTarget.style.display = "none")}
            className={`absolute inset-0 h-full w-full object-cover ${on ? "" : "opacity-30 grayscale"}`}
          />
        )}
        {!on && (
          <span className="absolute inset-0 grid place-items-center text-[9px] font-bold tracking-wider text-white/90">OFF</span>
        )}
      </div>
      {showName && (
        <span className="mt-1 max-w-full truncate text-[10px] text-zinc-400" style={{ maxWidth: size + 8 }}>
          {p?.short || p?.name}
        </span>
      )}
    </div>
  );
}

function StatCell({ id, v, base }) {
  const d = id !== "min" && v != null && base != null ? v - base : null;
  return (
    <div className="leading-tight">
      <div className="text-[15px] font-semibold tabular-nums text-zinc-100">{fmtVal(id, v)}</div>
      {d != null && <div className={`text-[11px] font-medium tabular-nums ${deltaClass(id, d)}`}>{fmtDelta(id, d)}</div>}
    </div>
  );
}

/* ---------- main ---------- */
export default function Wowy({
  segments = [],
  players = [],
  teamAbbr = "",
  teamLogo,
  teamColor = "#2563eb",
  games,
  defaultSelected = [],
  onSelectionChange,
  headerAction,
  emptyText,
  game,
}) {
  const [sel, setSel] = useState(defaultSelected.slice(0, 5));
  const [tab, setTab] = useState("overview");
  const [panel, setPanel] = useState(null); // 'players' | 'games' | null
  const [gameIds, setGameIds] = useState(null); // null = all games
  const pickerRef = useRef(null);
  const [sharing, setSharing] = useState(false);
  useEffect(() => { warmWowyImage(); }, []);

  useEffect(() => {
    if (!panel) return undefined;
    const onOutside = (e) => {
        if (!e.target.closest("[data-picker]")) setPanel(null);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside, { passive: true });
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
    };
  }, [panel]);

  const gameSet = useMemo(() => (gameIds ? new Set(gameIds) : null), [gameIds]);
  const filtered = useMemo(
    () => (gameSet ? segments.filter((s) => gameSet.has(s.gameId)) : segments),
    [segments, gameSet]
  );

  const gameCount = useMemo(() => new Set(filtered.map((s) => s.gameId)).size, [filtered]);

  const base = useMemo(() => {
    const a = acc0();
    filtered.forEach((s) => addSeg(a, s));
    return derive(a);
  }, [filtered]);

  const playerById = useMemo(() => Object.fromEntries(players.map((p) => [p.id, p])), [players]);

  const roster = useMemo(() => {
    const secs = {};
    filtered.forEach((s) => (s.on || []).forEach((id) => (secs[id] = (secs[id] || 0) + (s.secs || 0))));
    return players.filter((p) => secs[p.id] > 0).sort((a, b) => secs[b.id] - secs[a.id]);
  }, [filtered, players]);

  const n = sel.length;

  const rows = useMemo(() => {
    if (!n) return [];
    const map = new Map();
    for (const s of filtered) {
      const on = new Set(s.on || []);
      let key = "";
      for (const id of sel) key += on.has(id) ? "1" : "0";
      let a = map.get(key);
      if (!a) map.set(key, (a = acc0()));
      addSeg(a, s);
    }
    const keys = [];
    for (let k = 0; k < 1 << n; k++) keys.push(k.toString(2).padStart(n, "0"));
    // all-on first, then by number of players on, earlier-selected players first
    keys.sort((a, b) => {
      const pa = a.split("1").length - 1;
      const pb = b.split("1").length - 1;
      return pb - pa || (a < b ? 1 : -1);
    });
    return keys
      .filter((k) => map.get(k)?.secs > 0)
      .map((k) => ({ key: k, d: derive(map.get(k)) }));
  }, [filtered, sel, n]);

  const onOff = useMemo(() => {
    if (n !== 1) return null;
    const on = rows.find((r) => r.key === "1");
    const off = rows.find((r) => r.key === "0");
    if (!on || !off) return null;
    const out = {};
    Object.keys(M).forEach((id) => {
      out[id] = on.d[id] != null && off.d[id] != null ? on.d[id] - off.d[id] : null;
    });
    return out;
  }, [rows, n]);

  const toggle = (id) => {
    setSel((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : cur.length >= 5 ? cur : [...cur, id];
      onSelectionChange?.(next);
      return next;
    });
  };

  const toggleGame = (id) => {
    const all = games.map((g) => g.id);
    const cur = gameIds || all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    setGameIds(next.length === all.length ? null : next);
  };

  const { cols, sub } = TABS[tab];
  const wide = cols.length > 5;
  const av = n <= 2 ? 44 : n === 3 ? 36 : 28;
  const lineupW = Math.max(n, 1) * (av + 8) + 24;

  const share = async () => {
    if (sharing || !rows.length) return;
    setSharing(true);
    try {
        const name = (id) => playerById[id]?.short || playerById[id]?.name || id;
        const gameInfo = game
          ? {
              awayAbbr: game.awayTeam,
              homeAbbr: game.homeTeam,
              awayLogo: game.awayLogo,
              homeLogo: game.homeLogo,
              awayScore: game.awayScore,
              homeScore: game.homeScore,
              isFinal: !!game.isFinal,
            }
          : null;
      const blob = await renderWowyImage({
        title: `${teamAbbr} WOWY`,
        game: gameInfo,
        subtitle: sel.map(name).join("   ·   "),
        countText: `${TABS[tab].label}   ·   ${gameCount} game${gameCount === 1 ? "" : "s"}`,
        cols: cols.map((c) => M[c].label),
        sub: sub ? sub.label : null,
        teamColor,
        note: gameIds ? "Selected games only" : "",
        rows: rows.map((r) => ({
          players: sel.map((id, i) => ({ name: name(id), headshot: playerById[id]?.headshot, on: r.key[i] === "1" })),
          cells: cols.map((c) => {
            const v = r.d[c];
            const d = c !== "min" && v != null && base[c] != null ? v - base[c] : null;
            return { t: fmtVal(c, v), d: d == null ? "" : fmtDelta(c, d), k: d == null ? "flat" : kindOf(c, d) };
          }),
          subText: sub ? fmtPct(r.d[sub.key]) : null,
        })),
        onOff: onOff
          ? cols.map((c) => (c === "min" || onOff[c] == null ? null : { t: fmtDelta(c, onOff[c]), k: kindOf(c, onOff[c]) }))
          : null,
      });
      await shareImage(blob, `slate-${teamAbbr}-wowy.png`);
    } catch (e) { /* the button just re-enables */ }
    setSharing(false);
  };

  return (
<section className="mt-4">
      {/* title */}
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-widest text-gray-400" style={HEADING}>
          WOWY
        </h4>
        <div className="flex items-center gap-3">
          {headerAction || (
            <span className="text-xs text-zinc-500">
              {gameCount > 0 ? `${gameCount} game${gameCount === 1 ? "" : "s"}` : ""}
            </span>
          )}
          {rows.length > 0 && (
            <button
              onClick={share}
              disabled={sharing}
              aria-label="Share as image"
              className={CAM}
              style={{ background: "none", border: "none", padding: 4, margin: "-4px 0", cursor: "pointer" }}
            >
              <Camera className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

         {/* pickers */}
         <div ref={pickerRef}>
      <div className="flex flex-wrap gap-2 pt-3">
        <button
           data-picker
           onClick={() => setPanel(panel === "players" ? null : "players")}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium ${
            panel === "players" ? "border-blue-600 bg-blue-600/10 text-white" : "border-zinc-800 bg-zinc-800/60 text-zinc-200"
          }`}
        >
          <Users size={16} />
          Players{n ? ` (${n})` : ""}
          <ChevronDown size={14} className={`transition-transform ${panel === "players" ? "rotate-180" : ""}`} />
        </button>
        {games && games.length > 1 && (
          <button
          data-picker
          onClick={() => setPanel(panel === "games" ? null : "games")}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium ${
              panel === "games" ? "border-blue-600 bg-blue-600/10 text-white" : "border-zinc-800 bg-zinc-800/60 text-zinc-200"
            }`}
          >
            <Calendar size={16} />
            {gameIds ? `${gameIds.length} of ${games.length} games` : "All games"}
            <ChevronDown size={14} className={`transition-transform ${panel === "games" ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {panel === "players" && (
                <div data-picker className="mt-2 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-black/40 p-2">
          {roster.map((p) => {
            const on = sel.includes(p.id);
            const locked = !on && n >= 5;
            return (
              <button
                key={p.id}
                onClick={() => toggle(p.id)}
                disabled={locked}
                className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm ${
                  on ? "bg-blue-600/20 text-white" : "text-zinc-300"
                } ${locked ? "opacity-30" : "active:bg-zinc-800"}`}
              >
                <Avatar p={p} on={on} size={28} color={teamColor} />
                <span className="flex-1 truncate">{p.short || p.name}</span>
                {on && <Check size={14} className="text-blue-500" />}
              </button>
            );
          })}
          {n > 0 && (
            <button
              onClick={() => {
                setSel([]);
                onSelectionChange?.([]);
              }}
              className="col-span-2 py-1 text-xs text-zinc-500"
            >
              Clear selection
            </button>
          )}
        </div>
      )}

      {panel === "games" && games && (
               <div data-picker className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-zinc-800 bg-black/40 p-1">
          <button onClick={() => setGameIds(null)} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-blue-500">
            All games
          </button>
          {games.map((g) => {
            const on = !gameIds || gameIds.includes(g.id);
            return (
              <button
                key={g.id}
                onClick={() => toggleGame(g.id)}
                className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-zinc-300 active:bg-zinc-800"
              >
                <span className="truncate">{g.label}</span>
                {on && <Check size={14} className="text-blue-500" />}
              </button>
            );
          })}
        </div>
      )}

</div>

{/* tabs */}
      <div className="mt-3 flex gap-5 border-b border-zinc-800">
        {Object.entries(TABS).map(([id, t]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${
              tab === id ? "border-blue-500 text-white" : "border-transparent text-zinc-500"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* body */}
      {!segments.length ? (
              <p className="py-8 text-center text-sm text-zinc-500">{emptyText || "No lineup data yet."}</p>
      ) : !n ? (
        <p className="py-8 text-center text-sm text-zinc-500">
          Pick up to 5 players to see how {teamAbbr || "the team"} performs with them on and off the floor.
        </p>
      ) : !rows.length ? (
        <p className="py-8 text-center text-sm text-zinc-500">No minutes for this selection.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center" style={{ minWidth: wide ? 780 : undefined }}>
            <thead>
              <tr className="border-b border-zinc-800 bg-black">
                <th
                  className="sticky left-0 z-10 bg-black pr-3 py-2 text-left text-[11px] font-semibold tracking-wide text-zinc-400"
                  style={{ width: lineupW, minWidth: lineupW }}
                >
                  <span className="flex items-center gap-1.5">
                    {teamLogo && <img src={teamLogo} alt="" className="h-4 w-4 object-contain" />}
                    LINEUP
                  </span>
                </th>
                {cols.map((c) => (
                  <th key={c} className="px-1 py-2 text-[11px] font-semibold tracking-wide text-zinc-400">
                    {M[c].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <React.Fragment key={r.key}>
                  <tr>
                    <td
                      rowSpan={sub ? 2 : 1}
                      className="sticky left-0 z-10 border-b border-zinc-800/70 bg-black pr-3 py-2 align-middle"
                    >
                      <div className="flex gap-2">
                        {sel.map((id, i) => (
                          <Avatar key={id} p={playerById[id]} on={r.key[i] === "1"} size={av} color={teamColor} showName />
                        ))}
                      </div>
                    </td>
                    {cols.map((c) => (
                      <td key={c} className={`px-1 pt-3 align-middle ${sub ? "" : "border-b border-zinc-800/70 pb-3"}`}>
                        <StatCell id={c} v={r.d[c]} base={base[c]} />
                      </td>
                    ))}
                  </tr>
                  {sub && (
                    <tr>
                      <td className="border-b border-zinc-800/70 pb-2 text-[11px] text-zinc-500">{sub.label}:</td>
                      <td className="border-b border-zinc-800/70 pb-2 text-[11px] tabular-nums text-zinc-400">
                        {r.d[sub.key] == null ? "–" : r.d[sub.key].toFixed(1) + "%"}
                      </td>
                      {cols.slice(2).map((c) => (
                        <td key={c} className="border-b border-zinc-800/70" />
                      ))}
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {onOff && (
                <tr className="bg-black/30">
                  <td className="sticky left-0 z-10 bg-black pr-3 py-3 text-left text-xs font-bold tracking-wide text-zinc-300">
                    ON - OFF
                  </td>
                  {cols.map((c) =>
                    c === "min" || onOff[c] == null ? (
                      <td key={c} />
                    ) : (
                      <td key={c} className={`px-1 py-3 text-[15px] font-bold tabular-nums ${deltaClass(c, onOff[c])}`}>
                        {fmtDelta(c, onOff[c])}
                      </td>
                    )
                  )}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="pb-3 pt-2 text-[11px] leading-snug text-zinc-600">
        Small colored numbers compare each row to {teamAbbr || "the team"}'s overall mark
        {gameIds ? " in the selected games" : ""}. Green is better, red is worse.
      </p>
    </section>
  );
}
/** One player's on/off split from a team's segments: { on, off, base } (each a derive() result). */
export function playerOnOff(segments, playerId) {
  const id = String(playerId);
  const on = acc0(), off = acc0(), all = acc0();
  for (const s of segments) {
    addSeg((s.on || []).includes(id) ? on : off, s);
    addSeg(all, s);
  }
  return { on: derive(on), off: derive(off), base: derive(all) };
}