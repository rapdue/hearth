// Hearth's own data: one SQLite file per user, shared by every Hearth server of that user
// (browser server, desktop app), so they all see the same settings, labels and running time.
//   Windows  %APPDATA%\hearth\hearth.db
//   macOS    ~/Library/Application Support/hearth/hearth.db
//   Linux    $XDG_CONFIG_HOME/hearth/hearth.db (~/.config)
//   HEARTH_DATA=<folder> overrides the folder (Docker: a mounted volume).
const fs = require('fs');
const os = require('os');
const path = require('path');

function dataDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.HEARTH_DATA) return env.HEARTH_DATA;
  if (platform === 'win32') return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'hearth');
  if (platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'hearth');
  return path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'hearth');
}

const MAX_KEY = 64;
const MAX_VALUE = 1 << 20;
const TICK_MEMORY = 120; // seconds a counted tick is remembered, to drop the same second sent twice

// file: path of the database, or ':memory:' for tests.
function openStore(file = path.join(dataDir(), 'hearth.db')) {
  const { DatabaseSync } = require('node:sqlite');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`
    pragma journal_mode = wal;
    pragma busy_timeout = 3000;
    create table if not exists meta (key text primary key, value text);
    create table if not exists settings (key text primary key, value text not null);
    create table if not exists ai_time (day text not null, kind text not null, sec integer not null default 0, primary key (day, kind));
    create table if not exists section_time (day text not null, dir text not null, sec integer not null default 0, primary key (day, dir));
  `);
  const q = {
    initialized: db.prepare(`select 1 from meta where key = 'initialized'`),
    markInit: db.prepare(`insert or ignore into meta (key, value) values ('initialized', datetime('now'))`),
    all: db.prepare(`select key, value from settings`),
    putNew: db.prepare(`insert or ignore into settings (key, value) values (?, ?)`),
    put: db.prepare(`insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value`),
    del: db.prepare(`delete from settings where key = ?`),
    add: db.prepare(`insert into ai_time (day, kind, sec) values (?, ?, ?) on conflict (day, kind) do update set sec = sec + excluded.sec`),
    seed: db.prepare(`insert or ignore into ai_time (day, kind, sec) values (?, ?, ?)`),
    day: db.prepare(`select kind, sec from ai_time where day = ?`),
    since: db.prepare(`select day, kind, sec from ai_time where day >= ? order by day`),
    clearDay: db.prepare(`delete from ai_time where day = ?`),
    addSec: db.prepare(`insert into section_time (day, dir, sec) values (?, ?, ?) on conflict (day, dir) do update set sec = sec + excluded.sec`),
    secSince: db.prepare(`select day, dir, sec from section_time where day >= ?`),
    clearSecDay: db.prepare(`delete from section_time where day = ?`),
  };
  const tx = fn => { db.exec('begin immediate'); try { const r = fn(); db.exec('commit'); return r; } catch (e) { db.exec('rollback'); throw e; } };
  const seen = new Map(); // tab id -> Set of epoch seconds already counted

  const settings = () => Object.fromEntries(q.all.all().map(r => [r.key, r.value]));
  const valid = (k, v) => typeof k === 'string' && k.length > 0 && k.length <= MAX_KEY && (v === null || (typeof v === 'string' && v.length <= MAX_VALUE));
  const dayTotals = day => Object.fromEntries(q.day.all(day).map(r => [r.kind, r.sec]));

  return {
    file,
    // { initialized, settings: {key: string} }
    getSettings() { return { initialized: !!q.initialized.get(), settings: settings() }; },

    // set: {key: string | null (removes)}. init is a browser's first contact: its old values
    // (and running-time history {day: {kind: sec}}) only fill what the database does not have yet.
    saveSettings({ set = {}, init = false, hist = null } = {}) {
      tx(() => {
        for (const [k, v] of Object.entries(set)) {
          if (!valid(k, v) || (init && v === null)) continue;
          if (v === null) q.del.run(k); else (init ? q.putNew : q.put).run(k, v);
        }
        if (init && hist && typeof hist === 'object') {
          for (const [day, kinds] of Object.entries(hist)) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !kinds || typeof kinds !== 'object') continue;
            for (const [kind, sec] of Object.entries(kinds)) if (Number.isInteger(sec) && sec > 0) q.seed.run(day, String(kind).slice(0, 32), sec);
          }
        }
        if (init) q.markInit.run();
      });
      return this.getSettings();
    },

    // Changes one window made to the list of open tabs (key holds it as JSON). Merged here, so
    // windows working at the same time do not overwrite each other's tabs. add: new tabs;
    // update: changed ones, ignored when another window has closed them; remove: ids.
    saveTabs({ key = '', add = [], update = [], remove = [] } = {}) {
      if (!/^consoleTabs(@|$)/.test(key) || key.length > MAX_KEY) return { error: 'bad key' };
      return tx(() => {
        let list = [];
        try { list = JSON.parse(settings()[key] || '[]'); } catch {}
        const byId = new Map(list.map(t => [t.id, t]));
        for (const t of add) if (t && t.id) byId.set(t.id, t);
        for (const t of update) if (t && byId.has(t.id)) byId.set(t.id, t);
        for (const id of remove) byId.delete(id);
        const value = JSON.stringify([...byId.values()]);
        if (valid(key, value)) q.put.run(key, value);
        return { value };
      });
    },

    // ticks: {tabId: {kind, secs: [epoch seconds the tab was working]}}. A second already counted
    // for that tab (another window showing the same session) is not counted again.
    // Days are local calendar days of the server. Returns today's totals.
    addTime({ ticks = {}, now = Date.now() } = {}) {
      const nowSec = Math.floor(now / 1000);
      const add = new Map(); // "day\u0000kind" -> sec
      const addDir = new Map(); // "day\u0000dir" -> sec: AI CLI time per section folder (not shells)
      for (const [tab, t] of Object.entries(ticks)) {
        if (!t || !Array.isArray(t.secs)) continue;
        const kind = String(t.kind || 'shell').slice(0, 32);
        const dir = kind !== 'shell' && typeof t.dir === 'string' && t.dir ? t.dir.slice(0, 1024) : '';
        let s = seen.get(tab); if (!s) seen.set(tab, s = new Set());
        for (const sec of t.secs) {
          if (!Number.isInteger(sec) || sec > nowSec + 5 || sec < nowSec - TICK_MEMORY || s.has(sec)) continue;
          s.add(sec);
          const k = localDay(sec * 1000) + '\u0000' + kind;
          add.set(k, (add.get(k) || 0) + 1);
          if (dir) { const kd = localDay(sec * 1000) + '\u0000' + dir; addDir.set(kd, (addDir.get(kd) || 0) + 1); }
        }
      }
      for (const [tab, s] of seen) { for (const sec of s) if (sec < nowSec - TICK_MEMORY) s.delete(sec); if (!s.size) seen.delete(tab); }
      if (add.size) tx(() => {
        for (const [k, n] of add) { const [day, kind] = k.split('\u0000'); q.add.run(day, kind, n); }
        for (const [k, n] of addDir) { const [day, dir] = k.split('\u0000'); q.addSec.run(day, dir, n); }
      });
      return { day: localDay(now), sec: dayTotals(localDay(now)) };
    },

    // {day: {kind: sec}} for the last `days` days including today.
    timeHistory(days = 30, now = Date.now()) {
      const from = localDay(now - (days - 1) * 86400000);
      const out = {};
      for (const r of q.since.all(from)) (out[r.day] ||= {})[r.kind] = r.sec;
      return out;
    },

    // {dir: {tot, tod}}: AI CLI running time per section folder over the last `days` days, and today.
    sectionTime(days = 30, now = Date.now()) {
      const today = localDay(now), out = {};
      for (const r of q.secSince.all(localDay(now - (days - 1) * 86400000))) {
        const o = (out[r.dir] ||= { tot: 0, tod: 0 });
        o.tot += r.sec; if (r.day === today) o.tod += r.sec;
      }
      return out;
    },

    resetDay(day = localDay(Date.now())) { tx(() => { q.clearDay.run(day); q.clearSecDay.run(day); }); return { day, sec: {} }; },

    close() { db.close(); },
  };
}

function localDay(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

module.exports = { openStore, dataDir, localDay };
