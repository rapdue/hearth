// Hearth as a desktop app: runs the same server in-process and shows it in a window.
// The browser way (node server.js, Docker) is unchanged; this file is only used by `npm run app`.
const { app, BrowserWindow, Tray, Menu, shell, dialog, nativeImage, nativeTheme, session, Notification } = require('electron');
const path = require('path');
const crypto = require('crypto');
const { dataDir } = require('../store.js');
const { readLock } = require('../instance.js');

const HOST = '127.0.0.1';
// The app's id: it names the list of open tabs. start.ps1 / node server.js use the
// same id by default, so the app and the script share their tabs; only one of them runs it.
const ID = process.env.HEARTH_ID || 'hearth';
// The app's own server listens on a random port and answers only requests carrying a token that
// this process sets as a cookie in its window: no fixed port, nothing else can use it.
// HEARTH_PORT fixes the port instead (the token still applies).
const OWN_PORT = Number(process.env.HEARTH_PORT) || 0;
const TOKEN = crypto.randomBytes(24).toString('hex');
const ICON = path.join(__dirname, 'icon.png');
// --server: no window, only the tray icon; browser access is opened and Hearth opens in the browser.
const SERVER_ONLY = process.argv.includes('--server');

let URL = '';          // what the window shows
let EXTERNAL = false;  // true: the window shows a server this app did not start (start.ps1)
let BROWSER_URL = '';  // set while browser access is open (or the external server's address)
let BROWSER_PORT = 4455;
let hearth = null;     // the in-process server module
let win = null;
const pageWins = new Map(); // page id -> its own window
let tray = null;
let quitting = false;
let asking = false;
// Tray menu and dialogs follow the page's language setting (English unless set to German).
let LANG = 'en';
const t = (en, de) => (LANG === 'de' ? de : en);

