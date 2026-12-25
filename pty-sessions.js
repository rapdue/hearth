const fs = require('fs');
const os = require('os');
const { folderOf, startFolder } = require('./agent-folder');
const { withCwdReport, reportedCwd } = require('./shell-cwd');

const SCROLLBACK_MAX = 120000;
const SCROLLBACK_KEEP = 100000;
// Flow control: unsent output (bytes) at which a pty is paused, and below which it is read again.
const FLOW_HIGH = 512 * 1024;
const FLOW_LOW = 128 * 1024;

const GIT_BASH_PATHS = ['C:\\Program Files\\Git\\bin\\bash.exe', 'C:\\Program Files (x86)\\Git\\bin\\bash.exe'];
const findGitBash = (exists = fs.existsSync) => GIT_BASH_PATHS.find(p => exists(p));

// One row per shell the console can open. `probe`: command that must exist for the
// shell to be offered (null = always offered). `launch(ctx)`: program + args to spawn.
// AI CLIs run inside a shell that stays open after they exit (pwsh -NoExit on Windows,
// `exec <shell>` after the CLI elsewhere), so the tab stays usable.
const SAFE_ID = /^[A-Za-z0-9._-]+$/;
const resumeArgs = (resume, resumeFlag, continueFlag) =>
  resume === '__last__' ? ` ${continueFlag}` : (resume && SAFE_ID.test(resume) ? ` ${resumeFlag} ${resume}` : '');
