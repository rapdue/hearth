const test = require('node:test');
const assert = require('node:assert');
const { parseVersion, compareVersions, checkVersions } = require('../cli-versions');

test('parseVersion finds the version in typical --version output', () => {
  assert.strictEqual(parseVersion('2.1.353 (Claude Code)'), '2.1.353');
  assert.strictEqual(parseVersion('codex-cli 0.179.0'), '0.179.0');
  assert.strictEqual(parseVersion('GitHub Copilot CLI 1.0.129.\nRun \'copilot update\''), '1.0.129');
  assert.strictEqual(parseVersion('opencode v2.2.6'), '2.2.6');
  assert.strictEqual(parseVersion('version 3.4'), '3.4.0');
  assert.strictEqual(parseVersion('no version here'), '');
});

test('compareVersions compares numerically', () => {
  assert.strictEqual(compareVersions('1.0.89', '1.0.129'), -1);
  assert.strictEqual(compareVersions('2.6.6', '2.2.6'), 1);
  assert.strictEqual(compareVersions('1.2', '1.2.0'), 0);
});

test('checkVersions reports installed CLIs, newest versions and updates', async () => {
  const installed = { claude: '2.1.353 (Claude Code)', opencode: 'opencode v2.2.6', agy: '1.6.1' };
  const npm = { '@anthropic-ai/claude-code': '2.1.353', '@opencode/cli': '2.6.6' };
  const rows = await checkVersions(['claude', 'opencode', 'agy', 'codex'], {
    run: async cmd => { if (!installed[cmd]) throw new Error('missing'); return installed[cmd]; },
    latest: async pkg => npm[pkg] || '',
  });
  assert.deepStrictEqual(rows, [
    { cmd: 'claude', version: '2.1.353', latest: '2.1.353', update: 'claude update', outdated: false },
    { cmd: 'agy', version: '1.6.1', latest: '', update: 'agy update', outdated: false },
    { cmd: 'opencode', version: '2.2.6', latest: '2.6.6', update: 'opencode upgrade', outdated: true },
  ]);
});

test('checkVersions keeps a CLI when the npm lookup fails', async () => {
  const rows = await checkVersions(['codex'], { run: async () => 'codex-cli 0.1.0', latest: async () => { throw new Error('offline'); } });
  assert.deepStrictEqual(rows, [{ cmd: 'codex', version: '0.1.0', latest: '', update: 'npm install -g @openai/codex@latest', outdated: false }]);
});
