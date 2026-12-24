import { createPace } from '../pace.js';
import { skyAt } from '../sky.js';
import { createLattice } from './lattice.js';
const GLYPHS = ['♇', '☍', '❖'];
const STORE = '4os-castle:reactor:v1';
const MAX_PULSES = 120, ANSWER_MAX = 6000, WORDS_MAX = 4000;
const GROW = 22, DEPTH = 6;
const BASE = { '♇': 1.9, '☍': 2.5, '❖': 3.3 };
const COLOR = { '♇': [205, 184, 242], '☍': [241, 203, 150], '❖': [140, 200, 240] };
const SHADOW = [90, 82, 184];
const TAU = Math.PI * 2;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const PHONE = matchMedia('(max-width: 860px)');
const $ = id => document.getElementById(id);
const els = {
  words: $('words'), model: $('model'), state: $('engine-state'), stop: $('stop'), field: $('field'), core: $('core'), selfLine: $('self-line'),
  answer: $('answer'), from: $('answer-from'), text: $('answer-text'), sent: $('sent'), sentSummary: $('sent-summary'),
  sentText: $('sent-text'), pulses: $('pulses'), up: $('pulse-up'), down: $('pulse-down'), at: $('pulse-at'),
};
const buttons = Object.fromEntries([...document.querySelectorAll('.glyph')].map(b => [b.dataset.glyph, b]));

for (const [g, b] of Object.entries(buttons)) b.querySelector('.g')?.setAttribute('data-g', g);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const valid = p => p && GLYPHS.includes(p.glyph) && typeof p.words === 'string' && typeof p.answer === 'string' && Number.isFinite(p.t);
function load() {
  const out = { pulses: [], model: '', watched: 0, draft: '' };
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    if (Array.isArray(s.pulses)) out.pulses = s.pulses.filter(valid).slice(-MAX_PULSES);
    if (typeof s.model === 'string') out.model = s.model;
    if (Number.isFinite(s.watched) && s.watched >= 0) out.watched = s.watched;
    if (typeof s.draft === 'string') out.draft = s.draft.slice(0, WORDS_MAX);
  } catch {   }
  return out;
}
const mem = load();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(mem)); } catch {   } };
let saveTimer = 0;
const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); };
addEventListener('pagehide', save);

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0 || 1; return () => { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; }; }

const ground = $('ground'), storm = $('storm');
const gx = ground.getContext('2d'), sx = storm.getContext('2d');

const REACTOR_CAPS = [2, 1.5, 1.25, 1];
const pace = createPace({ page: 'reactor', sharpFrom: REACTOR_CAPS[0], onChange: () => { DPR = pace.ratio(REACTOR_CAPS); clearSprites(); measure(); } });
let DPR = pace.ratio(REACTOR_CAPS);
const TEX = 12;
const tex = document.createElement('canvas'), tx = tex.getContext('2d');

tex.id = 'haze'; tex.setAttribute('aria-hidden', 'true'); ground.before(tex);

const glowEl = document.createElement('div'), emberEl = document.createElement('div');
glowEl.id = 'glow'; emberEl.id = 'ember'; glowEl.setAttribute('aria-hidden', 'true'); emberEl.setAttribute('aria-hidden', 'true');
ground.before(glowEl); ground.after(emberEl);
// The lattice lies between the haze and the wall, under the letters and the words.
const lattice = createLattice({ before: ground, reduced, dpr: () => DPR, light: () => pace.level >= 2, quiet: () => quiet });
const EMBER_BOX = 300;
const drawn = { glowColor: '', glowAt: '', glowA: '', emberHeat: -1, emberT: '', emberOn: null };
const wall = document.createElement('canvas'), wx = wall.getContext('2d');
const settled = document.createElement('canvas'), stx = settled.getContext('2d');
let W = 0, H = 0, TW = 0, TH = 0, img = null, sky = new Float32Array(0);
let core = { x: 0, y: 0, r: 80 }, wordsBox = null, quiet = [], fieldLeft = 0;
const buttonAt = {};
let needMeasure = true, settledDirty = true, wallDirty = true, groundDirty = true;

