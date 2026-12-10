/* Draws the WOWY table (with player headshots) to a PNG. Share it with shareImage from ./lineupImage. */

const W = 800;
const PAD = 24;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const HEAD = 'Rajdhani, system-ui, sans-serif';
// same hues as the on-screen WOWY (Tailwind emerald-400 / rose-400 / zinc-500)
const KIND = { good: '#34d399', bad: '#fb7185', flat: '#71717a' };

/* ── image loading (logo + headshots) ── */
const loadImg = (src, cors) =>
  new Promise(res => {
    const img = new Image();
    if (cors) img.crossOrigin = 'anonymous';   // keeps the canvas exportable; a blocked image just falls back to initials
    img.onload = () => res(img);
    img.onerror = () => res(null);
    img.src = src;
    setTimeout(() => res(null), 3500);
  });

let logoP = null;
const loadLogo = () => (logoP || (logoP = loadImg('/slate-logo.png', false)));
/** Call once on mount so the logo is ready when the camera is tapped. */
export const warmWowyImage = () => { loadLogo(); };

const imgCache = new Map();
const loadHead = url => {
  if (!url) return Promise.resolve(null);
  if (!imgCache.has(url)) imgCache.set(url, loadImg(url, true));
  return imgCache.get(url);
};

function fit(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text.replace(/…$/, '');
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

const initials = name => String(name || '?').slice(0, 2).toUpperCase();

function drawAvatar(ctx, cx, cy, r, { img, name, on, color }) {
  // background + initials fallback
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = on ? `${color}33` : '#18181b';
  ctx.fill();
  ctx.clip();
  if (img) {
    // square crop from the top-center of the headshot (keeps the face)
    const sw = Math.min(img.width, img.height);
    const sx = (img.width - sw) / 2;
    ctx.globalAlpha = on ? 1 : 0.3;
    ctx.drawImage(img, sx, 0, sw, sw, cx - r, cy - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  } else {
    ctx.fillStyle = '#71717a';
    ctx.font = `700 ${Math.round(r * 0.6)}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(initials(name), cx, cy + r * 0.21);
  }
  if (!on) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  ctx.restore();

  // ring
  ctx.beginPath();
  ctx.arc(cx, cy, r + 1, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = on ? color : '#27272a';
  ctx.stroke();

  if (!on) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = `800 ${Math.max(9, Math.round(r * 0.36))}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('OFF', cx, cy + r * 0.13);
  }
  ctx.textAlign = 'left';
}

/**
 * title, subtitle, countText: header strings
 * cols:   ['MIN', 'OFF', ...]                     (labels, in order)
 * sub:    '3P%' | null
 * rows:   [{ players: [{ name, headshot, on }], cells: [{ t, d, k }], subText }]
 *         cell: t = value text, d = delta text ('' for none), k = 'good' | 'bad' | 'flat'
 * onOff:  null | [{ t, k } | null, ...]           (one entry per column)
 * teamColor: hex used for the "on" ring
 * note:   extra footer line (e.g. garbage time excluded) or ''
 */
export async function renderWowyImage({ title, subtitle, countText, cols, sub, rows, onOff, teamColor = '#2563eb', note = '', game = null }) {
  try { await document.fonts?.ready; } catch (e) { /* fonts are optional */ }

  const n = rows[0]?.players.length || 1;
  const AV = n <= 2 ? 48 : n === 3 ? 40 : n === 4 ? 34 : 30;
  const GAP = 10;
  const LW = n * (AV + GAP) + 8;                        // lineup column width
  const statW = Math.min(84, (W - PAD * 2 - LW) / cols.length);
  const ROW_H = AV + 36 + (sub ? 16 : 0);
  const OFF_H = 50;
  const HEAD_H = 180;
  const notes = ['Small numbers compare each row to the team\u2019s overall mark. Green is better, red is worse.',
    'OFF / DEF / NET are points scored / allowed / net per 100 possessions. Possessions estimated from ESPN play-by-play.'];
  if (note) notes.unshift(note);
  const FOOT_H = 28 + notes.length * 18;
  const H = HEAD_H + rows.length * ROW_H + (onOff ? OFF_H : 0) + FOOT_H;

  // load everything up front so the draw below is synchronous
  const [logo, awayL, homeL, ...heads] = await Promise.all([
    loadLogo(),
    loadHead(game?.awayLogo),
    loadHead(game?.homeLogo),
    ...rows.flatMap(r => r.players.map(p => loadHead(p.headshot))),
  ]);

  const scale = Math.min(3, Math.floor(Math.sqrt(15e6 / (W * H)) * 100) / 100);  // stay under mobile canvas limits
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // brand + date
  if (logo) {
    const h = 26;
    ctx.drawImage(logo, PAD, 22, (logo.width / logo.height) * h, h);
  } else {
    ctx.fillStyle = '#fff';
    ctx.font = `800 20px ${HEAD}`;
    ctx.fillText('SLATE', PAD, 42);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#71717a';
  ctx.font = `600 12px ${FONT}`;
  ctx.fillText(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), W - PAD, 40);
  ctx.textAlign = 'left';

  // title block
  ctx.fillStyle = '#fff';
  ctx.font = `800 30px ${HEAD}`;
  ctx.fillText(title, PAD, 86);
  ctx.fillStyle = '#d4d4d8';
  ctx.font = `600 13px ${FONT}`;
  ctx.fillText(fit(ctx, subtitle, W - PAD * 2), PAD, 108);
  if (game) {
    const L = 28;
    const LY = 124;          // logo top
    const BY = LY + 21;      // score baseline
    const fin = !!game.isFinal;
    const a = Number(game.awayScore);
    const h = Number(game.homeScore);
    let x = PAD;
    const logoAt = (img, abbr) => {
      if (img) {
        ctx.drawImage(img, x, LY, L, L);
        x += L + 8;
      } else {
        ctx.fillStyle = '#a1a1aa';
        ctx.font = `700 13px ${FONT}`;
        ctx.fillText(abbr || '', x, BY);
        x += ctx.measureText(abbr || '').width + 8;
      }
    };
    const scoreAt = (v, won, lost) => {
      ctx.fillStyle = won ? '#ffffff' : lost ? '#a1a1aa' : '#e4e4e7';
      ctx.font = `${won ? 800 : lost ? 400 : 600} 24px ${FONT}`;
      ctx.fillText(String(v), x, BY);
      x += ctx.measureText(String(v)).width + 8;
    };
    logoAt(awayL, game.awayAbbr);
    scoreAt(game.awayScore, fin && a > h, fin && a < h);
    ctx.fillStyle = '#52525b';
    ctx.font = `300 24px ${FONT}`;
    ctx.fillText('-', x, BY);
    x += ctx.measureText('-').width + 8;
    scoreAt(game.homeScore, fin && h > a, fin && h < a);
    logoAt(homeL, game.homeAbbr);
    ctx.fillStyle = '#71717a';
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText(fin ? 'FINAL' : 'LIVE', x + 6, BY - 2);
  
  } else {
    ctx.fillStyle = '#71717a';
    ctx.font = `500 12px ${FONT}`;
    ctx.fillText(countText, PAD, 126);
  }

  // column headers
  ctx.font = `600 10px ${FONT}`;
  ctx.fillStyle = '#71717a';
  ctx.fillText('LINEUP', PAD, HEAD_H - 6);
  ctx.textAlign = 'center';
  cols.forEach((l, k) => ctx.fillText(l, PAD + LW + k * statW + statW / 2, HEAD_H - 6));
  ctx.textAlign = 'left';

  // rows
  let hi = 0;
  rows.forEach((r, i) => {
    const y = HEAD_H + i * ROW_H;
    ctx.fillStyle = '#27272a';
    ctx.fillRect(PAD, y, W - PAD * 2, 1);

    // avatars + names
    const avY = y + 10 + AV / 2;
    r.players.forEach((p, k) => {
      const cx = PAD + 4 + k * (AV + GAP) + AV / 2;
      drawAvatar(ctx, cx, avY, AV / 2, { img: heads[hi++], name: p.name, on: p.on, color: teamColor });
      ctx.fillStyle = '#a1a1aa';
      ctx.font = `500 ${n > 3 ? 9 : 10.5}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(fit(ctx, p.name, AV + GAP - 2), cx, avY + AV / 2 + 15);
      ctx.textAlign = 'left';
    });

    // stat cells
    const mid = y + 10 + AV / 2;
    ctx.textAlign = 'center';
    r.cells.forEach((c, k) => {
      const cx = PAD + LW + k * statW + statW / 2;
      ctx.fillStyle = '#f4f4f5';
      ctx.font = `700 15px ${FONT}`;
      ctx.fillText(c.t, cx, mid + (c.d ? -1 : 5));
      if (c.d) {
        ctx.fillStyle = KIND[c.k] || KIND.flat;
        ctx.font = `600 11px ${FONT}`;
        ctx.fillText(c.d, cx, mid + 15);
      }
    });
    if (sub && r.subText != null) {
      const sy = y + 10 + AV + 12;
      ctx.fillStyle = '#71717a';
      ctx.font = `500 11px ${FONT}`;
      ctx.fillText(`${sub}:`, PAD + LW + statW / 2, sy);
      ctx.fillStyle = '#a1a1aa';
      ctx.fillText(r.subText, PAD + LW + statW + statW / 2, sy);
    }
    ctx.textAlign = 'left';
  });

  let y = HEAD_H + rows.length * ROW_H;

  // ON - OFF
  if (onOff) {
    ctx.fillStyle = '#52525b';
    ctx.fillRect(PAD, y, W - PAD * 2, 1);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('ON - OFF', PAD, y + OFF_H / 2 + 5);
    ctx.textAlign = 'center';
    onOff.forEach((c, k) => {
      if (!c) return;
      ctx.fillStyle = KIND[c.k] || KIND.flat;
      ctx.font = `800 15px ${FONT}`;
      ctx.fillText(c.t, PAD + LW + k * statW + statW / 2, y + OFF_H / 2 + 5);
    });
    ctx.textAlign = 'left';
    y += OFF_H;
  }

  // footer
  ctx.fillStyle = '#27272a';
  ctx.fillRect(PAD, y, W - PAD * 2, 1);
  ctx.fillStyle = '#71717a';
  ctx.font = `500 11px ${FONT}`;
  notes.forEach((t, i) => ctx.fillText(t, PAD, y + 24 + i * 18));

  return new Promise((res, rej) => canvas.toBlob(b => (b ? res(b) : rej(new Error('Could not create image'))), 'image/png'));
}