// Lightning in the castle sky, the same family as rg4o's: weather, not a loop. On its own it strikes 45 to 215 s
// apart, never stacked, never while the castle moves, behind the sheet, in a hidden tab or with reduced motion.
// Two in five come all the way down out of the sky; the rest crawl along the cobalt band and only light up.
// Pressing play strikes once (420 ms), holds at 62% and lets go over 1.2 s. Only the line lights: the screen
// never flashes. Each strike grows a fresh bolt (midpoint displacement, a few forks) and paints it once into its
// own picture; frames only reveal it top-down and fade it, so between strikes it costs nothing.

const rand = (a, b) => a + Math.random() * (b - a);
const ease = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// Midpoint displacement that calms down at each finer level: long legs with sharp corners, not fractal fuzz.
function grow(x0, y0, x1, y1, rough, depth) {
  let pts = [[x0, y0], [x1, y1]];
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]], r = rough * 0.72 ** d;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], len = Math.hypot(bx - ax, by - ay) || 1, off = (Math.random() - 0.5) * len * r;
      next.push([(ax + bx) / 2 - (by - ay) / len * off, (ay + by) / 2 + (bx - ax) / len * off], pts[i]);
    }
    pts = next;
  }
  return pts;
}

// The idle strike, as in the app: up fast, down slow (squared), peak 50-80% coming down, 30-46% lighting up.
function idleEnvelope(down) {
  const ms = (down ? 1500 : 1100) + rand(0, 900), up = (down ? 260 : 190) / ms, peak = down ? rand(0.5, 0.8) : rand(0.3, 0.46);
  return t => {
    const u = t / ms;
    if (u >= 1) return null;
    let k = u < up ? u / up : 1 - (u - up) / (1 - up);
    if (u >= up) k *= k;
    return { lit: peak * k, drawn: down ? Math.min(1, u / up) : 1 };
  };
}

// The play strike: comes down in 420 ms, settles to 62% and holds, then lets go over 1.2 s.
function playEnvelope() {
  const STRIKE = 420, SETTLE = 180, HOLD = 900, RELEASE = 1200;
  return t => {
    if (t < STRIKE) return { lit: ease(t / STRIKE * 1.6), drawn: t / STRIKE };
    if (t < STRIKE + SETTLE) return { lit: 1 - 0.38 * ease((t - STRIKE) / SETTLE), drawn: 1 };
    if (t < STRIKE + SETTLE + HOLD) return { lit: 0.62, drawn: 1 };
    const u = (t - STRIKE - SETTLE - HOLD) / RELEASE;
    return u >= 1 ? null : { lit: 0.62 * (1 - ease(u)), drawn: 1 };
  };
}