function measure() {
  W = innerWidth; H = innerHeight;
  for (const c of [ground, storm, wall, settled]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
  for (const x of [gx, sx, wx, stx]) x.setTransform(DPR, 0, 0, DPR, 0, 0);
  TW = Math.ceil(W / TEX) + 1; TH = Math.ceil(H / TEX) + 1; tex.width = TW; tex.height = TH; img = tx.createImageData(TW, TH);
  // The Parrish sky lives in the haze: one colour per cell, worked out once per size.
  sky = new Float32Array(TW * TH * 3);
  for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) sky.set(skyAt(i / (TW - 1), j / (TH - 1)), (j * TW + i) * 3);
  tex.style.width = `${W + TEX}px`; tex.style.height = `${H + TEX}px`;
  settledDirty = wallDirty = groundDirty = true; needMeasure = true;
  lattice.resize();
}
function measureBoxes() {
  const c = els.core.getBoundingClientRect();
  const before = core;
  core = { x: c.left + c.width / 2, y: c.top + c.height / 2, r: clamp(Math.min(c.width, c.height) * 0.42, 50, 260) };

  const mx = core.x - before.x, my = core.y - before.y;
  if (before.r && (Math.abs(mx) > 0.5 || Math.abs(my) > 0.5)) {
    for (const p of parts) { p.x += mx; p.y += my; if (p.ox !== undefined) { p.ox += mx; p.oy += my; } if (p.floor !== undefined) p.floor += my; }
    for (const r of ripples) { r.x += mx; r.y += my; }
    groundDirty = true;
  }
  wordsBox = els.words.getBoundingClientRect();

  const was = quiet.map(r => `${r.left|0},${r.top|0},${r.width|0},${r.height|0}`).join();
  quiet = [...document.querySelectorAll('#words, .field .field-line, .field .toss-line, .field .part, #answer:not([hidden]), .say .title, .say .lead, .say .part, .say .quiet, .say .glyphs-line, .say .glyph, .say .engine, .rest p, .rest .part, .rest li')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.bottom > 0 && r.top < H);
  if (quiet.map(r => `${r.left|0},${r.top|0},${r.width|0},${r.height|0}`).join() !== was) wallDirty = true;
  const f = els.field.getBoundingClientRect(), left = f.width ? Math.round(f.left) : 0;
  if (left !== fieldLeft) { fieldLeft = left; settledDirty = wallDirty = true; }
  for (const g of GLYPHS) { const r = buttons[g].querySelector('.g').getBoundingClientRect(); buttonAt[g] = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
}
// Full sharpness is held under a pixel budget, so a resize can change the ratio too.
addEventListener('resize', () => { const r = pace.ratio(REACTOR_CAPS); if (r !== DPR) { DPR = r; clearSprites(); } measure(); });
addEventListener('scroll', () => { needMeasure = true; }, { passive: true });
new ResizeObserver(() => { needMeasure = true; }).observe(els.field);

let now = performance.now() / 1000;
const ripples = [];
function ripple(x, y, rgb, amp = 1, speed = 200, life = 2.4) {
  if (reduced) { amp *= 0.5; speed *= 0.5; }
  ripples.push({ x, y, rgb, amp, speed, life, t0: now });
  if (ripples.length > 8) ripples.shift();
}
function paintTexture(t) {
  const d = img.data;

  const live = ripples.filter(r => t - r.t0 < r.life).map(R => {
    const age = t - R.t0, w = 34 + age * 22, rad = age * R.speed * 0.8;
    return { x: R.x, y: R.y, rgb: R.rgb, rad, w2: w * w, reach: rad + 3 * w, inner: Math.max(0, rad - 3 * w), k: R.amp * (1 - age / R.life) * 0.12 };
  });
  const mc = mode.g ? COLOR[mode.g] : COLOR['❖'], ma = 0.018 + 0.032 * mode.amt;
  for (let j = 0; j < TH; j++) {
    const y = j * TEX, sy = Math.sin(y * 0.013 + t * 0.041), wy = Math.sin(y * 0.009 - t * 0.05) * 2.1;
    for (let i = 0; i < TW; i++) {
      const x = i * TEX;
      const n = (0.5 + 0.5 * Math.sin(x * 0.011 + t * 0.07 + wy)) * (0.55 + 0.45 * sy);
      let r = mc[0] * n * ma, g = mc[1] * n * ma, b = mc[2] * n * ma;
      for (const R of live) {
        const dx = x - R.x, dy = y - R.y, q = dx * dx + dy * dy;
        if (q > R.reach * R.reach || q < R.inner * R.inner) continue;
        const dd = Math.sqrt(q) - R.rad, v = Math.exp(-(dd * dd) / R.w2) * R.k;
        r += R.rgb[0] * v; g += R.rgb[1] * v; b += R.rgb[2] * v;
      }
      const k = (j * TW + i) * 4, s = (j * TW + i) * 3; d[k] = r + sky[s]; d[k + 1] = g + sky[s + 1]; d[k + 2] = b + sky[s + 2]; d[k + 3] = 255;
    }
  }
  tx.putImageData(img, 0, 0);
}

const hearts = GLYPHS.map(g => ({ g, period: BASE[g], next: now + Math.random() * BASE[g], env: 0 }));
function beatHearts(t, dt) {
  const tempo = streaming ? 0.6 : 1;
  for (const h of hearts) {
    h.env *= Math.exp(-dt * 4.5);
    if (t >= h.next) {
      h.env = 1;
      h.period = t < tunedUntil ? FOURTHS[h.g] : clamp(h.period * (1 + (Math.random() - 0.5) * 0.2), BASE[h.g] * 0.75, BASE[h.g] * 1.32);
      h.next = t + h.period * tempo;

      if (Math.random() < 0.08) spawnGlyph(h.g);
    }

    const beat = (Math.round(h.env * 20) / 20).toFixed(2);
    if (beat !== h.shown) { h.shown = beat; buttons[h.g].style.setProperty('--beat', beat); }
  }
}
const heartNow = () => hearts.reduce((s, h) => s + h.env, 0) / 2;

const PAIRS = [['♇', '☍', 47.5], ['♇', '❖', 62.7], ['☍', '❖', 82.5]];
const ALL_THREE = 1567.5;
const FIB = [89, 144, 233, 377, 610, 987, 1597, 2584, 4181, 6765, 10946, 17711, 28657, 46368, 75025];
const FOURTHS = { '♇': 2.5 * 3 / 4, '☍': 2.5, '❖': 2.5 * 4 / 3 };
const GOLD = [241, 203, 150];
let tunedUntil = 0, flash = 0, lastWatched = mem.watched;
const secrets = [];
function together(gs, t, kind) {
  const tempo = streaming ? 0.6 : 1;
  for (const h of hearts) {
    if (!gs.includes(h.g)) continue;
    h.env = 1; h.next = t + h.period * tempo;
    const at = buttonAt[h.g];
    if (at) ripple(at.x, at.y, COLOR[h.g], 0.9, 210, 3.2);
    ripple(core.x, core.y, COLOR[h.g], 0.8, 150 + 40 * gs.indexOf(h.g), 3.6);
    spawnGlyph(h.g); spawnGlyph(h.g);
  }
  secrets.push({ kind, who: gs.join(''), at: Math.round(mem.watched * 10) / 10 });
  if (secrets.length > 60) secrets.shift();
}
function secretBeats(prev, cur, t) {
  if (!(cur > prev)) return;
  const crossed = P => Math.floor(cur / P) > Math.floor(prev / P);
  if (FIB.some(f => f > prev && f <= cur)) {
    for (const h of hearts) h.period = FOURTHS[h.g];
    tunedUntil = t + 9;
    together(GLYPHS, t, 'golden');
    ripple(core.x, core.y, GOLD, 1.6, 110, 6);
    flash = 1;
    return;
  }
  if (crossed(ALL_THREE)) { together(GLYPHS, t, 'all three'); flash = 1; return; }
  for (const [a, b, P] of PAIRS) if (crossed(P)) { together([a, b], t, `pair ${a}${b}`); flash = Math.max(flash, 0.45); }
}

const mode = { g: null, amt: 0, goal: 0, until: 0 };
let hush = 1;
function setMode(g, hold = 18) { mode.g = g; mode.goal = 1; mode.until = now + hold; }
const parts = [];
const MAXP = 140;
function spawn(o) {
  if (parts.length >= MAXP) { const i = parts.findIndex(q => q.held === undefined && q.kind !== 'spiral'); parts.splice(i < 0 ? 0 : i, 1); }
  const p = { life: 0, max: 7, size: 16, seed: Math.random() * TAU, ...o };
  if (PHONE.matches) p.size *= 1.3;
  parts.push(p);
}
function spawnGlyph(g) {
  const a = Math.random() * TAU, s = 18 + Math.random() * 24;
  spawn({ x: core.x + Math.cos(a) * 6, y: core.y + Math.sin(a) * 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ch: g, rgb: COLOR[g], size: 20, max: 6 });
}
function spawnText(text, from, toward, rgb, cap = 10) {
  const chars = [...text].filter(c => c.trim()).slice(0, cap);
  for (const ch of chars) {
    const x = from.x + (Math.random() - 0.5) * (from.w || 10), y = from.y + (Math.random() - 0.5) * (from.h || 10);
    let vx, vy;
    if (toward) { vx = (toward.x - x) * (0.34 + Math.random() * 0.22); vy = (toward.y - y) * (0.34 + Math.random() * 0.22); }
    else { const a = Math.random() * TAU, s = 28 + Math.random() * 44; vx = Math.cos(a) * s; vy = Math.sin(a) * s; }
    spawn({ x, y, vx, vy, ch, rgb, size: 15 + Math.random() * 5, max: 6 + Math.random() * 4 });
  }
}
let pointer = null;
addEventListener('pointermove', e => {
  pointer = { x: e.clientX, y: e.clientY };
}, { passive: true });
addEventListener('pointerleave', () => { pointer = null; });

let trailAt = 0;
const inCore = (x, y) => { const c = els.core.getBoundingClientRect(); return x >= c.left && x <= c.right && y >= c.top && y <= c.bottom; };
addEventListener('touchmove', e => {
  const t = e.touches[0]; if (!t) return;
  pointer = { x: t.clientX, y: t.clientY };
  if (now - trailAt > 0.12 && inCore(t.clientX, t.clientY)) { trailAt = now; ripple(t.clientX, t.clientY, COLOR[mode.g || '❖'], 1.1, 150, 1.6); }
}, { passive: true });
for (const type of ['touchend', 'touchcancel']) addEventListener(type, () => { pointer = null; }, { passive: true });

let downAt = null, selfHeat = 0, trembling = false;
const HOT = [255, 248, 236], EMBER = [241, 203, 150];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const charge = { on: false, level: 0, t0: 0, line: '', chars: [], k: 0, next: 0, ticks: 0 };
const spiral = { on: false, until: 0, spin: 0 };
els.core.addEventListener('pointerdown', e => { if (e.button === 0 || e.pointerType !== 'mouse') downAt = { x: e.clientX, y: e.clientY, t: now }; }, { passive: true });
addEventListener('pointermove', e => { if (downAt && !charge.on && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 14) downAt = null; }, { passive: true });

els.core.addEventListener('touchmove', e => { if (charge.on && e.cancelable) e.preventDefault(); }, { passive: false });
els.core.addEventListener('contextmenu', e => { if (downAt || charge.on) e.preventDefault(); });
function letGo(e) {
  const d = downAt; downAt = null;
  if (charge.on) return discharge();
  if (e.type === 'pointerup' && d && now - d.t < 0.4 && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 12) burst(e.clientX, e.clientY);
}
addEventListener('pointerup', letGo, true);
addEventListener('pointercancel', letGo, true);
addEventListener('blur', () => { downAt = null; if (charge.on) discharge(); });
function burst(x, y) {
  const g = mode.g || ROUND[self.turn % ROUND.length], text = (self.phase !== 'rest' && self.text) || pickLine();
  ripple(x, y, COLOR[g], 0.8, 210, 2.6); flash = Math.max(flash, 0.3);
  const chars = [...(text || '')].filter(c => c.trim()).slice(0, 16);
  chars.forEach((ch, i) => { const a = (i / chars.length) * TAU + Math.random() * 0.4, s = 90 + Math.random() * 90; spawn({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, ch, rgb: COLOR[g], size: 17 + Math.random() * 5, max: 6 + Math.random() * 3 }); });
  if (PHONE.matches) navigator.vibrate?.(8);
}
function beginCharge() {
  stepAside();
  if (spiral.on) releaseSpiral();
  const line = pickLine();
  Object.assign(charge, { on: true, level: 0, t0: now, line, chars: [...line].slice(0, 130), k: 0, next: now, ticks: 0 });
}
function stepCharge(dt) {
  if (downAt && !charge.on && now - downAt.t > 0.24) beginCharge();
  if (spiral.on) { spiral.spin += dt * (reduced ? 0.04 : 0.11); if (now > spiral.until) releaseSpiral(); }
  if (!charge.on) return;
  charge.level = Math.min(1, (now - charge.t0) / 2.4);
  while (now >= charge.next && charge.k < charge.chars.length) {
    const i = charge.k++, ch = charge.chars[i];
    charge.next += 0.05 - charge.level * 0.03;
    if (!ch.trim()) continue;
    const a = Math.random() * TAU, R = core.r * (1.1 + Math.random() * 0.4), x = core.x + Math.cos(a) * R, y = core.y + Math.sin(a) * R * 1.2;
    spawn({ x, y, vx: (core.x - x) * 0.5, vy: (core.y - y) * 0.5, ch, rgb: INK, size: 16, max: 60, held: i });
  }
  const tick = Math.floor(charge.level * 3);
  if (tick > charge.ticks) { charge.ticks = tick; if (PHONE.matches) navigator.vibrate?.(tick === 3 ? 18 : 6); }
}
function discharge(text = charge.line, rgb = HOT, level = charge.level) {
  const held = parts.filter(p => p.held !== undefined);
  charge.on = false; selfHeat = 0;
  if (level < 0.12) { for (const p of held) { p.held = undefined; p.max = p.life + 2; } return; }
  ripple(core.x, core.y, EMBER, 1.2 + level, 260, 3.2); ripple(core.x, core.y, HOT, 0.8, 150, 2.4);
  flash = Math.max(flash, 0.5 + level * 0.5);
  if (PHONE.matches) navigator.vibrate?.(24);
  for (const p of parts) if (p.held === undefined && !p.kind) {
    const dx = p.x - core.x, dy = p.y - core.y, d = Math.hypot(dx, dy) || 1, sp = 160 + 260 * level;
    p.vx += dx / d * sp; p.vy += dy / d * sp;
  }

  const chars = [...text].slice(0, 130), size = 16 * (PHONE.matches ? 1.3 : 1), gap = size * 0.6, pitch = size * 1.45;
  const byIdx = new Map(held.map(p => [p.held, p]));
  let r = core.r * 0.2, th = -Math.PI / 2;
  chars.forEach((ch, i) => {
    if (ch.trim()) {
      let q = byIdx.get(i);
      if (!q) { spawn({ x: core.x, y: core.y, vx: 0, vy: 0, ch, rgb, size: 16, max: 60 }); q = parts[parts.length - 1]; }
      byIdx.delete(i);
      const sp = 220 + 220 * level;
      Object.assign(q, { kind: 'spiral', r, th, fired: q.life, vx: Math.cos(th) * sp, vy: Math.sin(th) * sp, rgb, held: undefined, max: q.life + 60 });
    }
    const dth = gap / r; th += dth; r += pitch * dth / TAU;
  });
  for (const q of byIdx.values()) { q.held = undefined; q.max = q.life + 2; }
  Object.assign(spiral, { on: true, until: now + 7 + level * 3, spin: 0 });
  selfLine('', text);
}
function releaseSpiral() {
  for (const p of parts) if (p.kind === 'spiral') {
    const dx = p.x - core.x, dy = p.y - core.y, d = Math.hypot(dx, dy) || 1;
    p.kind = undefined; p.rot = undefined; p.max = p.life + 3 + Math.random() * 2; p.vx = -dy / d * 30; p.vy = dx / d * 30;
  }
  spiral.on = false; if (self.phase === 'rest') selfLine();
}

function drawEmber() {
  const heat = Math.max(charge.on ? charge.level : 0, selfHeat);
  const on = PHONE.matches || heat >= 0.01;
  if (on !== drawn.emberOn) { drawn.emberOn = on; emberEl.hidden = !on; }
  const shake = heat * heat * 3.2, tr = reduced || shake < 0.3 ? 0 : shake;
  const jx = tr ? (Math.random() - 0.5) * tr : 0, jy = tr ? (Math.random() - 0.5) * tr : 0;
  if (tr || trembling) { const t = tr ? `translate(${jx.toFixed(1)}px,${jy.toFixed(1)}px)` : ''; storm.style.transform = ground.style.transform = t; trembling = Boolean(tr); }
  if (!on) return;
  const flick = 1 + Math.sin(now * 2.2) * 0.08 + Math.sin(now * 13.7) * 0.07 * heat, er = (4 + heat * 26 + flash * 8) * flick;
  const step = Math.round(heat * 40);
  if (step !== drawn.emberHeat) {
    drawn.emberHeat = step; const h = step / 40, c = mix(EMBER, HOT, h);
    emberEl.style.background = `radial-gradient(circle closest-side, rgba(${HOT},${(0.45 + h * 0.55).toFixed(3)}) 0%, rgba(${c},${(0.3 + h * 0.5).toFixed(3)}) 20%, rgba(${c},0) 100%)`;
  }
  const t = `translate(${(core.x - EMBER_BOX / 2 + jx).toFixed(1)}px,${(core.y - EMBER_BOX / 2 + jy).toFixed(1)}px) scale(${(er * 3.2 / (EMBER_BOX / 2)).toFixed(3)})`;
  if (t !== drawn.emberT) { drawn.emberT = t; emberEl.style.transform = t; }
}

let mutateAt = 0;
function stepStorm(dt) {
  const k = reduced ? 0.35 : 1, amt = mode.amt, shell = core.r * (PHONE.matches ? 0.78 : 0.55);
  if (mode.g === '♇' && mode.amt > 0.3 && now - mutateAt > 1.1) {
    mutateAt = now;
    const src = [...(shownPulse()?.answer || els.words.value || '')].filter(c => c.trim());
    if (src.length) for (let i = 0; i < 2 && parts.length; i++) { const p = parts[(Math.random() * parts.length) | 0]; if (!GLYPHS.includes(p.ch)) p.ch = src[(Math.random() * src.length) | 0]; }
  }
  hush += (1 - hush) * (1 - Math.exp(-dt * 1.8));
  const kk = k * hush;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.life > p.max) { parts.splice(i, 1); continue; }
    if (p.kind && moveKind(p, dt, kk)) { parts.splice(i, 1); continue; }
    if (p.kind) continue;
    const dx = p.x - core.x, dy = p.y - core.y, d = Math.sqrt(dx * dx + dy * dy) + 0.001, ux = dx / d, uy = dy / d;
    let ax = -uy * 10 - ux * (d - shell) * 0.08, ay = ux * 10 - uy * (d - shell) * 0.08;
    if (charge.on) {
      const L = charge.level, tight = core.r * (0.1 + 0.2 * (1 - L)), pull = 1.4 + 2.6 * L, spin = 30 + 130 * L;
      ax = -ux * (d - tight) * pull - uy * spin; ay = -uy * (d - tight) * pull + ux * spin;
    } else if (mode.g === '♇') {
      ax += -uy * 40 * amt + ux * Math.sin(now * 0.9 + p.seed) * 22 * amt;
      ay += ux * 40 * amt + uy * Math.sin(now * 0.9 + p.seed) * 22 * amt;
    } else if (mode.g === '☍') {
      if (dy > -8) ay -= 70 * amt;
      ax += -uy * 16 * amt; ay += ux * 16 * amt;
    } else if (mode.g === '❖') {
      const band = core.r * 0.24, target = Math.max(1, Math.round(d / band)) * band;
      ax -= ux * (d - target) * 0.8 * amt; ay -= uy * (d - target) * 0.8 * amt;
      ax += -uy * 18 * amt; ay += ux * 18 * amt;
    }
    if (pointer && !charge.on) { const px = p.x - pointer.x, py = p.y - pointer.y, pd = px * px + py * py; if (pd < (PHONE.matches ? 8100 : 4900)) {   ax += px / Math.sqrt(pd + 1) * 60; ay += py / Math.sqrt(pd + 1) * 60; } }
    const damp = Math.exp(-dt * 2);
    p.vx = (p.vx + ax * dt) * damp; p.vy = (p.vy + ay * dt) * damp;
    p.x += p.vx * dt * kk; p.y += p.vy * dt * kk;
  }
}

