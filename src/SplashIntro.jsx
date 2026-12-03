import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

/*
  "Settle + handoff" splash.
  Layers: black bg div + outer logo wrapper (handoff transform) > inner logo img (settle animation).
  Web Animations API only: no canvas, no rAF, no per-frame React state.
  Mount as a sibling of the app: the app renders and fetches behind it from the first frame.
*/

const SEEN_KEY = 'slate_splash_seen';
const ROOT_CLASS = 'splash-active';
const Z_TOP = 2147483647;

const hasSeen = () => {
  try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
};
const markSeen = () => {
  try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* private mode */ }
};

// Module scope = before first paint: hide the header logo + content until the handoff reveals them.
if (typeof document !== 'undefined' && !hasSeen()) {
  document.documentElement.classList.add(ROOT_CLASS);
  setTimeout(() => document.documentElement.classList.remove(ROOT_CLASS), 4000); // failsafe
}

export default function SplashIntro({ onDone, logoSrc = '/slate-logo.png' }) {
  const rootRef = useRef(null);
  const bgRef = useRef(null);
  const wrapRef = useRef(null);
  const logoRef = useRef(null);
  const tapRef = useRef(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const [skip] = useState(hasSeen);
  const [gone, setGone] = useState(false);

  // Already shown this session: hand control straight back
  useEffect(() => {
    if (skip && onDoneRef.current) onDoneRef.current();
  }, [skip]);

  useEffect(() => {
    if (skip) return undefined;
    markSeen();

    const html = document.documentElement;
    const root = rootRef.current;
    const bg = bgRef.current;
    const wrap = wrapRef.current;
    const logo = logoRef.current;
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    const timers = [];
    const anims = [];
    let phase = 'wait';      // wait -> settle -> handoff
    let ended = false;
    let settle = null;
    let holdId = 0;

    const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };
    const run = (el, frames, opts) => { const a = el.animate(frames, opts); anims.push(a); return a; };
    const contents = () => Array.from(document.querySelectorAll('[data-splash-content]'));

    // Everything below happens in one task, so the header logo / content appear in the same frame the overlay leaves
    const finish = () => {
      if (ended) return;
      ended = true;
      timers.forEach(clearTimeout);
      flushSync(() => setGone(true));
      html.classList.remove(ROOT_CLASS, 'splash-go');
      anims.forEach((a) => { try { a.cancel(); } catch (e) { /* noop */ } });
      if (onDoneRef.current) onDoneRef.current();
    };

    if (!root || !bg || !wrap || !logo) {
      later(finish, 0);
      return () => { ended = true; timers.forEach(clearTimeout); };
    }

    html.classList.add(ROOT_CLASS); // idempotent (StrictMode re-run)

    const fadeOutOverlay = (k) => {
      // Used by the fallback and reduced-motion paths: no move, just fade the overlay and reveal the app
      const ms = (reduced ? 300 : 400) * k;
      later(() => html.classList.add('splash-go'), 0);
      run(root, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
      contents().forEach((el) => run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: ms, fill: 'forwards' }));
      const t = document.querySelector('[data-splash-target="logo"]');
      if (t) run(t, [{ opacity: 0 }, { opacity: 1 }], { duration: ms, fill: 'forwards' });
      later(finish, ms + 20);
    };

    const startHandoff = (k) => {
      if (ended || phase === 'handoff') return;
      phase = 'handoff';
      clearTimeout(holdId);

      if (reduced) { fadeOutOverlay(k); return; }

      // Measure at the moment the handoff starts
      const target = document.querySelector('[data-splash-target="logo"]');
      const lr = logo.getBoundingClientRect();
      const tr = target ? target.getBoundingClientRect() : null;

      // Fallback: no target (e.g. Betting/MLB header) or nothing measurable
      if (!tr || !tr.width || !lr.width) { fadeOutOverlay(k); return; }

      const dx = (tr.left + tr.width / 2) - (lr.left + lr.width / 2);
      const dy = (tr.top + tr.height / 2) - (lr.top + lr.height / 2);
      const s = tr.width / lr.width;

      // Outer wrapper: the move
      run(wrap, [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx}px, ${dy}px) scale(${s})` },
      ], { duration: 650 * k, easing: 'cubic-bezier(0.65, 0, 0.2, 1)', fill: 'forwards' });

      // Black layer: fade away
      run(bg, [{ opacity: 1 }, { opacity: 0 }], { duration: 500 * k, delay: 100 * k, easing: 'linear', fill: 'forwards' });

      // Content: rise in
      contents().forEach((el) => run(el, [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ], { duration: 500 * k, delay: 250 * k, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }));

      later(() => html.classList.add('splash-go'), 150 * k);
      later(finish, 680 * k);
    };

    // Tap anywhere: cancel the settle, jump to the handoff at ~60% duration. Ignored once the handoff has started.
    tapRef.current = () => {
      if (ended || phase === 'handoff') return;
      clearTimeout(holdId);
      if (settle) settle.cancel();
      logo.style.opacity = '1';
      startHandoff(0.6);
    };

    // Start now; wait for the logo to decode, but never more than 800ms
    const cap = new Promise((resolve) => later(resolve, 800));
    const decoded = (logo.decode ? logo.decode() : Promise.resolve()).catch(() => {});
    Promise.race([decoded, cap]).then(() => {
      if (ended || phase !== 'wait') return;
      phase = 'settle';
      if (reduced) {
        run(logo, [{ opacity: 0 }, { opacity: 1 }], { duration: 300, fill: 'both' });
        holdId = later(() => startHandoff(1), 900);          // 300 fade-in + 600 hold
      } else {
        settle = run(logo, [
          { opacity: 0, transform: 'scale(1.14)', filter: 'blur(8px)' },
          { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
        ], { duration: 750, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'both' });
        holdId = later(() => startHandoff(1), 900);          // 750 settle + 150 hold
      }
    });

    return () => {
      ended = true;
      timers.forEach(clearTimeout);
      anims.forEach((a) => { try { a.cancel(); } catch (e) { /* noop */ } });
    };
  }, [skip, logoSrc]);

  if (skip || gone) return null;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      onPointerDown={() => { if (tapRef.current) tapRef.current(); }}
      style={{
        position: 'fixed', inset: 0, height: '100dvh', zIndex: Z_TOP,
        overflow: 'hidden', touchAction: 'none',
      }}
    >
      {/* Layer 1: black background */}
      <div ref={bgRef} style={{ position: 'absolute', inset: 0, background: '#000' }} />

      {/* Layer 2: outer logo wrapper (handoff transform) > inner logo (settle) */}
      <div
        ref={wrapRef}
        style={{
            position: 'absolute', left: 0, right: 0, top: '-3vh', bottom: '3vh', display: 'flex',
          alignItems: 'center', justifyContent: 'center',
          transformOrigin: 'center', pointerEvents: 'none',
        }}
      >
        <img
          ref={logoRef}
          src={logoSrc}
          alt=""
          draggable={false}
          onError={() => { if (tapRef.current) tapRef.current(); }}
          style={{
            width: '50vw', maxWidth: 480, height: 'auto', display: 'block',
            opacity: 0, userSelect: 'none', willChange: 'transform, opacity, filter',
          }}
        />
      </div>
    </div>
  );
}