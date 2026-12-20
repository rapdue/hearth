const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { claim, readLock, updateLock, releaseLock } = require('../instance');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-inst-'));
const aliveOnly = (...pids) => pid => pids.includes(pid);

test('claim on a free id writes the lock and returns null', () => {
  const dir = tmp();
  assert.equal(claim(dir, 'hearth', { pid: 10, port: 4455, app: false }, aliveOnly(10)), null);
  assert.deepEqual(readLock(dir, 'hearth', aliveOnly(10)), { pid: 10, port: 4455, app: false });
});

test('a live holder of the same id is returned instead of claiming', () => {
  const dir = tmp();
  claim(dir, 'hearth', { pid: 10, port: null, app: true }, aliveOnly(10));
  assert.deepEqual(claim(dir, 'hearth', { pid: 20, port: 4455, app: false }, aliveOnly(10, 20)), { pid: 10, port: null, app: true });
  assert.equal(readLock(dir, 'hearth', aliveOnly(10, 20)).pid, 10, 'the holder keeps its lock');
});

test('a lock of a dead process is taken over', () => {
  const dir = tmp();
  claim(dir, 'hearth', { pid: 10, port: 4455, app: false }, aliveOnly(10));
  assert.equal(claim(dir, 'hearth', { pid: 20, port: null, app: true }, aliveOnly(20)), null);
  assert.equal(readLock(dir, 'hearth', aliveOnly(20)).pid, 20);
  assert.equal(readLock(dir, 'hearth', aliveOnly()), null, 'dead holder reads as no lock');
});

test('other ids are independent', () => {
  const dir = tmp();
  claim(dir, 'hearth', { pid: 10, port: 4455, app: false }, aliveOnly(10, 20));
  assert.equal(claim(dir, 'dev', { pid: 20, port: 4460, app: false }, aliveOnly(10, 20)), null);
});

test('update and release only touch the own lock', () => {
  const dir = tmp();
  claim(dir, 'hearth', { pid: 10, port: null, app: true }, aliveOnly(10));
  updateLock(dir, 'hearth', 10, { port: 4455 });
  assert.equal(readLock(dir, 'hearth', aliveOnly(10)).port, 4455);
  updateLock(dir, 'hearth', 99, { port: 1 });
  releaseLock(dir, 'hearth', 99);
  assert.equal(readLock(dir, 'hearth', aliveOnly(10)).port, 4455);
  releaseLock(dir, 'hearth', 10);
  assert.equal(readLock(dir, 'hearth', aliveOnly(10)), null);
});

test('ids are made safe for file names', () => {
  const dir = tmp();
  claim(dir, '../x y', { pid: 10, port: 1, app: false }, aliveOnly(10));
  assert.deepEqual(fs.readdirSync(dir), ['instance-x-y.json']);
});
