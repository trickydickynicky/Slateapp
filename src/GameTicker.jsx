import React, { useEffect, useRef, useState } from 'react';

const SPEED = 16;          // px per second
const RESUME_AFTER = 2500; // ms after the user lets go of the strip
const LEFT_BLEED = 48;     // page px-4 (16) + BackButton title padding (32): strip reaches the screen's left edge
const RIGHT_BLEED = 16;    // matches the page's px-4, so it runs off the screen edge
const ARROW_FADE_SOLID = 34;   // black wash stays mostly solid this far in (covers the arrow)
const ARROW_FADE_END = 64;     // fully transparent by here

const statusOf = (g, fmtTime) => {
  if (g.isLive) {
    return g.clock === '0.0' || g.clock === '0:00'
      ? (g.period === 2 ? 'Half' : `End Q${g.period}`)
      : `Q${g.period} ${g.clock}`;
  }
  if (g.isFinal) return 'Final';
  return fmtTime(g.gameTime);
};

function Chip({ g, selected, fmtTime, onClick, dup, loopStart }) {
  const aS = parseInt(g.awayScore), hS = parseInt(g.homeScore);
  const started = !g.isPreGame;
  const num = (mine, theirs, s) => (
    <span className={`tabular-nums ${g.isFinal ? (mine > theirs ? 'font-bold text-white' : 'font-normal text-gray-500') : 'font-semibold text-white'}`}>{s}</span>
  );
  return (
    <button
    data-gid={dup ? undefined : g.id}
    data-loop-start={loopStart ? '1' : undefined}
    aria-hidden={dup ? 'true' : undefined}
    tabIndex={dup ? -1 : undefined}
    onClick={onClick}
      className={`flex-shrink-0 rounded-xl px-2.5 py-1 flex flex-col items-start justify-center leading-tight transition-colors border ${
        selected ? 'bg-zinc-800 border-blue-500 shadow-[0_0_12px_rgba(37,99,235,0.45)]' : 'bg-zinc-900 border-transparent'
      }`}
      style={{ height: 40 }}
    >
      <span className="flex items-center gap-1 text-[10px] tracking-wide uppercase">
        {g.isLive && <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />}
        <span className={g.isLive ? 'text-red-500 font-semibold' : 'text-gray-500'}>{statusOf(g, fmtTime)}</span>
      </span>
      <span className="flex items-center gap-1 text-xs font-semibold text-gray-200 whitespace-nowrap">
        <img src={g.awayLogo} alt="" className="w-3.5 h-3.5" />
        {g.awayTeam}
        {started && num(aS, hS, g.awayScore)}
        <span className="text-gray-600 font-normal">{started ? '–' : '@'}</span>
        {started && num(hS, aS, g.homeScore)}
        {g.homeTeam}
        <img src={g.homeLogo} alt="" className="w-3.5 h-3.5" />
      </span>
    </button>
  );
}

export default function GameTicker({ games, selectedId, onSelect, formatTime }) {
  const scRef = useRef(null);
  const posRef = useRef(0);

  const holdRef = useRef(false);
  const timerRef = useRef(null);
  const reduceMotion = useRef(
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  // Bring the open game into view
  useEffect(() => {
    const el = scRef.current;
    if (!el) return;
    const chip = el.querySelector(`[data-gid="${selectedId}"]`);
    if (!chip) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = chip.offsetLeft - (el.clientWidth - chip.offsetWidth) / 2;
    el.scrollLeft = Math.max(0, Math.min(max, left));
    posRef.current = el.scrollLeft;
  }, [selectedId, games.length]);

  // Decide whether the strip is wider than the screen; only then do we loop
  const [loop, setLoop] = useState(false);
  useEffect(() => {
    const el = scRef.current;
    if (!el) return undefined;
    const measure = () => {
      const chips = el.querySelectorAll('[data-gid]');
      const first = chips[0];
      const last = chips[chips.length - 1];
      if (!first || !last) return;
      const setW = last.offsetLeft + last.offsetWidth - first.offsetLeft;
      setLoop(setW > el.clientWidth - 40);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [games.length]);

  // Slow drift in one direction, wrapping seamlessly into the duplicate set
  useEffect(() => {
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(now - last, 64) / 1000;
      last = now;
      const el = scRef.current;
      if (el && !reduceMotion.current && !holdRef.current && !document.hidden) {
        const first = el.querySelector('[data-gid]');
        const start = el.querySelector('[data-loop-start]');
        if (first && start) {
          const w = start.offsetLeft - first.offsetLeft;   // width of one full set of chips
          if (w > 2) {
            if (Math.abs(el.scrollLeft - posRef.current) > 2) posRef.current = el.scrollLeft;
            let p = posRef.current + SPEED * dt;
            if (p >= w) p -= w;
            posRef.current = p;
            el.scrollLeft = p;
          }
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const hold = () => { holdRef.current = true; clearTimeout(timerRef.current); };
  const release = () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => { holdRef.current = false; }, RESUME_AFTER);
  };

  return (
    <div
      data-no-swipe
      className="flex-1 min-w-0"
      style={{ position: 'relative', height: 40, marginLeft: -LEFT_BLEED, marginRight: -RIGHT_BLEED, pointerEvents: 'none' }}
    >
      <div
        ref={scRef}
        onTouchStart={hold}
        onTouchEnd={release}
        onTouchCancel={release}
        className="relative flex gap-2 overflow-x-auto scrollbar-hide"
        style={{
          pointerEvents: 'auto',
          WebkitOverflowScrolling: 'touch',
          paddingLeft: ARROW_FADE_END - 4,
          paddingRight: RIGHT_BLEED,
        }}
      >
            {games.map((g) => (
          <Chip key={g.id} g={g} selected={g.id === selectedId} fmtTime={formatTime} onClick={() => onSelect(g)} />
        ))}
        {loop && games.map((g, i) => (
          <Chip key={`dup-${g.id}`} g={g} dup loopStart={i === 0} selected={g.id === selectedId} fmtTime={formatTime} onClick={() => onSelect(g)} />
        ))}
      </div>

      {/* soft black wash so the arrow stays readable over passing chips */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute', left: 0, top: 0, bottom: 0, width: ARROW_FADE_END,
          pointerEvents: 'none',
          background: `linear-gradient(to right, rgba(0,0,0,0.92) 0, rgba(0,0,0,0.92) ${ARROW_FADE_SOLID}px, rgba(0,0,0,0) ${ARROW_FADE_END}px)`,
        }}
      />
    </div>
  );
}