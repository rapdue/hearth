const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { folderOf, startFolder } = require('./agent-folder');

const SCROLLBACK_MAX = 120000;
const SCROLLBACK_KEEP = 100000;

const GIT_BASH_PATHS = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'];
const findGitBash = (exists = fs.existsSync) => GIT_BASH_PATHS.find(p => exists(p));

// One row per shell the console can open. `probe`: command that must exist for the
// shell to be offered (null = always offered). `launch(ctx)`: program + args to spawn.
// AI CLIs run inside a shell that stays open after they exit (pwsh -NoExit on Windows,
// `exec <shell>` after the CLI elsewhere), so the tab stays usable.
const SAFE_ID = /^[A-Za-z0-9._-]+$/;
const resumeArgs = (resume, resumeFlag, continueFlag) =>
  resume === '__last__' ? ` ${continueFlag}` : (resume && SAFE_ID.test(resume) ? ` ${resumeFlag} ${resume}` : '');
// yoloFlag: runs the CLI without permission prompts; only where a CLI has one here is `yolo` honoured.
const cliShell = (id, name, icon, cmd, resumeFlag = '--resume', continueFlag = '--continue', yoloFlag = '') => ({
  id, name, icon, probe: cmd,
  // via 'cmd': in cmd, which starts much faster than PowerShell; the tab is a cmd after the CLI ends.
  launch: ({ resume, yolo, ps = 'pwsh.exe', via } = {}) => {
    const line = `${cmd}${yolo && yoloFlag ? ' ' + yoloFlag : ''}${resumeArgs(resume, resumeFlag, continueFlag)}`;
    return via === 'cmd' ? { file: 'cmd.exe', args: ['/k', line] } : { file: ps, args: ['-NoLogo', '-NoExit', '-Command', `Write-Host ""; ${line}`] };
  },
  launchUnix: ({ resume, yolo, sh } = {}) => ({ file: sh, args: ['-ilc', `echo; ${cmd}${yolo && yoloFlag ? ' ' + yoloFlag : ''}${resumeArgs(resume, resumeFlag, continueFlag)}; exec "${sh}" -il`] }),
});
const AGENT_DEFS = [
  cliShell('claude', 'Claude Code', '✦', 'claude'),
  cliShell('agy', 'Antigravity (agy)', '✦', 'agy', '--conversation', '--continue'),
  cliShell('copilot', 'GitHub Copilot', '⬡', 'copilot', '--resume', '--continue', '--yolo'),
  cliShell('codex', 'OpenAI Codex', '◎', 'codex', 'resume', 'resume --last'),
  cliShell('opencode', 'OpenCode', '◇', 'opencode', '--session', '--continue'),
];
const SHELL_DEFS = [
  { id: 'pwsh', name: 'PowerShell (pwsh)', icon: '>_', probe: 'pwsh.exe', launch: ({ ps = 'pwsh.exe' } = {}) => ({ file: ps, args: ['-NoLogo'] }) },
  { id: 'powershell', name: 'Windows PowerShell', icon: '>_', probe: null, launch: () => ({ file: 'powershell.exe', args: ['-NoLogo'] }) },
  { id: 'cmd', name: 'Command Prompt (cmd)', icon: 'c:', probe: null, launch: () => ({ file: 'cmd.exe', args: [] }) },
  { id: 'bash', name: 'Git Bash', icon: '$_', probe: 'bash.exe', alsoOk: ctx => !!findGitBash(ctx.exists),
    launch: ctx => ({ file: findGitBash(ctx.exists) || 'bash.exe', args: ['--login', '-i'] }) },
  { id: 'wsl', name: 'WSL', icon: '🐧', probe: 'wsl.exe', launch: () => ({ file: 'wsl.exe', args: [] }) },
  ...AGENT_DEFS,
];

// A spare PowerShell (start setting 'spare') waits unseen at its prompt, profile and PSReadLine
// loaded. The tab that takes it writes its folder, environment and command to the file named in
// HEARTH_SPARE and presses SPARE_KEY. Typing them instead would be slow and visible.
const SPARE_SCRIPT = `try {
  Set-PSReadLineKeyHandler -Chord 'Ctrl+Alt+Shift+F12' -ErrorAction Stop -ScriptBlock {
    $o = [IO.File]::ReadAllText($env:HEARTH_SPARE) | ConvertFrom-Json
    [IO.File]::Delete($env:HEARTH_SPARE)
    Remove-Item env:HEARTH_SPARE
    foreach ($p in $o.env.PSObject.Properties) { Set-Item -LiteralPath "env:$($p.Name)" -Value $p.Value }
    Set-Location -LiteralPath $o.dir
    if ($o.cmd) { [Microsoft.PowerShell.PSConsoleReadLine]::Insert($o.cmd); [Microsoft.PowerShell.PSConsoleReadLine]::AcceptLine() }
    else { [Microsoft.PowerShell.PSConsoleReadLine]::InvokePrompt() }
  }
} catch { exit }
# The first use of these takes a while: now, not when the tab opens.
$null = '{"a":1}' | ConvertFrom-Json
Set-Location -LiteralPath $PWD`;
const SPARE_ARGS = ['-NoLogo', '-NoExit', '-EncodedCommand', Buffer.from(SPARE_SCRIPT, 'utf16le').toString('base64')];
const SPARE_KEY = '\x1b[24;8~'; // Ctrl+Alt+Shift+F12
const REFILL_MS = 2000; // not while the taken shell is still starting its program
const SPARE_MIN_LIFE_MS = 10000; // a spare that ends sooner is not replaced at once: it would loop