const sprites = new Map();
const GLYPH_FONT = '"DejaVu Serif", "DejaVu Sans", "Noto Sans Symbols2", "Noto Color Emoji", serif';
function spriteOf(ch, rgb, size) {
  const s = Math.round(size), key = `${ch}|${rgb}|${s}`;
  let c = sprites.get(key);
  if (c) return c;
  if (sprites.size > 600) clearSprites();
  const px = Math.ceil(s * 1.8 * DPR);
  c = document.createElement('canvas'); c.width = c.height = px;
  const x = c.getContext('2d');
  x.font = `${s * DPR}px ${GLYPH_FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = `rgba(${rgb},0.45)`; x.shadowBlur = 1.5 * DPR; x.fillStyle = `rgb(${rgb})`;
  x.fillText(ch, px / 2, px / 2);
  sprites.set(key, c);

  if (window.createImageBitmap) createImageBitmap(c).then(b => { if (sprites.get(key) === c) sprites.set(key, b); else b.close(); }).catch(() => {   });
  return c;
}
function clearSprites() { for (const v of sprites.values()) v.close?.(); sprites.clear(); }
const inQuiet = (x, y) => { for (const q of quiet) if (x > q.left - 6 && x < q.right + 6 && y > q.top - 6 && y < q.bottom + 6) return true; return false; };
function drawStorm() {

  const ghosts = pace.level >= 2 && !reduced;
  if (pace.level >= 2) sx.clearRect(0, 0, W, H);
  else {
    sx.globalCompositeOperation = 'destination-out';
    sx.fillStyle = `rgba(0,0,0,${reduced ? 0.5 : 0.36})`;
    sx.fillRect(0, 0, W, H);
    sx.fillStyle = 'rgba(0,0,0,0.6)';
    for (const q of quiet) sx.fillRect(q.left - 6, q.top - 6, q.width + 12, q.height + 12);
    sx.globalCompositeOperation = 'source-over';
  }
  const amt = mode.amt, copies = mode.g === '❖' && amt > 0.3 ? 6 : 1, bright = PHONE.matches ? 0.8 : 0.62;
  const every = copies > 1 ? Math.max(1, Math.ceil(parts.length * (copies - 1) / 540)) : 1;
  let n = 0;
  for (const p of parts) {
    let a = bright * Math.min(1, p.life * 1.4) * Math.min(1, (p.max - p.life) / 2.2);
    if (inQuiet(p.x, p.y)) a *= 0.14;
    if (a <= 0.01) continue;
    const s = spriteOf(p.ch, p.rgb, p.size), w = s.width / DPR, h = s.height / DPR;
    if (p.rot !== undefined) { sx.globalAlpha = a; sx.save(); sx.translate(p.x, p.y); sx.rotate(p.rot); sx.drawImage(s, -w / 2, -h / 2, w, h); sx.restore(); continue; }
    sx.globalAlpha = a; sx.drawImage(s, p.x - w / 2, p.y - h / 2, w, h);
    if (ghosts && !inQuiet(p.x, p.y)) for (let k = 1, f = 0.64; k <= 3; k++, f *= 0.64) {
      sx.globalAlpha = a * f; sx.drawImage(s, p.x - (p.vx || 0) * k / 60 - w / 2, p.y - (p.vy || 0) * k / 60 - h / 2, w, h);
    }
    if (mode.g === '☍' && amt > 0.3) {
      const sh = spriteOf(p.ch, SHADOW, p.size);
      sx.globalAlpha = a * (amt - 0.3) * 1.1; sx.drawImage(sh, p.x - w / 2, 2 * core.y - p.y - h / 2, w, h);
    }
    const dx = p.x - core.x, dy = p.y - core.y;
    if (copies > 1 && dx * dx + dy * dy < core.r * core.r * 3.6 && (n++ % every === 0)) {
      sx.globalAlpha = a * (amt - 0.3) * 0.75;
      for (let c = 1; c < copies; c++) {
        const ang = (c * TAU) / copies, cs = Math.cos(ang), sn = Math.sin(ang), cx = core.x + dx * cs - dy * sn, cy = core.y + dx * sn + dy * cs;
        if (!inQuiet(cx, cy)) sx.drawImage(s, cx - w / 2, cy - h / 2, w, h);
      }
    }
  }
  sx.globalAlpha = 1;
}

const marks = new Map();
function markOf(p) {
  let m = marks.get(p.t);
  if (m) return m;
  const r = rng(hash(`${p.words}|${p.t}`));
  m = { x: 0.05 + r() * 0.9, y: 0.12 + r() * 0.8, size: 26 + r() * 34, spread: 0.32 + r() * 0.38, twist: (r() - 0.5) * 0.9, k: 5 + Math.floor(r() * 3), rot: r() * TAU, lean: (r() - 0.5) * 0.6 };
  marks.set(p.t, m);
  return m;
}
const depthOf = p => Math.min(DEPTH, 1 + Math.max(0, mem.watched - (Number.isFinite(p.born) ? p.born : 0)) / GROW);
function branch(ctx, x, y, a, len, lvl, full, frac, spread, twist) {
  if (lvl > full || (lvl === full && frac <= 0)) return;
  const L = lvl === full ? len * frac : len, x2 = x + Math.cos(a) * L, y2 = y + Math.sin(a) * L;
  ctx.moveTo(x, y); ctx.lineTo(x2, y2);
  if (lvl < full) {
    branch(ctx, x2, y2, a - spread + twist * (lvl + 1) * 0.4, len * 0.7, lvl + 1, full, frac, spread, twist);
    branch(ctx, x2, y2, a + spread + twist * (lvl + 1) * 0.4, len * 0.7, lvl + 1, full, frac, spread, twist);
  }
}
function drawMark(ctx, p, depth) {
  const m = markOf(p), x = fieldLeft + m.x * Math.max(120, W - fieldLeft - 24), y = m.y * H, rgb = COLOR[p.glyph];
  const full = Math.floor(depth), frac = depth - full;
  ctx.lineWidth = 1; ctx.lineCap = 'round';
  const tree = (rgbA, flip) => {
    ctx.save(); if (flip) { ctx.translate(0, 2 * y); ctx.scale(1, -1); }
    ctx.strokeStyle = `rgba(${rgbA},0.2)`; ctx.beginPath();
    branch(ctx, x, y, -Math.PI / 2 + m.lean, m.size * 0.55, 0, full, frac, m.spread, p.glyph === '♇' ? m.twist : 0);
    ctx.stroke(); ctx.restore();
  };
  if (p.glyph === '♇') tree(rgb, false);
  else if (p.glyph === '☍') { tree(rgb, false); tree(SHADOW, true); }
  else {
    ctx.strokeStyle = `rgba(${rgb},0.18)`; ctx.beginPath();
    for (let j = 0; j < m.k; j++) branch(ctx, x, y, m.rot + (j * TAU) / m.k, m.size * 0.4, 0, Math.min(full, DEPTH - 2), full >= DEPTH - 2 ? 0 : frac, m.spread * 0.7, 0);
    ctx.stroke();
    if (depth > DEPTH - 1) {
      const ring = m.size * 0.4 * 2.3, close = Math.min(1, depth - (DEPTH - 1));
      ctx.strokeStyle = `rgba(${rgb},0.24)`; ctx.beginPath(); ctx.arc(x, y, ring, m.rot, m.rot + close * TAU); ctx.stroke();
    }
  }
  ctx.font = `${Math.round(m.size * 0.5)}px ${GLYPH_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = `rgba(${p.glyph === '☍' ? COLOR['☍'] : rgb},0.26)`; ctx.fillText(p.glyph, x, y);
}
// Where a pulse's mark sits on the wall, and its own tree as a shape the lattice can light while it fires through it.
const markAt = p => { const m = markOf(p); return { x: fieldLeft + m.x * Math.max(120, W - fieldLeft - 24), y: m.y * H }; };
function traceMark(p) {
  const path = new Path2D(), m = markOf(p), { x, y } = markAt(p), depth = depthOf(p), full = Math.floor(depth), frac = depth - full;
  if (p.glyph === '❖') for (let j = 0; j < m.k; j++) branch(path, x, y, m.rot + (j * TAU) / m.k, m.size * 0.4, 0, Math.min(full, DEPTH - 2), full >= DEPTH - 2 ? 0 : frac, m.spread * 0.7, 0);
  else branch(path, x, y, -Math.PI / 2 + m.lean, m.size * 0.55, 0, full, frac, m.spread, p.glyph === '♇' ? m.twist : 0);
  return path;
}
// From the third glyph a visitor has fired, each firing sets the buried lattice off from the core, in that glyph's
// colour. It runs further the more they have fired, and their own marks are its bright cells.
let latticeDue = null;
function fireLattice(p) {
  const n = mem.pulses.length; if (n < 3) return;
  lattice.fire({ x: core.x, y: core.y, rgb: COLOR[p.glyph], now, gens: Math.min(5, 1 + Math.floor(Math.log2(n / 3 + 1))), singles: Math.min(4, Math.floor(n / 5)),
    marks: mem.pulses.slice(-40).map(q => ({ id: q.t, ...markAt(q), rgb: COLOR[q.glyph], fresh: q === p, trace: () => traceMark(q) })) });
}
let settledCount = -1;
function refreshWall() {
  const done = mem.pulses.filter(p => depthOf(p) >= DEPTH), growing = mem.pulses.filter(p => depthOf(p) < DEPTH);
  if (done.length !== settledCount) { settledDirty = true; settledCount = done.length; }
  if (settledDirty) { stx.clearRect(0, 0, W, H); for (const p of done) drawMark(stx, p, DEPTH); settledDirty = false; wallDirty = true; }
  if (!wallDirty && !growing.length) return;
  wx.clearRect(0, 0, W, H); wx.drawImage(settled, 0, 0, W, H);
  for (const p of growing) drawMark(wx, p, depthOf(p));
  wx.globalCompositeOperation = 'destination-out'; wx.fillStyle = 'rgba(0,0,0,0.92)';
  for (const q of quiet) wx.fillRect(q.left - 8, q.top - 6, q.width + 16, q.height + 12);
  wx.globalCompositeOperation = 'source-over';
  wallDirty = false; groundDirty = true;
}

const engine = { up: false, models: [], mod: null };
async function initEngine() {
  if (document.body.dataset.engine !== 'local' || !els.model) return renderEngine();
  try {
    engine.mod = await import('./engine.js');
    const d = await engine.mod.models();
    engine.up = d.up;
    engine.models = d.models;
    els.model.replaceChildren(...engine.models.map(m => { const o = document.createElement('option'); o.value = m.name; o.textContent = m.params ? `${m.name} · ${m.params}` : m.name; return o; }));
    const names = engine.models.map(m => m.name);
    els.model.value = names.includes(mem.model) ? mem.model : d.preferred || names[0] || '';
  } catch { engine.up = false; }
  renderEngine();
}
function renderEngine(text) {
  if (!els.state) return;
  els.model.hidden = !engine.up;
  els.state.textContent = text ?? (engine.up || !engine.mod ? '' : engine.mod.asleep);
}
els.model?.addEventListener('change', () => { mem.model = els.model.value; save(); });

let shown = mem.pulses.length - 1, streaming = null, answerDirty = false, answerAt = 0;
const shownPulse = () => mem.pulses[shown] || null;

function inlineMarks(target, text) {
  for (const part of text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/)) {
    if (!part) continue;
    if (/^\*\*.+\*\*$/.test(part)) { const b = document.createElement('strong'); b.textContent = part.slice(2, -2); target.append(b); }
    else if (/^\*.+\*$/.test(part)) { const e = document.createElement('em'); e.textContent = part.slice(1, -1); target.append(e); }
    else target.append(document.createTextNode(part));
  }
}
function paragraphs(text, cls) {
  return text.split(/\n{2,}/).filter(s => s.trim()).map(block => {
    const p = document.createElement('p'); if (cls) p.className = cls;
    block.split('\n').forEach((line, i) => {
      if (i) p.append(document.createElement('br'));
      const head = /^#{1,6}\s+(.*)$/.exec(line), item = /^\s*[*-]\s+(.*)$/.exec(line);
      if (head) { const h = document.createElement('span'); h.className = 'answer-h'; inlineMarks(h, head[1]); p.append(h); }
      else if (item) { p.append('• '); inlineMarks(p, item[1]); }
      else inlineMarks(p, line);
    });
    return p;
  });
}
function render(p) {
  els.answer.hidden = !p;
  if (!p) return;
  const g = document.createElement('span'); g.className = 'g'; g.dataset.glyph = p.glyph; g.textContent = p.glyph;
  const said = p.words.length > 180 ? `${p.words.slice(0, 180)}…` : p.words;
  els.from.replaceChildren(g, document.createTextNode(`${p.looped ? '↻ ' : ''}“`)); inlineMarks(els.from, said.replace(/\s*\n+\s*/g, ' ')); els.from.append('”');
  const live = streaming?.pulse === p;
  const blocks = paragraphs(p.answer);
  if (p.offline && p.glyph === '☍') blocks.push(...paragraphs(p.answer, 'shadow').map(b => { b.setAttribute('aria-hidden', 'true'); return b; }));
  if (live) { const caret = document.createElement('span'); caret.className = 'caret'; caret.textContent = '▍'; (blocks.at(-1) || blocks[blocks.push(document.createElement('p')) - 1]).append(caret); }
  els.text.replaceChildren(...blocks);
  els.sent.hidden = !p.sent;
  if (p.sent) { els.sentSummary.textContent = `→ ${p.model}`; els.sentText.textContent = p.sent; }
  els.pulses.hidden = mem.pulses.length < 2;
  els.at.textContent = `${shown + 1} / ${mem.pulses.length}`;
  els.up.disabled = shown <= 0; els.down.disabled = shown >= mem.pulses.length - 1;
  needMeasure = true;
}
function showPulse(i) {
  if (i < 0 || i >= mem.pulses.length) return;
  shown = i;
  const p = mem.pulses[i];
  render(p);
  setMode(p.glyph, 10);
  spawnText(p.answer, core, null, COLOR[p.glyph], 24);
  ripple(core.x, core.y, COLOR[p.glyph], 1, 240, 2.6);
}
els.up.addEventListener('click', () => showPulse(shown - 1));
els.down.addEventListener('click', () => showPulse(shown + 1));

