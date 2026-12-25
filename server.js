const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFile, spawn } = require('child_process');
const pty = require('node-pty');
const { WebSocketServer } = require('ws');
const { createPtySessions, listShells, loginShell, winPowerShell } = require('./pty-sessions');
const { CLI_VERSIONS, checkVersions } = require('./cli-versions');
const { openStore, dataDir } = require('./store');
const { syncHooks, wantedHooks, stateOf, conversationOf } = require('./agent-hooks');
const instance = require('./instance');
const { createMcp, mcpConfig } = require('./mcp');
const zlib = require('zlib');
const { hostAllowed, originAllowed, parseHosts } = require('./hosts');
const EXTRA_HOSTS = parseHosts(process.env.HEARTH_HOSTS);
const { listContainers } = require('./containers');
const { prepareClone } = require('./clone');
const { nativePath, claudeDirToPath } = require('./paths');
const WIN = process.platform === 'win32';
// The desktop app may have been started with an old PATH (tools installed since login): see win-path.js.
// It is read again (at most every 10 s) before looking for shells and AI CLIs, so a tool installed
// while Hearth runs is found without a restart. Await it: callers within the 10 s share one read.
let pathAt = 0, pathRead = Promise.resolve();
const freshPath = () => {
  if (WIN && Date.now() - pathAt > 10000) { pathAt = Date.now(); pathRead = require('./win-path').refreshWinPath(); }
  return pathRead;
};
freshPath();
const DEFAULT_SHELL = WIN ? 'pwsh' : 'shell';
const LOCAL_BIN_PATH = `; $b = "$HOME\\.local\\bin"; $u = [Environment]::GetEnvironmentVariable('Path', 'User'); if ((Test-Path $b) -and ";$u;" -notlike "*;$b;*") { [Environment]::SetEnvironmentVariable('Path', ($u.TrimEnd(';') + ";$b"), 'User'); $env:Path += ";$b"; "Added $b to your PATH" }`;
const hasCmd = cmd => new Promise(r => execFile(WIN ? 'where' : 'which', [cmd], err => r(!err)));

// Hearth's own SQLite file (settings, labels, running time), opened on first use.
let store = null;
const getStore = () => (store ||= openStore());

const VERSION = require('./package.json').version; // shown next to the name in the top bar
const PORT = process.env.PORT || 4455;
const HOST = process.env.HOST || '127.0.0.1';

// VS Code's command line, started without a shell (paths are passed as they are).
// Windows: code.cmd only runs Code.exe with cli.js (in a versioned folder), so run those directly.
// Elsewhere: the `code` launcher on PATH. Looked up once; null when VS Code is not installed.
let vscodeCliCache;
async function vscodeCli() {
  if (vscodeCliCache !== undefined) return vscodeCliCache;
  vscodeCliCache = null;
  try {
    if (WIN) {
      const where = await new Promise(r => execFile('where.exe', ['code.cmd'], (e, out) => r(e ? '' : out)));
      const cmd = where.split(/\r?\n/).find(Boolean);
      if (cmd) {
        const bin = path.dirname(cmd), m = /"%~dp0([^"]*Code[^"]*\.exe)"\s+"%~dp0([^"]*cli\.js)"/i.exec(fs.readFileSync(cmd, 'utf8'));
        const exe = m && path.resolve(bin, m[1]), js = m && path.resolve(bin, m[2]);
        if (m && fs.existsSync(exe) && fs.existsSync(js)) vscodeCliCache = { file: exe, args: [js], env: { ELECTRON_RUN_AS_NODE: '1', VSCODE_DEV: '' } };
      }
    } else if (await hasCmd('code')) vscodeCliCache = { file: 'code', args: [], env: {} };
  } catch {}
  return vscodeCliCache;
}

function git(cwd, args) {
  return new Promise((resolve, reject) => {
    // GIT_OPTIONAL_LOCKS=0: reading (status, also the git view's auto-refresh every 3 s) never
    // takes index.lock, so git commands of the user running at the same time do not fail.
    execFile('git', args, { cwd, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr || err.message)); else resolve(stdout);
    });
  });
}

