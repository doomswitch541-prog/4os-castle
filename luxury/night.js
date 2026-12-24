import * as THREE from 'three';

// Night on Luxury. At times the page turns to the city after dark: a place that arrives at night, or staying a while.
// The colors are this page's own city blues gone to night. Deep blues carry it; street-lamp gold is small and few; red is one line on the
// crane and a few points on the rooftops. Nothing here moves by itself: night comes and goes with what the visitor does.

// About one place in three arrives at night. The first place is always day; the second one made is a night place.
export function nightPlace(id) {
  if (!(id >= 1)) return false;
  let h = Math.imul(id ^ 7478, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) % 3 === 0;
}

const WARM = '241,203,150', COOL = '143,192,222', GLASS = '96,146,184', ROSE = '239,153,147';

// The pictures the night needs: windows that are on, the far shore's lights, soft pools of light.
export function nightMaterials(texture, random) {
  const towerLit = texture((ctx, w, h) => {
    const rnd = random(1977), cols = 10, rows = 26, cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (rnd() > 0.2 + 0.1 * r / rows) continue;
      const k = rnd(); ctx.fillStyle = `rgba(${k < 0.17 ? WARM : k < 0.2 ? ROSE : k < 0.34 ? COOL : GLASS},${0.3 + rnd() * 0.45})`;
      ctx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }, 256, 512);
  const apartmentLit = texture((ctx, w, h) => {
    const rnd = random(1203);
    for (let r = 0; r < 30; r++) for (let c = 0; c < 6; c++) {
      if (rnd() > 0.36) continue;
      ctx.fillStyle = `rgba(${rnd() < 0.62 ? WARM : COOL},${0.55 + rnd() * 0.45})`; ctx.fillRect(10 + c * 20, 8 + r * 16.5, 12, 10);
    }
  }, 128, 512);
  const concreteLit = texture((ctx, w, h) => {
    const rnd = random(88);
    for (let x = 2; x < w; x += 22) { if (rnd() > 0.7) continue; ctx.fillStyle = `rgba(${rnd() < 0.25 ? WARM : GLASS},${0.6 + rnd() * 0.4})`; ctx.fillRect(x, h * 0.2 + 1, 20, h * 0.09 - 2); }
  }, 256, 256);
  const shore = texture((ctx, w, h) => {
    const rnd = random(4242);
    for (let i = 0; i < 620; i++) {
      const y = h * (0.25 + 0.7 * Math.pow(rnd(), 0.7)), k = rnd(), s = 1.6 + rnd() * 1.8;
      ctx.fillStyle = `rgba(${k < 0.42 ? WARM : k < 0.47 ? ROSE : COOL},${0.45 + rnd() * 0.55})`; ctx.fillRect(rnd() * w, y, s, s);
    }
  }, 2048, 64);
  const round = (rgb, soft = 0.5) => texture((ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, `rgba(${rgb},1)`); g.addColorStop(soft * 0.4, `rgba(${rgb},.5)`); g.addColorStop(soft, `rgba(${rgb},.16)`); g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, 128, 128);
  // a tube of light seen from the side: a hot line with a soft fall either way
  const tube = texture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(177,62,67,0)'); g.addColorStop(0.36, 'rgba(177,62,67,.22)'); g.addColorStop(0.47, `rgba(${ROSE},.75)`); g.addColorStop(0.5, 'rgba(255,226,220,1)');
    g.addColorStop(0.53, `rgba(${ROSE},.75)`); g.addColorStop(0.64, 'rgba(177,62,67,.22)'); g.addColorStop(1, 'rgba(177,62,67,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const ends = ctx.createLinearGradient(0, 0, w, 0); ends.addColorStop(0, 'rgba(0,0,0,1)'); ends.addColorStop(0.04, 'rgba(0,0,0,0)'); ends.addColorStop(0.96, 'rgba(0,0,0,0)'); ends.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ends; ctx.fillRect(0, 0, w, h);
  }, 256, 64);
  // the pool's light spilling onto the deck: brightest at the glass, gone a little way out
  const spill = texture((ctx, w, h) => {
    const x = w * 0.17, y = h * 0.2, bw = w * 0.66, bh = h * 0.6, r = h * 0.2;
    ctx.shadowColor = 'rgba(63,143,189,1)'; ctx.shadowBlur = 30; ctx.fillStyle = 'rgba(63,143,189,.85)';
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + bw, y, x + bw, y + bh, r); ctx.arcTo(x + bw, y + bh, x, y + bh, r); ctx.arcTo(x, y + bh, x, y, r); ctx.arcTo(x, y, x + bw, y, r); ctx.closePath();
    ctx.fill(); ctx.fill();
  }, 256, 128);
  // a lamp's light washing down a room's back wall
  const wash = texture((ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(${WARM},.9)`); g.addColorStop(0.22, `rgba(${WARM},.42)`); g.addColorStop(0.6, `rgba(${WARM},.12)`); g.addColorStop(1, `rgba(${WARM},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    const ends = ctx.createLinearGradient(0, 0, w, 0); ends.addColorStop(0, 'rgba(0,0,0,1)'); ends.addColorStop(0.12, 'rgba(0,0,0,0)'); ends.addColorStop(0.88, 'rgba(0,0,0,0)'); ends.addColorStop(1, 'rgba(0,0,0,1)');
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = ends; ctx.fillRect(0, 0, w, h);
  }, 128, 128);
  for (const t of [towerLit, apartmentLit, concreteLit, shore]) t.anisotropy = 8;
  const glow = (map, extra = {}) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, ...extra });
  return {
    towerLit: glow(towerLit), apartmentLit: glow(apartmentLit), concreteLit: glow(concreteLit), shore: glow(shore),
    neonGlow: glow(tube, { side: THREE.DoubleSide }), beacon: glow(round(ROSE, 0.42), { side: THREE.DoubleSide }),
    lampPool: glow(round('238,177,63', 0.7)), poolSpill: glow(spill), poolLamp: glow(round('214,236,248', 0.6), { side: THREE.DoubleSide }), wash: glow(wash),
  };
}

