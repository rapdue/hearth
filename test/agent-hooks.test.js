const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { syncHooks, stateOf } = require('../agent-hooks');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-hooks-'));
const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));

test('events map to states', () => {
  assert.equal(stateOf('UserPromptSubmit'), 'working');
  assert.equal(stateOf('Stop'), 'done');
  assert.equal(stateOf('Stop', { agent_id: 'a1' }), '');
  assert.equal(stateOf('PermissionRequest', { agent_id: 'a1' }), 'waiting');
  assert.equal(stateOf('Notification', { notification_type: 'idle_prompt' }), '');
  assert.equal(stateOf('PostToolUse', {}, 'waiting'), 'working');
  assert.equal(stateOf('PostToolUse', {}, 'done'), '');
  assert.equal(stateOf('SessionEnd'), 'end');
});

test('hooks are added next to the existing ones and removed again', () => {
  const home = tmp(), scriptDir = tmp();
  const mine = { model: 'x', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }] } };
  fs.mkdirSync(path.join(home, '.claude'));
  fs.mkdirSync(path.join(home, '.copilot'));
  const file = path.join(home, '.claude', 'settings.json');
  fs.writeFileSync(file, JSON.stringify(mine));
  const opts = { home, scriptDir, env: {} };

  assert.deepEqual(syncHooks(true, opts), { claude: 'on', codex: 'absent', copilot: 'on', agy: 'absent' });
  syncHooks(true, opts);
  assert.equal(read(file).hooks.Stop.length, 2);
  assert.equal(read(file).hooks.UserPromptSubmit.length, 1);
  assert.ok(fs.existsSync(path.join(home, '.copilot', 'hooks', 'hearth.json')));
  assert.equal(fs.readFileSync(file + '.hearth-bak', 'utf8'), JSON.stringify(mine));

  syncHooks(false, opts);
  assert.deepEqual(read(file), mine);
  assert.ok(!fs.existsSync(path.join(home, '.copilot', 'hooks', 'hearth.json')));
});

test('a file that is not JSON is left alone', () => {
  const home = tmp();
  fs.mkdirSync(path.join(home, '.claude'));
  const file = path.join(home, '.claude', 'settings.json');
  fs.writeFileSync(file, '{ // comment');
  const r = syncHooks(true, { home, scriptDir: tmp(), env: {} });
  assert.notEqual(r.claude, 'on');
  assert.equal(fs.readFileSync(file, 'utf8'), '{ // comment');
});

test('a CLI started by the busy one does not take over its tab', () => {
  const { createPtySessions } = require('../pty-sessions');
  const spawn = () => ({ onData() {}, onExit() {}, write() {}, resize() {}, kill() {} });
  const sessions = createPtySessions({ spawn });
  const got = [];
  sessions.attach({ id: 't', shell: 'pwsh', cols: 80, rows: 24 }, { init() {}, data() {}, exit() {}, state: (state, _replay, cli) => got.push(cli + ':' + state) });
  sessions.setState('t', 'working', 'claude');
  assert.equal(sessions.setState('t', 'done', 'codex'), false);
  sessions.setState('t', 'done', 'claude');
  sessions.setState('t', 'working', 'codex');
  assert.deepEqual(got, ['claude:working', 'claude:done', 'codex:working']);
});
