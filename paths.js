// Paths that come from other tools (OpenCode stores forward slashes, Claude Code encodes
// the project folder into a directory name), turned into paths of the platform Hearth runs on.
const nativePath = (p, platform = process.platform) =>
  platform === 'win32' ? String(p || '').replace(/\//g, '\\') : String(p || '');

// Claude Code names a project folder after its path with every separator (and ':') as '-':
// C:\code\app -> C--code-app, /home/u/app -> -home-u-app. Dashes in folder names are lost, so
// this is only a fallback for when the session file itself has no cwd.
const claudeDirToPath = (name, platform = process.platform) =>
  platform === 'win32'
    ? String(name).replace(/^([A-Za-z])--/, '$1:\\').replace(/-/g, '\\')
    : String(name).replace(/-/g, '/');

module.exports = { nativePath, claudeDirToPath };
