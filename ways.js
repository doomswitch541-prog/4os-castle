// The front door's ways in. The sculpture is the compass: its four glyph zones open onto the castle's four zone
// stations (app.js keeps that door pointed at the zone that's lit), and this file lays out everywhere else:
// the other pages as doors along the foot of the first screen, and under them the castle's whole thread, every
// station and every pocket a link. Each label is read from site-map.json and shown exactly as written there.
// A place already visited carries a lit knot: the same record, in this browser only, that the map reads.
import { sitePath, route } from './base.js';
import { words } from './site-nav.js';
import { beenPlaces } from './site-map.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const doors = document.getElementById('doors'), thread = document.getElementById('thread');
const here = route();

function build(data) {
  const pages = data.places.filter(p => p.kind === 'page' && p.page !== here);
  const links = [];
  const link = (a, p) => { a.href = sitePath(p.href); a.dataset.place = p.href; links.push(a); return a; };

  // the doors: each other page, by its mark, its name and its own line
  const list = el('ul', 'door-list');
  for (const p of pages) {
    const a = link(el('a', 'door'), p);
    a.append(el('span', 'door-mark', p.mark), el('span', 'door-name', p.label), words(el('span', 'door-line'), p.words));
    list.appendChild(el('li')).append(a);
  }
  doors.replaceChildren(list);
  doors.hidden = false;

  // the thread: for each page that has places of its own, its name and then its places in order, as one run of links
  const runs = [];
  for (const p of pages) {
    const own = data.places.filter(q => q.page === p.page && q.kind !== 'page');
    if (!own.length) continue;
    const run = el('div', 'thread-run'), head = link(el('a', 'thread-head'), p), ol = el('ol', 'thread-places');
    head.append(el('span', 'door-mark', p.mark), el('span', 'thread-name', p.label));
    for (const q of own) ol.appendChild(el('li', `knot knot-${q.kind}`)).append(words(link(el('a'), q), q.label));
    run.append(head, ol);
    runs.push(run);
  }
  thread.replaceChildren(...runs);
  thread.hidden = !runs.length;

  const mark = () => { const been = beenPlaces(); for (const a of links) a.classList.toggle('been', been.has(a.dataset.place)); };
  mark();
  addEventListener('pageshow', mark);
  addEventListener('storage', mark);
}

if (doors && thread) fetch(sitePath('/site-map.json')).then(r => r.json()).then(build).catch(() => {});