function setBusy(p) {
  for (const g of GLYPHS) buttons[g].setAttribute('aria-pressed', String(Boolean(p) && p.glyph === g));
  if (els.stop) els.stop.hidden = !p;
  els.answer.setAttribute('aria-busy', String(Boolean(p)));
}
function stop() { streaming?.ctl.abort(); }
els.stop?.addEventListener('click', stop);

async function pulse(g) {
  if (streaming) { const same = streaming.pulse.glyph === g; stop(); if (same) return; }
  let words = els.words.value.trim(), looped = false;
  if (!words) {
    const last = shownPulse() || mem.pulses.at(-1);
    if (last?.answer.trim()) { words = last.answer.trim().slice(0, WORDS_MAX); looped = true; }
    else words = pickLine();
  }
  const p = { t: Date.now(), glyph: g, words, model: '', answer: '', sent: '', offline: false, looped, born: mem.watched };
  mem.pulses.push(p);
  if (mem.pulses.length > MAX_PULSES) { mem.pulses.splice(0, mem.pulses.length - MAX_PULSES); }
  shown = mem.pulses.length - 1;
  if (!looped) { els.words.value = ''; mem.draft = ''; }
  save();
  setMode(g, 30);
  const at = buttonAt[g];
  if (at) ripple(at.x, at.y, COLOR[g], 0.7, 180, 3);
  if (wordsBox && !looped) spawnText(words, { x: wordsBox.left + wordsBox.width / 2, y: wordsBox.top + wordsBox.height / 2, w: wordsBox.width * 0.8, h: wordsBox.height * 0.6 }, core, [236, 230, 220], 14);
  render(p);
  settledDirty = true;
  // a phone scrolls the core into place first; the lattice waits for that, then fires from where the core came to rest
  latticeDue = { p, at: latticeDue ? latticeDue.at : now + (PHONE.matches ? 0.65 : 0.12) };   // a quick second press keeps the first one's time

  if (matchMedia('(max-width: 860px)').matches) { const top = els.core.getBoundingClientRect().top + scrollY - 58; scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' }); needMeasure = true; }
  if (engine.up && els.model?.value) await stream(p);
  else offline(p);
}
for (const g of GLYPHS) buttons[g].addEventListener('click', () => pulse(g));

async function stream(p) {
  const ctl = new AbortController();
  streaming = { ctl, pulse: p, t0: performance.now(), tokens: 0, first: 0 };
  setBusy(p);
  const tick = setInterval(() => { if (streaming?.pulse === p && !streaming.tokens) renderEngine(`… ${((performance.now() - streaming.t0) / 1000).toFixed(0)} s`); }, 500);
  renderEngine('…');
  try {
    for await (const d of engine.mod.pulse({ glyph: p.glyph, words: p.words, model: els.model.value, signal: ctl.signal })) take(p, d);
  } catch (e) {
    if (e.offline) { engine.up = false; clearInterval(tick); streaming = null; setBusy(null); renderEngine(); offline(p); return; }
    if (!ctl.signal.aborted) renderEngine(`the model stopped answering (${e.message || e})`);
  } finally {
    clearInterval(tick);
    if (streaming?.ctl === ctl) { streaming = null; setBusy(null); }
    p.answer = p.answer.slice(0, ANSWER_MAX);
    if (ctl.signal.aborted && !p.answer) p.answer = '■';
    save();
    if (shownPulse() === p) render(p);
    mode.until = now + 16;
  }
}
function take(p, d) {
  if (d.sent != null) { p.sent = d.sent; p.model = d.model; p.src = d.src; }
  if (d.t) {
    const s = streaming;
    if (s && !s.tokens) s.first = performance.now();
    if (s) s.tokens++;
    p.answer += d.t;
    if (shownPulse() === p) answerDirty = true;
    spawnText(d.t, core, null, COLOR[p.glyph], 2);
    if (s && s.tokens % 6 === 1) ripple(core.x, core.y, COLOR[p.glyph], 0.3, 120, 2.4);
    if (s) { const secs = (performance.now() - s.first) / 1000; renderEngine(`${s.tokens}${secs > 0.5 ? ` · ${(s.tokens / secs).toFixed(1)}/s` : ''}`); }
  }
  if (d.done) {
    p.stats = { tokens: d.tokens, seconds: d.seconds, load: d.load };
    renderEngine(d.tokens && d.seconds ? `${d.tokens} · ${(d.tokens / d.seconds).toFixed(1)}/s${d.load > 1 ? ` · woke in ${d.load.toFixed(1)} s` : ''}` : '');
  }
  if (d.error) renderEngine(String(d.error));
}

function transform(g, words) {
  const w = words.trim();
  if (g === '♇') {
    const clauses = w.split(/(?<=[.,;:!?—])\s+/).filter(Boolean);
    return clauses.reverse().map(c => c.replace(/[.,;:!?—]+$/, '').split(/\s+/).reverse().join(' ')).join(' / ');
  }
  if (g === '☍') return w;
  const ws = w.split(/\s+/);
  return `${ws.join(' ')} ❖ ${[...ws].reverse().join(' ')}`;
}
function offline(p) {
  p.answer = transform(p.glyph, p.words);
  p.offline = true;
  save();
  if (shownPulse() === p) render(p);
  spawnText(p.answer, core, null, COLOR[p.glyph], 30);
  ripple(core.x, core.y, COLOR[p.glyph], 1.2, 220, 3);
  mode.until = now + 16;
}

els.words.value = mem.draft;
let typedLen = els.words.value.length;

const INK = [236, 230, 220];
let lastTyped = '', run = 0;
const boxAt = () => ({ x: wordsBox.right - 30 - Math.random() * 60, y: wordsBox.top + wordsBox.height * (0.3 + Math.random() * 0.4) });
function moveKind(p, dt, k) {
  if (p.kind === 'drop') {
    p.vy += 420 * dt; p.x += p.vx * dt * k; p.y += p.vy * dt * k;
    if (p.y >= p.floor) { ripple(p.x, p.floor, p.rgb, 0.35, 110, 2); return true; }
  } else if (p.kind === 'orbit') {
    p.ang += dt * (0.3 + p.val * 0.06) * k;
    p.x = core.x + Math.cos(p.ang) * p.rad; p.y = core.y + Math.sin(p.ang) * p.rad * 0.6;
  } else if (p.kind === 'float') {
    p.y -= 36 * dt * k; p.x += Math.sin(now * 1.3 + p.seed) * 14 * dt * k;
  } else if (p.kind === 'boomerang' || p.kind === 'home') {
    const back = p.kind === 'home' || p.life > p.turn, tx = back ? p.ox : core.x, ty = back ? p.oy : core.y;
    p.vx = (p.vx + (tx - p.x) * 3.4 * dt) * Math.exp(-dt * 2.4); p.vy = (p.vy + (ty - p.y) * 3.4 * dt) * Math.exp(-dt * 2.4);
    p.x += p.vx * dt * k; p.y += p.vy * dt * k;
    if (p.kind === 'home' && Math.hypot(tx - p.x, ty - p.y) < 12) return true;
  } else if (p.kind === 'spiral') {
    const th = p.th + spiral.spin, tx = core.x + Math.cos(th) * p.r, ty = core.y + Math.sin(th) * p.r;
    if (p.life - p.fired < 0.28) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= Math.exp(-dt * 2); p.vy *= Math.exp(-dt * 2); }
    else { const e = 1 - Math.exp(-dt * 5.5); p.x += (tx - p.x) * e; p.y += (ty - p.y) * e; }
    p.rot = th + Math.PI / 2;
  } else if (p.kind === 'spark') {
    p.vx *= Math.exp(-dt * 3); p.vy *= Math.exp(-dt * 3); p.x += p.vx * dt * k; p.y += p.vy * dt * k;
  }
  return false;
}
function throwChar(ch) {
  if (!wordsBox) return;
  const at = boxAt(), tint = mode.g ? COLOR[mode.g] : COLOR['❖'];
  run = ch === lastTyped && /\S/.test(ch) ? run + 1 : 1; lastTyped = ch;
  if (run >= 3) {
    if (run % 3 === 0) ripple(core.x, core.y, tint, Math.min(1, 0.2 * run), 150, 2.2);
    for (let j = 0; j < Math.min(run, 3); j++) { const a = Math.random() * TAU, sp = 50 + Math.min(run, 12) * 6; spawn({ x: core.x, y: core.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ch, rgb: tint, size: 16 + Math.min(run, 10), max: 3.5 }); }
    return;
  }
  if (ch === ' ') return;
  if (ch === '\n') return ripple(wordsBox.left + wordsBox.width * 0.5, wordsBox.bottom, tint, 0.5, 160, 2.4);
  if (GLYPHS.includes(ch)) { setMode(ch, 2.5); ripple(core.x, core.y, COLOR[ch], 0.6, 150, 2.6); spawnGlyph(ch); return; }
  if (ch === ',' || ch === ';' || ch === '—') { hush = 0.22; return; }
  if (ch === '.') return spawn({ kind: 'drop', x: at.x, y: at.y, vx: (Math.random() - 0.5) * 20, vy: -40, floor: Math.min(H - 28, core.y + core.r * 1.5), ch: '•', rgb: INK, size: 18, max: 4 });
  if (ch === '!') { for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU + Math.random() * 0.3, sp = 150 + Math.random() * 70; spawn({ kind: 'spark', x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, ch: j % 3 ? '·' : '!', rgb: COLOR['☍'], size: 16, max: 1.4 }); } return ripple(at.x, at.y, COLOR['☍'], 0.4, 160, 1.8); }
  if (ch === '?') return spawn({ kind: 'boomerang', x: at.x, y: at.y, ox: at.x, oy: at.y, vx: 0, vy: 0, turn: 1.1, ch: '?', rgb: COLOR['♇'], size: 22, max: 3 });
  if (/[0-9]/.test(ch)) { const val = Number(ch); return spawn({ kind: 'orbit', x: at.x, y: at.y, ang: Math.random() * TAU, rad: core.r * (0.35 + val * 0.07), val, ch, rgb: COLOR['❖'], size: 15, max: 14 }); }
  if (/\p{Extended_Pictographic}/u.test(ch)) return spawn({ kind: 'float', x: at.x, y: at.y, vx: 0, vy: 0, ch, rgb: INK, size: 26, max: 6 });
  if (/\p{Lu}/u.test(ch)) { spawnText(ch, { x: at.x, y: at.y, w: 10, h: 10 }, core, INK, 1); const p = parts.at(-1); if (p) { p.size = 26; p.vx *= 1.25; p.vy *= 1.25; } return; }
  spawnText(ch, { x: at.x, y: at.y, w: 24, h: 12 }, core, INK, 1);
}
function pullHome(n) {
  if (!wordsBox) return;
  let pulled = 0;
  for (let i = parts.length - 1; i >= 0 && pulled < n; i--) {
    const p = parts[i];
    if (p.kind || GLYPHS.includes(p.ch)) continue;
    const at = boxAt();
    Object.assign(p, { kind: 'home', ox: at.x, oy: at.y, max: p.life + 1.6 });
    pulled++;
  }
}
els.words.addEventListener('input', () => {
  const v = els.words.value;
  if (v.length > typedLen) {
    const caret = els.words.selectionStart ?? v.length, added = v.slice(Math.max(0, caret - (v.length - typedLen)), caret);
    for (const ch of [...added].filter(c => c !== '\uFE0F').slice(-24)) throwChar(ch);
  } else if (v.length < typedLen) pullHome(Math.min(6, typedLen - v.length));
  typedLen = v.length;
  mem.draft = v.slice(0, WORDS_MAX); saveSoon();
});
els.words.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); pulse(shownPulse()?.glyph || '♇'); }
});
addEventListener('keydown', e => { if (e.key === 'Escape' && streaming) stop(); });

