import React, { useEffect, useRef, useState } from 'react';

/*
  Pixel-assembly splash intro. Plain canvas, one rAF loop, typed arrays, no React state per frame.
  White pixels fly in from all four screen edges and land on the Slate wordmark.
  Timeline (seconds): fly 0-1.6 (staggered), crisp wordmark crossfade 1.5-1.8, hold to 2.4, fade to 2.9.
  Mount it as a sibling overlay: the app renders and fetches behind it from the first frame.
*/

const SEEN_KEY = 'slate_splash_seen';
const PARTICLES = 4000;       // try 6000 for a denser wordmark
const STEP = 2;               // wordmark sampling grid in CSS px (smaller = denser, crisper)
const MAX_DELAY = 0.6;        // random launch delay per particle
const FLY_DUR = 1.0;          // each particle's flight time
const FLY_END = 1.6;          // MAX_DELAY + FLY_DUR: the last particle lands
const LOGO_IN = 1.5;          // crisp wordmark starts crossfading in over the particles
const LOGO_FULL = 1.8;
const T_HOLD = 2.4;
const T_END = 2.9;
const R_IN = 0.4, R_HOLD = 0.9, R_END = 1.3; // reduced-motion timeline: wordmark fade-in, hold, fade-out

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);

export default function SplashIntro({ onDone, logoSrc = '/slate-logo.png' }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const skipAtRef = useRef(0);
  const [skip] = useState(() => {
    try { return sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) { return false; }
  });
  const [gone, setGone] = useState(false);

  // Already shown this session: hand control straight back
  useEffect(() => {
    if (skip && doneRef.current) doneRef.current();
  }, [skip]);

  useEffect(() => {
    if (skip) return undefined;
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) { /* private mode */ }
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.round(root.clientWidth * dpr);
    const ch = Math.round(root.clientHeight * dpr);
    canvas.width = cw;
    canvas.height = ch;
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ---- particle state (device pixels) ---- */
    const N = reduced ? 0 : PARTICLES;
    const sz = new Float32Array(N), delay = new Float32Array(N);
    const sx = new Float32Array(N), sy = new Float32Array(N); // spawn point, 0-40px outside the viewport
    const tx = new Float32Array(N), ty = new Float32Array(N); // wordmark targets
    const cvx = new Float32Array(N), cvy = new Float32Array(N); // perpendicular curve offset (peaks mid-flight, 0 at both ends)

    for (let i = 0; i < N; i++) {
      const edge = (Math.random() * 4) | 0; // 0 top, 1 right, 2 bottom, 3 left
      const off = Math.random() * 40 * dpr;
      if (edge === 0) { sx[i] = Math.random() * cw; sy[i] = -off; }
      else if (edge === 1) { sx[i] = cw + off; sy[i] = Math.random() * ch; }
      else if (edge === 2) { sx[i] = Math.random() * cw; sy[i] = ch + off; }
      else { sx[i] = -off; sy[i] = Math.random() * ch; }
      sz[i] = (0.7 + Math.random() * Math.random() * 1.6) * dpr;
      delay[i] = Math.random() * MAX_DELAY;
    }

    /* ---- wordmark: draw the logo PNG offscreen, sample alpha for targets ---- */
    const step = Math.max(2, Math.round(STEP * dpr));
    const finalSz = step * 0.95;
    const pad = Math.round(40 * dpr);
    let ready = false, glow = null, lx = 0, ly = 0;

    const makeLogoCanvas = (img) => {
      const lw = Math.min(cw * 0.6, 560 * dpr); // ~60% of screen width
      const c = document.createElement('canvas');
      const g = c.getContext('2d');
      if (img && img.naturalWidth) {
        c.width = Math.round(lw);
        c.height = Math.round((lw * img.naturalHeight) / img.naturalWidth);
        g.drawImage(img, 0, 0, c.width, c.height);
      } else {
        // fallback if the PNG can't load
        const font = (px) => `italic 400 ${px}px "Instrument Serif", "Playfair Display", Georgia, serif`;
        const m = document.createElement('canvas').getContext('2d');
        m.font = font(100);
        const px = (100 * lw) / m.measureText('Slate').width;
        c.width = Math.round(lw);
        c.height = Math.round(px * 1.2);
        g.font = font(px);
        g.fillStyle = '#fff';
        g.textBaseline = 'middle';
        g.fillText('Slate', 0, c.height / 2);
      }
      return c;
    };

    const sample = (cv) => {
      try {
        const w = cv.width, h = cv.height;
        const d = cv.getContext('2d').getImageData(0, 0, w, h).data;
        const xs = [], ys = [];
        for (let y = 0; y < h; y += step) {
          for (let x = 0; x < w; x += step) {
            if (d[(y * w + x) * 4 + 3] > 128) { xs.push(x); ys.push(y); }
          }
        }
        return xs.length ? { xs, ys } : null;
      } catch (e) { return null; }
    };

    // Soft halo, rendered once: shadow pass(es) under a crisp copy
    const buildGlow = (cv) => {
      const g = document.createElement('canvas');
      g.width = cv.width + pad * 2;
      g.height = cv.height + pad * 2;
      const c = g.getContext('2d');
      c.shadowColor = 'rgba(255,255,255,0.9)';
      c.shadowBlur = pad * 0.6;
      c.drawImage(cv, pad, pad);
      c.drawImage(cv, pad, pad);
      c.shadowBlur = 0;
      c.shadowColor = 'transparent';
      c.drawImage(cv, pad, pad);
      return g;
    };

    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
      setGone(true);
      if (doneRef.current) doneRef.current();
    };

    const build = (img) => {
      let cv = makeLogoCanvas(img);
      let s = sample(cv);
      if (!s) { cv = makeLogoCanvas(null); s = sample(cv); }
      if (!s) { finish(); return; }
      lx = Math.round((cw - cv.width) / 2);
      ly = Math.round((ch - cv.height) / 2);
      const n = s.xs.length;
      const order = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) { // shuffle
        const j = (Math.random() * (i + 1)) | 0;
        const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
      }
      const maxCurve = 18 * dpr;
      for (let i = 0; i < N; i++) { // more particles than targets: reuse, with sub-step jitter to fill the strokes
        const j = order[i % n];
        tx[i] = lx + s.xs[j] + (Math.random() - 0.5) * step;
        ty[i] = ly + s.ys[j] + (Math.random() - 0.5) * step;
        const dx = tx[i] - sx[i], dy = ty[i] - sy[i];
        const len = Math.hypot(dx, dy) || 1;
        const amp = (Math.random() - 0.5) * 2 * Math.min(0.05 * len, maxCurve); // very slight bow
        cvx[i] = (-dy / len) * amp;
        cvy[i] = (dx / len) * amp;
      }
      glow = buildGlow(cv);
      ready = true;
    };

    let cancelled = false;
    const img = new Image();
    img.onload = () => { if (!cancelled) build(img); };
    img.onerror = () => { if (!cancelled) build(null); };
    img.src = logoSrc;

    /* ---- loop ---- */
    let raf = 0, finished = false, fading = false, stall = 0, hiddenAt = 0;
    const t0 = performance.now();

    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      // Logo not loaded yet: hold the clock at 0 (particles are still offscreen)
      let t = 0;
      if (!ready) stall = now - t0;
      else t = Math.max(0, (now - t0 - stall) / 1000);

      // Overlay opacity (direct DOM write, no React state)
      const fadeAt = reduced ? R_HOLD : T_HOLD;
      const endAt = reduced ? R_END : T_END;
      const skipAt = skipAtRef.current;
      let o = 1;
      if (skipAt) o = 1 - (now - skipAt) / 250;
      else if (t > fadeAt) o = 1 - (t - fadeAt) / (endAt - fadeAt);
      if (o < 1) {
        if (!fading) { fading = true; root.style.pointerEvents = 'none'; }
        root.style.opacity = o > 0 ? String(o) : '0';
      }
      if (o <= 0) { finish(); return; }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (reduced) {
        ctx.clearRect(0, 0, cw, ch);
        if (ready) {
          ctx.globalAlpha = clamp01(t / R_IN);
          ctx.drawImage(glow, lx - pad, ly - pad);
        }
        return;
      }
      if (!ready) return;

      // Trails while pixels are moving, hard clear once everything has landed
      if (t >= FLY_END) {
        ctx.clearRect(0, 0, cw, ch);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(0, 0, cw, ch);
      }
      ctx.globalCompositeOperation = 'lighter'; // overlapping pixels glow slightly

      const la = clamp01((t - LOGO_IN) / (LOGO_FULL - LOGO_IN)); // crisp wordmark crossfades in over the particles
      const fadeA = 1 - la;

      if (fadeA > 0.01) {
        ctx.fillStyle = '#fff';

        // Pass 1: pixels in flight, alpha 0.7
        if (t < FLY_END) {
          ctx.globalAlpha = 0.7 * fadeA;
          for (let i = 0; i < N; i++) {
            const k = (t - delay[i]) / FLY_DUR;
            if (k <= 0 || k >= 1) continue;
            const e = easeOutCubic(k); // fast start, soft landing
            const w = Math.sin(Math.PI * k); // curve offset: 0 at launch, 0 on arrival
            const x = sx[i] + (tx[i] - sx[i]) * e + cvx[i] * w;
            const y = sy[i] + (ty[i] - sy[i]) * e + cvy[i] * w;
            const s = sz[i] + (finalSz - sz[i]) * e;
            ctx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
          }
        }

        // Pass 2: landed pixels, alpha 1
        ctx.globalAlpha = fadeA;
        const half = finalSz * 0.5;
        for (let i = 0; i < N; i++) {
          if (t - delay[i] < FLY_DUR) continue;
          ctx.fillRect(tx[i] - half, ty[i] - half, finalSz, finalSz);
        }
      }

      if (la > 0) {
        ctx.globalAlpha = la;
        ctx.drawImage(glow, lx - pad, ly - pad);
      }
    };

    // Pause while the tab is hidden and don't count that time against the timeline
    const onVis = () => {
      if (finished) return;
      if (document.hidden) {
        cancelAnimationFrame(raf);
        hiddenAt = performance.now();
      } else if (hiddenAt) {
        stall += performance.now() - hiddenAt;
        hiddenAt = 0;
        raf = requestAnimationFrame(frame);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    raf = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      finished = true;
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [skip, logoSrc]);

  if (skip || gone) return null;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      onPointerDown={() => { if (!skipAtRef.current) skipAtRef.current = performance.now(); }}
      style={{
        position: 'fixed', inset: 0, height: '100dvh', zIndex: 100000,
        background: '#000', touchAction: 'none', overflow: 'hidden',
      }}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
    </div>
  );
}