export function createLightning({ before, reduced = false, busy = () => false }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'field-bolt'; canvas.setAttribute('aria-hidden', 'true');
  before.before(canvas);
  const ctx = canvas.getContext('2d');
  let anim = null, timer = 0, paintMs = 0;
  const ready = new Map();   // one bolt painted ahead for each kind (comes down / lights up), so a strike never waits on paint
  const later = f => (window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 300));
  // The halo takes the castle's accent. Reading a computed style makes the browser restyle the whole page right then,
  // so it's read once per polarity (the only thing that changes it) and kept.
  const accents = new Map();
  const accentNow = () => { const pol = document.body.dataset.polarity || ''; if (!accents.has(pol)) accents.set(pol, getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#a99bff'); return accents.get(pol); };

  // A fresh bolt in its own picture (1.5x pixels at most: it's glow). Returns the picture and the span it covers.
  function paint(down) {
    const W = innerWidth, H = innerHeight, dpr = Math.min(1.5, devicePixelRatio || 1), accent = accentNow();
    const t0 = performance.now();
    const art = document.createElement('canvas'); art.width = Math.round(W * dpr); art.height = Math.round(H * dpr);
    const actx = art.getContext('2d');
    // The glow is painted at a quarter of the size and stretched up (stretching is a free blur); only the sharp
    // core is drawn at full detail. Keeps a paint to a few ms even on a slow phone.
    const glow = document.createElement('canvas'); glow.width = Math.ceil(W / 4); glow.height = Math.ceil(H / 4);
    const gctx = glow.getContext('2d');
    gctx.setTransform(0.25, 0, 0, 0.25, 0, 0);
    actx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const c of [actx, gctx]) c.lineJoin = c.lineCap = 'round';

    let main;
    if (down) {
      const x0 = rand(0.18, 0.82) * W;
      main = grow(x0, -0.02 * H, x0 + rand(-0.22, 0.22) * W, rand(0.5, 0.72) * H, 0.8, 7);
    } else {
      const y = rand(0.06, 0.24) * H, xa = rand(0.08, 0.5) * W, xb = Math.min(0.95 * W, Math.max(0.05 * W, xa + (Math.random() < 0.5 ? -1 : 1) * rand(0.3, 0.5) * W));
      main = grow(xa, y, xb, y + rand(-0.05, 0.08) * H, 0.7, 6);
    }
    const span = Math.hypot(main.at(-1)[0] - main[0][0], main.at(-1)[1] - main[0][1]);
    const forks = [];
    for (let n = down ? Math.floor(rand(2, 5)) : Math.floor(rand(1, 4)); n > 0; n--) {
      const i = Math.floor(rand(0.15, 0.7) * main.length), [px, py] = main[i], [qx, qy] = main[Math.min(main.length - 1, i + 4)];
      const dir = Math.atan2(qy - py, qx - px) + (Math.random() < 0.5 ? -1 : 1) * rand(0.45, 0.95), len = rand(0.12, 0.3) * span;
      forks.push(grow(px, py, px + Math.cos(dir) * len, py + Math.sin(dir) * len, 0.8, 5));
    }

    const stroke = (c, pts, w, a, blur, color) => {
      c.globalAlpha = a; c.lineWidth = w; c.strokeStyle = color;
      c.shadowBlur = blur; c.shadowColor = color;
      c.beginPath(); c.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
      c.stroke();
    };
    const lines = [...forks.map(f => [f, 0.55]), [main, 1]];
    for (const [pts, k] of lines) {
      stroke(gctx, pts, 46 * k, 0.07 * k, 4, accent);   // the sky around it, lit from inside (never a flash)
      stroke(gctx, pts, 16 * k, 0.26 * k, 2, accent);
    }
    actx.save(); actx.setTransform(1, 0, 0, 1, 0, 0); actx.imageSmoothingQuality = 'high';
    actx.drawImage(glow, 0, 0, art.width, art.height); actx.restore();
    for (const [pts, k] of lines) {
      stroke(actx, pts, 5 * k, 0.65 * k, 0, '#dfe6ff');
      stroke(actx, pts, 2.2 * k, k, 0, '#ffffff');
    }
    paintMs = performance.now() - t0;
    const ys = [...main, ...forks.flat()].map(p => p[1]);
    return { art, dpr, W, H, accent, y0: Math.min(...ys), y1: Math.max(...ys) };
  }
  function prepare(down) { if (!reduced) later(() => { if (!ready.get(down)) ready.set(down, paint(down)); }); }
  function take(down) {
    const b = ready.get(down);
    ready.delete(down); prepare(down);
    return b && b.W === innerWidth && b.H === innerHeight && b.accent === accentNow() ? b : paint(down);
  }

  function frame(now) {
    if (!anim) return;
    const s = anim.step(now - anim.t0), b = anim.b;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!s) { anim = null; return; }
    ctx.globalAlpha = Math.max(0, Math.min(1, s.lit));
    if (s.drawn < 1) {
      // Comes down top first; the leading edge fades in over 70 px instead of a hard line.
      const cut = (b.y0 + (b.y1 - b.y0) * s.drawn) * b.dpr, soft = 70 * b.dpr;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, canvas.width, cut + soft); ctx.clip(); ctx.drawImage(b.art, 0, 0);
      const g = ctx.createLinearGradient(0, cut, 0, cut + soft); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(0, cut, canvas.width, soft);
      ctx.restore();
    } else ctx.drawImage(b.art, 0, 0);
    requestAnimationFrame(frame);
  }

  function start(step, down) {
    if (reduced || anim) return false;
    const b = take(down);
    if (canvas.width !== b.art.width || canvas.height !== b.art.height) { canvas.width = b.art.width; canvas.height = b.art.height; }
    anim = { step, t0: performance.now(), b };
    requestAnimationFrame(frame);
    return true;
  }

  function soon() { clearTimeout(timer); timer = setTimeout(idle, rand(45000, 215000)); }
  function idle() {
    soon();
    if (document.hidden || busy()) return;
    const down = Math.random() < 0.4;
    start(idleEnvelope(down), down);
  }
  if (!reduced) { soon(); prepare(true); prepare(false); }

  return {
    strike: () => start(playEnvelope(), true),
    test: kind => start(kind === 'play' ? playEnvelope() : idleEnvelope(kind === 'down'), kind !== 'line'),
    busy: () => Boolean(anim),
    paintMs: () => +paintMs.toFixed(1),
  };
}
