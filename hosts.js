// Which Host names Hearth answers. Hearth can run commands, so it must not answer a page that
// made its own domain point at 127.0.0.1 (DNS rebinding): only loopback names, plus the names in
// HEARTH_HOSTS (comma separated; a leading dot allows every subdomain, e.g. .lan).
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const parseHosts = s => String(s || '').split(',').map(h => h.trim().toLowerCase()).filter(Boolean);

function hostName(host) {
  const h = String(host || '').trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.replace(/:\d+$/, '');
}

function hostAllowed(host, extra = []) {
  const h = hostName(host);
  if (!h) return false;
  if (LOOPBACK.has(h) || h.endsWith('.localhost')) return true;
  return extra.some(e => (e.startsWith('.') ? h.endsWith(e) && h.length > e.length : h === e));
}

// A WebSocket or fetch from a browser carries Origin; tools like curl send none.
function originAllowed(origin, extra = []) {
  if (origin === undefined || origin === '') return true;
  try { return hostAllowed(new URL(origin).host, extra); } catch { return false; }
}

module.exports = { hostAllowed, originAllowed, parseHosts };
