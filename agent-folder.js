// The folder an AI CLI works in, read from its hook events, so that its tab can move to that
// folder's section. Two signals: the CLI's working folder changes (Copilot's /cwd and /worktree,
// Claude Code's cd and worktrees), or it edits a file in another worktree (for a CLI that keeps its
// working folder and works through full paths).
const fs = require('fs');
const path = require('path');

/** The worktree (or repository) a path is in: the nearest folder upwards with .git; '' if none. */
function gitRoot(p) {
  for (let d = path.resolve(p); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) return d;
    if (d === path.dirname(d)) return '';
  }
}

// The path as the file system has it: git may write it differently (short names, links).
const real = p => { try { return fs.realpathSync.native(p); } catch { return p; } };

/** The git folder the worktrees of one repository share. */
function gitDirOf(root) {
  const dot = path.join(root, '.git');
  try {
    if (fs.statSync(dot).isDirectory()) return dot;
    const own = path.resolve(root, fs.readFileSync(dot, 'utf8').replace(/^gitdir:/, '').trim());
    try { return path.resolve(own, fs.readFileSync(path.join(own, 'commondir'), 'utf8').trim()); } catch { return own; }
  } catch { return ''; }
}

const same = (a, b) => path.relative(a, b) === ''; // ignores case where the platform does

// Tools that change files, of Claude Code (Edit, ...) and Copilot (edit, create). Reading does not count.
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'edit', 'create', 'apply_patch']);

/** The files a tool call changed (PostToolUse). */
function editedFiles(body) {
  const tool = body.tool_name || body.toolName;
  if (!EDIT_TOOLS.has(tool)) return [];
  let args = body.tool_input ?? body.toolArgs;
  if (typeof args === 'string') try { args = JSON.parse(args); } catch {}
  // A patch names its files in its text.
  if (tool === 'apply_patch') {
    const text = typeof args === 'string' ? args : String(args?.command || args?.input || args?.patch || '');
    return [...text.matchAll(/^\*\*\* (?:(?:Add|Update) File|Move to): (.+?)\r?$/gm)].map(m => m[1]);
  }
  const file = args?.file_path || args?.notebook_path || args?.path;
  return file ? [file] : [];
}

/**
 * Where the event shows the CLI to work now, if that changed: {dir, create}; else null.
 * seen: {cwd, root} of the session so far, starting with its start folder; updated here.
 * create: a section may be opened for dir. Without it the tab only moves to an existing one.
 */
function folderOf(body, seen) {
  // Subagents work in folders of their own; the tab stays with the main agent.
  if (body.agent_id) return null;
  const cwd = typeof body.cwd === 'string' && path.isAbsolute(body.cwd) ? path.resolve(body.cwd) : '';
  let out = null;
  if (cwd && !same(cwd, seen.cwd)) {
    const root = gitRoot(cwd), at = root || cwd;
    seen.cwd = cwd;
    if (!same(at, seen.root)) out = { dir: at, create: !!root };
    seen.root = at;
  }
  for (const file of editedFiles(body)) {
    const root = gitRoot(path.dirname(path.resolve(cwd || seen.cwd, file)));
    if (!root || same(root, seen.root)) continue;
    // Another worktree of the same repository may get a section; any other repository (notes, the
    // CLI's own configuration, ...) only counts when it already has one.
    const repo = gitDirOf(seen.root), create = !!repo && same(real(gitDirOf(root)), real(repo));
    out = { dir: root, create };
    if (create) seen.root = root;
  }
  return out;
}

/** The state of a new session, started in dir. */
const startFolder = dir => ({ cwd: path.resolve(dir), root: gitRoot(dir) || path.resolve(dir) });

module.exports = { folderOf, startFolder, editedFiles, gitRoot };
