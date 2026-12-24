// The lattice buried under the Reactor's haze: a field of cells with branching arms, and long threads between them.
// It was always there; it is only ever seen while it fires. A firing starts at the core and runs out along the threads.
// Each cell it reaches fires in its turn: light comes down its arms in 420 ms, settles to 62%, holds, and lets go
// over 1.2 s (the castle's lightning keeps the same time). A few cells fire by themselves somewhere else, so it is
// scattered, never a wave or a spiral. A visitor's own marks on the wall are its bright cells.
// Nothing is built until the first firing, and nothing is drawn or kept between firings.

const TAU = Math.PI * 2, HOT = '255,248,236';
const STRIKE = 0.42, SETTLE = 0.18, HOLD = 0.62, HOLD_FOR = 0.5, RELEASE = 1.2, STILL_FOR = 1.6;
const THREAD = 640;                          // how fast light runs along a thread, in px a second
const FADE = [1, 0.8, 0.6, 0.44], WIDTH = [1.15, 0.95, 0.8, 0.7];   // an arm thins and dims as it branches
const ease = t => t * t * (3 - 2 * t), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function rng(seed) { let a = seed >>> 0 || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; }

// How bright a fired thing is, `a` seconds after its light arrived.
function glow(a, still) {
  if (still) return a < STILL_FOR ? HOLD : HOLD * (1 - ease(clamp((a - STILL_FOR) / RELEASE, 0, 1)));
  if (a < STRIKE) return 1;
  if (a < STRIKE + SETTLE) return 1 - (1 - HOLD) * ease((a - STRIKE) / SETTLE);
  if (a < STRIKE + SETTLE + HOLD_FOR) return HOLD;
  return HOLD * (1 - ease(clamp((a - STRIKE - SETTLE - HOLD_FOR) / RELEASE, 0, 1)));
}
const LIFE = STRIKE + SETTLE + HOLD_FOR + RELEASE, STILL_LIFE = STILL_FOR + RELEASE;

