const test = require('node:test');
const assert = require('node:assert/strict');
const { hostAllowed, originAllowed, parseHosts } = require('../hosts');

test('loopback names are allowed, with or without port', () => {
  for (const h of ['localhost', 'localhost:4455', '127.0.0.1:4455', '[::1]:4455', 'app.localhost:80', 'LOCALHOST'])
    assert.equal(hostAllowed(h), true, h);
});

test('other names are refused (DNS rebinding), unless listed', () => {
  for (const h of ['evil.example', 'evil.example:4455', '127.0.0.1.evil.example', 'localhost.evil.example', '', undefined])
    assert.equal(hostAllowed(h), false, String(h));
  const extra = parseHosts('hearth.home.arpa, .lan');
  assert.equal(hostAllowed('hearth.home.arpa', extra), true);
  assert.equal(hostAllowed('box.lan:4455', extra), true, 'leading dot: any subdomain');
  assert.equal(hostAllowed('lan', extra), false);
  assert.equal(hostAllowed('evil.example', extra), false);
});

test('origins follow the same rule; no origin (not a browser) is allowed', () => {
  assert.equal(originAllowed(undefined), true);
  assert.equal(originAllowed('http://localhost:4455'), true);
  assert.equal(originAllowed('https://hearth.home.arpa', parseHosts('hearth.home.arpa')), true);
  assert.equal(originAllowed('https://evil.example'), false);
  assert.equal(originAllowed('null'), false);
});
