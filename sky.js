// The Parrish sky for canvases: the same two layers as sky.css (deep cobalt at the top, a luminous blue
// twilight band under it), as ellipses centred at x, y with radii rx, ry, all in parts of the box.
const LAYERS = [
  { x: 0.5, y: 0.2, rx: 1.5, ry: 0.36, rgb: [16, 110, 215], stops: [[0, 0.48], [0.25, 0.42], [0.45, 0.28], [0.6, 0.17], [0.75, 0.08], [0.88, 0.025], [1, 0]] },
  { x: 0.5, y: 0, rx: 1.3, ry: 0.6, rgb: [4, 32, 119], stops: [[0, 1], [0.2, 0.96], [0.35, 0.85], [0.5, 0.62], [0.62, 0.42], [0.74, 0.24], [0.85, 0.1], [0.94, 0.03], [1, 0]] },
];

function alphaAt(stops, d) {
  if (d >= 1) return 0;
  for (let i = 1; i < stops.length; i++) if (d <= stops[i][0]) { const [o0, a0] = stops[i - 1], [o1, a1] = stops[i]; return a0 + (a1 - a0) * (d - o0) / (o1 - o0); }
  return 0;
}

// The sky's colour over black at (u, v), each 0–1 across and down the box.
export function skyAt(u, v) {
  let r = 0, g = 0, b = 0;
  for (const L of LAYERS) {
    const a = alphaAt(L.stops, Math.hypot((u - L.x) / L.rx, (v - L.y) / L.ry));
    r += (L.rgb[0] - r) * a; g += (L.rgb[1] - g) * a; b += (L.rgb[2] - b) * a;
  }
  return [r, g, b];
}

// Paints the sky into a 2D context over whatever is already there, w x h in the context's units.
export function paintSky(ctx, w, h) {
  for (const L of LAYERS) {
    ctx.save(); ctx.translate(L.x * w, L.y * h); ctx.scale(L.rx * w, L.ry * h);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (const [o, a] of L.stops) g.addColorStop(o, `rgba(${L.rgb.join(',')},${a})`);
    ctx.fillStyle = g; ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
}
