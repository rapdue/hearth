const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const { withCwdReport, reportedCwd } = require('../shell-cwd');

const dir = os.tmpdir();
const report = d => `\x1b]9;9;${d}\x07`;

test('the folder is read from the output, also when cut into pieces', () => {
  const state = {};
  assert.equal(reportedCwd(state, `PS> ${report(dir)}`), dir);
  assert.equal(reportedCwd(state, `\x1b]9;9;${dir}\x1b\\C:\\>`), dir);
  const all = `x${report(dir)}`;
  for (let cut = 2; cut < all.length; cut++) {
    assert.equal(reportedCwd(state, all.slice(0, cut)), '');
    assert.equal(reportedCwd(state, all.slice(cut)), dir, `cut at ${cut}`);
  }
});

test('network paths, relative paths and missing folders are not taken', () => {
  for (const bad of ['\\\\host\\share', '//host/share', 'relative', `${dir}/no-such-folder-hearth`])
    assert.equal(reportedCwd({}, report(bad)), '');
});

test('each kind of shell is set up to report its folder', () => {
  const ps = withCwdReport('pwsh.exe', ['-NoLogo'], {}, 'win32').args;
  assert.deepEqual(ps.slice(0, 3), ['-NoLogo', '-NoExit', '-Command']);
  const cli = withCwdReport('powershell.exe', ['-NoExit', '-Command', 'claude'], {}, 'win32').args;
  assert.ok(cli[2].endsWith('; claude') && !cli[2].includes('"'));
  assert.equal(withCwdReport('cmd.exe', [], {}, 'win32').env.PROMPT, '$E]9;9;$P$E\\$P$G');
  assert.match(withCwdReport('C:\\Git\\bin\\bash.exe', [], { PROMPT_COMMAND: 'x' }, 'win32').env.PROMPT_COMMAND, /^x\nprintf/);
  assert.deepEqual(withCwdReport('wsl.exe', [], {}, 'win32'), { args: [], env: {} });
});
