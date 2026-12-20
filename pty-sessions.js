const fs = require('fs');
const os = require('os');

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
const cliShell = (id, name, icon, cmd, resumeFlag = '--resume', continueFlag = '--continue') => ({
  id, name, icon, probe: cmd,
  launch: ({ resume } = {}) => ({ file: 'pwsh.exe', args: ['-NoLogo', '-NoExit', '-Command', `Write-Host ""; ${cmd}${resumeArgs(resume, resumeFlag, continueFlag)}`] }),
  launchUnix: ({ resume, sh } = {}) => ({ file: sh, args: ['-ilc', `echo; ${cmd}${resumeArgs(resume, resumeFlag, continueFlag)}; exec "${sh}" -il`] }),
});
const AGENT_DEFS = [
  cliShell('claude', 'Claude Code', '✦', 'claude'),
  cliShell('agy', 'Antigravity (agy)', '✦', 'agy', '--conversation', '--continue'),
  cliShell('copilot', 'GitHub Copilot', '⬡', 'copilot'),
  cliShell('codex', 'OpenAI Codex', '◎', 'codex', 'resume', 'resume --last'),
  cliShell('opencode', 'OpenCode', '◇', 'opencode', '--session', '--continue'),
];
const SHELL_DEFS = [
  { id: 'pwsh', name: 'PowerShell (pwsh)', icon: '>_', probe: 'pwsh.exe', launch: () => ({ file: 'pwsh.exe', args: ['-NoLogo'] }) },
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

function resolveShell(id, { platform = process.platform, exists = fs.existsSync, resume = '', env = process.env } = {}) {
  if (platform !== 'win32') {
    // A shell that is not installed (e.g. pwsh asked for by a tab from Windows) falls back to the login shell.
    // AI CLIs are not checked: the shell then says "command not found", which is the useful message.
    let def = UNIX_SHELL_DEFS.find(d => d.id === id) || UNIX_SHELL_DEFS[0];
    if (!def.launchUnix && def.probe && !onPath(def.probe, { env, exists })) def = UNIX_SHELL_DEFS[0];
    const ctx = { exists, env, resume, sh: loginShell({ env, exists }) };
    return def.launchUnix ? def.launchUnix(ctx) : def.launch(ctx);
  }
  const def = SHELL_DEFS.find(d => d.id === (id || 'pwsh')) || SHELL_DEFS[0];
  return def.launch({ exists, resume });
}

async function listShells({ platform = process.platform, exists = fs.existsSync, has, env = process.env }) {
  const defs = platform === 'win32' ? SHELL_DEFS : UNIX_SHELL_DEFS;
  const out = [];
  for (const d of defs) {
    const ok = d.probe === null || (d.alsoOk && d.alsoOk({ exists })) || await has(d.probe);
    if (ok) out.push({ id: d.id, name: typeof d.name === 'function' ? d.name({ env, exists }) : d.name, icon: d.icon });
  }
  return out;
}

function createPtySessions({ spawn, exists = fs.existsSync, homedir = os.homedir, platform = process.platform, env = process.env }) {
  const sessions = new Map();

  function resizeIfValid(sess, cols, rows) {
    if (cols > 25 && rows > 5 && (cols !== sess.cols || rows !== sess.rows)) {
      sess.cols = cols; sess.rows = rows;
      try { sess.term.resize(cols, rows); } catch {}
      return true;
    }
    return false;
  }

  function kill(id) {
    const s = id && sessions.get(id);
    if (s) { sessions.delete(id); try { s.term.kill(); } catch {} }
  }

  // A session (one pty) can have several windows attached at once, e.g. the desktop app and a
  // browser on the same server: output and exit go to all of them. The pty has one size: the
  // window that sets a new size wins, and the others are told so their terminals match.
  function attach({ id = '', cwd, shell, cols, rows, restart, resume = '' }, listener) {
    if (restart && id) kill(id);
    let sess = id && sessions.get(id);
    if (!sess) {
      const dir = cwd && exists(cwd) ? cwd : homedir();
      const { file, args } = resolveShell(shell, { platform, exists, resume, env });
      const ptyEnv = { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };
      delete ptyEnv.NO_COLOR;
      const term = spawn(file, args, { name: 'xterm-256color', cols, rows, cwd: dir, env: ptyEnv });
      sess = { term, buf: '', listeners: new Set([listener]), cols, rows };
      if (id) sessions.set(id, sess);
      listener.init({ cols, rows, fresh: true });
      term.onData(data => {
        sess.buf += data;
        if (sess.buf.length > SCROLLBACK_MAX) sess.buf = sess.buf.slice(-SCROLLBACK_KEEP);
        for (const l of sess.listeners) l.data(data);
      });
      term.onExit(({ exitCode }) => {
        if (id && sessions.get(id) === sess) sessions.delete(id);
        for (const l of sess.listeners) l.exit(exitCode);
      });
    } else {
      listener.init({ cols: sess.cols, rows: sess.rows, fresh: false });
      if (sess.buf) listener.data(sess.buf);
      sess.listeners.add(listener);
      if (resizeIfValid(sess, cols, rows)) announceSize(sess, null);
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

  // Tells the attached windows the pty's size, except the one that set it.
  function announceSize(sess, except) {
    for (const l of sess.listeners) if (l !== except && l.resize) l.resize({ cols: sess.cols, rows: sess.rows });
  }

  return { attach, kill };
}

module.exports = { createPtySessions, resolveShell, listShells, findGitBash, loginShell };
