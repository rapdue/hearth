const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { folderOf, startFolder, editedFiles } = require('../agent-folder');
const { createPtySessions } = require('../pty-sessions');
const { createFakePty, createListener } = require('./fake-pty');

const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-folder-')));
const dir = (...p) => { const d = path.join(tmp, ...p); fs.mkdirSync(d, { recursive: true }); return d; };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, stdio: 'pipe' });
const repo = dir('apa'), other = dir('other'), home = dir('home'), sub = dir('apa', 'src');
for (const r of [repo, other]) { git(r, 'init', '-q'); git(r, 'commit', '-q', '--allow-empty', '-m', 'init'); }
const wt = path.join(tmp, 'apa.worktrees', 'wt1');
git(repo, 'worktree', 'add', '-q', wt);
const edit = (cwd, file) => ({ cwd, toolName: 'edit', toolArgs: { path: file } });

test('a new working folder moves the tab to its worktree; moving inside one does not', () => {
  const seen = startFolder(repo);
  assert.equal(folderOf({ cwd: repo }, seen), null);
  assert.equal(folderOf({ cwd: sub }, seen), null);
  assert.deepEqual(folderOf({ cwd: wt }, seen), { dir: wt, create: true });
  assert.equal(folderOf({ cwd: wt }, seen), null);
  assert.deepEqual(folderOf({ cwd: repo }, seen), { dir: repo, create: true });
});

test('a folder outside git only counts when it already has a section', () => {
  assert.deepEqual(folderOf({ cwd: home }, startFolder(repo)), { dir: home, create: false });
});

test('a tab started in a subfolder stays there', () => {
  const seen = startFolder(sub);
  assert.equal(folderOf({ cwd: sub }, seen), null);
  assert.equal(folderOf(edit(sub, path.join(repo, 'a.txt')), seen), null);
});

test('editing a file in another worktree moves the tab, the unchanged working folder does not move it back', () => {
  const seen = startFolder(repo);
  assert.deepEqual(folderOf(edit(repo, path.join(wt, 'new', 'a.txt')), seen), { dir: wt, create: true });
  assert.equal(folderOf({ cwd: repo }, seen), null);
  assert.deepEqual(folderOf(edit(repo, 'a.txt'), seen), { dir: repo, create: true });
});

test('files of another repository move the tab only to an existing section; reading and subagents never', () => {
  assert.deepEqual(folderOf(edit(repo, path.join(other, 'a')), startFolder(repo)), { dir: other, create: false });
  assert.equal(folderOf({ cwd: repo, tool_name: 'Read', tool_input: { file_path: path.join(wt, 'a') } }, startFolder(repo)), null);
  assert.equal(folderOf({ cwd: wt, agent_id: 'sub' }, startFolder(repo)), null);
});

test('the files of the edit tools', () => {
  assert.deepEqual(editedFiles({ tool_name: 'Edit', tool_input: { file_path: '/a' } }), ['/a']);
  assert.deepEqual(editedFiles({ toolName: 'create', toolArgs: '{"path":"/b"}' }), ['/b']);
  assert.deepEqual(editedFiles({ toolName: 'apply_patch', toolArgs: '*** Begin Patch\r\n*** Update File: c/d\r\n*** End Patch' }), ['c/d']);
  assert.deepEqual(editedFiles({ toolName: 'powershell', toolArgs: { command: 'cd x' } }), []);
});

test('a session tells its windows the new folder, and one that attaches later', () => {
  const sessions = createPtySessions({ spawn: createFakePty().spawn, exists: () => true });
  const told = [];
  const listener = () => ({ ...createListener(), folder: f => told.push(f) });
  const opts = { id: 't1', cwd: repo, shell: 'pwsh', cols: 100, rows: 30 };
  sessions.attach(opts, listener());
  sessions.follow('t1', { cwd: wt }, 'copilot');
  sessions.attach(opts, listener());
  assert.deepEqual(told, [{ dir: wt, create: true }, { dir: wt, create: true }]);
});
