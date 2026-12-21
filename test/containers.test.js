const test = require('node:test');
const assert = require('node:assert');
const { listContainers, addContainers, parseLabels, containerUrls } = require('../containers');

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
  assert.deepStrictEqual(by['/home/u/api'], { running: 1, total: 1, services: ['app: running'], engines: ['Docker'], urls: [] });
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

test('containerUrls: Traefik hosts (https with TLS or websecure) and published web ports', () => {
  const labels = {
    'traefik.enable': 'true',
    'traefik.http.routers.shop.rule': 'Host(`shop.example.test`)',
    'traefik.http.routers.shop.entrypoints': 'web',
    'traefik.http.routers.shop-secure.rule': 'Host(`shop.example.test`) || Host(`www.example.test`)',
    'traefik.http.routers.shop-secure.tls': 'true',
    'traefik.http.routers.api.rule': 'Host(`api.example.test`) && PathPrefix(`/v1`)',
  };
  const ports = [
    { host_ip: '127.0.0.1', container_port: 80, host_port: 8080, range: 1, protocol: 'tcp' },
    { host_ip: '127.0.0.1', container_port: 443, host_port: 18443, range: 1, protocol: 'tcp' },
    { host_ip: '', container_port: 5432, host_port: 5432, range: 1, protocol: 'tcp' },
    { host_ip: '', container_port: 53, host_port: 5353, range: 1, protocol: 'udp' },
  ];
  assert.deepStrictEqual(containerUrls(labels, ports), ['https://shop.example.test/', 'https://www.example.test/', 'http://api.example.test/', 'http://localhost:8080/', 'https://localhost:18443/']);
  assert.deepStrictEqual(containerUrls({ 'traefik.enable': 'false', 'traefik.http.routers.x.rule': 'Host(`x.test`)' }, null), []);
  assert.deepStrictEqual(containerUrls({}, '0.0.0.0:3000->3000/tcp, :::3000->3000/tcp, 0.0.0.0:6379->6379/tcp'), ['http://localhost:3000/']);
});

test('only running containers contribute URLs', () => {
  const out = JSON.stringify([
    { Names: ['a'], State: 'running', Ports: [{ container_port: 80, host_port: 8081, protocol: 'tcp' }], Labels: { 'com.docker.compose.project.working_dir': '/p', 'com.docker.compose.service': 'a' } },
    { Names: ['b'], State: 'exited', Ports: [{ container_port: 80, host_port: 8082, protocol: 'tcp' }], Labels: { 'com.docker.compose.project.working_dir': '/p', 'com.docker.compose.service': 'b' } },
  ]);
  assert.deepStrictEqual(addContainers({}, 'Podman', out, 'linux')['/p'].urls, ['http://localhost:8081/']);
});