export function createLattice({ before, reduced = false, dpr = () => 1, light = () => false, quiet = () => [] }) {
  // Three layers, so a phone only redraws what changed. `deep` is what a firing's light shows of the rest of the lattice:
  // drawn once, then only faded by the browser. `held` is the cells whose light has come all the way down and is now
  // fading: redrawn when one joins them, and a few times a second. `canvas` is the light still moving: every frame.
  const deep = document.createElement('canvas'), dx = deep.getContext('2d'), held = document.createElement('canvas'), hx = held.getContext('2d'), canvas = document.createElement('canvas'), mx = canvas.getContext('2d');
  deep.id = 'lattice-deep'; held.id = 'lattice-held'; canvas.id = 'lattice';
  for (const c of [deep, held, canvas]) { c.setAttribute('aria-hidden', 'true'); c.hidden = true; before.before(c); }
  let W = innerWidth, H = innerHeight, ratio = 1, net = null, live = [], due = [], glimpse = null, fired = 0, cost = 0, tick = 0, shown = '', stale = false, cleared = true, ctx = mx;
  const halos = new Map();

  // The same screen always holds the same lattice: the cells sit on a shaken grid, seeded by the screen's size.
  function build() {
    const lite = light(), rnd = rng(0x9e3779b9 ^ (Math.round(W / 40) * 8191 + Math.round(H / 40))), depth = lite ? 2 : 3;
    const want = clamp(Math.round(W * H / (lite ? 16000 : 9500)), 18, 130), pitch = Math.sqrt(W * H / want);
    const cols = Math.max(2, Math.round(W / pitch)), rows = Math.max(2, Math.round(H / pitch)), cells = [], threads = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const cell = { x: (c + 0.5 + (rnd() - 0.5) * 0.86) * W / cols, y: (r + 0.5 + (rnd() - 0.5) * 0.86) * H / rows, r: 1.3 + rnd() * 1.2, segs: [], tips: [], reach: 0, links: [], whole: new Path2D(), ends: new Path2D() };
      cell.lv = Array.from({ length: depth + 1 }, () => []); cell.paths = cell.lv.map(() => new Path2D());
      const grow = (x, y, a, len, lvl, s0) => {
        // an arm bends a little as it goes, then splits
        const bend = (rnd() - 0.5) * 0.8, a1 = a + bend * 0.5, a2 = a + bend, h = len / 2;
        const mx = x + Math.cos(a1) * h, my = y + Math.sin(a1) * h, ex = mx + Math.cos(a2) * h, ey = my + Math.sin(a2) * h;
        const one = [x, y, mx, my, s0, h], two = [mx, my, ex, ey, s0 + h, h];
        cell.segs.push(one, two); cell.lv[lvl].push(one, two);
        for (const p of [cell.paths[lvl], cell.whole]) { p.moveTo(x, y); p.lineTo(mx, my); p.lineTo(ex, ey); }
        cell.reach = Math.max(cell.reach, s0 + len);
        if (lvl >= depth) { cell.tips.push([ex, ey, s0 + len]); cell.ends.rect(ex - 0.8, ey - 0.8, 1.6, 1.6); return; }
        const n = rnd() < 0.2 ? 3 : 2, spread = 0.36 + rnd() * 0.42;
        for (let i = 0; i < n; i++) grow(ex, ey, a2 + (i - (n - 1) / 2) * spread * 2 / (n - 1) + (rnd() - 0.5) * 0.3, len * (0.58 + rnd() * 0.16), lvl + 1, s0 + len);
      };
      const arms = 3 + Math.floor(rnd() * 3), turn = rnd() * TAU;
      for (let k = 0; k < arms; k++) grow(cell.x, cell.y, turn + k * TAU / arms + (rnd() - 0.5) * 0.7, pitch * (0.3 + rnd() * 0.22), 0, 0);
      cells.push(cell);
    }
    // threads: every cell reaches for its nearest few, on a slow curve
    const joined = new Set(), measure = p => { const at = [0]; for (let k = 1; k < p.length; k++) at.push(at[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])); return at; };
    cells.forEach((a, i) => {
      const nearest = cells.map((b, j) => [j, (a.x - b.x) ** 2 + (a.y - b.y) ** 2]).filter(e => e[0] !== i).sort((p, q) => p[1] - q[1]).slice(0, 3);
      for (const [j] of nearest) {
        const key = i < j ? `${i},${j}` : `${j},${i}`; if (joined.has(key)) continue; joined.add(key);
        const b = cells[j], ax = b.x - a.x, ay = b.y - a.y, d = Math.hypot(ax, ay) || 1, sag = (rnd() - 0.5) * 0.44 * d, cx = (a.x + b.x) / 2 - ay / d * sag, cy = (a.y + b.y) / 2 + ax / d * sag;
        const pts = [], path = new Path2D();
        for (let k = 0; k <= 10; k++) { const t = k / 10, u = 1 - t, px = u * u * a.x + 2 * u * t * cx + t * t * b.x, py = u * u * a.y + 2 * u * t * cy + t * t * b.y; pts.push([px, py]); if (k) path.lineTo(px, py); else path.moveTo(px, py); }
        const back = pts.slice().reverse(), at = measure(pts);
        a.links.push({ to: j, pts, at, len: at[10], path }); b.links.push({ to: i, pts: back, at: measure(back), len: at[10], path });
        threads.push({ x: cx, y: cy, path });
      }
    });
    net = { cells, threads, depth };
  }

  function halo(rgb) {
    let c = halos.get(rgb); if (c) return c;
    c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},0.9)`); g.addColorStop(0.25, `rgba(${rgb},0.3)`); g.addColorStop(1, `rgba(${rgb},0)`);
    x.fillStyle = g; x.fillRect(0, 0, 64, 64); halos.set(rgb, c); return c;
  }
  function wake() {
    const r = Math.min(dpr(), 2), w = Math.round(W * r), h = Math.round(H * r);
    if (canvas.width !== w || canvas.height !== h || r !== ratio) { ratio = r; for (const c of [canvas, held]) { c.width = w; c.height = h; } stale = true; }
    canvas.hidden = held.hidden = false;
  }
  function sleep() { live = []; due = []; glimpse = null; shown = ''; cleared = true; for (const c of [canvas, held, deep]) { c.hidden = true; c.width = c.height = 0; } }

  // By the light of a firing, a little of everything else that is down there.
  function show(x, y, R, color, until, now) {
    const x0 = Math.floor(clamp(x - R, 0, W)), y0 = Math.floor(clamp(y - R, 0, H)), w = Math.ceil(clamp(x + R, 0, W)) - x0, h = Math.ceil(clamp(y + R, 0, H)) - y0;
    if (w < 8 || h < 8) return;
    const r = Math.min(ratio, 1.5);
    deep.width = Math.round(w * r); deep.height = Math.round(h * r);
    deep.style.left = `${x0}px`; deep.style.top = `${y0}px`; deep.style.width = `${w}px`; deep.style.height = `${h}px`;
    dx.setTransform(r, 0, 0, r, -x0 * r, -y0 * r);
    const grad = dx.createRadialGradient(x, y, 0, x, y, R);
    grad.addColorStop(0, `rgba(${color},0.24)`); grad.addColorStop(0.55, `rgba(${color},0.11)`); grad.addColorStop(1, `rgba(${color},0)`);
    dx.strokeStyle = grad; dx.lineWidth = 0.65; dx.lineCap = 'round';
    for (const c of net.cells) if (Math.hypot(c.x - x, c.y - y) < R + c.reach) dx.stroke(c.whole);
    for (const t of net.threads) if (Math.hypot(t.x - x, t.y - y) < R) dx.stroke(t.path);
    dx.globalCompositeOperation = 'destination-out'; dx.fillStyle = 'rgba(0,0,0,0.9)';
    for (const q of quiet()) dx.fillRect(q.left - 8, q.top - 6, q.width + 16, q.height + 12);
    dx.globalCompositeOperation = 'source-over';
    glimpse = { t0: glimpse ? glimpse.t0 : now, until }; deep.hidden = false;
  }

  // Set it off at (x, y) in the glyph's colour. `gens` is how many cells deep it may run, `singles` how many fire alone
  // elsewhere, `marks` the visitor's own marks ({ id, x, y, rgb, fresh, trace }): each one lights when the cell beside it does.
  function fire({ x, y, rgb, gens = 2, singles = 0, marks = [], now }) {
    if (!net) build();
    wake();
    const cells = net.cells, lite = light(), color = rgb.join(','), still = reduced;
    // cells and marks already lit by a firing that is still going: a new firing passes through them, never lights them twice
    const busy = new Set(); for (const it of [...live, ...due]) busy.add(it.cell || (it.mark && it.mark.id));
    const cap = Math.max(2, clamp(Math.round(cells.length * (0.16 + 0.07 * gens)), 5, lite ? 10 : 30) - [...busy].filter(b => b && b.segs).length);
    const near = (px, py) => { let best = 0, d = Infinity; cells.forEach((c, i) => { const q = (c.x - px) ** 2 + (c.y - py) ** 2; if (q < d) { d = q; best = i; } }); return best; };
    const hang = new Map(); for (const m of marks) { const i = near(m.x, m.y); if (!hang.has(i)) hang.set(i, []); hang.get(i).push(m); }
    const claimed = new Set(), lit = new Set(); let last = now;
    let fresh = 0;
    const emit = (i, t, from) => {
      claimed.add(i); if (busy.has(cells[i])) return;
      fresh++; t = still ? now : t; last = Math.max(last, t);
      due.push({ t, cell: cells[i], rgb: color, still });
      if (from && !still) due.push({ t: from.t0, thread: from.l, rgb: color });
      for (const m of hang.get(i) || []) if (!busy.has(m.id)) { lit.add(m); due.push({ t: still ? now : t + 0.12 + Math.random() * 0.12, mark: m, still }); }
    };
    // nearest light first, so each cell is reached by the shortest way to it
    const open = [{ i: near(x, y), t: now, gen: 0, from: null }];
    while (open.length && fresh < cap && claimed.size < cells.length) {
      open.sort((a, b) => b.t - a.t); const n = open.pop();
      if (claimed.has(n.i)) continue;
      emit(n.i, n.t, n.from);
      if (n.gen >= gens) continue;
      const p = 0.84 * Math.pow(0.87, n.gen);
      for (const l of cells[n.i].links) if (!claimed.has(l.to) && Math.random() < p) open.push({ i: l.to, t: n.t + STRIKE * 0.45 + l.len / THREAD, gen: n.gen + 1, from: { l, t0: n.t + STRIKE * 0.3 } });
    }
    for (let s = 0; s < singles && fresh < cap + 3; s++) {
      const i = Math.floor(Math.random() * cells.length); if (claimed.has(i)) continue;
      const t = now + 0.25 + Math.random() * 1.3; emit(i, t, null);
      const l = cells[i].links[Math.floor(Math.random() * cells[i].links.length)];
      if (l && !claimed.has(l.to) && Math.random() < 0.4) emit(l.to, t + STRIKE * 0.45 + l.len / THREAD, { l, t0: t + STRIKE * 0.3 });
    }
    // the mark this firing just left always lights, wherever on the wall it landed
    for (const m of marks) if (m.fresh && !lit.has(m) && !busy.has(m.id)) due.push({ t: still ? now : now + 0.3, mark: m, still });
    if (!lite) show(x, y, 150 + gens * 85, color, Math.max(glimpse ? glimpse.until : 0, last + STRIKE + (still ? STILL_FOR : SETTLE + HOLD_FOR)), now);
  }

  // Part of a path, from its start as far as `front` px along it; with `tail`, only the last `tail` px of that.
  function along(pts, at, front, tail = Infinity) {
    const from = Math.max(0, front - tail); let moved = false;
    for (let k = 1; k < pts.length; k++) {
      if (at[k] <= from) continue;
      const a = pts[k - 1], b = pts[k], span = at[k] - at[k - 1] || 1, k0 = clamp((from - at[k - 1]) / span, 0, 1), k1 = clamp((front - at[k - 1]) / span, 0, 1);
      if (!moved) { ctx.moveTo(a[0] + (b[0] - a[0]) * k0, a[1] + (b[1] - a[1]) * k0); moved = true; }
      ctx.lineTo(a[0] + (b[0] - a[0]) * k1, a[1] + (b[1] - a[1]) * k1);
      if (at[k] >= front) break;
    }
  }

  // Has this one's light finished arriving? From then on it only fades, and it is drawn with the others that are fading.
  const landed = (it, now) => it.still || it.mark || now - it.t >= (it.thread ? it.thread.len / THREAD : STRIKE);
  function draw(layer, now) {
    const settled = layer === hx; ctx = layer;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter'; ctx.lineCap = 'butt'; ctx.lineJoin = 'miter';
    for (const it of live) {
      if (Boolean(it.down) !== settled) continue;
      const a = now - it.t;
      if (it.thread) {
        const l = it.thread, T = l.len / THREAD, g = a < T ? 1 : glow(a - T + STRIKE, false);
        ctx.strokeStyle = `rgba(${it.rgb},${(g * 0.7).toFixed(3)})`; ctx.lineWidth = 0.9;
        if (a >= T) { ctx.stroke(l.path); continue; }
        ctx.beginPath(); along(l.pts, l.at, a * THREAD); ctx.stroke();
        ctx.beginPath(); along(l.pts, l.at, a * THREAD, 44); ctx.strokeStyle = `rgba(${HOT},0.9)`; ctx.lineWidth = 1.2; ctx.stroke();
        continue;
      }
      if (it.mark) {
        const m = it.mark, g = it.still ? glow(a, true) : a < 0.18 ? ease(a / 0.18) : glow(a - 0.18 + STRIKE, false), c = m.rgb.join(',');
        it.tree ||= m.trace(); ctx.strokeStyle = `rgba(${c},${(g * 0.9).toFixed(3)})`; ctx.lineWidth = 1.1; ctx.stroke(it.tree);
        ctx.globalAlpha = g * 0.75; ctx.drawImage(halo(c), m.x - 18, m.y - 18, 36, 36); ctx.globalAlpha = 1;
        ctx.fillStyle = `rgba(${HOT},${g.toFixed(3)})`; ctx.beginPath(); ctx.arc(m.x, m.y, 2.1, 0, TAU); ctx.fill();
        continue;
      }
      const c = it.cell, g = glow(a, it.still), struck = it.still || a >= STRIKE, f = struck ? c.reach : a / STRIKE * c.reach;
      for (let lvl = 0; lvl <= net.depth; lvl++) {
        ctx.strokeStyle = `rgba(${it.rgb},${(g * FADE[lvl]).toFixed(3)})`; ctx.lineWidth = WIDTH[lvl];
        if (struck) { ctx.stroke(c.paths[lvl]); continue; }   // once the light is all the way down, an arm is one drawn shape
        ctx.beginPath();
        for (const s of c.lv[lvl]) if (s[4] < f) { const k = Math.min(1, (f - s[4]) / s[5]); ctx.moveTo(s[0], s[1]); ctx.lineTo(s[0] + (s[2] - s[0]) * k, s[1] + (s[3] - s[1]) * k); }
        ctx.stroke();
      }
      ctx.fillStyle = `rgba(${it.rgb},${(g * 0.9).toFixed(3)})`;
      if (struck) ctx.fill(c.ends);
      else {
        ctx.beginPath(); for (const t of c.tips) if (t[2] <= f) ctx.rect(t[0] - 0.8, t[1] - 0.8, 1.6, 1.6); ctx.fill();
        // the front of the light is white-hot
        const tail = c.reach * 0.15; ctx.beginPath();
        for (const s of c.segs) { const from = Math.max(s[4], f - tail), to = Math.min(s[4] + s[5], f); if (to > from) { const k0 = (from - s[4]) / s[5], k1 = (to - s[4]) / s[5]; ctx.moveTo(s[0] + (s[2] - s[0]) * k0, s[1] + (s[3] - s[1]) * k0); ctx.lineTo(s[0] + (s[2] - s[0]) * k1, s[1] + (s[3] - s[1]) * k1); } }
        ctx.strokeStyle = `rgba(${HOT},0.8)`; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.globalAlpha = g * 0.6; ctx.drawImage(halo(it.rgb), c.x - 15, c.y - 15, 30, 30); ctx.globalAlpha = 1;
      const flash = !it.still && a < 0.16;
      ctx.fillStyle = flash ? `rgba(${HOT},1)` : `rgba(${it.rgb},${g.toFixed(3)})`; ctx.beginPath(); ctx.arc(c.x, c.y, c.r * (flash ? 1.5 : 1), 0, TAU); ctx.fill();
    }
    // the page's words keep clear ground: no light behind them
    const q = quiet();
    if (q.length) { ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,0.88)'; for (const r of q) ctx.fillRect(r.left - 8, r.top - 6, r.width + 16, r.height + 12); }
  }

  const life = it => it.thread ? it.thread.len / THREAD + SETTLE + HOLD_FOR + RELEASE : it.still ? STILL_LIFE : it.mark ? LIFE - STRIKE + 0.18 : LIFE;
  return {
    fire,
    step(now) {
      if (!live.length && !due.length && !glimpse) return;
      const c0 = performance.now();
      if (Math.min(dpr(), 2) !== ratio) wake();
      for (let k = due.length - 1; k >= 0; k--) if (due[k].t <= now) { live.push(due[k]); if (due[k].cell) fired++; due.splice(k, 1); }
      if (glimpse) {
        const g = now > glimpse.until + RELEASE ? -1 : ease(clamp((now - glimpse.t0) / 0.5, 0, 1)) * (now > glimpse.until ? 1 - ease(clamp((now - glimpse.until) / RELEASE, 0, 1)) : 1);
        if (g < 0) { glimpse = null; deep.hidden = true; } else { const o = g.toFixed(2); if (o !== shown) { shown = o; deep.style.opacity = o; } }
      }
      // the fading ones, on a steady beat: every fourth frame the cells whose light has landed since join them
      if (stale || ++tick % 4 === 0) { for (const it of live) if (!it.down && landed(it, now)) it.down = true; draw(hx, now); stale = false; }
      // the moving light, every frame while there is any
      if (live.some(it => !it.down)) { draw(mx, now); cleared = false; }
      else if (!cleared) { mx.setTransform(1, 0, 0, 1, 0, 0); mx.clearRect(0, 0, canvas.width, canvas.height); cleared = true; }
      live = live.filter(it => now - it.t < life(it));
      cost += (performance.now() - c0 - cost) * 0.1;
      if (!live.length && !due.length && !glimpse) sleep();
    },
    // a new screen size is a new lattice; a sharper or lighter canvas alone just redraws at the new size
    resize() { if (innerWidth === W && innerHeight === H) return; W = innerWidth; H = innerHeight; net = null; if (!canvas.hidden || !deep.hidden) sleep(); },
    layers: () => ({ moving: !cleared, held: live.filter(it => it.down).length }),
    state: () => ({ built: Boolean(net), cells: net ? net.cells.length : 0, live: live.length, due: due.length, fired, shown: !canvas.hidden, cost: +cost.toFixed(2) }),
  };
}