// HEARTH_USER_DATA: own profile folder (window state, single-instance lock), e.g. to try a
// development build while the installed app is running.
if (process.env.HEARTH_USER_DATA) app.setPath('userData', process.env.HEARTH_USER_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
else {
  // Starting Hearth again brings up the running one: the window, or the browser in --server mode.
  app.on('second-instance', (_e, argv) => (argv.includes('--server') || (SERVER_ONLY && !win) ? openInBrowser() : show()));
  app.whenReady().then(boot);
}

async function boot() {
  app.setAppUserModelId('Hearth'); // Windows: name and icon of notifications
  nativeTheme.themeSource = 'dark'; // dark scrollbars and dialogs, like the page
  // A script server (start.ps1) with the same id is used instead of starting a second one:
  // same tabs, same running consoles. HEARTH_STANDALONE=1 always starts the app's own server.
  const holder = process.env.HEARTH_STANDALONE === '1' ? null : readLock(dataDir(), ID);
  const ext = holder && !holder.app && holder.port ? await findServer(holder.port) : null;
  if (ext) { URL = BROWSER_URL = ext; EXTERNAL = true; }
  else try {
    hearth = require('../server.js');
    const port = await hearth.start(OWN_PORT, HOST, { token: TOKEN, id: ID, app: true });
    URL = `http://${HOST}:${port}/`;
    await session.defaultSession.cookies.set({ url: URL, name: 'hearth_t', value: TOKEN, httpOnly: true, sameSite: 'strict' });
    hearth.onBrowserAccess(st => {
      BROWSER_PORT = st.port;
      BROWSER_URL = st.open ? `http://${HOST}:${st.open}/` : '';
      updateTray();
    });
    const st = hearth.browserState();
    BROWSER_PORT = st.port;
    // Browser access is off unless switched on in Settings (then it opens at every start);
    // --server always opens it without changing that setting.
    if (st.saved || SERVER_ONLY) await setBrowser(true, { save: !SERVER_ONLY });
  } catch (e) {
    dialog.showErrorBox('Hearth', e.code === 'EADDRINUSE'
      ? `Port ${OWN_PORT} is already in use. HEARTH_PORT=<port> picks another one.`
      : String(e && e.message || e));
    app.exit(1);
    return;
  }
  Menu.setApplicationMenu(null);
  createTray();
  setupUpdates();
  if (SERVER_ONLY) { if (BROWSER_URL) shell.openExternal(BROWSER_URL); } else createWindow();
}

// A Hearth server answers /api/settings with its env; anything else on that port is not ours.
async function findServer(port) {
  const url = `http://${HOST}:${port}/`;
  try {
    const r = await fetch(url + 'api/settings', { signal: AbortSignal.timeout(800) });
    const j = await r.json();
    return j && j.env && j.env.platform ? url : null;
  } catch { return null; }
}

// Opens or closes browser access on BROWSER_PORT. save: remember it for the next start (the
// tray menu and Settings do; --server does not). A busy port is shown, not thrown.
async function setBrowser(on, { save = true } = {}) {
  if (EXTERNAL) return true;
  try {
    await hearth.setBrowserAccess(on, BROWSER_PORT, { save });
    return true;
  } catch (e) {
    dialog.showMessageBox({ type: 'warning', title: 'Hearth', message: t('Browser access not possible', 'Browser-Zugriff nicht möglich'),
      detail: e.code === 'EADDRINUSE'
        ? t(`Port ${BROWSER_PORT} is already in use. Settings lets you pick another port.`, `Port ${BROWSER_PORT} ist schon belegt. In den Settings lässt sich ein anderer Port wählen.`)
        : String(e && e.message || e) });
    return false;
  }
}

async function openInBrowser() {
  if (EXTERNAL || BROWSER_URL || await setBrowser(true)) if (BROWSER_URL) shell.openExternal(BROWSER_URL);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 700, minHeight: 400,
    title: 'Hearth', icon: ICON, backgroundColor: '#1e1e1e', show: false,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => { win.show(); win.focus(); });
  win.loadURL(URL);

  wireLinks(win);

  // Closing the window: setting appClose (Settings → Closing the window). 'ask' (default) asks,
  // with "Auswahl merken"; 'quit' quits Hearth, with its own server that ends the consoles too
  // (connected to a script server they keep running there); 'tray' only hides the window (on
  // Linux it minimizes, since GNOME shows no tray icon without an extension). In --server mode
  // the window is an extra next to the browser: closing it leaves Hearth running in the tray.
  win.on('close', e => {
    if (quitting || SERVER_ONLY) return;
    e.preventDefault();
    if (asking) return;
    asking = true;
    closeChoice().then(m => {
      asking = false;
      if (m === 'tray') { if (process.platform === 'linux') win.minimize(); else win.hide(); }
      else if (m === 'quit') { quitting = true; app.quit(); }
    }, () => { asking = false; });
  });
  win.on('closed', () => { win = null; updateTray(); });
}

// The page counts its unseen tabs in front of its title, "(2) Hearth": shown as a dot on the
// taskbar icon (Windows) or as the app's badge (macOS, Linux docks that show one).
function badge(w, title) {
  const n = Number(/^\((\d+)\)/.exec(title)?.[1]) || 0;
  if (process.platform === 'win32') w.setOverlayIcon(n ? dot() : null, n ? String(n) : '');
  else app.setBadgeCount(n);
}

let dotImage = null;
function dot() {
  if (dotImage) return dotImage;
  const size = 32, mid = (size - 1) / 2, px = Buffer.alloc(size * size * 4); // BGRA
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++)
    if (Math.hypot(x - mid, y - mid) <= mid) px.set([0xf8, 0x93, 0x44, 0xff], (y * size + x) * 4);
  return (dotImage = nativeImage.createFromBitmap(px, { width: size, height: size, scaleFactor: 2 }));
}

