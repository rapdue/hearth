const test = require('node:test');
const assert = require('node:assert');
const { listContainers, addContainers, parseLabels } = require('../containers');

const podmanOut = JSON.stringify([
  { Names: ['shop-web-1'], State: 'running', Labels: { 'com.docker.compose.project.working_dir': 'C:\\work\\Shop\\', 'com.docker.compose.service': 'web' } },
  { Names: ['shop-db-1'], State: 'exited', Labels: { 'com.docker.compose.project.working_dir': 'C:\\work\\shop', 'com.docker.compose.service': 'db' } },
  { Names: ['loose'], State: 'running', Labels: null },
]);
const dockerOut = [
  JSON.stringify({ Names: 'api-app-1', State: 'running', Labels: 'com.docker.compose.project=api,com.docker.compose.project.working_dir=/home/u/api,com.docker.compose.service=app' }),
  JSON.stringify({ Names: 'other', State: 'running', Labels: '' }),
  '',
].join('\n');

test('parseLabels reads Docker label strings and passes objects through', () => {
  assert.deepStrictEqual(parseLabels('a=1,b.c=x=y,d=/p,q'), { a: '1', 'b.c': 'x=y', d: '/p,q' });
  assert.deepStrictEqual(parseLabels({ a: '1' }), { a: '1' });
  assert.deepStrictEqual(parseLabels(''), {});
});

test('Podman array output groups by compose folder, case and trailing slash ignored', () => {
  const by = addContainers({}, 'Podman', podmanOut, 'win32');
  assert.deepStrictEqual(Object.keys(by), ['c:\\work\\shop']);
  assert.strictEqual(by['c:\\work\\shop'].running, 1);
  assert.strictEqual(by['c:\\work\\shop'].total, 2);
  assert.deepStrictEqual(by['c:\\work\\shop'].services, ['web: running', 'db: exited']);
});

test('Docker JSON-lines output is understood', () => {
  const by = addContainers({}, 'Docker', dockerOut);
  assert.deepStrictEqual(by['/home/u/api'], { running: 1, total: 1, services: ['app: running'], engines: ['Docker'] });
});

test('listContainers merges both engines and survives a missing one', async () => {
  const both = await listContainers(async bin => (bin === 'podman' ? podmanOut : dockerOut), 'win32');
  assert.deepStrictEqual(both.engines, ['Podman', 'Docker']);
  assert.ok(both.byDir['c:\\work\\shop'] && both.byDir['/home/u/api']);
  const dockerOnly = await listContainers(async bin => (bin === 'docker' ? dockerOut : null));
  assert.deepStrictEqual(dockerOnly.engines, ['Docker']);
  assert.strictEqual(dockerOnly.ok, true);
  const none = await listContainers(async () => null);
  assert.deepStrictEqual(none, { ok: false, engines: [], byDir: {} });
});

test('on Linux the compose folder keeps its case', () => {
  const by = addContainers({}, 'Docker', JSON.stringify({ Names: 'a', State: 'running', Labels: 'com.docker.compose.project.working_dir=/home/u/App' }), 'linux');
  assert.deepStrictEqual(Object.keys(by), ['/home/u/App']);
});
