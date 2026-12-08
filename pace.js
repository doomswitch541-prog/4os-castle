// One pace governor per page. It watches real frame times and keeps two dials:
// level 0–3 is what gets drawn (0 = everything; pages turn glow, shadows and ghosts off as it rises),
// and sharp 0–3 adds pixels on top of level 0, from the page's own top ratio up to the screen's real one.
// Stepping lighter keeps the castle's own frame rule; anything climbed back or added only stays while frames hold the budget.
// Each page remembers where it landed, and climbs back toward the full design while frames stay clean.
const KEY = 'castle:pace:2', WEEK = 7 * 864e5, TOP = 3, STEPS = 3;
const CAPS = [1.5, 1.15, 1, 0.8];
// Full sharpness never draws more than this many device pixels on one canvas: a big phone's whole
// screen fits (1290 x 2796 = 3.6 M), a 4K monitor (8.3 M) gets about 60% of its pixels.
const BUDGET = 5e6;
// A frame is on budget at the screen's own refresh, and never held tighter than 90 Hz (11.1 ms).
const FLOOR_MS = 1000 / 90;
const probe = new URLSearchParams(location.search);
const root = document.documentElement;

function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {   } }
try { localStorage.removeItem('castle:pace'); } catch {   }

const SLOW_CHIP = /Mali-(4\d\d|T\d|G3\d|G5[127]|G6[18])(?!\d)|Adreno \(TM\) ([345]\d\d|6[01]\d)(?!\d)|PowerVR/i;
function chip() {
  const s = read();
  if (typeof s.chip === 'string') return s.chip;
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {   }
  s.chip = name; write(s);
  return name;
}

const dpr = () => window.devicePixelRatio || 1;
// The sharpest this screen gets: its own pixel ratio, held under the budget.
const screenTop = () => Math.min(dpr(), Math.sqrt(BUDGET / Math.max(1, innerWidth * innerHeight)));
// One number per step, lightest lowest, so a climb that failed blocks itself and everything above it.
const rank = (level, sharp) => (TOP - level) * (STEPS + 1) + sharp;