// The UI: a single-page app built from web/ (npm run web:build) into web/build. Its pages are
// routes of the app; files under /_app/immutable/ have content hashes in their names.
const WEB = path.join(__dirname, 'web', 'build');
const WEB_ROUTES = ['/', '/folders', '/history', '/settings', '/analytics', '/git'];
const MIME = { '.js': 'application/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json', '.txt': 'text/plain', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
// Text files go out compressed, which matters over a network; fonts (woff2) and images already are.
const gzipped = new Map(); // file -> { mtime, data }
function gzipOf(file) {
  const mtime = fs.statSync(file).mtimeMs, old = gzipped.get(file);
  if (old && old.mtime === mtime) return old.data;
  const data = zlib.gzipSync(fs.readFileSync(file));
  gzipped.set(file, { mtime, data });
  return data;
}
function sendWeb(req, res, rel) {
  const file = path.resolve(WEB, '.' + rel);
  if (!file.startsWith(WEB + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  const ext = path.extname(file).toLowerCase(), text = /^(\.js|\.css|\.html|\.svg|\.json|\.txt)$/.test(ext);
  const gzip = text && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    'Content-Type': (MIME[ext] || 'application/octet-stream') + (text ? '; charset=utf-8' : ''),
    'Cache-Control': rel.startsWith('/_app/immutable/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    ...(text ? { Vary: 'Accept-Encoding' } : {}),
    ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
  });
  res.end(gzip ? gzipOf(file) : fs.readFileSync(file));
  return true;
}

function send(res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

// Hearth's own updates. The newest release comes from GitHub (cached for an hour) in every mode;
// the installed desktop app also registers its updater (electron/main.js), which downloads the new
// version and installs it on restart. mode: auto (installed app), portable, dev (npm run app), server.
const RELEASES = 'https://github.com/rapdue/hearth/releases';
let appUpdater = null;
let releaseCache = { at: 0, val: '' };
async function latestRelease(force) {
  if (!force && releaseCache.at > Date.now() - 3600e3) return releaseCache.val;
  try {
    const r = await fetch('https://api.github.com/repos/rapdue/hearth/releases/latest', { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(8000) });
    if (r.ok) releaseCache = { at: Date.now(), val: String((await r.json()).tag_name || '').replace(/^v/, '') };
  } catch {}
  return releaseCache.val;
}
function setAppUpdater(u) { appUpdater = u; }

// Folder of the System section: tabs that install or update AI CLIs run there, not in a project.
function systemDir() {
  const d = path.join(dataDir(), 'system');
  try { fs.mkdirSync(d, { recursive: true }); } catch {}
  return d;
}

const api = {
  async appupdate(q) {
    const latest = await latestRelease(q.refresh === '1');
    const app = appUpdater ? appUpdater.state() : { mode: 'server', status: '' };
    return { version: VERSION, latest, url: RELEASES + (latest ? '/tag/v' + latest : ''), ...app };
  },
  // Desktop app: check now, or restart and install the downloaded version.
  async appupdateact(p) {
    if (!appUpdater) return { error: 'Only in the installed desktop app' };
    if (p.action === 'install') return appUpdater.install();
    await latestRelease(true);
    return appUpdater.check();
  },
  settings() { const s = getStore(); return { ...s.getSettings(), file: s.file, env: { platform: process.platform, home: os.homedir(), shell: WIN && winPowerShell() === 'powershell.exe' ? 'powershell' : DEFAULT_SHELL, server: SERVER_ID, version: VERSION, systemDir: systemDir(), app: !!TOKEN, browser: TOKEN ? browserState() : null } }; },
  savesettings(p) {
    const out = getStore().saveSettings(p);
    if (p.set && ('agentHooks' in p.set || 'agentHooksCli' in p.set)) syncAgentHooks();
    return out;
  },
  // Desktop app only (its server has a token): open or close browser access.
  async browseraccess(p) {
    if (!TOKEN) return { error: 'Only in the desktop app' };
    try { return await setBrowserAccess(!!p.on, p.port); }
    catch (e) { return { error: e.code === 'EADDRINUSE' ? `Port ${p.port} is already in use` : e.message, ...browserState() }; }
  },
  savetabs(p) { return getStore().saveTabs(p); },
  aitime(q) { const s = getStore(), days = Number(q.days) || 30; return { today: s.addTime(), hist: s.timeHistory(days), sections: s.sectionTime(days) }; },
  addtime(p) { return p.reset ? getStore().resetDay() : getStore().addTime({ ticks: p.ticks }); },
  // Every entry of one folder (folders first), for the file view of a section.
  async dirlist(q) {
    const p = path.resolve(String(q.path || os.homedir()));
    if (!fs.existsSync(p) || !fs.statSync(p).isDirectory()) throw new Error('Folder not found: ' + p);
    const parent = path.dirname(p) === p ? '' : path.dirname(p);
    const entries = [];
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      const full = path.join(p, e.name);
      let st = null; try { st = fs.statSync(full); } catch {}
      entries.push({ name: e.name, dir: st ? st.isDirectory() : e.isDirectory(), size: st && !st.isDirectory() ? st.size : null, mtime: st ? st.mtimeMs : null });
    }
    entries.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    return { path: p, parent, sep: path.sep, entries };
  },
  // A file's text for the preview: up to 1 MB, binary files only report their size.
  async readfile(q) {
    const p = path.resolve(String(q.path || ''));
    const st = fs.statSync(p);
    if (st.isDirectory()) throw new Error('Is a folder: ' + p);
    const LIMIT = 1024 * 1024;
    const fd = fs.openSync(p, 'r');
    try {
      const buf = Buffer.alloc(Math.min(st.size, LIMIT));
      fs.readSync(fd, buf, 0, buf.length, 0);
      if (buf.subarray(0, 8000).includes(0)) return { path: p, size: st.size, binary: true };
      return { path: p, size: st.size, text: buf.toString('utf8'), truncated: st.size > LIMIT };
    } finally { fs.closeSync(fd); }
  },
  async browse(q) {
    if (!q.path) {
      const drives = [];
      if (process.platform === 'win32') {
        for (let c = 65; c <= 90; c++) { const d = String.fromCharCode(c) + ':\\'; if (fs.existsSync(d)) drives.push(d); }
      } else drives.push('/');
      return { path: '', parent: null, home: os.homedir(), dirs: drives.map(d => ({ name: d, path: d, repo: false })) };
    }
    const p = path.resolve(q.path);
    const parent = path.dirname(p) === p ? '' : path.dirname(p);
    const dirs = [];
    for (const e of fs.readdirSync(p, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const full = path.join(p, e.name);
      dirs.push({ name: e.name, path: full, repo: fs.existsSync(path.join(full, '.git')) });
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    await Promise.all(dirs.filter(d => d.repo).map(async d => {
      try {
        const lines = (await git(d.path, ['status', '--porcelain=v1', '-b'])).split('\n').filter(Boolean);
        const head = lines[0]?.startsWith('##') ? lines.shift() : '';
        const ch = { mod: 0, add: 0, del: 0, untracked: 0, ahead: +(head.match(/ahead (\d+)/)?.[1] || 0), behind: +(head.match(/behind (\d+)/)?.[1] || 0) };
        for (const l of lines) {
          const xy = l.slice(0, 2);
          if (xy === '??') ch.untracked++; else if (xy.includes('D')) ch.del++; else if (xy.includes('A')) ch.add++; else ch.mod++;
        }
        ch.files = lines.slice(0, 15).map(l => l.slice(0, 2).replace(/ /g, '·') + ' ' + l.slice(3));
        ch.more = Math.max(0, lines.length - 15);
        d.dirty = lines.length > 0; d.changes = ch;
        // Without an upstream (or with a deleted one) there is no proof that anything was pushed.
        ch.upstream = head.includes('...') && !head.includes('[gone]') && !head.startsWith('## No commits yet');
      } catch (e) { d.repo = false; d.gitError = String(e.message || e).split('\n').find(l => l.trim()) || 'git error'; }
    }));
    return { path: p, parent, isRepo: fs.existsSync(path.join(p, '.git')), dirs };
  },
  // Cheap fingerprint for the git view's auto-refresh: work tree status and every ref.
  async gitsig(q) {
    const [st, refs] = await Promise.all([
      git(q.repo, ['status', '--porcelain=v1', '-b', '-uall']),
      git(q.repo, ['for-each-ref', '--format=%(refname) %(objectname)']).catch(() => ''),
    ]);
    let head = '';
    try { head = (await git(q.repo, ['rev-parse', 'HEAD'])).trim(); } catch {}
    return { status: st, refs: head + '\n' + refs };
  },
  async status(q) {
    const out = await git(q.repo, ['status', '--porcelain=v1', '-b', '-uall']);
    const lines = out.split('\n').filter(Boolean);
    const branch = lines[0].startsWith('##') ? lines.shift().slice(3) : '';
    const files = lines.map(l => ({ x: l[0], y: l[1], file: l.slice(3) }));
    return { branch, files };
  },
  async diff(q) {
    const f = q.file, staged = q.staged === '1';
    if (q.untracked === '1') {
      const full = path.join(q.repo, f);
      const st = fs.statSync(full);
      // git lists a repository inside this one (e.g. a worktree under .claude/) as one folder, "dir/".
      if (st.isDirectory()) return { diff: `diff --git a/${f} b/${f}\n@@ -0,0 +1 @@\n+(folder with its own git repository or worktree: open it to see its changes)` };
      if (st.size > 1e6) return { diff: '(file too large)' };
      const ls = fs.readFileSync(full, 'utf8').split('\n');
      return { diff: `diff --git a/${f} b/${f}\n@@ -0,0 +1,${ls.length} @@\n` + ls.map(l => '+' + l).join('\n') };
    }
    return { diff: await git(q.repo, ['diff', '-U99999', ...(staged ? ['--cached'] : []), '--', f]) };
  },
  async log(q) {
    const sep = '\x1f';
    const out = await git(q.repo, ['log', ...(q.all === '1' ? ['--all'] : ['HEAD', '--branches']), '--topo-order', '-n', q.n || '400',
      `--format=%H${sep}%P${sep}%an${sep}%ad${sep}%D${sep}%s`, '--date=format:%Y-%m-%d %H:%M']);
    const commits = out.split('\n').filter(Boolean).map(l => {
      const [hash, parents, author, date, refs, subject] = l.split(sep);
      return { hash, parents: parents ? parents.split(' ') : [], author, date, refs: refs ? refs.split(', ') : [], subject };
    });
    return { commits };
  },
  async files(q) {
    const meta = await git(q.repo, ['show', '-s', '--format=%an <%ae>%n%ad%n%n%B', '--date=format:%Y-%m-%d %H:%M', q.hash]);
    const out = await git(q.repo, ['diff-tree', '--no-commit-id', '--name-status', '-r', '-M', '--root', q.hash]);
    const files = out.split('\n').filter(Boolean).map(l => {
      const p = l.split('\t');
      return { status: p[0][0], old: p[0][0] === 'R' ? p[1] : '', file: p[p.length - 1] };
    });
    return { meta, files };
  },
  async cdiff(q) {
    const paths = [q.file]; if (q.old) paths.push(q.old);
    return { diff: await git(q.repo, ['show', '--format=', '-U99999', '-M', q.hash, '--', ...paths]) };
  },
  async gitop(q) {
    const ops = {
      fetch: ['fetch', '--all', '--prune'],
      pull: ['pull', '--ff-only'],
      push: ['push'],
    };
    let args = ops[q.op];
    if (!args) throw new Error('Unknown operation');
    if (q.op === 'push') {
      let hasUp = true;
      try { await git(q.repo, ['rev-parse', '--abbrev-ref', '@{u}']); } catch { hasUp = false; }
      if (!hasUp) args = ['push', '-u', 'origin', 'HEAD'];
    }
    return new Promise(resolve => {
      execFile('git', args, { cwd: q.repo, timeout: 120000, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
        (err, stdout, stderr) => resolve({ ok: !err, cmd: 'git ' + args.join(' '), output: ((stdout || '') + (stderr || '')).trim() || (err ? err.message : 'OK') }));
    });
  },
  async commit(q) {
    const msg = (q.message || '').trim();
    if (!msg) throw new Error('Commit message missing');
    let staged = true;
    try { await git(q.repo, ['diff', '--cached', '--quiet']); staged = false; } catch { staged = true; }
    if (!staged) await git(q.repo, ['add', '-A']);
    await git(q.repo, ['commit', '-m', msg]);
    return { ok: true, all: !staged };
  },
  async stage(q) {
    await git(q.repo, ['add', '--', q.file]);
    return { ok: true };
  },
  async unstage(q) {
    let hasHead = true;
    try { await git(q.repo, ['rev-parse', '--verify', 'HEAD']); } catch { hasHead = false; }
    await git(q.repo, hasHead ? ['restore', '--staged', '--', q.file] : ['rm', '--cached', '-r', '-q', '--', q.file]);
    return { ok: true };
  },
  // Folder for a git clone from the sidebar (see clone.js).
  async clonedir(p) {
    return prepareClone(p, dir => git(dir, ['remote', 'get-url', 'origin']).catch(() => ''));
  },
  async cd(q) {
    const target = path.resolve(q.cwd || os.homedir(), q.dir || '.');
    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new Error('Folder not found: ' + target);
    return { cwd: target };
  },
  async reveal(q) {
    const target = path.resolve(String(q.path || ''));
    if (!q.path || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new Error('Folder not found: ' + target);
    const open = (bin, args, opts) => spawn(bin, args, { stdio: 'ignore', ...opts }).on('error', () => {}).unref();
    if (!WIN) open(process.platform === 'darwin' ? 'open' : 'xdg-open', [target], { detached: true });
    // Setting "reuse window": reveal.ps1 looks for an Explorer window already showing the folder.
    // Not detached: a detached PowerShell gets no console and quits without doing anything.
    else if (getStore().getSettings().settings.revealReuse === '1') open('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', path.join(__dirname, 'reveal.ps1').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep)], { windowsHide: true, env: { ...process.env, HEARTH_REVEAL: target } });
    // Default, much faster: a new window. Explorer splits its command line at commas, so the path is
    // passed in quotes as it is (a Windows path cannot contain any). No windowsHide: it would open hidden.
    else open('explorer.exe', [`"${target}"`], { windowsVerbatimArguments: true });
    return { ok: true };
  },
  // Opens a file (optionally at a line) in VS Code via its vscode:// link, handed to the OS
  // (explorer.exe / open / xdg-open): no shell parses the path, and it works from the browser
  // and from the desktop app, where Electron blocks vscode:// navigation.
  async openeditor(q) {
    const target = path.resolve(String(q.path || ''));
    if (!q.path || !fs.existsSync(target)) throw new Error('File not found: ' + target);
    const line = Math.max(0, parseInt(q.line, 10) || 0);
    // VS Code's own CLI opens without asking; a vscode:// link makes VS Code ask "An external
    // application wants to open …" every time. The link stays as fallback without the CLI.
    const cli = await vscodeCli();
    if (cli) {
      const args = [...cli.args, ...(fs.statSync(target).isDirectory() ? [target] : ['--goto', target + (line ? ':' + line : '')])];
      spawn(cli.file, args, { env: { ...process.env, ...cli.env }, detached: !WIN, stdio: 'ignore', windowsHide: true }).on('error', () => {}).unref();
      return { ok: true, via: 'cli' };
    }
    const url = 'vscode://file/' + encodeURI(target.replace(/\\/g, '/')).replace(/#/g, '%23').replace(/\?/g, '%3F') + (line ? ':' + line : '');
    const bin = WIN ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(bin, [url], { detached: !WIN, stdio: 'ignore' }).on('error', () => {}).unref();
    return { ok: true, via: 'url', url };
  },
  async shells() {
    await freshPath();
    return listShells({ has: hasCmd });
  },
  // The Claude Code and Antigravity installers put the CLI in ~\.local\bin but only print a hint when
  // that folder is not on PATH: the install command adds it to the user PATH (and this terminal's).
  // Other AI coding CLIs, only reported as installed or not (no tab support).
  // install: a command (PowerShell on Windows, sh elsewhere) the UI types into a new tab for the user to confirm with Enter.
  async aiclis() {
    await freshPath();
    const has = hasCmd;
    // main: one of the five AI CLIs Hearth opens tabs for (the settings list them on their own).
    const main = [
      ['claude', 'Claude Code', 'https://code.claude.com', WIN ? 'irm https://claude.ai/install.ps1 | iex' + LOCAL_BIN_PATH : 'curl -fsSL https://claude.ai/install.sh | bash'],
      ['agy', 'Antigravity (agy)', 'https://antigravity.google', WIN ? 'irm https://antigravity.google/cli/install.ps1 | iex' + LOCAL_BIN_PATH : 'curl -fsSL https://antigravity.google/cli/install.sh | bash'],
      ['copilot', 'GitHub Copilot CLI', 'https://github.com/github/copilot-cli', 'npm install -g @github/copilot'],
      ['codex', 'OpenAI Codex CLI', 'https://github.com/openai/codex', 'npm install -g @openai/codex'],
      ['opencode', 'OpenCode', 'https://opencode.ai', 'npm install -g @opencode/cli'],
    ];
    const list = [
      ['gemini', 'Gemini CLI', 'https://github.com/google-gemini/gemini-cli', 'npm install -g @google/gemini-cli'],
      ['cursor-agent', 'Cursor CLI', 'https://cursor.com/cli', WIN ? "irm 'https://cursor.com/install?win32=true' | iex" : 'curl https://cursor.com/install -fsS | bash'],
      ['amp', 'Amp', 'https://ampcode.com', 'npm install -g @sourcegraph/amp'],
      ['aider', 'Aider', 'https://aider.chat', WIN ? 'python -m pip install aider-install; aider-install' : 'python3 -m pip install aider-install && aider-install'],
      ['goose', 'Goose', 'https://goose-docs.ai', !WIN ? 'curl -fsSL https://raw.githubusercontent.com/aaif-goose/goose/main/download_cli.sh | bash' : 'Invoke-WebRequest -Uri "https://raw.githubusercontent.com/aaif-goose/goose/main/download_cli.ps1" -OutFile "$env:TEMP\\download_cli.ps1"; & "$env:TEMP\\download_cli.ps1"'],
      ['qwen', 'Qwen Code', 'https://github.com/QwenLM/qwen-code', 'npm install -g @qwen-code/qwen-code'],
      ['crush', 'Crush', 'https://github.com/charmbracelet/crush', 'npm install -g @charmland/crush'],
      ['droid', 'Factory Droid', 'https://factory.ai', WIN ? 'irm https://app.factory.ai/cli/windows | iex' : 'curl -fsSL https://app.factory.ai/cli | sh'],
      ['kiro-cli', 'Kiro CLI', 'https://kiro.dev', WIN ? "irm 'https://cli.kiro.dev/install.ps1' | iex" : 'curl -fsSL https://cli.kiro.dev/install | bash'],
      ['cline', 'Cline CLI', 'https://cline.bot', 'npm install -g cline'],
    ];
    // npm installs need Node.js. Without npm: on Windows with winget the command installs Node.js
    // first (winget asks for its own agreements), otherwise the button links to the Node.js download.
    const [npm, winget] = await Promise.all([has('npm'), WIN ? has('winget') : false]);
    const withNode = (install, url) => {
      if (npm || !install.startsWith('npm ')) return { install, url };
      if (winget) return { install: `winget install -e --id OpenJS.NodeJS.LTS; $env:Path = [Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User'); ${install}`, url, needs: 'node' };
      return { install: '', url: 'https://nodejs.org/en/download', needs: 'node' };
    };
    const row = isMain => async ([cmd, name, url, install = '']) => ({ cmd, name, ...withNode(install, url), installed: await has(cmd), ...(isMain ? { main: true } : {}) });
    return Promise.all([...main.map(row(true)), ...list.map(row(false))]);
  },
  // Installed and newest versions of the AI CLIs, with their update command. Cached for an hour
  // (the newest versions come from the npm registry); refresh=1 checks again.
  async cliversions(q) {
    if (!q.refresh && cliVersionCache.at > Date.now() - 3600e3) return cliVersionCache.val;
    await freshPath();
    const cmds = (await Promise.all(CLI_VERSIONS.map(async d => (await hasCmd(d.cmd)) ? d.cmd : ''))).filter(Boolean);
    const run = cmd => new Promise((res, rej) => execFile(WIN ? `${cmd} --version` : cmd, WIN ? [] : ['--version'], { timeout: 15000, shell: WIN, windowsHide: true, env: { ...process.env, NO_COLOR: '1' } },
      (err, out, errOut) => err && !out ? rej(err) : res(out || errOut)));
    const latest = async pkg => {
      const r = await fetch(`https://registry.npmjs.org/${pkg.replace('/', '%2F')}/latest`, { signal: AbortSignal.timeout(8000) });
      return r.ok ? (await r.json()).version : '';
    };
    const val = { clis: await checkVersions(cmds, { run, latest }), checkedAt: Date.now() };
    cliVersionCache = { at: Date.now(), val };
    return val;
  },
  async tabinfo(q) {
    const dir = q.cwd && fs.existsSync(q.cwd) ? q.cwd : '';
    // gone: the folder was deleted. Not when its drive or share is missing too: that one may come back.
    if (!dir) return { branch: '', ins: 0, del: 0, name: '', gone: !!q.cwd && fs.existsSync(path.parse(path.resolve(q.cwd)).root) };
    const name = path.basename(dir) || dir;
    try {
      const branch = (await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
      const s1 = await git(dir, ['diff', '--shortstat']);
      const s2 = await git(dir, ['diff', '--cached', '--shortstat']);
      const add = (s, re) => +(re.exec(s1)?.[1] || 0) + +(re.exec(s2)?.[1] || 0);
      return { branch, ins: add(s1, /(\d+) insertion/), del: add(s1, /(\d+) deletion/), name };
    } catch { return { branch: '', ins: 0, del: 0, name }; }
  },
  async claudeusage() {
    if (usageCache.at > Date.now() - 15000) return usageCache.val;
    const root = path.join(os.homedir(), '.claude', 'projects');
    if (!fs.existsSync(root)) return { ok: false };
    const now = Date.now(), h5 = now - 5 * 3600e3;
    const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    const t0 = dayStart.getTime();
    let dOut = 0, dIn = 0, dCache = 0, dTurns = 0, h5Out = 0, h5Turns = 0, model = '', lastTs = 0;
    const seen = new Set();
    for (const dir of fs.readdirSync(root, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const dp = path.join(root, dir.name);
      for (const f of fs.readdirSync(dp, { withFileTypes: true })) {
        if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
        const fp = path.join(dp, f.name);
        if (fs.statSync(fp).mtimeMs < t0 - 5 * 3600e3) continue;
        for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
          if (!line.includes('"usage"')) continue;
          try {
            const j = JSON.parse(line);
            const u = j.message?.usage; if (!u) continue;
            const id = j.message?.id || j.uuid; if (id && seen.has(id)) continue; if (id) seen.add(id);
            const ts = Date.parse(j.timestamp || '') || 0;
            if (ts >= lastTs && j.message?.model) { lastTs = ts; model = j.message.model; }
            const out = u.output_tokens || 0, inp = u.input_tokens || 0, cache = (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
            if (ts >= t0) { dOut += out; dIn += inp; dCache += cache; dTurns++; }
            if (ts >= h5) { h5Out += out; h5Turns++; }
          } catch {}
        }
      }
    }
    return (usageCache = { at: now, val: { ok: true, model, dOut, dIn, dCache, dTurns, h5Out, h5Turns } }).val;
  },
  async podman() {
    if (podCache.at > Date.now() - 3000) return podCache.val;
    return (podCache = { at: Date.now(), val: await listContainers() }).val;
  },
  async pasteimg(q) {
    const m = /^data:image\/(png|jpeg|jpg|webp|gif);base64,(.+)$/i.exec(q.dataUrl || '');
    if (!m) throw new Error('Not a valid image');
    const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
    const fp = path.join(os.tmpdir(), `gv-paste-${Date.now()}.${ext}`);
    fs.writeFileSync(fp, Buffer.from(m[2], 'base64'));
    return { path: fp };
  },
  async killpty(q) {
    ptySessions.kill(q.id);
    return { ok: true };
  },
  async aisessions() {
    if (sessCache.at > Date.now() - 15000) return sessCache.val;
    const now = Date.now(), cutoff = now - 14 * 86400e3;
    const out = [];
    const clip = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const toTs = v => !v ? 0 : typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : (Date.parse(v) || 0);
    const walk = (dir, depth = 0, list = []) => {
      if (depth > 4 || !fs.existsSync(dir)) return list;
      try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const fp = path.join(dir, e.name);
          if (e.isDirectory()) walk(fp, depth + 1, list);
          else if (e.isFile() && e.name.endsWith('.jsonl')) {
            try { const st = fs.statSync(fp); if (st.mtimeMs >= cutoff) list.push({ fp, mtime: st.mtimeMs }); } catch {}
          }
        }
      } catch {}
      return list;
    };
    const readHead = fp => {
      try {
        const fd = fs.openSync(fp, 'r'), buf = Buffer.alloc(65536);
        const n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
        return buf.toString('utf8', 0, n).split('\n');
      } catch { return []; }
    };

    // 1) Claude Code
    for (const { fp, mtime } of walk(path.join(os.homedir(), '.claude', 'projects')).sort((a, b) => b.mtime - a.mtime).slice(0, 40)) {
      const id = path.basename(fp, '.jsonl');
      if (!/^[0-9a-f-]{8,}$/i.test(id)) continue;
      let cwd = '', title = '';
      for (const line of readHead(fp)) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line);
          if (!cwd && j.cwd) cwd = j.cwd;
          if (!title && j.type === 'user' && j.message?.content) {
            const c = j.message.content;
            const txt = typeof c === 'string' ? c : Array.isArray(c) ? (c.find(x => x.type === 'text')?.text || '') : '';
            if (txt && !txt.startsWith('<')) title = clip(txt);
          }
          if (cwd && title) break;
        } catch {}
      }
      if (!cwd) cwd = claudeDirToPath(path.basename(path.dirname(fp)));
      out.push({ id, kind: 'claude', cwd, title: title || id.slice(0, 8), updatedAt: mtime });
    }

    // 2) OpenAI Codex
    for (const { fp, mtime } of walk(path.join(os.homedir(), '.codex', 'sessions')).sort((a, b) => b.mtime - a.mtime).slice(0, 30)) {
      let id = '', cwd = '', title = '';
      for (const line of readHead(fp)) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line), pl = j.payload || j;
          if (j.type === 'session_meta') { if (pl.id) id = pl.id; if (pl.cwd) cwd = pl.cwd; }
          if (!title && j.type === 'event_msg' && pl.type === 'user_message' && pl.message) title = clip(pl.message);
          if (id && cwd && title) break;
        } catch {}
      }
      if (!id) { const m = /([0-9a-f]{8}-[0-9a-f-]{27})$/i.exec(path.basename(fp, '.jsonl')); if (m) id = m[1]; }
      if (id) out.push({ id, kind: 'codex', cwd, title: title || id.slice(0, 8), updatedAt: mtime });
    }

    // 3) GitHub Copilot
    for (const { fp, mtime } of walk(path.join(os.homedir(), '.copilot', 'session-state')).sort((a, b) => b.mtime - a.mtime).slice(0, 30)) {
      const id = path.basename(path.dirname(fp));
      let cwd = '', title = '';
      for (const line of readHead(fp)) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line), d = j.data || {};
          if (!cwd) cwd = d.cwd || d.context?.cwd || '';
          if (!title && j.type === 'user.message') title = clip(d.content || d.prompt || d.text || '');
          if (cwd && title) break;
        } catch {}
      }
      if (id && id !== 'session-state') out.push({ id, kind: 'copilot', cwd, title: title || id.slice(0, 8), updatedAt: mtime });
    }

    // 4) Antigravity (agy)
    const agyHist = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'history.jsonl');
    if (fs.existsSync(agyHist)) {
      const byId = new Map();
      try {
        for (const line of fs.readFileSync(agyHist, 'utf8').split('\n')) {
          if (!line.trim()) continue;
          try {
            const j = JSON.parse(line);
            const id = j.conversationId || j.sessionId || j.conversation_id || j.id || '';
            const ts = toTs(j.timestamp || j.ts || j.createdAt || j.time);
            if (!id || ts < cutoff) continue;
            const prev = byId.get(id);
            const cwd = j.cwd || j.workspace || j.project || prev?.cwd || '';
            const title = prev?.title || clip(j.prompt || j.text || j.display || j.input || '');
            byId.set(id, { id, kind: 'agy', cwd, title: title || id.slice(0, 8), updatedAt: Math.max(prev?.updatedAt || 0, ts) });
          } catch {}
        }
      } catch {}
      for (const s of byId.values()) out.push(s);
    }

    for (const s of readOpenCode(db => db.prepare('select id, directory, title, time_updated from session_v2 where parent_id is null and time_archived is null order by time_updated desc limit 30').all()) || [])
      out.push({ id: s.id, kind: 'opencode', cwd: nativePath(s.directory), title: s.title || s.id.slice(0, 12), updatedAt: s.time_updated });
    out.sort((a, b) => b.updatedAt - a.updatedAt);
    return (sessCache = { at: now, val: { ok: true, sessions: out.slice(0, 60) } }).val;
  },
  async analytics() {
    if (anaCache.at > Date.now() - 30000) return anaCache.val;
    const now = Date.now(), cutoff = now - 14 * 86400e3;
    const mk = () => ({ turns: 0, out: 0, inp: 0, cache: 0, byDay: {}, byModel: {}, byProj: {}, byHour: Array(24).fill(0) });
    const providers = { claude: mk(), codex: mk(), copilot: mk(), agy: mk(), opencode: mk() };
    const toTs = v => {
      if (!v) return 0;
      if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
      return Date.parse(v) || 0;
    };
    const addEv = (p, ts, { turns = 0, out = 0, inp = 0, cache = 0, model = '', proj = '' }) => {
      if (!ts || ts < cutoff) return;
      const d = new Date(ts);
      const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      p.turns += turns; p.out += out; p.inp += inp; p.cache += cache;
      if (turns) p.byHour[d.getHours()] += turns;
      const gd = p.byDay[day] || (p.byDay[day] = { turns: 0, out: 0, cache: 0 });
      gd.turns += turns; gd.out += out; gd.cache += cache;
      if (model) {
        const m = String(model).replace(/^claude-/, '');
        const gm = p.byModel[m] || (p.byModel[m] = { turns: 0, out: 0, cache: 0 });
        gm.turns += turns; gm.out += out; gm.cache += cache;
      }
      if (proj) {
        const pr = String(proj).replace(/\\/g, '/').replace(/\/+$/, '');
        const gp = p.byProj[pr] || (p.byProj[pr] = { turns: 0, out: 0, cache: 0 });
        gp.turns += turns; gp.out += out; gp.cache += cache;
      }
    };
    const walkJsonl = (dir, depth = 0, out = []) => {
      if (depth > 4 || !fs.existsSync(dir)) return out;
      try {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
          const fp = path.join(dir, e.name);
          if (e.isDirectory()) walkJsonl(fp, depth + 1, out);
          else if (e.isFile() && e.name.endsWith('.jsonl')) {
            try { if (fs.statSync(fp).mtimeMs >= cutoff) out.push(fp); } catch {}
          }
        }
      } catch {}
      return out;
    };

    // 1) Claude Code (~/.claude/projects/*/*.jsonl)
    const clSeen = new Set();
    for (const fp of walkJsonl(path.join(os.homedir(), '.claude', 'projects'), 0)) {
      const pname = path.basename(path.dirname(fp)).replace(/^[A-Za-z]--/, '').replace(/-/g, '/');
      try {
        for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
          if (!line.includes('"usage"')) continue;
          try {
            const j = JSON.parse(line);
            const u = j.message?.usage; if (!u) continue;
            const id = j.message?.id || j.uuid; if (id && clSeen.has(id)) continue; if (id) clSeen.add(id);
            addEv(providers.claude, toTs(j.timestamp), {
              turns: 1, out: u.output_tokens || 0, inp: u.input_tokens || 0,
              cache: (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0),
              model: j.message?.model || '', proj: pname,
            });
          } catch {}
        }
      } catch {}
    }

    // 2) OpenAI Codex (~/.codex/sessions/**/*.jsonl)
    for (const fp of walkJsonl(path.join(os.homedir(), '.codex', 'sessions'), 0)) {
      let cwd = '', model = '', prevOut = 0, prevIn = 0, prevCache = 0;
      try {
        for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
          if (!line.trim()) continue;
          try {
            const j = JSON.parse(line), pl = j.payload || j;
            if (j.type === 'session_meta' && pl.cwd) cwd = pl.cwd;
            if ((j.type === 'turn_context' || j.type === 'session_meta') && pl.model) model = pl.model;
            const ts = toTs(j.timestamp || pl.timestamp);
            if (j.type === 'event_msg' && pl.type === 'token_count' && pl.info) {
              const last = pl.info.last_token_usage, tot = pl.info.total_token_usage;
              let out = 0, inp = 0, cache = 0;
              if (last) {
                out = last.output_tokens || 0; inp = last.input_tokens || 0; cache = last.cached_input_tokens || 0;
              } else if (tot) {
                out = Math.max(0, (tot.output_tokens || 0) - prevOut);
                inp = Math.max(0, (tot.input_tokens || 0) - prevIn);
                cache = Math.max(0, (tot.cached_input_tokens || 0) - prevCache);
                prevOut = tot.output_tokens || prevOut; prevIn = tot.input_tokens || prevIn; prevCache = tot.cached_input_tokens || prevCache;
              }
              if (out || inp || cache) addEv(providers.codex, ts, { turns: 0, out, inp, cache, model, proj: cwd });
            } else if ((j.type === 'event_msg' && pl.type === 'user_message') || (j.type === 'response_item' && pl.role === 'user')) {
              addEv(providers.codex, ts, { turns: 1, model, proj: cwd });
            }
          } catch {}
        }
      } catch {}
    }

    // 3) GitHub Copilot (~/.copilot/session-state/*/events.jsonl)
    for (const fp of walkJsonl(path.join(os.homedir(), '.copilot', 'session-state'), 0)) {
      let cwd = '', model = '';
      try {
        for (const line of fs.readFileSync(fp, 'utf8').split('\n')) {
          if (!line.trim()) continue;
          try {
            const j = JSON.parse(line), d = j.data || {};
            if (d.cwd) cwd = d.cwd; else if (d.context?.cwd) cwd = d.context.cwd;
            if (d.model) model = d.model; else if (d.newModel) model = d.newModel;
            const ts = toTs(j.timestamp || d.timestamp);
            if (j.type === 'user.message') {
              addEv(providers.copilot, ts, { turns: 1, model, proj: cwd });
            } else if (j.type === 'assistant.usage' || d.outputTokens || d.usage) {
              const u = d.usage || d;
              addEv(providers.copilot, ts, {
                turns: 0, out: u.outputTokens || u.output_tokens || 0,
                inp: u.inputTokens || u.input_tokens || 0,
                cache: u.cacheReadTokens || u.cache_read_input_tokens || 0,
                model: d.model || model, proj: cwd,
              });
            }
          } catch {}
        }
      } catch {}
    }

    // 4) Antigravity (~/.gemini/antigravity-cli/history.jsonl)
    const agyHist = path.join(os.homedir(), '.gemini', 'antigravity-cli', 'history.jsonl');
    if (fs.existsSync(agyHist)) {
      try {
        for (const line of fs.readFileSync(agyHist, 'utf8').split('\n')) {
          if (!line.trim()) continue;
          try {
            const j = JSON.parse(line);
            const ts = toTs(j.timestamp || j.ts || j.createdAt || j.time || j.date);
            const proj = j.cwd || j.workspace || j.project || j.dir || '';
            const model = j.model || '';
            addEv(providers.agy, ts, { turns: 1, model, proj });
          } catch {}
        }
      } catch {}
    }

    // 5) OpenCode (~/.local/share/opencode/opencode.db): user messages are turns, assistant messages carry tokens
    readOpenCode(db => {
      const dirs = new Map(db.prepare('select id, directory from session_v2').all().map(r => [r.id, nativePath(r.directory)]));
      for (const r of db.prepare("select session_id, type, time_created, data from session_message where type in ('user', 'assistant') and time_created >= ?").all(cutoff)) {
        const proj = dirs.get(r.session_id) || '';
        if (r.type === 'user') { addEv(providers.opencode, r.time_created, { turns: 1, proj }); continue; }
        let d = {}; try { d = JSON.parse(r.data); } catch {}
        const t = d.tokens || {};
        addEv(providers.opencode, r.time_created, { out: t.output || 0, inp: t.input || 0, cache: t.cache?.read || 0, model: d.model?.id || '', proj });
      }
    });

    return (anaCache = { at: now, val: { ok: true, providers } }).val;
  },
  async show(q) {
    return { diff: await git(q.repo, ['show', '--stat', '--patch', '--format=fuller', q.hash]) };
  },
};

