import * as THREE from 'three';

// The mint rim on Luxury's glass: light caught along a glass edge, falling a little way into the pane.
// It runs both ways from its brightest spot (700 ms, once), settles to 92% and holds, then lets go over 1.2 s.
// Nothing loops. The castle's lightning is the same family (420 ms, 62%, 1.2 s); they live on different pages.
// The three mints are measured, never eyeballed: #c0fffc the line, #97e5d8 near it, #6ccbc0 the wide glow.
export const RUN = 700, DRAWN = 0.72, HOLD = 0.92, REST = 0.22, ONCE = 1500, RELEASE = 1200;

const ease = t => t * t * (3 - 2 * t);

// One material for every lit edge on the page, so the house and the pool light as one moment.
// A ribbon's uv says where a point sits: uv.x is how far along the edge it is from the brightest spot (0..1, plus 2 for
// each step down in strength), uv.y is how far it has fallen from the edge into the pane (0..1, plus 2 for each floor up,
// so the run climbs a house a beat behind itself).
export function createRimMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { lit: { value: 0 }, drawn: { value: 1 }, under: { value: 0 }, probe: { value: 0 } },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float lit, drawn, under, probe;
      varying vec2 vAt;
      const vec3 LINE = vec3(192.0, 255.0, 252.0) / 255.0;
      const vec3 NEAR = vec3(151.0, 229.0, 216.0) / 255.0;
      const vec3 WIDE = vec3(108.0, 203.0, 192.0) / 255.0;
      void main() {
        float tier = floor(vAt.x * 0.5), u = vAt.x - 2.0 * tier;
        float level = floor(vAt.y * 0.5), v = vAt.y - 2.0 * level;
        vec3 col = v < 0.13 ? mix(LINE, NEAR, smoothstep(0.05, 0.13, v)) : mix(NEAR, WIDE, smoothstep(0.13, 0.26, v));
        // the line is solid, the light near it is half there, the wide glow thins away into the pane
        float fall = 1.0 - smoothstep(0.26, 1.0, v);
        float body = mix(mix(1.0, 0.62, smoothstep(0.05, 0.13, v)), 0.36, smoothstep(0.13, 0.26, v)) * fall * fall;
        float along = mix(0.5, 1.0, exp(-u * u / 0.34));
        float reach = drawn * 1.38 - level * 0.10;
        float head = 1.0 - smoothstep(reach - 0.09, reach, u);
        float a = max(under, lit * head) * along * mix(1.0, 0.6, min(tier, 1.0)) * body;
        // probe: for measuring the mints off a screenshot (three flat, solid bands)
        col = mix(col, v < 0.09 ? LINE : (v < 0.20 ? NEAR : WIDE), probe);
        a = mix(a, step(v, 0.34) * step(0.004, max(under, lit * head)), probe);
        if (a < 0.003) discard;
        gl_FragColor = vec4(col, a);
      }`,
  });
}

// How far along a path each point is, and how long the whole thing is.
function lengths(pts, closed) {
  const at = [0]; let total = 0;
  for (let i = 1; i < pts.length; i++) { total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); at.push(total); }
  if (closed) total += Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]);
  return { at, total };
}

// A ribbon of light hanging from the top edge of a glass wall that stands on `pts` (x, z pairs in order).
// `spot` is where it is brightest; the run leaves from there both ways. `out` sets it a hair outside the glass.
export function ribbon(pts, { closed = false, top, drop, spot, out = 0.02, level = 0, tier = 0 }) {
  let path = pts.map(p => [p[0], p[1]]);
  let { at, total } = lengths(path, closed);
  // put a point exactly on the brightest spot (and, on a ring, on the far side where the two runs meet)
  const insert = s => {
    const n = path.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = path[i], b = path[(i + 1) % n], s0 = at[i], s1 = i + 1 < n ? at[i + 1] : total;
      if (s > s0 + 1e-4 && s < s1 - 1e-4) { const t = (s - s0) / (s1 - s0); path.splice(i + 1, 0, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); ({ at, total } = lengths(path, closed)); return; }
    }
  };
  let best = 0, bestD = Infinity;
  for (let i = 0; i < path.length - (closed ? 0 : 1); i++) {
    const a = path[i], b = path[(i + 1) % path.length], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((spot[0] - a[0]) * dx + (spot[1] - a[1]) * dz) / L2)), d = Math.hypot(a[0] + dx * t - spot[0], a[1] + dz * t - spot[1]);
    if (d < bestD) { bestD = d; best = at[i] + Math.sqrt(L2) * t; }
  }
  insert(best); if (closed) insert((best + total / 2) % total);
  const n = path.length, span = closed ? total / 2 : Math.max(best, total - best) || 1;
  const far = s => { const d = Math.abs(s - best); return Math.min(1, (closed ? Math.min(d, total - d) : d) / span); };
  // each point leans outward along the wall's own normal there
  const norm = i => {
    const p = path[(i - 1 + n) % n], q = path[(i + 1) % n], c = path[i];
    const a = !closed && i === 0 ? c : p, b = !closed && i === n - 1 ? c : q, dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [-dz / L, dx / L];
  };
  const pos = [], uv = [], nor = [];
  const vert = (i, s, v) => { const m = norm(i % n), c = path[i % n]; pos.push(c[0] + m[0] * out, top - drop * v, c[1] + m[1] * out); uv.push(far(s) + 2 * tier, v + 2 * level); nor.push(0, 1, 0); };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = i + 1, s0 = at[i], s1 = j < n ? at[j] : total;
    if (s1 - s0 < 1e-6) continue;
    // on a ring the last piece ends back at the start, where `far` must be read from the full length
    vert(i, s0, 0); vert(i, s0, 1); vert(j, s1, 1);
    vert(i, s0, 0); vert(j, s1, 1); vert(j, s1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// The rim's clock. strike(true) runs it and holds it until release(); strike(false) runs it once and lets it go by itself.
// `rest` is the faint line that stays on a night place when nothing is happening.
export function createRimClock(reduced = false) {
  let phase = 'rest', t = 0, lit = 0, drawn = 1, rest = 0, from = 0, holding = false;
  return {
    strike(hold) {
      holding = hold;
      if (reduced) { phase = hold ? 'hold' : 'rest'; drawn = 1; lit = hold ? HOLD : rest; return; }
      phase = 'run'; t = 0; from = lit; drawn = 0;
    },
    held() { holding = true; phase = 'hold'; drawn = 1; lit = HOLD; },
    release() {
      if (!holding && phase !== 'hold' && phase !== 'run') return;
      holding = false;
      if (reduced) { phase = 'rest'; lit = rest; drawn = 1; return; }
      phase = 'release'; t = 0; from = lit; drawn = 1;
    },
    rest(level) { rest = level; },
    tick(ms) {
      if (phase === 'run') {
        t += ms; const k = Math.min(1, t / RUN);
        drawn = Math.min(1, k / DRAWN);
        lit = k < DRAWN ? 1 : 1 + (HOLD - 1) * (k - DRAWN) / (1 - DRAWN);
        if (k >= 1) { phase = 'hold'; t = 0; drawn = 1; lit = HOLD; }
      } else if (phase === 'hold') {
        lit = HOLD;
        if (!holding) { t += ms; if (t >= ONCE) { phase = 'release'; t = 0; from = lit; } }
      } else if (phase === 'release') {
        t += ms; const u = Math.min(1, t / RELEASE);
        lit = from + (rest - from) * ease(u);
        if (u >= 1) { phase = 'rest'; lit = rest; }
      } else lit = rest;
      return this;
    },
    get lit() { return lit; }, get drawn() { return drawn; }, get under() { return phase === 'run' ? Math.min(rest, from) : 0; }, get phase() { return phase; },
  };
}