// sharpFrom: the top ratio this page already draws at level 0; extra sharpness only matters past it.
export function createPace({ page, onChange, sharpFrom = CAPS[0] } = {}) {
  const held = probe.has('lite') || probe.has('sharp');
  const mine = read().pages?.[page];
  let level = held ? Number(probe.get('lite')) || 0
    : mine ? Number(mine.level) || 0
      : SLOW_CHIP.test(chip()) ? 2 : 0;
  level = Math.max(0, Math.min(TOP, Math.round(level)));
  let sharp = level ? 0 : Math.max(0, Math.min(STEPS, Math.round(held ? Number(probe.get('sharp')) || 0 : Number(mine?.sharp) || 0)));
  root.dataset.pace = String(level);
  if (probe.has('fps')) chip();

  let n = 0, sum = 0, long = 0, quick = [], quietUntil = performance.now() + 2500;
  let screen = 0;
  let lightest = 0, settled = false, slowRuns = 0, overRuns = 0, cleanRuns = 0;
  let climbing = !held, trying = null;
  const remember = (more = {}) => { const o = read(), p = ((o.pages ||= {})[page] ||= {}); Object.assign(p, { level, sharp, at: Date.now() }, more); write(o); };
  const ceiling = () => { const p = read().pages?.[page]; return p?.failed && Date.now() - p.failedAt < WEEK ? p.failed : Infinity; };
  const restart = ms => { quietUntil = performance.now() + ms; n = sum = long = 0; quick = []; };

  function set(nextLevel, nextSharp = 0) {
    nextLevel = Math.max(0, Math.min(TOP, nextLevel));
    nextSharp = nextLevel ? 0 : Math.max(0, Math.min(STEPS, nextSharp));
    if (nextLevel === level && nextSharp === sharp) return;
    level = nextLevel; sharp = nextSharp; root.dataset.pace = String(level);
    if (!held) remember();
    restart(700);
    onChange?.(level);
  }

  function frame(ms) {
    if (held || document.hidden || settled) return;
    if (ms > 250) { restart(400); return; }
    if (performance.now() < quietUntil) return;
    n++; sum += ms; if (ms > 42) long++; quick.push(ms);
    if (n < 40) return;
    quick.sort((a, b) => a - b);
    const avg = sum / n, share = long / n, steady = quick[9], longs = long;
    n = sum = long = 0; quick = [];

    // The screen's own frame: the quickest steady stretch seen (frames never come faster than the screen draws).
    screen = Math.max(6, screen ? Math.min(screen, steady) : steady);
    const budget = Math.max(screen, FLOOR_MS);
    // The castle's rule for stepping lighter: under ~42 fps on average, or one frame in five over 42 ms.
    const slow = avg > 23.5 || share > 0.2;
    const over = slow || avg > budget * 1.3;
    const holds = !slow && avg <= budget * 1.15;
    const clean = !slow && longs === 0 && avg <= Math.min(budget * 1.15, 19);

    if (lightest) { const was = lightest; lightest = 0; if (avg > was * 0.875) { settled = true; set(TOP - 1); return; } }

    // A climb on trial has to hold the budget, or it goes back a step and that step stays blocked for a week.
    if (trying) {
      if (!holds) {
        const tried = rank(level, sharp), { back } = trying;
        trying = null; climbing = false;
        set(back.level, back.sharp); remember({ failed: tried, failedAt: Date.now() });
        return;
      }
      if (++trying.runs >= 2) trying = null;
      return;
    }

    // Extra sharpness goes first, one step at a time, before anything the castle draws.
    if (sharp && over) {
      cleanRuns = 0;
      if (++overRuns < 2 && avg <= 40) return;
      overRuns = 0; climbing = false;
      set(0, avg > 40 ? 0 : sharp - 1);
      return;
    }
    overRuns = 0;
    if (slow) {
      cleanRuns = 0;
      if (++slowRuns < 2 && avg <= 40) return;
      slowRuns = 0; climbing = false;
      if (level < TOP) { const next = Math.min(TOP, level + (avg > 40 ? 2 : 1)); if (next === TOP) lightest = avg; set(next); }
      return;
    }
    slowRuns = 0;

    // Clean for five stretches in a row: try one step back toward the full design, then sharper.
    if (!clean) { cleanRuns = 0; return; }
    if (!climbing || ++cleanRuns < 5) return;
    cleanRuns = 0;
    const up = level ? { level: level - 1, sharp: 0 }
      : sharp < STEPS && screenTop() > sharpFrom + 0.05 ? { level: 0, sharp: sharp + 1 } : null;
    if (!up || rank(up.level, up.sharp) >= ceiling()) { climbing = false; return; }
    trying = { back: { level, sharp }, runs: 0 };
    set(up.level, up.sharp);
  }

  // The pixel ratio for one of the page's canvases: caps[level], and at level 0, sharp/3 of the way to the screen's own.
  function ratio(caps = CAPS) {
    const cap = Math.min(dpr(), caps[Math.min(level, caps.length - 1)]);
    if (level || !sharp) return cap;
    return cap + (Math.max(cap, screenTop()) - cap) * sharp / STEPS;
  }

  let note = null, shown = { sum: 0, n: 0 };
  if (probe.has('fps')) {
    note = document.createElement('output'); note.className = 'pace-readout'; note.textContent = `level ${level}`;
    (document.body ? Promise.resolve() : new Promise(r => addEventListener('DOMContentLoaded', r, { once: true }))).then(() => document.body.append(note));
  }
  function show(ms) {
    if (!note || ms > 250) return;
    shown.sum += ms; shown.n++;
    if (shown.n < 30) return;
    const avg = shown.sum / shown.n; shown = { sum: 0, n: 0 };
    note.textContent = `level ${level} · sharp ${sharp}/${STEPS} of ${screenTop().toFixed(2)}x${held ? ' held' : ''} · ${avg.toFixed(1)} ms · ${Math.round(1000 / avg)} fps · ${read().chip || 'chip not named'}`;
  }
  const pace = { get level() { return level; }, get sharp() { return sharp; }, held, ratio, frame(ms) { show(ms); frame(ms); }, set };
  window.__pace = { level: () => level, sharp: () => sharp, ratio: caps => ratio(caps), screen: () => screen, page, chip: () => read().chip ?? '' };
  return pace;
}
