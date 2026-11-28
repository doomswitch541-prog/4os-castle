const KEY = 'castle:pace', WEEK = 7 * 864e5, TOP = 3;
const probe = new URLSearchParams(location.search);
const root = document.documentElement;

function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function write(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {   } }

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

export function createPace({ page, onChange } = {}) {
  const held = probe.has('lite');
  const s = read(), mine = s.pages?.[page], fresh = mine && Date.now() - mine.at < WEEK;
  let level = held ? Number(probe.get('lite')) || 0
    : mine ? (fresh ? mine.level : Math.max(0, mine.level - 1))
      : SLOW_CHIP.test(chip()) ? 2 : 0;
  level = Math.max(0, Math.min(TOP, Math.round(level)));
  root.dataset.pace = String(level);
  let unproven = !held && !fresh && level > 0, clean = 0;
  if (probe.has('fps')) chip();

  let n = 0, sum = 0, long = 0, quietUntil = performance.now() + 2500;
  let trial = 0, settled = false;
  let slowRuns = 0;
  const remember = () => { const o = read(); (o.pages ||= {})[page] = { level, at: Date.now() }; write(o); };
  function set(next) {
    next = Math.max(0, Math.min(TOP, next));
    if (next === level) return;
    level = next; root.dataset.pace = String(level);
    if (!held) remember();
    unproven = false;
    quietUntil = performance.now() + 700; n = sum = long = 0;
    onChange?.(level);
  }
  function frame(ms) {
    if (held || document.hidden || settled || (level >= TOP && !unproven && !trial)) return;
    if (ms > 250) { quietUntil = performance.now() + 400; n = sum = long = 0; return; }
    if (performance.now() < quietUntil) return;
    n++; sum += ms; if (ms > 42) long++;
    if (n < 40) return;
    const avg = sum / n, share = long / n; n = sum = long = 0;
    if (trial) { const was = trial; trial = 0; if (avg > was * 0.875) { settled = true; set(TOP - 1); return; } }

    if (avg > 23.5 || share > 0.2) {
      clean = 0;
      if (++slowRuns < 2 && avg <= 40) return;
      slowRuns = 0;
      if (level < TOP) { const next = Math.min(TOP, level + (avg > 40 ? 2 : 1)); if (next === TOP) trial = avg; set(next); }
      return;
    }
    slowRuns = 0;
    if (unproven && ++clean >= 12) { unproven = false; remember(); }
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
    note.textContent = `level ${level}${held ? ' held' : ''} · ${avg.toFixed(1)} ms · ${Math.round(1000 / avg)} fps · ${read().chip || 'chip not named'}`;
  }
  const pace = { get level() { return level; }, held, frame(ms) { show(ms); frame(ms); }, set };
  window.__pace = { level: () => level, page, chip: () => read().chip ?? '' };
  return pace;
}

export const paceRatio = (level, caps = [1.5, 1.15, 1, 0.8]) => Math.min(window.devicePixelRatio || 1, caps[Math.min(level, caps.length - 1)]);