// Linux / macOS: the user's login shell first, then other shells that are installed.
// `shell` is the default id there; Windows ids such as pwsh fall back to it unless pwsh is installed.
const loginShell = ({ env = process.env, exists = fs.existsSync } = {}) =>
  (env.SHELL && exists(env.SHELL) ? env.SHELL : exists('/bin/bash') ? '/bin/bash' : '/bin/sh');
const onPath = (cmd, { env = process.env, exists = fs.existsSync } = {}) =>
  String(env.PATH || '').split(':').filter(Boolean).some(d => exists(d.replace(/\/+$/, '') + '/' + cmd));
const UNIX_SHELL_DEFS = [
  { id: 'shell', name: ctx => `Shell (${loginShell(ctx).split('/').pop()})`, icon: '$_', probe: null, launch: ctx => ({ file: loginShell(ctx), args: ['-il'] }) },
  { id: 'bash', name: 'Bash', icon: '$_', probe: 'bash', launch: () => ({ file: 'bash', args: ['-il'] }) },
  { id: 'zsh', name: 'Zsh', icon: '%_', probe: 'zsh', launch: () => ({ file: 'zsh', args: ['-il'] }) },
  { id: 'fish', name: 'Fish', icon: '><>', probe: 'fish', launch: () => ({ file: 'fish', args: ['-il'] }) },
  { id: 'pwsh', name: 'PowerShell (pwsh)', icon: '>_', probe: 'pwsh', launch: () => ({ file: 'pwsh', args: ['-NoLogo'] }) },
  ...AGENT_DEFS,
];

// PowerShell 7 (pwsh.exe) is not part of Windows. Where it is missing, Windows PowerShell
// (powershell.exe, always there) runs the pwsh tabs and the AI CLIs instead.
const winOnPath = (cmd, { env = process.env, exists = fs.existsSync } = {}) =>
  String(env.PATH || env.Path || '').split(';').filter(Boolean).some(d => exists(d.replace(/[\\/]+$/, '') + '\\' + cmd));
const winPowerShell = ({ env = process.env, exists = fs.existsSync } = {}) => {
  if (winOnPath('pwsh.exe', { env, exists })) return 'pwsh.exe';
  const pf = env.ProgramFiles || 'C:\\Program Files';
  return exists(pf + '\\PowerShell\\7\\pwsh.exe') ? pf + '\\PowerShell\\7\\pwsh.exe' : 'powershell.exe';
};

function resolveShell(id, { platform = process.platform, exists = fs.existsSync, resume = '', yolo = false, via = '', env = process.env } = {}) {
  if (platform !== 'win32') {
    // A shell that is not installed (e.g. pwsh asked for by a tab from Windows) falls back to the login shell.
    // AI CLIs are not checked: the shell then says "command not found", which is the useful message.
    let def = UNIX_SHELL_DEFS.find(d => d.id === id) || UNIX_SHELL_DEFS[0];
    if (!def.launchUnix && def.probe && !onPath(def.probe, { env, exists })) def = UNIX_SHELL_DEFS[0];
    const ctx = { exists, env, resume, yolo, sh: loginShell({ env, exists }) };
    return def.launchUnix ? def.launchUnix(ctx) : def.launch(ctx);
  }
  const def = SHELL_DEFS.find(d => d.id === (id || 'pwsh')) || SHELL_DEFS[0];
  return def.launch({ exists, resume, yolo, via, ps: winPowerShell({ env, exists }) });
}

async function listShells({ platform = process.platform, exists = fs.existsSync, has, env = process.env }) {
  const defs = platform === 'win32' ? SHELL_DEFS : UNIX_SHELL_DEFS;
  // All probes at once: each is a process of its own (where/which).
  const ok = await Promise.all(defs.map(async d => d.probe === null || !!(d.alsoOk && d.alsoOk({ exists })) || has(d.probe)));
  return defs.filter((_, i) => ok[i]).map(d => ({ id: d.id, name: typeof d.name === 'function' ? d.name({ env, exists }) : d.name, icon: d.icon }));
}