const handler = async (req, res) => {
  // Only loopback names (and HEARTH_HOSTS), and no requests sent by other sites' pages.
  if (!hostAllowed(req.headers.host, EXTRA_HOSTS) || !originAllowed(req.headers.origin, EXTRA_HOSTS)) return send(res, 403, { error: 'Hearth: host not allowed (HEARTH_HOSTS)' });
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/agentstate') return agentState(req, res, url);
  if (url.pathname === '/api/mcp') return hasHookToken(req) ? mcp(req, res) : send(res, 403, { error: 'forbidden' });
  if (url.pathname === '/api/exec') {
    if (req.method !== 'POST' || req.headers['x-gv'] !== '1') return send(res, 403, { error: 'forbidden' });
    let body = ''; for await (const ch of req) body += ch;
    const { cwd, cmd, shell } = JSON.parse(body || '{}');
    if (!cmd || !cmd.trim()) return send(res, 400, { error: 'Command missing' });
    const dir = cwd && fs.existsSync(cwd) ? cwd : os.homedir();
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
    const [bin, args] = !WIN ? [loginShell(), ['-lc', cmd]]
      : shell === 'cmd' ? ['cmd.exe', ['/d', '/s', '/c', cmd]] : [winPowerShell(), ['-NoProfile', '-NonInteractive', '-Command', cmd]];
    const ch = spawn(bin, args, { cwd: dir, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', NO_COLOR: '1' } });
    ch.stdout.on('data', d => res.write(d));
    ch.stderr.on('data', d => res.write(d));
    ch.on('error', e => { res.write('\n[error: ' + e.message + ']\n'); res.end(); });
    ch.on('close', code => { if (code) res.write(`\n[exit ${code}]\n`); res.end(); });
    req.on('close', () => { if (!ch.killed) ch.kill(); });
    return;
  }
  if (url.pathname.startsWith('/api/')) {
    const name = url.pathname.slice(5);
    const fn = api[name];
    if (!fn) return send(res, 404, { error: 'not found' });
    const mutating = name === 'stage' || name === 'unstage' || name === 'commit' || name === 'gitop' || name === 'cd' || name === 'killpty' || name === 'pasteimg' || name === 'savesettings' || name === 'savetabs' || name === 'addtime' || name === 'reveal' || name === 'openeditor' || name === 'browseraccess' || name === 'appupdateact' || name === 'clonedir';
    if (mutating && (req.method !== 'POST' || req.headers['x-gv'] !== '1')) return send(res, 403, { error: 'forbidden' });
    try {
      let params = Object.fromEntries(url.searchParams);
      if (mutating) {
        let body = ''; for await (const ch of req) body += ch;
        params = JSON.parse(body || '{}');
      }
      send(res, 200, await fn(params));
    }
    catch (e) { send(res, 500, { error: e.message }); }
  } else if (WEB_ROUTES.includes(url.pathname)) {
    if (!sendWeb(req, res, '/index.html')) send(res, 500, { error: 'The UI is not built: run npm run web:build' });
  } else if (url.pathname.startsWith('/_app/') || url.pathname === '/favicon.svg' || url.pathname === '/robots.txt') {
    if (!sendWeb(req, res, url.pathname)) send(res, 404, { error: 'not found' });
  } else {
    send(res, 404, { error: 'not found' });
  }
};

// OpenCode keeps sessions in SQLite. Opened read-only per call; null when missing or unreadable.
function readOpenCode(fn) {
  const file = path.join(os.homedir(), '.local', 'share', 'opencode', 'opencode.db');
  if (!fs.existsSync(file)) return null;
  try {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(file, { readOnly: true });
    try { return fn(db); } finally { db.close(); }
  } catch { return null; }
}

let podCache = { at: 0, val: { ok: false, byDir: {} } };
let usageCache = { at: 0, val: { ok: false } };
let cliVersionCache = { at: 0, val: null };
let anaCache = { at: 0, val: { ok: false } };
let sessCache = { at: 0, val: { ok: false, sessions: [] } };
// The AI CLIs' hooks report here, with a token only Hearth's own terminals know.
const HOOK_TOKEN = require('crypto').randomBytes(24).toString('hex');
let hookUrl = '';
const agentStates = new Map();
const hasHookToken = req => req.headers['x-hearth-token'] === HOOK_TOKEN;
let mcpUrl = '', mcpFile = '';
const ptySessions = createPtySessions({
  spawn: pty.spawn,
  startMode: () => getStore().getSettings().settings.shellStart || '',
  hookEnv: id => (hookUrl ? { HEARTH_TAB: id, HEARTH_HOOK_URL: hookUrl, HEARTH_HOOK_TOKEN: HOOK_TOKEN, HEARTH_MCP_URL: mcpUrl } : {}),
  mcpConfig: () => mcpFile,
});
const mcp = createMcp({ ask: ptySessions.ask, version: VERSION });
function writeMcpConfig() {
  try {
    const file = path.join(dataDir(), 'mcp.json');
    fs.writeFileSync(file, JSON.stringify(mcpConfig(), null, 2) + '\n');
    mcpFile = file;
  } catch (e) { console.error('Hearth: MCP: ' + e.message); }
}
async function agentState(req, res, url) {
  if (req.method !== 'POST' || !hasHookToken(req)) return send(res, 403, { error: 'forbidden' });
  let body = '';
  req.setEncoding('utf8');
  for await (const ch of req) if (body.length < 1e6) body += ch;
  let data = {};
  try { data = JSON.parse(body) || {}; } catch {}
  const tab = url.searchParams.get('tab') || '';
  const state = stateOf(url.searchParams.get('event'), data, agentStates.get(tab));
  if (state && ptySessions.setState(tab, state, url.searchParams.get('cli') || '')) agentStates.set(tab, state);
  // After the state, which tells the window which CLI runs in the tab.
  const conversation = conversationOf(url.searchParams.get('event'), data, url.searchParams.get('cli') || '');
  if (conversation !== null) ptySessions.converse(tab, conversation, url.searchParams.get('cli'));
  // Off by default: the tab then stays in the section it was started in.
  if (getStore().getSettings().settings.autoMove === '1') ptySessions.follow(tab, data, url.searchParams.get('cli') || '');
  send(res, 200, {});
}
function syncAgentHooks() {
  try {
    const wanted = wantedHooks(getStore().getSettings().settings);
    // Not decided yet: leave the CLIs' configuration alone.
    if (!wanted) return;
    for (const [cli, r] of Object.entries(syncHooks(wanted.want, { scriptDir: path.join(dataDir(), 'hooks'), create: wanted.create })))
      if (!['on', 'off', 'absent'].includes(r)) console.error(`Hearth: hooks of ${cli}: ${r}`);
  } catch (e) { console.error('Hearth: hooks: ' + e.message); }
}
const wss = new WebSocketServer({ noServer: true });
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://localhost');
  const send = m => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const session = ptySessions.attach({
    id: u.searchParams.get('id') || '',
    cwd: u.searchParams.get('cwd'),
    shell: u.searchParams.get('shell') || DEFAULT_SHELL,
    resume: u.searchParams.get('resume') || '',
    restart: u.searchParams.get('restart') === '1',
    yolo: u.searchParams.get('yolo') === '1',
    bg: u.searchParams.get('bg') === '1',
    cols: Math.max(20, Math.min(300, +(u.searchParams.get('cols') || 100))),
    rows: Math.max(5, Math.min(120, +(u.searchParams.get('rows') || 30))),
  }, {
    init: m => send({ type: 'init', ...m }),
    resize: m => send({ type: 'resize', ...m }),
    data: (data, replay) => send(replay ? { type: 'data', data, replay: true } : { type: 'data', data }),
    exit: code => send({ type: 'exit', code }),
    pending: () => (ws.readyState === 1 ? ws.bufferedAmount : 0),
    state: (state, replay, cli) => send({ type: 'state', state, replay, cli }),
    folder: ({ dir, create }) => send({ type: 'folder', dir, create }),
    questions: (ask, replay, status) => send({ type: 'questions', ask, replay, status }),
    conversation: (conversation, cli) => send({ type: 'conversation', conversation, cli }),
  });

  ws.on('message', raw => {
    try {
      const m = JSON.parse(raw.toString());
      if (m.type === 'input') session.write(m.data);
      else if (m.type === 'resize') session.resize(m.cols, m.rows);
      else if (m.type === 'answer') session.answer(m.askId, m.answers);
    } catch {}
  });
  ws.on('close', () => session.detach());
});

