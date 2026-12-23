// Windows: a program started from Explorer (the desktop app, the installer's shortcut) gets the
// PATH Explorer had at login. Tools installed later (PowerShell 7, npm CLIs such as Copilot) are
// then "not found" until the next login. This reads the current PATH from the registry, as a new
// terminal would, and adds the folders the process does not know yet.
const { execFile } = require('child_process');

const KEYS = ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'HKCU\\Environment'];

/** The Path value from `reg query <key> /v Path` output, or ''. */
function parseRegPath(out) {
  const m = /^\s*Path\s+REG_(?:EXPAND_)?SZ\s+(.*)$/im.exec(String(out || ''));
  return m ? m[1].trim() : '';
}

/** Expands %VAR% (case-insensitive) from env; unknown variables stay as they are. */
function expandVars(s, env) {
  const lower = Object.fromEntries(Object.entries(env).map(([k, v]) => [k.toLowerCase(), v]));
  return s.replace(/%([^%;]+)%/g, (all, k) => lower[k.toLowerCase()] ?? all);
}

/** PATH with the registry folders (machine, then user) that are missing from current appended. */
function mergePath(current, regPaths, env) {
  const parts = String(current || '').split(';').filter(Boolean);
  const seen = new Set(parts.map(p => p.replace(/[\\/]+$/, '').toLowerCase()));
  for (const r of regPaths)
    for (const p of expandVars(r, env).split(';').map(x => x.trim()).filter(Boolean)) {
      const k = p.replace(/[\\/]+$/, '').toLowerCase();
      if (!seen.has(k)) { seen.add(k); parts.push(p); }
    }
  return parts.join(';');
}

// Folders CLI installers put their programs in without always adding them to PATH (the Claude Code
// and Antigravity installers only print a hint): added when they exist.
const KNOWN = ['%USERPROFILE%\\.local\\bin', '%APPDATA%\\npm'];

// Asynchronous: reg takes a while, and the server's terminals must not stall meanwhile.
const regQuery = key => new Promise((resolve, reject) => execFile('reg', ['query', key, '/v', 'Path'], { encoding: 'utf8', windowsHide: true, timeout: 5000 },
  (err, out) => (err ? reject(err) : resolve(out))));

/** Updates env's PATH from the registry, plus the KNOWN folders that exist (Windows only; errors
 *  leave it as it is). */
async function refreshWinPath(env = process.env,
  query = regQuery,
  exists = require('fs').existsSync) {
  const reg = await Promise.all(KEYS.map(async k => { try { return parseRegPath(await query(k)); } catch { return ''; } }));
  const known = KNOWN.map(d => expandVars(d, env)).filter(d => !d.includes('%') && exists(d));
  const name = Object.keys(env).find(k => k.toLowerCase() === 'path') || 'Path';
  env[name] = mergePath(env[name], [...reg, known.join(';')], env);
}

module.exports = { parseRegPath, expandVars, mergePath, refreshWinPath };