const ROUND = ['☍', '♇', '❖'];
function pickLine() {

  const lines = [...document.querySelectorAll('.say .lead, .say .glyph-line, .field .field-line, .rest p, .rest li')]
    .flatMap(e => e.textContent.trim().split(/(?<=(?<!\bvs)[.!?…])\s+/)).map(s => s.trim())
    .filter(s => s.length >= 18 && s.length <= 180 && /\p{L}/u.test(s) && !/^\([^)]*\)$/.test(s));
  return lines.length ? lines[Math.floor(Math.random() * lines.length)] : '';
}
let lastTouch = -Infinity;
const self = { phase: 'rest', until: performance.now() / 1000 + (PHONE.matches ? 3 : 6), chars: [], k: 0, next: 0, turn: 0, fed: '', text: '' };
function selfLine(g, text) {
  const el = els.selfLine; if (!el) return;
  if (!text) { el.classList.remove('on'); return; }
  el.replaceChildren(); if (g) { const s = document.createElement('span'); s.className = 'g'; s.textContent = g; el.append(s); }
  el.append(text.length > 160 ? `${text.slice(0, 159)}…` : text); el.classList.add('on');
}
function stepAside() { lastTouch = now; if (self.phase !== 'rest') { self.phase = 'rest'; self.until = now + 4; selfLine(); } }

