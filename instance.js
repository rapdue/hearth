// One Hearth server per id. The id names the list of open tabs: two servers with the
// same id would start every tab twice. A lock file per id in the data folder records who runs it:
//   instance-<id>.json  {pid, port, app}
// port: where a browser reaches that server (null: not reachable, e.g. the desktop app with
// browser access off). app: true for the desktop app. A lock whose process is gone is stale.
const fs = require('fs');
const path = require('path');

const isAlive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const safe = id => String(id).replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'hearth';
const lockFile = (dir, id) => path.join(dir, `instance-${safe(id)}.json`);

function readRaw(dir, id) {
  try { return JSON.parse(fs.readFileSync(lockFile(dir, id), 'utf8')); } catch { return null; }
}

// The live holder of id, or null.
function readLock(dir, id, alive = isAlive) {
  const l = readRaw(dir, id);
  return l && Number.isInteger(l.pid) && alive(l.pid) ? l : null;
}

// Takes the id for info.pid. Returns null when taken, else the live holder (lock left as it is).
function claim(dir, id, info, alive = isAlive) {
  fs.mkdirSync(dir, { recursive: true });
  const file = lockFile(dir, id);
  for (let i = 0; i < 3; i++) {
    try { fs.writeFileSync(file, JSON.stringify(info), { flag: 'wx' }); return null; }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    const holder = readLock(dir, id, alive);
    if (holder && holder.pid !== info.pid) return holder;
    try { fs.unlinkSync(file); } catch {}
  }
  throw new Error(`Hearth: lock file ${file} cannot be taken`);
}

function updateLock(dir, id, pid, patch) {
  const l = readRaw(dir, id);
  if (l && l.pid === pid) fs.writeFileSync(lockFile(dir, id), JSON.stringify({ ...l, ...patch }));
}

function releaseLock(dir, id, pid) {
  const l = readRaw(dir, id);
  if (l && l.pid === pid) try { fs.unlinkSync(lockFile(dir, id)); } catch {}
}

module.exports = { claim, readLock, updateLock, releaseLock, lockFile };