// Hearth's MCP server (questions on a page, mcp.js), for this run of the CLI only: its configuration
// is not touched. file: the --mcp-config file. Showing questions needs no permission prompt.
const hearthMcp = file => ['--mcp-config', file, '--allowedTools', 'mcp__hearth__ask_user'];
// yoloFlag: runs the CLI without permission prompts; only where a CLI has one here is `yolo` honoured.
const cliShell = (id, name, icon, cmd, resumeFlag = '--resume', continueFlag = '--continue', yoloFlag = '', always = '', hearthTools = false) => ({
  id, name, icon, probe: cmd,
  // via 'cmd': in cmd, which starts much faster than PowerShell; the tab is a cmd after the CLI ends.
  launch: ({ resume, yolo, mcp, ps = 'pwsh.exe', via } = {}) => {
    const head = `${cmd}${always}${yolo && yoloFlag ? ' ' + yoloFlag : ''}`, tail = resumeArgs(resume, resumeFlag, continueFlag);
    const file = hearthTools ? mcp : '';
    // For cmd the file is an argument of its own: node-pty quotes it, cmd does not read \" inside one.
    if (via === 'cmd') return { file: 'cmd.exe', args: ['/k', ...(file ? [...head.split(' '), ...hearthMcp(file), ...tail.split(' ').filter(Boolean)] : [head + tail])] };
    const tools = file ? ' ' + hearthMcp(`'${file.replace(/'/g, "''")}'`).join(' ') : '';
    return { file: ps, args: ['-NoLogo', '-NoExit', '-Command', `Write-Host ""; ${head}${tools}${tail}`] };
  },
  launchUnix: ({ resume, yolo, mcp, sh } = {}) => {
    const tools = hearthTools && mcp ? ' ' + hearthMcp(`'${mcp.replace(/'/g, "'\\''")}'`).join(' ') : '';
    return { file: sh, args: ['-ilc', `echo; ${cmd}${always}${yolo && yoloFlag ? ' ' + yoloFlag : ''}${tools}${resumeArgs(resume, resumeFlag, continueFlag)}; exec "${sh}" -il`] };
  },
});
const AGENT_DEFS = [
  cliShell('claude', 'Claude Code', '✦', 'claude', '--resume', '--continue', '', '', true),
  cliShell('agy', 'Antigravity (agy)', '✦', 'agy', '--conversation', '--continue'),
  cliShell('copilot', 'GitHub Copilot', '⬡', 'copilot', '--resume', '--continue', '--yolo'),
  // Without its shared background server: hooks run in that server, which does not know the tab.
  cliShell('codex', 'OpenAI Codex', '◎', 'codex', 'resume', 'resume --last', '', ' --no-daemon'),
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

function resolveShell(id, { platform = process.platform, exists = fs.existsSync, resume = '', yolo = false, mcp = '', via = '', env = process.env } = {}) {
  if (platform !== 'win32') {
    // A shell that is not installed (e.g. pwsh asked for by a tab from Windows) falls back to the login shell.
    // AI CLIs are not checked: the shell then says "command not found", which is the useful message.
    let def = UNIX_SHELL_DEFS.find(d => d.id === id) || UNIX_SHELL_DEFS[0];
    if (!def.launchUnix && def.probe && !onPath(def.probe, { env, exists })) def = UNIX_SHELL_DEFS[0];
    const ctx = { exists, env, resume, yolo, mcp, sh: loginShell({ env, exists }) };
    return def.launchUnix ? def.launchUnix(ctx) : def.launch(ctx);
  }
  const def = SHELL_DEFS.find(d => d.id === (id || 'pwsh')) || SHELL_DEFS[0];
  return def.launch({ exists, resume, yolo, mcp, via, ps: winPowerShell({ env, exists }) });
}

async function listShells({ platform = process.platform, exists = fs.existsSync, has, env = process.env }) {
  const defs = platform === 'win32' ? SHELL_DEFS : UNIX_SHELL_DEFS;
  // All probes at once: each is a process of its own (where/which).
  const ok = await Promise.all(defs.map(async d => d.probe === null || !!(d.alsoOk && d.alsoOk({ exists })) || has(d.probe)));
  return defs.filter((_, i) => ok[i]).map(d => ({ id: d.id, name: typeof d.name === 'function' ? d.name({ env, exists }) : d.name, icon: d.icon }));
}

function createPtySessions({ spawn, exists = fs.existsSync, homedir = os.homedir, platform = process.platform, env = process.env, hookEnv = () => ({}), startMode = () => '', mcpConfig = () => '' }) {
  const sessions = new Map();
  // Ids of question sets; a restart of the server must not reuse one a window still shows.
  let asked = Date.now();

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

  // Ends a pty. On Windows node-pty asks a helper process for the console's processes and closes the
  // console right away, so the helper failed ("AttachConsole failed") and they were not ended. So: list
  // them first, close after. A helper that does not answer does not hold the close up for long.
  function close(term) {
    const agent = term._agent;
    if (!agent?._useConpty || agent._useConptyDll || !agent.innerPid) return term.kill();
    const list = agent._getConsoleProcessList();
    agent._getConsoleProcessList = () => list; // what node-pty's own kill() then gets
    let timer;
    Promise.race([list, new Promise(r => (timer = setTimeout(r, 1000)))]).then(() => {
      clearTimeout(timer);
      try { term.kill(); } catch {}
    });
  }

  // Output a window has not received yet piles up in the server: over a slow connection a flood would
  // be shown for long after it ended, Ctrl+C included. So the pty is not read while even the fastest
  // window is that far behind; the program in it waits. A slower second window does not hold it up.
  const behind = (sess, limit) => sess.listeners.size > 0 && [...sess.listeners].every(l => (l.pending?.() ?? 0) > limit);
  function throttle(sess) {
    if (sess.paused || !behind(sess, FLOW_HIGH)) return;
    sess.term.pause?.();
    sess.paused = setInterval(() => {
      if (behind(sess, FLOW_LOW)) return;
      unpause(sess);
    }, 30);
  }
  function unpause(sess) {
    if (!sess.paused) return;
    clearInterval(sess.paused);
    sess.paused = null;
    try { sess.term.resume?.(); } catch {}
  }

  function kill(id) {
    const s = id && sessions.get(id);
    if (s) { settle(s, { status: 'closed' }); sessions.delete(id); unpause(s); try { close(s.term); } catch {} }
  }

  // A session (one pty) can have several windows attached at once, e.g. the desktop app and a
  // browser on the same server: output and exit go to all of them. The pty has one size: the
  // window that sets a new size wins, and the others are told so their terminals match.
  function attach({ id = '', cwd, shell, cols, rows, restart, resume = '', yolo = false, bg = false }, listener) {
    if (restart && id) kill(id);
    let sess = id && sessions.get(id);
    if (!sess) {
      const dir = cwd && exists(cwd) ? cwd : homedir();
      const { file, args } = resolveShell(shell, { platform, exists, resume, yolo, env, via: startMode(), mcp: id ? mcpConfig() : '' });
      const ptyEnv = { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor', ...(id ? hookEnv(id) : {}) };
      delete ptyEnv.NO_COLOR;
      const launch = withCwdReport(file, args, ptyEnv, platform);
      const start = f => spawn(f, launch.args, { name: 'xterm-256color', cols, rows, cwd: dir, env: ptyEnv });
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
        return { write() {}, resize() {}, answer() {}, detach() {} };
      }
      sess = { term, buf: '', listeners: new Set([listener]), cols, rows, dir };
      if (id) sessions.set(id, sess);
      listener.init({ cols, rows, fresh: true });
      const report = {};
      term.onData(data => {
        const at = reportedCwd(report, data, platform);
        if (at) follow(id, { cwd: at });
        sess.buf += data;
        if (sess.buf.length > SCROLLBACK_MAX) sess.buf = sess.buf.slice(-SCROLLBACK_KEEP);
        for (const l of sess.listeners) l.data(data);
        throttle(sess);
      });
      term.onExit(({ exitCode }) => {
        unpause(sess);
        if (id && sessions.get(id) === sess) sessions.delete(id);
        settle(sess, { status: 'closed' });
        for (const l of sess.listeners) l.exit(exitCode);
      });
    } else {
      listener.init({ cols: sess.cols, rows: sess.rows, fresh: false });
      if (sess.buf) listener.data(sess.buf, true);
      sess.listeners.add(listener);
      if (sess.state && listener.state) listener.state(sess.state, true, sess.cli);
      if (sess.moved && listener.folder) listener.folder(sess.moved);
      if (sess.ask && listener.questions) listener.questions(sess.ask.shown, true);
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
      // The user's answers to the questions askId; null: dismissed.
      answer(askId, answers) {
        if (s.ask?.shown.id !== askId) return;
        settle(s, Array.isArray(answers) ? { answers } : { status: 'dismissed' });
      },
      detach() {
        s.listeners.delete(listener);
        if (!id) { try { close(s.term); } catch {} }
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

  // Questions of the AI CLI (mcp.js), shown by the windows until answered. One set per tab.
  // null: no such session.
  function ask(id, questions) {
    const s = id && sessions.get(id);
    if (!s) return null;
    settle(s, { status: 'replaced' });
    let resolve;
    const done = new Promise(r => { resolve = r; });
    const own = s.ask = { shown: { id: ++asked, questions }, resolve };
    for (const l of s.listeners) if (l.questions) l.questions(own.shown, false);
    return { done, cancel: () => { if (s.ask === own) settle(s, { status: 'closed' }); } };
  }

  function settle(s, result) {
    const open = s.ask;
    if (!open) return;
    s.ask = null;
    for (const l of s.listeners) if (l.questions) l.questions(null, false, result.status || 'answered');
    open.resolve(result);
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

  return { attach, kill, setState, follow, converse, ask };
}

module.exports = { createPtySessions, resolveShell, listShells, findGitBash, loginShell, winPowerShell };
