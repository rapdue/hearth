// A shell tells its folder with every prompt (OSC 9;9, as Windows Terminal reads it), so that its
// tab can follow a cd to that folder's section.
const fs = require('fs');
const path = require('path');

const MARK = '\x1b]9;9;';
// Wraps the prompt of the profile, which is called first so that it still sees $?. No double quotes:
// this is one argument on a command line.
const PS_HOOK = "$global:__hearthPrompt = $function:prompt; function global:prompt { $p = & $global:__hearthPrompt; if ($PWD.Provider.Name -eq 'FileSystem') { $p = [string]$p + [char]27 + ']9;9;' + $PWD.ProviderPath + [char]7 }; $p }";
const BASH_HOOK = `printf '\\033]9;9;%s\\007' "$PWD"`;

/** The launch of a shell, set up to tell its folder. Shells without such a hook stay as they are. */
function withCwdReport(file, args, env, platform) {
  const name = file.split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
  if (name === 'pwsh' || name === 'powershell') {
    const i = args.indexOf('-Command');
    args = i < 0 ? [...args, '-NoExit', '-Command', PS_HOOK] : args.map((a, k) => (k === i + 1 ? `${PS_HOOK}; ${a}` : a));
  } else if (name === 'cmd') {
    env.PROMPT = '$E]9;9;$P$E\\' + (env.PROMPT || '$P$G');
  } else if (name === 'bash' || platform !== 'win32') {
    // Also for the bash an AI CLI leaves behind. Added at the end, so that others still see $?.
    env.PROMPT_COMMAND = env.PROMPT_COMMAND ? `${env.PROMPT_COMMAND}\n${BASH_HOOK}` : BASH_HOOK;
  }
  return { args, env };
}

/**
 * The folder reported last in a piece of output, or ''. state.rest keeps a report cut off at the end
 * for the next piece.
 */
function reportedCwd(state, data, platform = process.platform) {
  const text = (state.rest || '') + data;
  state.rest = '';
  const i = text.lastIndexOf(MARK);
  if (i < 0) {
    const esc = text.lastIndexOf('\x1b');
    if (esc >= 0 && MARK.startsWith(text.slice(esc))) state.rest = text.slice(esc);
    return '';
  }
  const tail = text.slice(i + MARK.length), end = tail.search(/[\x07\x1b]/);
  if (end < 0) {
    if (tail.length < 4096) state.rest = text.slice(i);
    return '';
  }
  let dir = tail.slice(0, end);
  // Git Bash writes C:\work as /c/work.
  if (platform === 'win32') dir = dir.replace(/^\/([a-z])(?=\/|$)/i, '$1:/');
  // Any program can print this. A network path would be opened just by looking at it, so: none.
  if (!path.isAbsolute(dir) || /^[\\/]{2}/.test(dir)) return '';
  try { return fs.statSync(dir).isDirectory() ? dir : ''; } catch { return ''; }
}

module.exports = { withCwdReport, reportedCwd };