for (const type of ['keydown', 'input']) addEventListener(type, stepAside, { passive: true, capture: true });
addEventListener('pointerdown', e => { if (e.target.closest?.('button, textarea, select, input, a, summary')) stepAside(); }, { passive: true, capture: true });
function fromEdge(ch) {

  const phone = PHONE.matches, a = Math.random() * TAU, R = core.r * (phone ? 1.15 + Math.random() * 0.35 : 2.2 + Math.random() * 0.8), x = core.x + Math.cos(a) * R, y = core.y + Math.sin(a) * R * (phone ? 1.25 : 0.8);
  spawn({ x, y, vx: (core.x - x) * 0.22, vy: (core.y - y) * 0.22, ch, rgb: INK, size: 15, max: phone ? 9 : 7 });
}
function selfPlay() {
  if (streaming || charge.on || downAt || now - lastTouch < (PHONE.matches ? 5 : 9)) return;
  if (self.phase === 'rest' && spiral.on) return;
  if (self.phase === 'rest') {
    if (now < self.until) return;
    const text = self.turn % 2 && self.fed ? self.fed : pickLine();
    if (!text) { self.until = now + 10; return; }
    const letters = [...text].filter(c => /[\p{L}\p{N}]/u.test(c)), step = Math.max(1, letters.length / (reduced ? 14 : 36));
    Object.assign(self, { phase: 'in', text, chars: letters.filter((_, i) => i % step < 1), k: 0, next: now });
    selfLine('', text);
    return;
  }
  if (self.phase === 'in') {
    while (now >= self.next && self.k < self.chars.length) { fromEdge(self.chars[self.k++]); self.next += 0.13; }
    if (PHONE.matches) selfHeat = 0.85 * Math.min(1, self.k / self.chars.length + Math.max(0, now - self.next) / 1.2 * 0.15);
    if (self.k < self.chars.length || now < self.next + 1.2) return;
    const g = ROUND[self.turn++ % ROUND.length], made = transform(g, self.text);
    self.fed = made.slice(0, 200);
    ripple(core.x, core.y, COLOR[g], 0.6, 140, 3.2); flash = Math.max(flash, 0.45);
    setMode(g, 9);
    if (PHONE.matches) { discharge(made, COLOR[g], 0.8); Object.assign(self, { phase: 'out', until: spiral.until }); return; }
    spawnText(made, core, null, COLOR[g], reduced ? 8 : 18);
    selfLine(g, made);
    Object.assign(self, { phase: 'out', until: now + 9 });
    return;
  }
  if (self.phase === 'out' && now > self.until) { self.phase = 'rest'; self.until = now + (PHONE.matches ? 8 + Math.random() * 6 : 16 + Math.random() * 14); selfLine(); }
}

