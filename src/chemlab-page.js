/* The private page with Chemlab's numbers, at /stats/chemlab. dashboard.js has checked the password before anything here runs. */
import { DAYS, HEAD, page, tile, card, bars, table, overTime, noteCard, notes, num, pct, time, esc } from './dashboard.js';
import { PAGE, NEWEST } from './chemlab.js';

const HOME = '/stats/chemlab', TITLE = 'Chemlab stats';
const THING = { vinegar: 'Vinegar', lemon: 'Lemon', cabbage: 'Cabbage juice', milk: 'Milk', peroxide: 'Peroxide', iodine: 'Iodine', water: 'Water', bakingsoda: 'Baking soda', washingsoda: 'Washing soda', epsom: 'Epsom salt', cornstarch: 'Cornstarch', yeast: 'Yeast', eggshell: 'Eggshell' };
const FOUND = { fizz: 'Fast fizz', foam: 'Foam tower', pink: 'Purple turns pink', blue: 'Purple turns blue', green: 'Purple turns green', curds: 'Milk in pieces', cloud: 'A solid from two clear liquids', clear: 'The cloud disappears', shell: 'The vanishing shell', ink: 'Instant ink', erase: 'The colour eraser', fade: 'Iodine in hiding', clock: 'The ink comes back', back: 'Purple comes back', unclump: 'The lumps let go' };
const SCENE = { ...FOUND, nothing: 'Nothing happened', dissolve: 'A powder dissolves' }, WHERE = { room: 'In the kitchen', table: 'At the bowl', atoms: 'In the zoom', flash: 'In the magnesium flash' };
const LAST = { look: 'Looking around', open: 'Opened something', close: 'Closed something', take: 'Took something', mix: 'Mixed', empty: 'Emptied the bowl', zoom: 'Opened a zoom', hand: 'Moved the atom', show: 'Pressed "Show me"', back: 'Left a zoom', notes: 'Opened the notebook', table: 'Opened the periodic table', flash: 'Lit the magnesium', lighter: 'Tried the lighter', feedback: 'Opened the feedback page', privacy: 'Read what is counted', reset: 'Started over' };
const called = (names, k) => Object.hasOwn(names, k) ? names[k] : esc(k), mix = l => l.map(k => called(THING, k)).join(' + ');
const mid = l => l.length ? [...l].sort((a, b) => a - b)[l.length >> 1] : null, count = (l, f) => l.filter(f).length;
/* adds up lists of [key, numbers]: Map of key to { visits, sums } */
const add = lists => { const m = new Map(); for (const l of lists) for (const [k, ...v] of l) { const r = m.get(k) || { visits: 0, sums: v.map(() => 0), all: [] }; r.visits++; v.forEach((n, i) => { r.sums[i] += n; }); r.all.push(v[0]); m.set(k, r); } return [...m].map(([k, r]) => ({ k, ...r })); };