// Own pages stay in the app; everything else (docs, install pages) opens in the default browser.
function wireLinks(w) {
  w.on('page-title-updated', (_e, title) => badge(w, title));
  const own = u => u.startsWith(URL.slice(0, -1));
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (own(url)) {
      const page = new globalThis.URL(url).searchParams.get('page');
      if (page) openPage(page, url); else w.loadURL(url);
    } else if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  w.webContents.on('will-navigate', (e, url) => {
    if (!own(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
}

// A sidebar page in a window of its own (one per page). Closing it gives the page back to the
// main window; the consoles keep running.
function openPage(page, url) {
  const open = pageWins.get(page);
  if (open) {
    if (open.isMinimized()) open.restore();
    open.focus();
    return;
  }
  const w = new BrowserWindow({
    width: 1100, height: 750, minWidth: 700, minHeight: 400,
    title: 'Hearth', icon: ICON, backgroundColor: '#1e1e1e',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  pageWins.set(page, w);
  w.on('closed', () => pageWins.delete(page));
  wireLinks(w);
  w.loadURL(url);
}

const api = (name, body) => fetch(URL + 'api/' + name, {
  method: body ? 'POST' : 'GET',
  headers: { cookie: 'hearth_t=' + TOKEN, ...(body ? { 'x-gv': '1', 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined,
  signal: AbortSignal.timeout(1500),
}).then(r => r.json());

// 'quit', 'tray' or 'cancel'. The page saves appClose to the server's database; read it there.
async function closeChoice() {
  let mode = 'ask';
  try { const s = (await api('settings')).settings; mode = s.appClose || 'ask'; LANG = s.lang === 'de' ? 'de' : 'en'; } catch {}
  if (mode === 'quit' || mode === 'tray') return mode;
  const { response, checkboxChecked } = await dialog.showMessageBox(win, {
    type: 'question', title: 'Hearth',
    message: t('Keep Hearth running in the tray?', 'Hearth im Tray weiterlaufen lassen?'),
    detail: EXTERNAL
      ? t('The consoles keep running in the Hearth server, also when you quit the app.', 'Die Consoles laufen im Hearth-Server weiter, auch wenn du die App beendest.')
      : t('In the tray the consoles keep running. Quit closes all consoles.', 'Im Tray laufen die Consoles weiter. Beenden schließt alle Consoles.'),
    buttons: [t('Keep running in the tray', 'Im Tray weiterlaufen'), t('Quit', 'Beenden'), t('Cancel', 'Abbrechen')],
    defaultId: 0, cancelId: 2, noLink: true,
    checkboxLabel: t('Remember my choice (Settings can change it)', 'Auswahl merken (änderbar in den Settings)'),
  });
  const choice = ['tray', 'quit', 'cancel'][response];
  if (checkboxChecked && choice !== 'cancel') try { await api('savesettings', { set: { appClose: choice } }); } catch {}
  return choice;
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 16, height: 16 }));
  tray.on('click', () => {
    if (SERVER_ONLY && !win) return openInBrowser();
    if (win && win.isVisible() && win.isFocused()) win.hide(); else show();
  });
  updateTray();
  // A language change in Settings reaches the tray menu within a few seconds.
  const syncLang = async () => { try { const l = (await api('settings')).settings.lang === 'de' ? 'de' : 'en'; if (l !== LANG) { LANG = l; updateTray(); } } catch {} };
  syncLang();
  setInterval(syncLang, 5000);
}

// Updates come from the GitHub releases (electron-updater, latest.yml). A new version downloads
// in the background and installs when Hearth quits, so running consoles are not cut off; the tray
// menu and the settings offer to restart now. Only the installed app updates: not `npm run app`,
// not the portable exe (the settings link to the release page there).
let UPDATE = null; // {version, updater} once downloaded
const upd = { status: '', percent: 0, error: '' }; // checking, downloading, ready, latest, error
function setupUpdates() {
  const mode = !app.isPackaged ? 'dev' : process.env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'auto';
  let updater = null;
  if (mode === 'auto' && process.env.HEARTH_NO_UPDATE !== '1') try { updater = require('electron-updater').autoUpdater; } catch {}
  const check = () => (updater ? updater.checkForUpdates().catch(() => {}) : Promise.resolve());
  hearth?.setAppUpdater?.({
    state: () => ({ mode: updater ? 'auto' : mode === 'auto' ? 'portable' : mode, ...upd, ready: UPDATE?.version || '' }),
    check: async () => { await check(); return { ok: true }; },
    install: () => {
      if (!UPDATE) return { error: 'No update downloaded' };
      setTimeout(() => { quitting = true; UPDATE.updater.quitAndInstall(); }, 300);
      return { ok: true };
    },
  });
  if (!updater) return;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.logger = null;
  updater.on('checking-for-update', () => { if (!UPDATE) Object.assign(upd, { status: 'checking', error: '' }); });
  updater.on('update-not-available', () => Object.assign(upd, { status: 'latest' }));
  updater.on('update-available', () => Object.assign(upd, { status: 'downloading', percent: 0 }));
  updater.on('download-progress', p => Object.assign(upd, { status: 'downloading', percent: Math.round(p.percent || 0) }));
  updater.on('error', e => { if (!UPDATE) Object.assign(upd, { status: 'error', error: String(e && e.message || e).split('\n')[0] }); });
  updater.on('update-downloaded', info => {
    UPDATE = { version: info.version, updater };
    Object.assign(upd, { status: 'ready', percent: 100 });
    updateTray();
    if (Notification.isSupported()) new Notification({ title: 'Hearth', body: t(`Version ${info.version} is ready. It installs when you quit Hearth.`, `Version ${info.version} ist bereit. Sie wird beim Beenden von Hearth installiert.`) }).show();
  });
  setTimeout(check, 10000);
  setInterval(check, 6 * 3600 * 1000);
}

function updateTray() {
  if (!tray) return;
  const browser = EXTERNAL
    ? [{ label: t('Open in browser', 'Im Browser öffnen'), click: () => shell.openExternal(BROWSER_URL) }]
    : BROWSER_URL
      ? [{ label: `${t('Open in browser', 'Im Browser öffnen')} (${BROWSER_URL.replace(/^http:\/\/|\/$/g, '')})`, click: () => shell.openExternal(BROWSER_URL) },
         { label: t('Stop browser access', 'Browser-Zugriff beenden'), click: () => setBrowser(false) }]
      : [{ label: `${t('Start browser access', 'Browser-Zugriff starten')} (Port ${BROWSER_PORT})`, click: openInBrowser }];
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: win || !SERVER_ONLY ? t('Open Hearth', 'Hearth öffnen') : t('Open in the app window', 'Im App-Fenster öffnen'), click: show },
    ...browser,
    ...(UPDATE ? [{ type: 'separator' }, { label: t(`Restart and update to ${UPDATE.version}`, `Neu starten und auf ${UPDATE.version} aktualisieren`), click: () => { quitting = true; UPDATE.updater.quitAndInstall(); } }] : []),
    { type: 'separator' },
    // Connected to a script server: quitting closes only this window, the consoles keep running there.
    { label: EXTERNAL ? t('Quit', 'Beenden') : t('Quit (closes all consoles)', 'Beenden (schließt alle Consoles)'), click: () => { quitting = true; app.quit(); } },
  ]));
  tray.setToolTip(EXTERNAL ? `Hearth – ${t('connected to', 'verbunden mit')} ${URL}` : BROWSER_URL ? `Hearth – ${t('browser access', 'Browser-Zugriff')}: ${BROWSER_URL}` : 'Hearth');
}

function show() {
  if (!win) { createWindow(); updateTray(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

app.on('before-quit', () => { quitting = true; });
// In --server mode there is no window: keep running until Quit.
app.on('window-all-closed', () => { if (!SERVER_ONLY) app.quit(); });