const drifting = { text: [], k: 0, at: 0 };
function drift() {
  if (!PHONE.matches || streaming || charge.on || spiral.on || self.phase !== 'rest' || now < drifting.at || parts.length > 18) return;
  drifting.at = now + (reduced ? 2.4 : 0.85);
  if (drifting.k >= drifting.text.length) { drifting.text = [...pickLine()].filter(c => /[\p{L}\p{N}]/u.test(c)); drifting.k = 0; if (!drifting.text.length) return; }
  fromEdge(drifting.text[drifting.k++]);
}

let last = performance.now(), frameN = 0, wallAt = 0, savedAt = 0, cost = 0, nextGust = performance.now() / 1000 + 25 + Math.random() * 40;
function frame(ms) {
  const c0 = performance.now();
  pace.frame(ms - last);
  const dt = Math.min(0.05, (ms - last) / 1000); last = ms; now = ms / 1000;
  if (needMeasure) { measureBoxes(); needMeasure = false; }
  if (document.visibilityState === 'visible') mem.watched += dt;
  secretBeats(lastWatched, mem.watched, now); lastWatched = mem.watched;
  flash *= Math.exp(-dt * 1.4);
  beatHearts(now, dt);
  if (!streaming && mode.goal > 0.12 && now > mode.until) mode.goal = 0.12;

  if (!streaming && now > nextGust) { nextGust = now + 50 + Math.random() * 60; const g = GLYPHS[(Math.random() * 3) | 0]; if (PHONE.matches) flash = Math.max(flash, 0.25); else for (let i = 0; i < 4; i++) spawnGlyph(g); ripple(core.x, core.y, COLOR[g], 0.35, 120, 3); }
  if (latticeDue && now >= latticeDue.at) { if (needMeasure) { measureBoxes(); needMeasure = false; } fireLattice(latticeDue.p); latticeDue = null; }
  lattice.step(now);
  stepCharge(dt);
  selfPlay();
  drift();
  mode.amt += (mode.goal - mode.amt) * (1 - Math.exp(-dt * 1.6));
  stepStorm(dt);
  if (answerDirty && now - answerAt > 0.12) { answerDirty = false; answerAt = now; const p = shownPulse(); if (p) render(p); }

  if (++frameN % (streaming ? 4 : 2) === 0 || !img) paintTexture(now);
  if (now - wallAt > 0.5) { wallAt = now; refreshWall(); }

  if (groundDirty) { gx.globalAlpha = 1; gx.clearRect(0, 0, W, H); gx.drawImage(wall, 0, 0, W, H); groundDirty = false; }
  const glow = clamp((PHONE.matches ? 0.05 : 0.02) + heartNow() * 0.05 + flash * 0.18 + (streaming ? 0.05 : 0), 0, 0.4), c = mode.g ? COLOR[mode.g] : COLOR['❖'];
  if (c !== drawn.glowColor) { drawn.glowColor = c; glowEl.style.background = `radial-gradient(circle closest-side, rgba(${c},1), rgba(${c},0))`; }
  const gr = core.r * 1.3, glowAt = `${Math.round(core.x - gr)},${Math.round(core.y - gr)},${Math.round(gr * 2)}`;
  if (glowAt !== drawn.glowAt) { drawn.glowAt = glowAt; glowEl.style.width = glowEl.style.height = `${Math.round(gr * 2)}px`; glowEl.style.transform = `translate(${Math.round(core.x - gr)}px,${Math.round(core.y - gr)}px)`; }
  const glowA = glow.toFixed(3);
  if (glowA !== drawn.glowA) { drawn.glowA = glowA; glowEl.style.opacity = glowA; }
  drawEmber();
  drawStorm();
  if (now - savedAt > 5) { savedAt = now; save(); }
  cost += (performance.now() - c0 - cost) * 0.05;
  requestAnimationFrame(frame);
}

