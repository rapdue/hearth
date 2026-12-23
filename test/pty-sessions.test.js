const test = require('node:test');
const assert = require('node:assert/strict');
const { createPtySessions } = require('../pty-sessions');
const { createFakePty, createListener } = require('./fake-pty');

function setup() {
  const pty = createFakePty();
  const sessions = createPtySessions({ spawn: pty.spawn, exists: () => true, homedir: () => '/home' });
  return { pty, sessions };
}
const opts = (o = {}) => ({ id: 't1', cwd: '/work', shell: 'pwsh', cols: 100, rows: 30, ...o });

test('fresh attach: init{fresh:true}, then pty data is forwarded', () => {
  const { pty, sessions } = setup();
  const l = createListener();
  sessions.attach(opts(), l);
  pty.spawned[0].emitData('hello');
  assert.deepEqual(l.events, [
    { type: 'init', cols: 100, rows: 30, fresh: true },
    { type: 'data', data: 'hello' },
  ]);
});

test('re-attach: init{fresh:false} with stored size, then replay of buffered output', () => {
  const { pty, sessions } = setup();
  const l1 = createListener();
  const h1 = sessions.attach(opts(), l1);
  pty.spawned[0].emitData('abc');
  h1.detach();
  const l2 = createListener();
  sessions.attach(opts({ cols: 100, rows: 30 }), l2);
  assert.equal(pty.spawned.length, 1);
  assert.deepEqual(l2.events, [
    { type: 'init', cols: 100, rows: 30, fresh: false },
    { type: 'data', data: 'abc' },
  ]);
  pty.spawned[0].emitData('def');
  assert.deepEqual(l2.events.at(-1), { type: 'data', data: 'def' });
  assert.equal(l1.events.length, 2, 'detached listener gets nothing more');
});

test('re-attach with the same size: one row shorter for a moment, so a full-screen program draws all again', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  const l = createListener();
  sessions.attach(opts(), l);
  assert.deepEqual(pty.spawned[0].resizes, [[100, 29]]);
  t.mock.timers.tick(100);
  assert.deepEqual(pty.spawned[0].resizes, [[100, 29], [100, 30]]);
  assert.ok(!l.events.some(e => e.type === 'resize'), 'the windows keep their size');
});

test('resize guard: ignores tiny or unchanged sizes, applies valid changes', () => {
  const { pty, sessions } = setup();
  const h = sessions.attach(opts(), createListener());
  const term = pty.spawned[0];
  h.resize(25, 30); h.resize(80, 5); h.resize(100, 30);
  assert.deepEqual(term.resizes, []);
  h.resize(120, 40);
  assert.deepEqual(term.resizes, [[120, 40]]);
  h.resize(120, 40);
  assert.equal(term.resizes.length, 1);
});

test('re-attach applies a valid new size, ignores an invalid one', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  const l = createListener();
  sessions.attach(opts({ cols: 20, rows: 5 }), l);
  assert.deepEqual(pty.spawned[0].resizes, [[100, 29]]); // the repaint, at the stored size
  sessions.attach(opts({ cols: 140, rows: 50 }), createListener());
  assert.deepEqual(pty.spawned[0].resizes, [[100, 29], [140, 50]]);
});

test('restart kills the old pty and spawns a fresh one', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener());
  const l = createListener();
  sessions.attach(opts({ restart: true }), l);
  assert.equal(pty.spawned.length, 2);
  assert.equal(pty.spawned[0].killed, true);
  assert.equal(l.events[0].fresh, true);
});

test('detach without id kills the pty; with id keeps it alive', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts({ id: '' }), createListener()).detach();
  assert.equal(pty.spawned[0].killed, true);
  sessions.attach(opts({ id: 'keep' }), createListener()).detach();
  assert.equal(pty.spawned[1].killed, false);
});

test('scrollback buffer is trimmed from 120k to 100k chars', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  pty.spawned[0].emitData('a'.repeat(100000));
  pty.spawned[0].emitData('b'.repeat(20001));
  const l = createListener();
  sessions.attach(opts(), l);
  const replay = l.events.find(e => e.type === 'data').data;
  assert.equal(replay.length, 100000);
  assert.ok(replay.endsWith('b'.repeat(20001)));
});

test('kill(id) kills the pty and forgets the session', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  sessions.kill('t1');
  assert.equal(pty.spawned[0].killed, true);
  sessions.attach(opts(), createListener());
  assert.equal(pty.spawned.length, 2);
  sessions.kill('nope'); // unknown id is a no-op
});

