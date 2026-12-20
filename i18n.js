// UI language: the pages are written in English; this file swaps the text for German when
// localStorage.lang === 'de'. Exact strings come from DE, interpolated ones from PAT.
// A MutationObserver keeps re-rendered parts translated; terminals (.xterm) and diffs are skipped.
(function () {
  const DE = {
    'AI analytics & running time': 'AI Analytics & Running-Zeit',
    'Reopen past AI sessions': 'Alte AI-Sessions wieder öffnen',
    'Folders': 'Ordner',
    'Settings': 'Einstellungen',
    'Search or enter a path…': 'Suchen oder Pfad eingeben…',
    'New console (in the active tab\'s folder or the entered path)': 'Neue Console (im Ordner des aktiven Tabs oder im eingegebenen Pfad)',
    'Back to tabs (Esc)': 'Zurück zu den Tabs (Esc)',
    'Back': 'Zurück',
    'Session history': 'Session-Verlauf',
    'Search sessions…': 'Sessions durchsuchen…',
    'Parent folder': 'Übergeordneter Ordner',
    'Go to the default folder': 'Zum Standard-Ordner',
    'Root folder': 'Root-Ordner',
    'Running time (today)': 'Running-Zeit (heute)',
    'Reset today\'s running time': 'Heutige Running-Zeit zurücksetzen',
    'Restart': 'Neu starten',
    'connecting…': 'verbinde…',
    'TTY active': 'TTY aktiv',
    'exited': 'beendet',
    'disconnected': 'getrennt',
    'No console selected — open one with +': 'Keine Console ausgewählt — über + öffnen',
    'New in': 'Neu in',
    'Resume last session': 'Letzte Session fortsetzen',
    'Loading…': 'Lade…',
    'Loading sessions…': 'Lade Sessions…',
    'No sessions found': 'Keine Sessions gefunden',
    'No tabs': 'Keine Tabs',
    'All': 'Alle',
    'done': 'fertig',
    'running': 'läuft',
    'Add section': 'Section anlegen',
    'Open a console in this folder': 'Console in diesem Ordner öffnen',
    'Open in Explorer': 'Im Explorer öffnen',
    'Show files': 'Dateien anzeigen',
    'Open in VS Code': 'In VS Code öffnen',
    'Open the folder in VS Code': 'Ordner in VS Code öffnen',
    'Click a file to preview it': 'Datei anklicken für eine Vorschau',
    'Binary file — no preview': 'Binärdatei — keine Vorschau',
    '(first MB)': '(erstes MB)',
    'Close (Esc)': 'Schließen (Esc)',
    'broken .git': '.git defekt',
    'Sections': 'Sortierung',
    'Sort sections': 'Sections sortieren',
    'Collapse all sections': 'Alle Sections zuklappen',
    'Expand all sections': 'Alle Sections aufklappen',
    'Fixed, new at end': 'Fest, neue ans Ende',
    'Last finished first': 'Zuletzt fertig oben',
    'Closing the window': 'Fenster schließen',
    'What the X of the desktop app does': 'Was das X der Desktop-App macht',
    'Quit the app': 'App beenden',
    'Keep running in the tray': 'Im Tray weiterlaufen',
    'Ask': 'Fragen',
    'Browser access': 'Browser-Zugriff',
    'Off: only the app window has access': 'Aus: nur das App-Fenster hat Zugriff',
    'Open:': 'Offen:',
    'No answer': 'Keine Antwort',
    'Show git (changes, graph, diff)': 'Git anzeigen (Changes, Graph, Diff)',
    'Session running…': 'Session läuft…',
    'General': 'Allgemein',
    'Language': 'Sprache',
    'Notifications': 'Benachrichtigungen',
    'When a session finishes or waits for input': 'Wenn eine Session fertig ist oder wartet',
    'Default folder': 'Standard-Ordner',
    'For new consoles when no tab is active': 'Für neue Consoles ohne aktiven Tab',
    'For new consoles and where the folder tree opens': 'Für neue Consoles und Start im Ordnerbaum',
    'Diff view': 'Diff-Ansicht',
    'All branches in the graph': 'Alle Branches im Graph',
    'Include remote branches and tags': 'Auch Remote-Branches und Tags',
    'Running time': 'Running-Zeit',
    'Sidebar width': 'Sidebar-Breite',
    'Data': 'Daten',
    'Stored in': 'Gespeichert in',
    'For all Hearth windows of this user (browser and app)': 'Für alle Hearth-Fenster dieses Benutzers (Browser und App)',
    'Database not available – this browser only': 'Datenbank nicht verfügbar – nur in diesem Browser',
    'Default (270 px)': 'Standard (270 px)',
    'Reset today\'s time': 'Heutige Zeit zurücksetzen',
    'Reset': 'Zurücksetzen',
    'AI assistants': 'AI-Assistenten',
    'installed': 'installiert',
    'not found': 'nicht gefunden',
    'Install': 'Installieren',
    'All installed': 'Alle installiert',
    'More AI CLIs': 'Weitere AI-CLIs',
    'Detection only, cannot be started as a tab yet': 'Nur Erkennung, noch nicht als Tab startbar',
    'Looked up in PATH when the server starts': 'Wird beim Server-Start im PATH gesucht',
    'Notifications on (click to turn off)': 'Benachrichtigungen aktiv (klicken zum Ausschalten)',
    'Turn on notifications': 'Benachrichtigungen einschalten',
    'This browser does not support notifications': 'Browser unterstützt keine Benachrichtigungen',
    'Done': 'Fertig',
    'Done / waiting for input': 'Fertig / wartet auf Eingabe',
    'Done / signal': 'Fertig / Signal',
    'Process exited': 'Prozess beendet',
    'Rename': 'Umbenennen',
    'Set label': 'Label setzen',
    'Drag to resize · double-click to reset': 'Ziehen: Breite ändern · Doppelklick: Standard',
    'Remove label': 'Label entfernen',
    'e.g. private': 'z.B. privat',
    'Filter by label': 'Nach Label filtern',
    'Close': 'Schließen',
    'Show/hide folders': 'Ordner ein-/ausblenden',
    'Load': 'Laden',
    'Repo path, e.g. C:\\work\\project': 'Repo-Pfad, z.B. C:\\work\\projekt',
    'Open': 'Öffnen',
    'Open the selected file in VS Code': 'Gewählte Datei in VS Code öffnen',
    'Previous change (Shift+F7 / p)': 'Vorherige Änderung (Shift+F7 / p)',
    'Next change (F7 / n)': 'Nächste Änderung (F7 / n)',
    'Switch between side-by-side and 1-file': 'Zwischen Side-by-side und 1-File umschalten',
    'Select a file or commit': 'Datei oder Commit auswählen',
    '(empty)': '(leer)',
    'up to date': 'aktuell',
    'no upstream': 'kein Upstream',
    'No upstream – the branch is not connected to a remote.': 'Kein Upstream – Branch ist mit keinem Remote verbunden.',
    'Commit message (Ctrl+Enter)': 'Commit-Nachricht (Strg+Enter)',
    'Commit message is missing': 'Commit-Nachricht fehlt',
    '✓ Commit created': '✓ Commit erstellt',
    '− all': '− alle',
    '+ all': '+ alle',
    'Drag files here to stage them': 'Dateien hierher ziehen zum Stagen',
    'No local changes': 'Keine lokalen Änderungen',
    '← local changes': '← lokale Änderungen',
    '(no text diff)': '(keine Textdiff)',
    '(binary)': '(binär)',
    'Show/hide remote branches and all refs': 'Remote-Branches und alle Refs ein-/ausblenden',
    '⟳ Refresh': '⟳ Aktualisieren',
    'Turns / prompts per CLI': 'Turns / Prompts pro CLI',
    'last 14 days (local logs)': 'letzte 14 Tage (lokale Logs)',
    'AI CLI running time': 'AI CLI Running-Zeit',
    'Activity per day': 'Aktivität pro Tag',
    'Turns (14 days)': 'Turns (14 Tage)',
    'last 14 days': 'letzte 14 Tage',
    'by turns (14 days)': 'nach Turns (14 Tage)',
    'Activity by hour': 'Aktivität nach Uhrzeit',
    '0–23 h (14 days)': '0–23 Uhr (14 Tage)',
    'Running time today': 'Running-Zeit heute',
    'No data yet': 'Noch keine Daten',
    'Top projects': 'Top Projekte',
    'Models': 'Modelle',
    'All AI CLIs combined': 'Alle AI-CLIs kombiniert',
    'Back to Hearth': 'Zurück zu Hearth',
    'Most used CLI (14d)': 'Meistgenutzte CLI (14d)',
    'Rename section': 'Section umbenennen',
    'Running time per section': 'Running-Zeit pro Section',
    '30 days (today in brackets)': '30 Tage (heute in Klammern)',
    'Switch to the console view': 'Zur Console-Ansicht wechseln',
    'New tab in this folder': 'Neuer Tab in diesem Ordner',
    'Close all tabs in this folder': 'Alle Tabs in diesem Ordner schließen',
    'Rename session': 'Session umbenennen',
    'Git operations': 'Git Operationen',
    'no data yet': 'noch keine Daten',
    'Commit message missing': 'Commit-Nachricht fehlt',
    'Command missing': 'Befehl fehlt',
    'Only in the desktop app': 'Nur in der Desktop-App',
    'Commit created': 'Commit erstellt',
  };
  const PAT = [
    [/^running (.+)$/, 'läuft $1'],
    [/^Custom width: (.+)$/, 'Eigene Breite: $1'],
    [/^([▸▾]) More AI CLIs$/, '$1 Weitere AI-CLIs'],
    [/^Install (.+)$/, 'Installieren $1'],
    [/^New in (.+)$/, 'Neu in $1'],
    [/^Resume the last (.+) session in this folder$/, 'Letzte $1-Session in diesem Ordner fortsetzen'],
    [/^Last (.+)$/, 'Letzte $1'],
    [/^No active (.+) session open\.$/, 'Keine aktive $1-Session offen.'],
    [/^([▸▾]) Git operations$/, '$1 Git Operationen'],
    [/^Commit all \((\d+)\)$/, 'Commit alle ($1)'],
    [/^Commit (\w{7}) \((\d+) files\)$/, 'Commit $1 ($2 Dateien)'],
    [/^Local changes \((\d+)\)$/, 'Lokale Änderungen ($1)'],
    [/^not committed · (.+)$/, 'nicht committet · $1'],
    [/^(.) all branches$/, '$1 alle Branches'],
    [/^(.) all$/, '$1 alle'],
    [/^Open in VS Code \(line (\d+)\)$/, 'In VS Code öffnen (Zeile $1)'],
    [/^Total \((\d+d)\): (.+)$/, 'Gesamt ($1): $2'],
    [/^(.+): total (.+), today (.+)$/, '$1: Gesamt $2, Heute $3'],
    [/^Folder not found: (.+)$/, 'Ordner nicht gefunden: $1'],
    [/^File not found: (.+)$/, 'Datei nicht gefunden: $1'],
    [/^Port (\d+) is already in use$/, 'Port $1 ist schon belegt'],
  ];
  const lang = () => (localStorage.lang === 'de' ? 'de' : 'en');
  function T(s) {
    if (lang() !== 'de' || typeof s !== 'string') return s;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s), core = m[2];
    if (!core) return s;
    if (DE[core] !== undefined) return m[1] + DE[core] + m[3];
    for (const [re, rep] of PAT) if (re.test(core)) return m[1] + core.replace(re, rep) + m[3];
    return s;
  }
  // originals, so switching back to English restores them
  const origText = new WeakMap(), setText = new WeakMap(), origAttr = new WeakMap();
  const ATTRS = ['title', 'placeholder'];
  const skip = el => el && el.closest && el.closest('.xterm,.sbs,#cdiff,script,style,textarea,input.ren');
  function doText(n) {
    if (skip(n.parentElement)) return;
    const cur = n.nodeValue;
    if (setText.get(n) !== cur) origText.set(n, cur);
    const out = T(origText.get(n));
    if (out !== cur) { setText.set(n, out); n.nodeValue = out; } else setText.set(n, cur);
  }
  function doAttrs(el) {
    if (skip(el)) return;
    let o = origAttr.get(el); if (!o) { o = {}; origAttr.set(el, o); }
    for (const a of ATTRS) {
      if (!el.hasAttribute(a)) continue;
      const cur = el.getAttribute(a);
      if (o['set_' + a] !== cur) o[a] = cur;
      const out = T(o[a]);
      o['set_' + a] = out;
      if (out !== cur) el.setAttribute(a, out);
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) return doText(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.nodeType === 1) { if (skip(root)) return; doAttrs(root); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.nodeType === 1 && skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n; while ((n = w.nextNode())) n.nodeType === 3 ? doText(n) : doAttrs(n);
  }
  function apply() { document.documentElement.lang = lang(); if (document.body) walk(document.body); document.title = T(document.title); }
  const obs = new MutationObserver(ms => {
    for (const m of ms) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doAttrs(m.target);
    }
  });
  function start() {
    apply();
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  window.T = T;
  window.setLang = l => { localStorage.lang = l; apply(); };
})();