export async function chemlabPage(request, url, store) {
  const to = (path, more = {}) => new Response(null, { status: 303, headers: { Location: path, ...more } });
  if (url.pathname === HOME + '/feedback/delete' && request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return page('<h1>Not allowed</h1>', 403, {}, TITLE);
    let ids = []; try { ids = (await request.formData()).getAll('id').map(String); } catch { }
    await store.removeNotes(ids); return to(HOME + '/feedback');
  }
  if (url.pathname === HOME + '/feedback') { const from = Math.min(1e4, Math.max(0, Math.floor(+url.searchParams.get('from') || 0))); return page(notes(await store.listNotes(from, PAGE), HOME), 200, {}, TITLE); }
  if (url.pathname === HOME + '/visits.csv') { const v = await store.visits(0); return new Response(v ? csv(v) : 'daily reading limit reached, try again tomorrow\n', { headers: { ...HEAD, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="chemlab-visits.csv"' } }); }
  if (url.pathname !== HOME) return page(`<h1>Not found</h1><p><a href="${HOME}">Back to the stats</a></p>`, 404, {}, TITLE);
  const days = [7, 30, 90, 0].find(d => String(d) === url.searchParams.get('days')) ?? 30, [v, n] = [await store.visits(days), await store.listNotes(0, 3)];
  return page(top(days) + (v ? show(v, days, n) : '<p>The daily reading limit is reached. It resets at midnight UTC.</p>'), 200, {}, TITLE);
}

const top = days => `<header><h1>${TITLE}</h1><form method="post" action="/stats/logout"><a href="/stats">Shrinewatch</a> <a href="${HOME}/visits.csv">Download all as a table</a> <button>Log out</button></form></header>
  <nav><div role="group" aria-label="Time">${DAYS.map(([d, n]) => `<a href="${HOME}?days=${d}"${d === days ? ' aria-current="true"' : ''}>${n}</a>`).join('')}</div></nav>`;

function show(v, days, n) {
  const say = noteCard(n, HOME, 'Nothing yet. Players can write from the notebook, and the game asks once they have found five surprises.');
  if (!v.length) return say + '<p class="none">No visits in this selection yet. They appear here within ten minutes of someone leaving the game.</p>';
  const fresh = v.filter(x => x.fresh), N = fresh.length, of = (a, b) => `${pct(a, b)} <i>${num(a)} of ${num(b)}</i>`, step = (name, f) => { const c = count(fresh, f); return [name, c / N, `${pct(c, N)} <i>${num(c)}</i>`]; };
  const first = fresh.filter(x => x.found.length).map(x => Math.min(...x.found.map(f => f[1]))), days2 = Object.entries(Object.groupBy(v, x => Math.floor(x.hour / 24))).map(([d, l]) => ({ d: +d, n: l.length })).sort((a, b) => a.d - b.d);
  const got = add(fresh.map(x => x.found)), finds = [...new Set([...Object.keys(FOUND), ...got.map(f => f.k)])].map(k => got.find(f => f.k === k) || { k, visits: 0, all: [] }).sort((a, b) => b.visits - a.visits);
  const mixes = add(v.map(x => x.mixes.map(([l, times, did]) => [[...l].sort().join(), times, did]))).sort((a, b) => b.visits - a.visits || b.sums[0] - a.sums[0]), dud = mixes.filter(m => !m.sums[1]);
  const zooms = add(v.map(x => x.zooms)).sort((a, b) => b.sums[0] - a.sums[0]), opened = zooms.reduce((a, z) => a + z.sums[0], 0), zoomed = count(v, x => x.zooms.length);
  const tally = (l, names) => { const c = add(l.map(k => [[k]])).sort((a, b) => b.visits - a.visits).slice(0, 12), all = l.length; return bars(c.map(r => [called(names, r.k), r.visits / all, `${pct(r.visits, all)} <i>${num(r.visits)}</i>`])); };
  const ran = [0, 1].map(t => [t ? 'Phone or tablet' : 'Computer', v.filter(x => x.touch === t)]).filter(r => r[1].length), els = add(v.map(x => x.els)).sort((a, b) => b.visits - a.visits);
  return (v.length < 50 ? `<p class="few">Only ${num(v.length)} ${v.length === 1 ? 'visit' : 'visits'} so far. Percentages can still swing a lot.</p>` : v.length === NEWEST ? `<p class="few">Showing the newest ${num(NEWEST)} visits.</p>` : '') +
    `<div class="tiles">${tile('Visits', num(v.length), `${num(N)} by new players`)}${tile('Typical visit', time(mid(v.map(x => x.secs))), 'min:sec, without long pauses')}${tile('First surprise', time(mid(first)), 'new players, min:sec')}${tile('Opened a zoom', pct(zoomed, v.length), 'of all visits')}</div><div class="grid">` + say +
    card('Visits over time', '', overTime(days2, days, ['visit', 'visits']), true) +
    card('How far new players get', 'In their first visit. A big drop between two lines is where people get stuck.', N ? bars([step('Took something', x => x.taken.length), step('Mixed two things', x => x.mixes.length), step('Found a surprise', x => x.found.length), step('Opened a zoom', x => x.zooms.length), step('Five surprises', x => x.found.length >= 5), step('Lit the magnesium', x => x.flash)]) : '<p class="none">Nothing yet.</p>') +
    card('The last thing before leaving', '', tally(v.map(x => x.last.split(' ')[0]), LAST)) +
    card('Which surprises are found', 'New players, in their first visit. The ones at the bottom may need a better hint.', table(['Surprise', 'Found by', 'Typically after'], finds.map(f => [called(FOUND, f.k), of(f.visits, N), time(mid(f.all))])), true) +
    card('What people do in the zoom', `${num(opened)} ${opened === 1 ? 'zoom' : 'zooms'} opened. The rest left before the key step or moved the slider past it.`, table(['Zoom', 'Opened', 'Moved the atom', 'Pressed "Show me"', 'Seen to the end'], zooms.map(z => [called(SCENE, z.k), num(z.sums[0]), pct(z.sums[1], z.sums[0]), pct(z.sums[2], z.sums[0]), pct(z.sums[3], z.sums[0])])), true) +
    card('Mixes where nothing happened', 'The popular ones are ideas for new reactions.', table(['Mix', 'Visits', 'Times'], dud.slice(0, 20).map(m => [mix(m.k.split(',')), num(m.visits), num(m.sums[0])]))) +
    card('Mixes that did something', '', table(['Mix', 'Visits', 'Times'], mixes.filter(m => m.sums[1]).slice(0, 20).map(m => [mix(m.k.split(',')), num(m.visits), num(m.sums[0])]))) +
    card('What new players take first', '', tally(fresh.filter(x => x.taken.length).map(x => x.taken[0]), THING)) +
    card('Elements found', 'Visits in which each element was found.', bars(els.map(e => [esc(e.k), e.visits / v.length, `${pct(e.visits, v.length)} <i>${num(e.visits)}</i>`]))) +
    card('Where people were when they left', '', tally(v.map(x => x.left), WHERE)) +
    card('How smoothly the zoom runs', 'Pictures per second. Jerky: 30% or more of the seconds had fewer than 50.', table(['Device', 'Visits', 'Pictures/s', 'Jerky'], ran.map(([name, l]) => { const f = l.filter(x => x.fps !== null); return [name, num(l.length), f.length ? num(f.reduce((a, x) => a + x.fps, 0) / f.length) : '–', pct(count(f, x => x.slow >= 300), f.length)]; }))) + '</div>';
}

/* every value is a number or was checked by cleanVisit, so nothing here can be read as a formula or break a cell */
function csv(v) { const list = (l, f) => l.map(f).join(' / ');
  return ['time_utc,version,seconds,touch,new_player,surprises_before,surprises_after,left_from,last_action,flash,zoom_fps,zoom_slow_permille,taken,mixes,found_at_seconds,elements_at_seconds,zooms_opened_hand_show_end', ...v.map(x => [new Date(x.hour * 36e5).toISOString().slice(0, 13) + ':00', x.ver, x.secs, x.touch, x.fresh, x.had, x.have, x.left, x.last, x.flash, x.fps ?? '', x.slow ?? '', x.taken.join(' '), list(x.mixes, m => `${m[0].join('+')} x${m[1]}${m[2] ? '' : ' nothing'}`), list(x.found, f => f.join(' ')), list(x.els, f => f.join(' ')), list(x.zooms, z => z.join(' '))].join())].join('\n') + '\n'; }