test('exit event reaches the attached listener and frees the id', () => {
  const { pty, sessions } = setup();
  const l = createListener();
  sessions.attach(opts(), l);
  pty.spawned[0].emitExit(3);
  assert.deepEqual(l.events.at(-1), { type: 'exit', code: 3 });
  sessions.attach(opts(), createListener());
  assert.equal(pty.spawned.length, 2);
});

test('late exit of a restarted pty does not evict the new session', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener());
  sessions.attach(opts({ restart: true }), createListener());
  pty.spawned[0].emitExit(0); // old pty reports its exit after restart
  sessions.attach(opts(), createListener());
  assert.equal(pty.spawned.length, 2, 'must re-attach to the new session, not spawn a third');
});

test('spawn uses cwd when it exists, else the home directory', () => {
  const pty = createFakePty();
  const sessions = createPtySessions({ spawn: pty.spawn, exists: p => p === '/work', homedir: () => '/home' });
  sessions.attach(opts({ id: 'a', cwd: '/work' }), createListener());
  sessions.attach(opts({ id: 'b', cwd: '/missing' }), createListener());
  assert.equal(pty.spawned[0].opts.cwd, '/work');
  assert.equal(pty.spawned[1].opts.cwd, '/home');
});

test('re-attach with a new size: init and replay at the old size, then a resize event with the size the pty now has', () => {
  const { pty, sessions } = setup();
  const l1 = createListener();
  sessions.attach(opts({ cols: 118, rows: 30 }), l1).detach();
  pty.spawned[0].emitData('old');
  const l2 = createListener();
  sessions.attach(opts({ cols: 65, rows: 30 }), l2);
  assert.deepEqual(pty.spawned[0].resizes, [[65, 30]]);
  assert.deepEqual(l2.events, [
    { type: 'init', cols: 118, rows: 30, fresh: false },
    { type: 'data', data: 'old' },
    { type: 'resize', cols: 65, rows: 30 },
  ]);
});

test('re-attach with an unchanged or invalid size sends no resize event', () => {
  const { sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  const l = createListener();
  sessions.attach(opts({ cols: 20, rows: 5 }), l);
  assert.ok(!l.events.some(e => e.type === 'resize'));
});

// Several windows on one tab (desktop app and browser on the same server).
test('two attached windows both get output; detaching one keeps the other live', () => {
  const { pty, sessions } = setup();
  const a = createListener(), b = createListener();
  const ha = sessions.attach(opts(), a);
  sessions.attach(opts(), b);
  pty.spawned[0].emitData('x');
  assert.deepEqual(a.events.at(-1), { type: 'data', data: 'x' });
  assert.deepEqual(b.events.at(-1), { type: 'data', data: 'x' });
  ha.detach();
  pty.spawned[0].emitData('y');
  assert.deepEqual(b.events.at(-1), { type: 'data', data: 'y' });
  assert.notDeepEqual(a.events.at(-1), { type: 'data', data: 'y' });
  assert.equal(pty.spawned[0].killed, false);
});

test('exit reaches every attached window', () => {
  const { pty, sessions } = setup();
  const a = createListener(), b = createListener();
  sessions.attach(opts(), a);
  sessions.attach(opts(), b);
  pty.spawned[0].emitExit(0);
  assert.deepEqual(a.events.at(-1), { type: 'exit', code: 0 });
  assert.deepEqual(b.events.at(-1), { type: 'exit', code: 0 });
});

test('a size change by one window is announced to the other windows', () => {
  const { pty, sessions } = setup();
  const a = createListener(), b = createListener();
  const ha = sessions.attach(opts(), a);
  sessions.attach(opts(), b);
  ha.resize(140, 40);
  assert.deepEqual(pty.spawned[0].resizes, [[100, 29], [140, 40]]);
  assert.deepEqual(b.events.at(-1), { type: 'resize', cols: 140, rows: 40 });
  assert.ok(!a.events.some(e => e.type === 'resize'), 'the window that resized already has that size');
  const c = createListener();
  sessions.attach(opts({ cols: 90, rows: 30 }), c);
  assert.deepEqual(a.events.at(-1), { type: 'resize', cols: 90, rows: 30 });
  assert.deepEqual(b.events.at(-1), { type: 'resize', cols: 90, rows: 30 });
});

test('a shell that cannot be started is reported in the tab, pwsh falls back to Windows PowerShell', () => {
  const tried = [];
  const failing = ok => (file, args) => { tried.push(file); if (!ok(file)) throw new Error('File not found: '); return createFakePty().spawn(file, args); };
  const win = { exists: () => true, homedir: () => 'C:\\h', platform: 'win32', env: { PATH: '' } };
  const s1 = createPtySessions({ ...win, spawn: failing(f => f === 'powershell.exe') });
  const l1 = createListener();
  s1.attach(opts({ shell: 'pwsh' }), l1);
  assert.deepEqual(tried.slice(-1), ['powershell.exe']);
  const s2 = createPtySessions({ ...win, spawn: failing(() => false) });
  const l2 = createListener();
  assert.doesNotThrow(() => s2.attach(opts({ shell: 'cmd' }), l2).write('x'));
  assert.match(JSON.stringify(l2.events || l2), /Could not start cmd\.exe/);
});

test('a watching window (bg) neither resizes the pty nor makes it draw again', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener());
  const l = createListener();
  sessions.attach(opts({ cols: 140, rows: 50, bg: true }), l);
  sessions.attach(opts({ bg: true }), createListener()); // same size: still nothing
  assert.deepEqual(pty.spawned[0].resizes, []);
  assert.deepEqual(l.events[0], { type: 'init', cols: 100, rows: 30, fresh: false });
});