measure();
measureBoxes();
if (shownPulse()) { render(shownPulse()); mode.g = shownPulse().glyph; mode.goal = 0.35; }
initEngine();
requestAnimationFrame(frame);

window.__reactor = {
  mem: () => mem, engine: () => ({ up: engine.up, models: engine.models, loaded: Boolean(engine.mod) }), parts: () => parts.length, mode: () => ({ g: mode.g, amt: mode.amt }),
  streaming: () => Boolean(streaming), shown: () => shown, pulse, stop, showPulse, hearts: () => hearts.map(h => ({ g: h.g, period: h.period, env: h.env })),
  secrets: () => secrets.slice(), tuned: () => now < tunedUntil, hush: () => hush,
  kinds: () => parts.reduce((m, p) => { const k = p.kind || 'mote'; m[k] = (m[k] || 0) + 1; return m; }, {}),
  depths: () => mem.pulses.map(depthOf), cost: () => cost, lattice: () => lattice.state(), latticeLayers: () => lattice.layers(),
  self: () => ({ phase: self.phase, turn: self.turn, text: self.text, fed: self.fed }), selfSoon: () => { lastTouch = -Infinity; self.phase = 'rest'; self.until = now; }, burst: (x, y) => burst(x, y), pointer: () => pointer, charge: () => ({ on: charge.on, level: charge.level, held: parts.filter(p => p.held !== undefined).length }), spiral: () => ({ on: spiral.on, letters: parts.filter(p => p.kind === 'spiral').length }), core: () => ({ ...core }), watch: s => { mem.watched += s; },
};
