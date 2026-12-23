const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveShell, listShells } = require('../pty-sessions');

// A Windows machine with PowerShell 7 on PATH.
const win = { platform: 'win32', env: { PATH: 'C:\\pw7;C:\\Windows' }, exists: p => p === 'C:\\pw7\\pwsh.exe' };

test('resolveShell on win32 matches the previous hard-coded launch table', () => {
  assert.deepEqual(resolveShell('cmd', win), { file: 'cmd.exe', args: [] });
  assert.deepEqual(resolveShell('powershell', win), { file: 'powershell.exe', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell('wsl', win), { file: 'wsl.exe', args: [] });
  assert.deepEqual(resolveShell('pwsh', win), { file: 'pwsh.exe', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell(undefined, win), { file: 'pwsh.exe', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell('unknown', win), { file: 'pwsh.exe', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell('bash', win), { file: 'bash.exe', args: ['--login', '-i'] });
  for (const k of ['claude', 'agy', 'copilot', 'codex', 'opencode'])
    assert.deepEqual(resolveShell(k, win), { file: 'pwsh.exe', args: ['-NoLogo', '-NoExit', '-Command', `Write-Host ""; ${k}${k === 'codex' ? ' --no-daemon' : ''}`] });
});

test('resolveShell prefers an installed Git Bash path', () => {
  const p = 'C:\\Program Files\\Git\\bin\\bash.exe';
  assert.equal(resolveShell('bash', { platform: 'win32', exists: x => x === p }).file, p);
});

test('resolveShell off Windows: login shell by default, AI CLIs run in it and keep it open', () => {
  const env = { SHELL: '/usr/bin/zsh', PATH: '/usr/bin:/bin' };
  const lin = { platform: 'linux', env, exists: p => p === '/usr/bin/zsh' };
  assert.deepEqual(resolveShell('shell', lin), { file: '/usr/bin/zsh', args: ['-il'] });
  assert.deepEqual(resolveShell(undefined, lin), { file: '/usr/bin/zsh', args: ['-il'] });
  assert.deepEqual(resolveShell('claude', lin), { file: '/usr/bin/zsh', args: ['-ilc', 'echo; claude; exec "/usr/bin/zsh" -il'] });
  assert.deepEqual(resolveShell('codex', { ...lin, resume: '__last__' }).args[1], 'echo; codex --no-daemon resume --last; exec "/usr/bin/zsh" -il');
  assert.deepEqual(resolveShell('claude', { ...lin, resume: 'bad; rm' }).args[1], 'echo; claude; exec "/usr/bin/zsh" -il');
});

test('resolveShell off Windows: missing shells fall back to the login shell, no $SHELL means bash or sh', () => {
  const env = { PATH: '/usr/bin:/bin' };
  assert.deepEqual(resolveShell('pwsh', { platform: 'linux', env, exists: p => p === '/bin/bash' }), { file: '/bin/bash', args: ['-il'] });
  assert.deepEqual(resolveShell('cmd', { platform: 'linux', env, exists: () => false }), { file: '/bin/sh', args: ['-il'] });
  assert.deepEqual(resolveShell('pwsh', { platform: 'linux', env, exists: p => p === '/usr/bin/pwsh' }), { file: 'pwsh', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell('zsh', { platform: 'darwin', env, exists: p => p === '/bin/zsh' }), { file: 'zsh', args: ['-il'] });
});

test('listShells offers only installed shells, in table order', async () => {
  const have = new Set(['pwsh.exe', 'claude']);
  const list = await listShells({ ...win, has: async c => have.has(c) });
  assert.deepEqual(list.map(s => s.id), ['pwsh', 'powershell', 'cmd', 'claude']);
  assert.deepEqual(list[0], { id: 'pwsh', name: 'PowerShell (pwsh)', icon: '>_' });
});

test('listShells probes all shells at once', async () => {
  let running = 0, most = 0;
  await listShells({ ...win, has: async () => { most = Math.max(most, ++running); await new Promise(r => setImmediate(r)); running--; return true; } });
  assert.ok(most > 1);
});

test('listShells counts Git Bash as present via file even without bash.exe on PATH', async () => {
  const list = await listShells({ platform: 'win32', exists: () => true, has: async () => false });
  assert.ok(list.some(s => s.id === 'bash'));
});

test('listShells off Windows: login shell first, then installed shells and AI CLIs', async () => {
  const have = new Set(['bash', 'zsh', 'claude']);
  const list = await listShells({ platform: 'linux', env: { SHELL: '/usr/bin/zsh' }, exists: () => true, has: async c => have.has(c) });
  assert.deepEqual(list.map(s => s.id), ['shell', 'bash', 'zsh', 'claude']);
  assert.deepEqual(list[0], { id: 'shell', name: 'Shell (zsh)', icon: '$_' });
});

test('resolveShell supports resume by id, __last__, and rejects unsafe ids', () => {
  assert.deepEqual(resolveShell('claude', { ...win, resume: '__last__' }).args.at(-1), 'Write-Host ""; claude --continue');
  assert.deepEqual(resolveShell('codex', { ...win, resume: '__last__' }).args.at(-1), 'Write-Host ""; codex --no-daemon resume --last');
  assert.deepEqual(resolveShell('claude', { ...win, resume: 'abc-123' }).args.at(-1), 'Write-Host ""; claude --resume abc-123');
  assert.deepEqual(resolveShell('codex', { ...win, resume: 'abc-123' }).args.at(-1), 'Write-Host ""; codex --no-daemon resume abc-123');
  assert.deepEqual(resolveShell('opencode', { ...win, resume: '__last__' }).args.at(-1), 'Write-Host ""; opencode --continue');
  assert.deepEqual(resolveShell('opencode', { ...win, resume: 'ses_dfd77b26bffe' }).args.at(-1), 'Write-Host ""; opencode --session ses_dfd77b26bffe');
  assert.deepEqual(resolveShell('agy', { ...win, resume: '__last__' }).args.at(-1), 'Write-Host ""; agy --continue');
  assert.deepEqual(resolveShell('agy', { ...win, resume: 'abc-123' }).args.at(-1), 'Write-Host ""; agy --conversation abc-123');
  assert.deepEqual(resolveShell('claude', { ...win, resume: 'bad; calc' }).args.at(-1), 'Write-Host ""; claude');
});

test('resolveShell on Windows without PowerShell 7 uses Windows PowerShell for pwsh tabs and AI CLIs', () => {
  const noPwsh = { platform: 'win32', env: { PATH: 'C:\\Windows\\System32', ProgramFiles: 'C:\\PF' }, exists: () => false };
  assert.deepEqual(resolveShell('pwsh', noPwsh), { file: 'powershell.exe', args: ['-NoLogo'] });
  assert.deepEqual(resolveShell(undefined, noPwsh), { file: 'powershell.exe', args: ['-NoLogo'] });
  assert.equal(resolveShell('claude', noPwsh).file, 'powershell.exe');
  const pf = { ...noPwsh, exists: p => p === 'C:\\PF\\PowerShell\\7\\pwsh.exe' };
  assert.equal(resolveShell('pwsh', pf).file, 'C:\\PF\\PowerShell\\7\\pwsh.exe');
});

test('yolo adds the flag to Copilot only', () => {
  const unix = { platform: 'linux', env: { SHELL: '/bin/bash' }, exists: () => true, yolo: true };
  assert.match(resolveShell('copilot', unix).args[1], /copilot --yolo;/);
  assert.match(resolveShell('copilot', { ...unix, platform: 'win32', resume: '__last__' }).args.at(-1), /copilot --yolo --continue$/);
  assert.doesNotMatch(resolveShell('claude', unix).args[1], /yolo/);
  assert.doesNotMatch(resolveShell('copilot', { ...unix, yolo: false }).args[1], /yolo/);
});
