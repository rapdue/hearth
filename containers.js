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

// Container ports that are not web pages (databases, queues, mail, ssh …): no link for them.
const NOT_WEB = new Set([22, 25, 53, 110, 143, 389, 465, 587, 993, 995, 1433, 1521, 2181, 3306, 4222, 5432, 5672, 6379, 9042, 9092, 11211, 27017]);

/** Published TCP ports of a container: [{ host, container }] from Podman's array or Docker's "0.0.0.0:8080->80/tcp, …". */
function parsePorts(p) {
  if (Array.isArray(p)) return p.filter(x => (x.protocol || 'tcp') === 'tcp' && x.host_port).map(x => ({ host: +x.host_port, container: +x.container_port }));
  const out = [];
  for (const m of String(p || '').matchAll(/:(\d+)->(\d+)\/tcp/g)) out.push({ host: +m[1], container: +m[2] });
  return out;
}

/**
 * Web addresses of a running container: the hosts of its Traefik routers (https when a router for
 * the host uses TLS or the websecure entrypoint) and its published ports as http(s)://localhost:<port>
 * (https for container ports 443 and 8443).
 */
function containerUrls(labels, ports) {
  const urls = [];
  if (labels['traefik.enable'] !== 'false') {
    const secure = new Map();
    for (const [k, v] of Object.entries(labels)) {
      const m = /^traefik\.http\.routers\.([^.]+)\.rule$/.exec(k);
      if (!m) continue;
      const r = m[1], tls = labels[`traefik.http.routers.${r}.tls`] === 'true' || /\bwebsecure\b/.test(labels[`traefik.http.routers.${r}.entrypoints`] || '');
      for (const h of String(v).matchAll(/Host\(`([^`]+)`\)/g)) secure.set(h[1], secure.get(h[1]) || tls);
    }
    for (const [h, tls] of secure) urls.push(`${tls ? 'https' : 'http'}://${h}/`);
  }
  for (const p of parsePorts(ports)) if (!NOT_WEB.has(p.container)) urls.push(`${p.container === 443 || p.container === 8443 ? 'https' : 'http'}://localhost:${p.host}/`);
  return [...new Set(urls)];
}

// Adds one engine's containers to byDir: { '<working dir>': { running, total, services, engines, urls } }.
// The dir is lower case on Windows and macOS (case-insensitive file systems), as the UI keys sections there.
const dirKey = (p, platform = process.platform) => (platform === 'win32' || platform === 'darwin' ? p.toLowerCase() : p);
function addContainers(byDir, engine, stdout, platform = process.platform) {
  for (const c of parseList(stdout)) {
    const labels = parseLabels(c.Labels);
    const wd = dirKey((labels['com.docker.compose.project.working_dir'] || '').replace(/[\\/]+$/, ''), platform);
    if (!wd) continue;
    const g = byDir[wd] || (byDir[wd] = { running: 0, total: 0, services: [], engines: [], urls: [] });
    const state = String(c.State || '').toLowerCase();
    g.total++;
    if (state === 'running') {
      g.running++;
      for (const u of containerUrls(labels, c.Ports)) if (!g.urls.includes(u)) g.urls.push(u);
    }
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

module.exports = { listContainers, addContainers, parseLabels, containerUrls };