function createPtySessions({ spawn, exists = fs.existsSync, homedir = os.homedir, platform = process.platform, env = process.env, hookEnv = () => ({}), startMode = () => '', writeFile = fs.writeFileSync }) {
  const sessions = new Map();
  let spare = null, refill;

  const ptyEnvFor = extra => {
    const e = { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...extra };
    delete e.NO_COLOR;
    return e;
  };

  // Keeps the session's output and passes it, and the end, on to the attached windows.
  function session(term, id, cols, rows, dir, listeners) {
    const sess = { id, term, buf: '', listeners: new Set(listeners), cols, rows, dir };
    term.onData(data => {
      sess.buf += data;
      if (sess.buf.length > SCROLLBACK_MAX) sess.buf = sess.buf.slice(-SCROLLBACK_KEEP);
      for (const l of sess.listeners) l.data(data);
    });
    term.onExit(({ exitCode }) => {
      if (spare === sess) {
        spare = null;
        if (Date.now() - sess.born >= SPARE_MIN_LIFE_MS) refreshSpare();
      }
      if (sess.id && sessions.get(sess.id) === sess) sessions.delete(sess.id);
      for (const l of sess.listeners) l.exit(exitCode);
    });
    return sess;
  }

  /** Starts or ends the spare PowerShell, as the start setting says. */
  function refreshSpare() {
    clearTimeout(refill);
    const wanted = platform === 'win32' && startMode() === 'spare';
    if (!wanted && spare) { const s = spare; spare = null; try { s.term.kill(); } catch {} }
    if (!wanted || spare) return;
    const file = winPowerShell({ env, exists }), dir = homedir();
    const order = path.join(os.tmpdir(), `hearth-spare-${crypto.randomBytes(8).toString('hex')}.json`);
    try {
      const term = spawn(file, SPARE_ARGS, { name: 'xterm-256color', cols: 100, rows: 30, cwd: dir, env: ptyEnvFor({ HEARTH_SPARE: order }) });
      spare = session(term, '', 100, 30, dir, []);
      Object.assign(spare, { file, order, path: env.PATH || env.Path, born: Date.now() });
    } catch {} // then tabs start as without a spare
  }

  // Hands the spare to a tab that would start PowerShell; null when there is none for it.
  function takeSpare({ id, shell, resume, yolo, dir, cols, rows }, listener) {
    if (!id || platform !== 'win32' || startMode() !== 'spare') return null;
    const ps = winPowerShell({ env, exists });
    const launch = resolveShell(shell, { platform, exists, resume, yolo, env });
    const cli = AGENT_DEFS.some(d => d.id === shell);
    const sess = spare;
    if (launch.file !== ps || !(cli || !shell || shell === 'pwsh')) return null;
    // None, or one of a PowerShell that is no longer the one to use: this tab starts its own.
    if (!sess || sess.file !== ps) {
      if (sess) { spare = null; try { sess.term.kill(); } catch {} }
      setImmediate(refreshSpare);
      return null;
    }
    spare = null;
    const current = env.PATH || env.Path;
    const order = {
      dir,
      cmd: cli ? launch.args.at(-1).replace('Write-Host ""; ', '') : '',
      env: { ...(current && current !== sess.path ? { PATH: current } : {}), ...hookEnv(id) },
    };
    try { writeFile(sess.order, JSON.stringify(order)); } catch { try { sess.term.kill(); } catch {} return null; }
    sess.id = id;
    sess.dir = dir;
    sessions.set(id, sess);
    resizeIfValid(sess, cols, rows);
    listener.init({ cols: sess.cols, rows: sess.rows, fresh: true });
    if (sess.buf) listener.data(sess.buf);
    sess.listeners.add(listener);
    sess.term.write(SPARE_KEY);
    refill = setTimeout(refreshSpare, REFILL_MS);
    refill.unref?.();
    return sess;
  }

  function resizeIfValid(sess, cols, rows) {
    if (cols > 25 && rows > 5 && (cols !== sess.cols || rows !== sess.rows)) {
      sess.cols = cols; sess.rows = rows;
      try { sess.term.resize(cols, rows); } catch {}
      return true;
    }
    return false;
  }

  // The replay holds only the end of the output, and a full-screen program (e.g. Claude Code) redraws
  // just what changed: the rest would stay blank. A new size makes it draw everything again, so the pty
  // is one row shorter for a moment. The delay lets the program see both sizes.
  function repaint(sess) {
    const size = rows => { try { sess.term.resize(sess.cols, rows); } catch {} };
    clearTimeout(sess.repaint);
    size(sess.rows - 1);
    sess.repaint = setTimeout(() => size(sess.rows), 100);
  }

  function kill(id) {
    const s = id && sessions.get(id);
    if (s) { sessions.delete(id); try { s.term.kill(); } catch {} }
  }

  // A session (one pty) can have several windows attached at once, e.g. the desktop app and a
  // browser on the same server: output and exit go to all of them. The pty has one size: the
  // window that sets a new size wins, and the others are told so their terminals match.
  function attach({ id = '', cwd, shell, cols, rows, restart, resume = '', yolo = false, bg = false }, listener) {
    if (restart && id) kill(id);
    let sess = id && sessions.get(id);
    if (!sess) {
      const dir = cwd && exists(cwd) ? cwd : homedir();
      sess = takeSpare({ id, shell, resume, yolo, dir, cols, rows }, listener);
      if (!sess) {
        const { file, args } = resolveShell(shell, { platform, exists, resume, yolo, env, via: startMode() === 'cmd' ? 'cmd' : '' });
        const ptyEnv = ptyEnvFor(id ? hookEnv(id) : {});
        const start = f => spawn(f, args, { name: 'xterm-256color', cols, rows, cwd: dir, env: ptyEnv });
        let term;
        try {
          try { term = start(file); } catch (e) {
            // pwsh.exe can be installed and still not be found, e.g. when it is not on the PATH this
            // process got (installed after login, Store alias). Windows PowerShell takes the same args.
            if (platform !== 'win32' || !/pwsh(\.exe)?$/i.test(file)) throw e;
            term = start('powershell.exe');
          }
        } catch (e) {
          // The program could not be started (e.g. not installed): say so in the tab instead of
          // letting the error take down the server (and with it the desktop app).
          listener.init({ cols, rows, fresh: true });
          listener.data(`\r\n\x1b[31mCould not start ${file}: ${String(e && e.message || e).trim()}\x1b[0m\r\n`);
          listener.exit(-1);
          return { write() {}, resize() {}, detach() {} };
        }
        sess = session(term, id, cols, rows, dir, [listener]);
        if (id) sessions.set(id, sess);
        listener.init({ cols, rows, fresh: true });
      }
    } else {
      listener.init({ cols: sess.cols, rows: sess.rows, fresh: false });
      if (sess.buf) listener.data(sess.buf, true);
      sess.listeners.add(listener);
      if (sess.state && listener.state) listener.state(sess.state, true, sess.cli);
      if (sess.moved && listener.folder) listener.folder(sess.moved);
      if (sess.conversation !== undefined && listener.conversation) listener.conversation(sess.conversation, sess.conversationCli);
      // bg: a window that only watches this tab (its page is open in another window). It neither
      // sets the size nor makes the program draw again: it connects anew once it shows the tab.
      if (!bg) {
        if (resizeIfValid(sess, cols, rows)) announceSize(sess, null);
        else repaint(sess);
      }
    }
    const s = sess;
    return {
      write: data => s.term.write(data),
      resize: (c, r) => { if (resizeIfValid(s, c, r)) announceSize(s, listener); },
      detach() {
        s.listeners.delete(listener);
        if (!id) { try { s.term.kill(); } catch {} }
      },
    };
  }

  // State an AI CLI reported through its hooks. false: no such session.
  function setState(id, state, cli = '') {
    const s = id && sessions.get(id);
    if (!s || nested(s, cli)) return false;
    s.cli = state === 'end' ? '' : cli;
    s.state = state === 'end' ? '' : state;
    for (const l of s.listeners) if (l.state) l.state(state, false, cli);
    return true;
  }

  // A CLI started by the one that is busy here (e.g. as its tool) inherits the tab: not its events.
  const nested = (s, cli) => !!cli && !!s.cli && cli !== s.cli && (s.state === 'working' || s.state === 'waiting');

  // The folder the AI CLI works in, from a hook event: told to the windows when it changes.
  function follow(id, body, cli = '') {
    const s = id && sessions.get(id);
    if (!s || nested(s, cli)) return;
    s.seen ||= startFolder(s.dir);
    const moved = folderOf(body, s.seen);
    if (!moved) return;
    s.moved = moved;
    for (const l of s.listeners) if (l.folder) l.folder(moved);
  }

  // The AI CLI's conversation, from a hook event ('' = none to resume): the windows save it with the tab.
  function converse(id, conversation, cli) {
    const s = id && sessions.get(id);
    if (!s || nested(s, cli)) return;
    s.conversation = conversation;
    s.conversationCli = cli;
    for (const l of s.listeners) if (l.conversation) l.conversation(conversation, cli);
  }

  // Tells the attached windows the pty's size, except the one that set it.
  function announceSize(sess, except) {
    for (const l of sess.listeners) if (l !== except && l.resize) l.resize({ cols: sess.cols, rows: sess.rows });
  }

  return { attach, kill, setState, follow, converse, refreshSpare };
}

module.exports = { createPtySessions, resolveShell, listShells, findGitBash, loginShell, winPowerShell };