// How bright each night-only thing gets when night is all the way down.
const FULL = { towerLit: 0.95, apartmentLit: 0.9, concreteLit: 0.9, shore: 0.95, neonGlow: 0.85, beacon: 0.95, lampPool: 0.34, poolSpill: 0.5, poolLamp: 0.5, wash: 0.5 };

// Day and night for everything that carries its own color, and for the three lights.
export function createNight({ mats, hemi, sun, blue, onlyAtNight }) {
  const C = hex => new THREE.Color(hex);
  const pairs = [
    ['inside', '#3d4a57', '#132538'], ['edge', '#e9ebe6', '#1c4763'], ['light', '#d8d6ce', '#ffdca6'], ['trim', '#d8d6ce', '#1d3046'],
    ['poolFloor', '#5f9fc4', '#4f93bb'], ['poolLine', '#f6f7f1', '#8fb9cf'], ['tower', '#ffffff', '#6f88a2'], ['concrete', '#ffffff', '#26384d'],
    ['apartment', '#ffffff', '#243649'], ['steel', '#151618', '#080d14'], ['crane', '#b13e43', '#a8434b'], ['fin', '#151618', '#4f95c4'], ['neon', '#b13e43', '#ff9f98'],
    ['craneWhite', '#e9ebe6', '#33455a'], ['cityFar', '#8e9ba8', '#0b1d31'], ['hills', '#b9bcb0', '#091828'], ['ocean', '#ffffff', '#132c49'],
    ['haze', '#ffffff', '#2C5C79'], ['fabric', '#e6e6df', '#c9cfd6'],
  ].map(([k, a, b]) => ({ color: mats[k].color, a: C(a), b: C(b) }));
  const lights = [
    { l: hemi, a: C(0xdfe6ea), b: C(0x24456f), ia: 1.9, ib: 1.15 }, { l: sun, a: C(0xfff6e6), b: C(0x86abd6), ia: 2.4, ib: 0.5 }, { l: blue, a: C(0xa5bfd0), b: C(0x2C5C79), ia: 0.9, ib: 1.3 },
  ];
  const groundA = C(0x59636c), groundB = C(0x0a1522);
  let was = -1;
  return {
    set(n) {
      if (Math.abs(n - was) < 0.0005) return;
      was = n;
      for (const p of pairs) p.color.copy(p.a).lerp(p.b, n);
      for (const k of lights) { k.l.color.copy(k.a).lerp(k.b, n); k.l.intensity = k.ia + (k.ib - k.ia) * n; }
      hemi.groundColor.copy(groundA).lerp(groundB, n);
      mats.haze.opacity = 1 - 0.4 * n; mats.shadow.opacity = 1 - 0.55 * n; mats.glint.opacity = 0.7 + 0.2 * n;
      for (const k in FULL) { mats[k].opacity = FULL[k] * n; mats[k].visible = n > 0.004; }
      for (const m of onlyAtNight()) m.visible = n > 0.004;
    },
  };
}