test('re-attach marks the scrollback chunk as replay, live output is not replay', () => {
  const { pty, sessions } = setup();
  sessions.attach(opts(), createListener()).detach();
  pty.spawned[0].emitData('past');
  const seen = [];
  sessions.attach(opts(), { init() {}, exit() {}, data: (d, replay) => seen.push([d, !!replay]) });
  pty.spawned[0].emitData('now');
  assert.deepEqual(seen, [['past', true], ['now', false]]);
});

test('converse: told to the attached windows, and to one that attaches later', () => {
  const { sessions } = setup();
  const told = [];
  const listener = () => ({ ...createListener(), conversation: (id, cli) => told.push([id, cli]) });
  sessions.attach(opts(), listener());
  sessions.converse('t1', 'abc', 'claude');
  sessions.attach(opts(), listener());
  assert.deepEqual(told, [['abc', 'claude'], ['abc', 'claude']]);
});

const spareSetup = mode => {
  const pty = createFakePty(), files = [];
  const sessions = createPtySessions({ spawn: pty.spawn, exists: () => true, homedir: () => '/home', platform: 'win32', env: {}, startMode: () => mode.value, hookEnv: id => ({ HEARTH_TAB: id }), writeFile: (file, text) => files.push({ file, order: JSON.parse(text) }) });
  return { pty, sessions, files };
};

test('start via cmd: AI CLIs run in cmd, plain PowerShell tabs stay', () => {
  const { pty, sessions } = spareSetup({ value: 'cmd' });
  sessions.attach(opts({ shell: 'claude', resume: 'abc' }), createListener());
  sessions.attach(opts({ id: 't2' }), createListener());
  assert.deepEqual([pty.spawned[0].file, pty.spawned[0].args], ['cmd.exe', ['/k', 'claude --resume abc']]);
  assert.match(pty.spawned[1].file, /pwsh|powershell/);
});

test('spare: the next tab takes it and gets folder, environment and command', () => {
  const mode = { value: 'spare' };
  const { pty, sessions, files } = spareSetup(mode);
  sessions.refreshSpare();
  assert.equal(pty.spawned.length, 1);
  sessions.attach(opts({ shell: 'claude', cwd: '/work' }), createListener());
  assert.equal(pty.spawned.length, 1, 'no new process for the tab');
  assert.deepEqual(files[0].order, { dir: '/work', cmd: 'claude', env: { HEARTH_TAB: 't1' } });
  assert.equal(files[0].file, pty.spawned[0].opts.env.HEARTH_SPARE);
  assert.deepEqual(pty.spawned[0].written, ['\x1b[24;8~']);
  mode.value = '';
  sessions.refreshSpare();
});

test('spare: cmd tabs leave it alone; switching the setting off ends it', () => {
  const mode = { value: 'spare' };
  const { pty, sessions } = spareSetup(mode);
  sessions.refreshSpare();
  sessions.attach(opts({ shell: 'cmd' }), createListener());
  assert.equal(pty.spawned.length, 2);
  mode.value = '';
  sessions.refreshSpare();
  assert.equal(pty.spawned[0].killed, true);
});

test('spare: the next one starts 2 s after one is taken; switching off ends it at once', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const mode = { value: 'spare' };
  const { pty, sessions } = spareSetup(mode);
  sessions.refreshSpare();
  for (const id of ['a', 'b']) {
    sessions.attach(opts({ id }), createListener());
    t.mock.timers.tick(2000);
  }
  assert.equal(pty.spawned.length, 3, 'two tabs, each took one, one in reserve');
  mode.value = 'cmd';
  sessions.refreshSpare();
  assert.deepEqual(pty.spawned.map(t => t.killed), [false, false, true]);
});