// Started directly (node server.js) it listens on PORT; the desktop app (electron/main.js) calls start() itself.
// Listeners. The main one (start) may require a token: the desktop app passes one and sets it as
// cookie in its window, so nothing else on this machine can use the app's server. Browser access
// (setBrowserAccess) is a second listener without token, opened only on request.
// SERVER_ID is the server's id (HEARTH_ID, default hearth): it names the list of
// open tabs, and only one server per id may run (lock file, instance.js).
let TOKEN = null;
let SERVER_ID = 'hearth';
const hasToken = req => !TOKEN || (req.headers.cookie || '').split(/;\s*/).includes('hearth_t=' + TOKEN);
function listen(srv, port, host, gated) {
  const sockets = new Set();
  srv.on('connection', s => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  srv.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/ws/pty' || (gated && !hasToken(req))
      || !hostAllowed(req.headers.host, EXTRA_HOSTS) || !originAllowed(req.headers.origin, EXTRA_HOSTS)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => { srv.off('error', reject); resolve(srv.address().port); });
  }).then(p => { srv.closeAll = () => new Promise(r => { srv.close(() => r()); for (const s of sockets) s.destroy(); }); return p; });
}
const server = http.createServer((req, res) => {
  // The hooks and the MCP client have no cookie: they are checked by their own token.
  if (!hasToken(req) && !(hasHookToken(req) && (req.url === '/api/mcp' || req.url.startsWith('/api/agentstate?')))) return send(res, 403, { error: 'Hearth: no access' });
  return handler(req, res);
});

