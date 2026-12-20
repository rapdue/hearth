// Settings and sidebar state shared by every Hearth window (browser and desktop app) live in the
// server's SQLite file. The pages keep using localStorage: this script runs first, fills the shared
// keys from the server, sends changes back, and picks up changes made in other windows.
(() => {
  // Shared everywhere, whatever server a window talks to.
  const SHARED = ['lang', 'homeDir', 'diffMode', 'allb', 'consoleNotify', 'moreAi', 'consoleLabels', 'consoleGrpNames', 'secSort',
    'consoleSecs', 'consoleCol', 'consoleSideW', 'consoleLastClosed', 'appClose'];
  // Open tabs point at processes of one server, so they are shared per server port only:
  // two servers sharing one list would each start every tab (AI sessions resumed twice).
  const PER_SERVER = ['consoleTabs'];
  // Keys of the first version: a browser that synced then has already brought these in.
  const FIRST_KEYS = ['lang', 'homeDir', 'diffMode', 'allb', 'consoleNotify', 'moreAi', 'consoleLabels', 'consoleGrpNames', 'secSort'];

  const call = (method, url, body) => {
    const x = new XMLHttpRequest(); // synchronous on purpose: the page must not read settings before they are here
    x.open(method, url, false);
    if (body) { x.setRequestHeader('content-type', 'application/json'); x.setRequestHeader('x-gv', '1'); }
    x.send(body ? JSON.stringify(body) : null);
    if (x.status !== 200) throw new Error('settings ' + x.status);
    return JSON.parse(x.responseText);
  };

  let srv, map;
  try {
    srv = call('GET', '/api/settings');
    window.HEARTH_DB = srv.file; // shown in the settings page
    window.HEARTH_ENV = srv.env || window.HEARTH_ENV; // platform, home folder, default shell
    // localStorage key -> database key
    map = Object.fromEntries([...SHARED.map(k => [k, k]), ...PER_SERVER.map(k => [k, `${k}@${srv.env?.server || srv.env?.port || location.port || 'default'}`])]);

    // Bring in what this browser (or the app) had for keys it has not synced yet: first contact,
    // or keys added in a later version. Only fills what the database does not know yet.
    const first = localStorage.hearthSynced !== '1';
    let done = [];
    try { done = JSON.parse(localStorage.hearthSyncedKeys || 'null') || (first ? [] : FIRST_KEYS); } catch {}
    const todo = Object.keys(map).filter(k => !done.includes(k));
    if (todo.length) {
      const set = {};
      for (const k of todo) { const v = localStorage.getItem(k); if (v !== null) set[map[k]] = v; }
      let hist = null;
      if (first) try {
        hist = JSON.parse(localStorage.consoleAiHist || 'null');
        const cur = JSON.parse(localStorage.consoleAiTime || 'null');
        if (cur && cur.day && cur.sec) (hist ||= {})[cur.day] = cur.sec;
      } catch {}
      srv = { ...srv, ...call('POST', '/api/savesettings', { init: true, set, hist }) };
      localStorage.hearthSynced = '1';
      localStorage.hearthSyncedKeys = JSON.stringify([...done, ...todo]);
    }
  } catch { return; } // no store on the server: the page just works with localStorage as before

  const keys = Object.keys(map);
  const snap = () => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)]));
  for (const k of keys) {
    const v = srv.settings[map[k]];
    if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v);
  }

  let last = snap();
  const flush = keepalive => {
    const now = snap(), set = {};
    let n = 0;
    for (const k of keys) if (now[k] !== last[k]) { set[map[k]] = now[k]; n++; }
    if (!n) return;
    last = now;
    fetch('/api/savesettings', { method: 'POST', keepalive, headers: { 'content-type': 'application/json', 'x-gv': '1' }, body: JSON.stringify({ set }) }).catch(() => {});
  };
  setInterval(() => flush(false), 1000);
  addEventListener('pagehide', () => flush(true));

  // Changes from other windows: applied when this window has no unsent change of that key,
  // then announced as a 'hearth-sync' event with the changed localStorage keys.
  setInterval(async () => {
    let s;
    try { s = await (await fetch('/api/settings')).json(); } catch { return; }
    if (!s || !s.settings) return;
    flush(false);
    const now = snap(), changed = [];
    for (const k of keys) {
      const v = s.settings[map[k]] ?? null;
      if (v === last[k] || now[k] !== last[k]) continue;
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
      last[k] = v; changed.push(k);
    }
    if (changed.length) dispatchEvent(new CustomEvent('hearth-sync', { detail: changed }));
  }, 3000);
})();
