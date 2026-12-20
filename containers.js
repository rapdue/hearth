// Compose containers per project folder, from Podman and Docker (whichever are installed; both are merged).
// Podman `ps --format json` prints one JSON array with Labels as an object and Names as an array.
// Docker `ps --format '{{json .}}'` prints one object per line with Labels as "k=v,k=v" and Names as a string.
const { execFile } = require('child_process');

const ENGINES = [
  { name: 'Podman', bin: 'podman', args: ['ps', '-a', '--format', 'json'] },
  { name: 'Docker', bin: 'docker', args: ['ps', '-a', '--format', '{{json .}}'] },
];

function parseLabels(l) {
  if (l && typeof l === 'object') return l;
  const out = {};
  for (const part of String(l || '').split(/,(?=[\w.\-/]+=)/)) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

function parseList(stdout) {
  const s = String(stdout || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) return JSON.parse(s);
  return s.split('\n').filter(l => l.trim()).map(l => JSON.parse(l));
}

// Adds one engine's containers to byDir: { '<working dir>': { running, total, services, engines } }.
// The dir is lower case on Windows and macOS (case-insensitive file systems), as the UI keys sections there.
const dirKey = (p, platform = process.platform) => (platform === 'win32' || platform === 'darwin' ? p.toLowerCase() : p);
function addContainers(byDir, engine, stdout, platform = process.platform) {
  for (const c of parseList(stdout)) {
    const labels = parseLabels(c.Labels);
    const wd = dirKey((labels['com.docker.compose.project.working_dir'] || '').replace(/[\\/]+$/, ''), platform);
    if (!wd) continue;
    const g = byDir[wd] || (byDir[wd] = { running: 0, total: 0, services: [], engines: [] });
    const state = String(c.State || '').toLowerCase();
    g.total++;
    if (state === 'running') g.running++;
    if (!g.engines.includes(engine)) g.engines.push(engine);
    const name = labels['com.docker.compose.service'] || (Array.isArray(c.Names) ? c.Names[0] : c.Names) || '?';
    g.services.push(`${name}: ${state || '?'}`);
  }
  return byDir;
}

const run = (bin, args) => new Promise(r => execFile(bin, args, { timeout: 5000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout) => r(err ? null : stdout)));

async function listContainers(exec = run, platform = process.platform) {
  const outs = await Promise.all(ENGINES.map(e => exec(e.bin, e.args)));
  const byDir = {};
  const engines = [];
  outs.forEach((out, i) => {
    if (out == null) return;
    try { addContainers(byDir, ENGINES[i].name, out, platform); engines.push(ENGINES[i].name); } catch {}
  });
  return { ok: engines.length > 0, engines, byDir };
}

module.exports = { listContainers, addContainers, parseLabels };