// Tabs were stored per port before ids existed: the first start of an id takes them over.
function adoptOldTabs(id) {
  const st = getStore(), cur = st.getSettings().settings;
  if (cur['consoleTabs@' + id] !== undefined || id !== 'hearth') return;
  const old = cur['consoleTabs@4455'] ?? cur['consoleTabs@app'];
  if (old !== undefined) st.saveSettings({ set: { ['consoleTabs@' + id]: old } });
}

// Throws {code: 'EHEARTHRUNNING', holder} when a server with this id already runs.
// app: the desktop app (its port is not reachable without token, so the lock has no port).
async function start(port = PORT, host = HOST, { token = null, id = process.env.HEARTH_ID || 'hearth', app = false } = {}) {
  TOKEN = token || null;
  SERVER_ID = id;
  const holder = instance.claim(dataDir(), id, { pid: process.pid, port: app ? null : Number(port) || null, app });
  if (holder) { const e = new Error(`Hearth with the id "${id}" is already running (PID ${holder.pid}${holder.app ? ', desktop app' : ''})`); e.code = 'EHEARTHRUNNING'; e.holder = holder; throw e; }
  process.on('exit', () => instance.releaseLock(dataDir(), id, process.pid));
  try {
    await freshPath();
    const p = await listen(server, port, host, true);
    if (!app) instance.updateLock(dataDir(), id, process.pid, { port: p });
    hookUrl = `http://${['0.0.0.0', '::'].includes(host) ? '127.0.0.1' : host.includes(':') ? `[${host}]` : host}:${p}/api/agentstate`;
    mcpUrl = hookUrl.replace(/agentstate$/, 'mcp');
    writeMcpConfig();
    syncAgentHooks();
    try { adoptOldTabs(id); } catch {}
    return p;
  } catch (e) { instance.releaseLock(dataDir(), id, process.pid); throw e; }
}

