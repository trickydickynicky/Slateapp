import React, { useEffect, useRef, useState } from 'react';

/*
  Particle splash intro. Plain canvas, one rAF loop, typed arrays, no React state per frame.
  Timeline (seconds): swirl 0-1.4, converge 1.4-2.2, hold 2.2-2.6, fade 2.6-3.1.
  Mount it as a sibling overlay: the app renders and fetches behind it from the first frame.
*/

const SEEN_KEY = 'slate_splash_seen';
const PARTICLES = 4000;       // try 6000 for a denser dust
const STEP = 2;               // wordmark sampling grid in CSS px (smaller = denser, crisper)
const T_SWIRL = 1.4;
const T_CONVERGE = 2.2;
const T_HOLD = 2.6;
const T_END = 3.1;
const R_IN = 0.4, R_HOLD = 0.9, R_END = 1.3; // reduced-motion timeline: wordmark fade-in, hold, fade-out
const WARM = [[255, 138, 31], [255, 179, 71], [255, 210, 122]]; // #FF8A1F #FFB347 #FFD27A

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeInOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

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
    const cx = cw / 2, cy = ch / 2;
    const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ---- particle state (device pixels) ---- */
    const N = reduced ? 0 : PARTICLES;
    const a0 = new Float32Array(N), r0 = new Float32Array(N), spin = new Float32Array(N);
    const sz = new Float32Array(N), delay = new Float32Array(N);
    const sx = new Float32Array(N), sy = new Float32Array(N); // where each particle is when the swirl ends
    const tx = new Float32Array(N), ty = new Float32Array(N); // wordmark targets
    const out = new Float32Array(2);
    const maxR = 0.3 * Math.hypot(cw, ch);

    // Spiral: inner particles rotate faster than outer ones, radius shrinks to 12% of its start
    const swirl = (i, t) => {
      const p = clamp01(t / T_SWIRL);
      const k = p * p * (3 - 2 * p);
      const a = a0[i] + spin[i] * t * (1 + 0.8 * p);
      const r = r0[i] * (1 - 0.88 * k);
      out[0] = cx + Math.cos(a) * r;
      out[1] = cy + Math.sin(a) * r;
    };

    for (let i = 0; i < N; i++) {
      const rn = 0.12 + 0.88 * Math.pow(Math.random(), 0.6);
      r0[i] = rn * maxR;
      a0[i] = Math.random() * Math.PI * 2;
      spin[i] = 2.2 * (1.2 - 0.8 * rn) + Math.random() * 0.3;
      sz[i] = (0.7 + Math.random() * Math.random() * 1.6) * dpr;
      delay[i] = Math.random() * 0.3;
      swirl(i, T_SWIRL);
      sx[i] = out[0];
      sy[i] = out[1];
    }

    /* ---- wordmark: draw the logo PNG offscreen, sample alpha for targets ---- */
    const step = Math.max(2, Math.round(STEP * dpr));
    const finalSz = step * 0.95;
    const pad = Math.round(40 * dpr);
    let ready = false, glow = null, flashGrad = null, flashR = 0, lx = 0, ly = 0;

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
      for (let i = 0; i < N; i++) { // more particles than targets: reuse, with sub-step jitter to fill the strokes
        const j = order[i % n];
        tx[i] = lx + s.xs[j] + (Math.random() - 0.5) * step;
        ty[i] = ly + s.ys[j] + (Math.random() - 0.5) * step;
      }
      glow = buildGlow(cv);
      flashR = cv.width * 0.5;
      flashGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, flashR);
      flashGrad.addColorStop(0, 'rgba(255,244,214,1)');
      flashGrad.addColorStop(0.4, 'rgba(255,200,120,0.5)');
      flashGrad.addColorStop(1, 'rgba(255,160,60,0)');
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
      let t = (now - t0 - stall) / 1000;
      // If the logo hasn't loaded by the time the swirl ends, keep swirling instead of jumping
      const gate = reduced ? 0 : T_SWIRL;
      if (!ready && t > gate) { stall += (t - gate) * 1000; t = gate; }
      if (t < 0) t = 0;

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

      if (reduced) {
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, cw, ch);
        if (ready) {
          ctx.globalAlpha = clamp01(t / R_IN);
          ctx.drawImage(glow, lx - pad, ly - pad);
        }
        return;
      }

      // Trails while particles move, hard clear once they've landed
      ctx.globalCompositeOperation = 'source-over';
      if (ready && t >= T_CONVERGE) {
        ctx.clearRect(0, 0, cw, ch);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.fillRect(0, 0, cw, ch);
      }
      ctx.globalCompositeOperation = 'lighter';

      const inSwirl = !ready || t < T_SWIRL;
      const la = ready ? clamp01((t - 2.0) / 0.25) : 0; // crisp wordmark crossfades in over the particles
      const q = inSwirl ? 0 : clamp01((t - T_SWIRL) / (T_CONVERGE - T_SWIRL));
      const cp = easeInOutCubic(q); // orange -> white
      let alpha;
      if (inSwirl) { const p = clamp01(t / T_SWIRL); alpha = 0.3 + 0.7 * p * p; } // brighten as they tighten
      else alpha = 1 - la;

      if (alpha > 0.01) {
        ctx.globalAlpha = alpha;
        const per = Math.ceil(N / 3);
        for (let b = 0; b < 3; b++) {
          const c = WARM[b];
          ctx.fillStyle = `rgb(${(c[0] + (255 - c[0]) * cp) | 0},${(c[1] + (255 - c[1]) * cp) | 0},${(c[2] + (255 - c[2]) * cp) | 0})`;
          const end = Math.min(N, (b + 1) * per);
          for (let i = b * per; i < end; i++) {
            let x, y, s = sz[i];
            if (inSwirl) {
              swirl(i, t);
              x = out[0]; y = out[1];
            } else if (q < 1) {
              const e = easeInOutCubic(clamp01((q - delay[i]) / 0.7));
              x = sx[i] + (tx[i] - sx[i]) * e;
              y = sy[i] + (ty[i] - sy[i]) * e;
              s = s + (finalSz - s) * e;
            } else {
              x = tx[i]; y = ty[i]; s = finalSz;
            }
            ctx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
          }
        }
      }

      if (ready && t > 1.95 && t < 2.3) { // flash just before the letters resolve
        ctx.globalAlpha = 0.9 * Math.sin(clamp01((t - 1.95) / 0.35) * Math.PI);
        ctx.fillStyle = flashGrad;
        ctx.fillRect(cx - flashR, cy - flashR, flashR * 2, flashR * 2);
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