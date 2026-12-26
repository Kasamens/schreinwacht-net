/* Chemlab (https://kasamens.github.io/chemlab/), a second game that keeps its log here, apart from Shrinewatch's: its own object, its own database, its own page (chemlab-page.js).
   One anonymous row per visit. No names, no addresses, nothing that recognises a player the next time.
   New places, things and reactions need no change here: every id is a short lower case word. The page shows an id it has no name for as it is. */
import { DurableObject } from 'cloudflare:workers';
import { Notes, PAGE } from './feedback.js';

/* The free plan's daily limits are shared with the Shrinewatch relay, so this keeps well below them. */
const MAX_PER_MINUTE = 60, MAX_PER_DAY = 3000, MAX_READ = 1e6, NEWEST = 5000;
const WORD = /^[a-z]{1,16}$/, WHERE = ['room', 'table', 'atoms', 'flash'];

/* takes only what the game can send (log.js there); anything else is dropped */
export function cleanVisit(x) {
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, word = v => typeof v === 'string' && WORD.test(v), maybe = (v, hi) => v === null || int(v, 0, hi), list = (v, max, ok) => Array.isArray(v) && v.length <= max && v.every(ok);
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !/^[0-9a-z]{16}$/.test(x.id) || typeof x.ver !== 'string' || !/^[0-9a-z]{1,12}$/.test(x.ver)) return null;
  if (!int(x.secs, 0, 36000) || !int(x.touch, 0, 1) || !int(x.fresh, 0, 1) || !int(x.had, 0, 999) || !int(x.have, 0, 999) || !int(x.flash, 0, 99) || !maybe(x.fps, 250) || !maybe(x.slow, 1000)) return null;
  if (!WHERE.includes(x.left) || typeof x.last !== 'string' || !/^[a-z]{1,16}( [a-z]{1,16})?$/.test(x.last)) return null;
  if (!list(x.taken, 60, word)) return null;
  if (!list(x.mixes, 80, m => Array.isArray(m) && m.length === 3 && list(m[0], 13, word) && m[0].length > 1 && int(m[1], 1, 999) && int(m[2], 0, 1))) return null; // things, how often, whether anything happened
  if (!list(x.found, 60, f => Array.isArray(f) && f.length === 2 && word(f[0]) && int(f[1], 0, 36000))) return null; // surprise, after how many seconds
  if (!list(x.els, 60, f => Array.isArray(f) && f.length === 2 && typeof f[0] === 'string' && /^[A-Z][a-z]?$/.test(f[0]) && int(f[1], 0, 36000))) return null;
  if (!list(x.zooms, 60, z => Array.isArray(z) && z.length === 5 && word(z[0]) && z.slice(1).every(v => int(v, 0, 999)))) return null; // scene, opened, moved by hand, shown, seen to the end
  const { id, ver, secs, touch, fresh, had, have, flash, fps, slow, left, last, taken, mixes, found, els, zooms } = x;
  return { id, ver, secs, data: { touch, fresh, had, have, flash, fps, slow, left, last, taken, mixes, found, els, zooms } };
}

export class Chemlab extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.sql = ctx.storage.sql; this.minute = [0, 0]; this.ready = new Map();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS visits (id TEXT PRIMARY KEY, hour INTEGER, ver TEXT, secs INTEGER, data TEXT) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS visits_hour ON visits (hour);
      CREATE TABLE IF NOT EXISTS usage (day INTEGER PRIMARY KEY, saves INTEGER, reads INTEGER);`);
    this.notes = new Notes(this); }
  all(q, ...a) { const c = this.sql.exec(q, ...a), rows = c.toArray(); this.read = (this.read || 0) + c.rowsRead; return rows; }
  used(day) { return this.all('SELECT saves, reads FROM usage WHERE day = ?', day)[0] || { saves: 0, reads: 0 }; }
  use(day, saves, reads) { this.sql.exec('INSERT INTO usage VALUES (?1, ?2, ?3) ON CONFLICT (day) DO UPDATE SET saves = saves + ?2, reads = reads + ?3', day, saves, reads); }
  mayRead(day) { return this.used(day).reads <= MAX_READ; }
  /* a visit is reported each time its page is hidden, so the longest report wins; it keeps the hour it began */
  save(v, now = Date.now()) {
    const min = Math.floor(now / 60000), day = Math.floor(now / 864e5), hour = Math.floor(now / 36e5);
    if (this.minute[0] !== min) this.minute = [min, 0]; if (++this.minute[1] > MAX_PER_MINUTE) return 'busy';
    if (this.used(day).saves >= MAX_PER_DAY) return 'full';
    this.sql.exec('INSERT INTO visits VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (id) DO UPDATE SET secs = ?4, data = ?5 WHERE ?4 >= secs', v.id, hour, v.ver, v.secs, JSON.stringify(v.data));
    this.use(day, 1, 0); return 'saved'; }
  addNote(m, who) { return this.notes.add(m, who); }
  listNotes(from, count) { return this.notes.list(from, count); }
  removeNotes(ids) { return this.notes.remove(ids); }
  /* the newest visits of the last days (0: all), newest first; kept for ten minutes. null when the daily reading limit is reached */
  visits(days, now = Date.now()) {
    const old = this.ready.get(days), day = Math.floor(now / 864e5); if (old && now - old.at < 6e5) return old.x; if (!this.mayRead(day)) return old?.x ?? null;
    this.read = 0; const x = this.all('SELECT hour, ver, secs, data FROM visits WHERE hour >= ? ORDER BY hour DESC LIMIT ?', days ? Math.floor(now / 36e5) - days * 24 : 0, NEWEST).map(({ data, ...r }) => ({ ...r, ...JSON.parse(data) }));
    this.use(day, 0, this.read); this.ready.set(days, { at: now, x }); return x; }
}
export { PAGE, NEWEST };