// Browser access of the desktop app: on/off and its port are saved (appBrowser, appBrowserPort),
// so the app opens it again at its next start. onBrowserAccess listeners hear every change.
let browserServer = null;
const browserListeners = new Set();
const browserState = () => {
  const s = getStore().getSettings().settings;
  return { open: browserServer ? browserServer.address().port : null, port: Number(s.appBrowserPort) || 4455, saved: s.appBrowser === '1' };
};
async function setBrowserAccess(on, port, { save = true, host = HOST } = {}) {
  port = Number(port) || browserState().port;
  if (browserServer && (!on || browserServer.address().port !== port)) {
    const srv = browserServer; browserServer = null; await srv.closeAll();
  }
  if (on && !browserServer) {
    const srv = http.createServer(handler);
    await listen(srv, port, host, false);
    browserServer = srv;
  }
  if (save) getStore().saveSettings({ set: { appBrowser: on ? '1' : '0', appBrowserPort: String(port) } });
  instance.updateLock(dataDir(), SERVER_ID, process.pid, { port: browserServer ? port : null });
  const st = browserState();
  for (const fn of browserListeners) try { fn(st); } catch {}
  return st;
}
function onBrowserAccess(fn) { browserListeners.add(fn); }

// Ctrl+C and kill end through exit, so the lock file is removed.
if (require.main === module) for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));
if (require.main === module) start().then(p => console.log(`Hearth: http://${HOST}:${p} (id ${SERVER_ID})`), e => {
  if (e.code !== 'EHEARTHRUNNING') throw e;
  console.error(e.message + '.');
  console.error(e.holder.app
    ? 'Switch on browser access in the app\'s Settings, or start with another id: HEARTH_ID=<name> (start.ps1 -Id <name>).'
    : 'Start with another id: HEARTH_ID=<name> (start.ps1 -Id <name>).');
  process.exit(3);
});
module.exports = { start, setBrowserAccess, browserState, onBrowserAccess, setAppUpdater, dataDir: () => dataDir() };
