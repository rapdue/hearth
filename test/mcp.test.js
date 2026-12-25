const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { createMcp } = require('../mcp');
const { createPtySessions, resolveShell } = require('../pty-sessions');
const { createFakePty, createListener } = require('./fake-pty');

async function setup(t) {
  const pty = createFakePty();
  const sessions = createPtySessions({ spawn: pty.spawn, exists: () => true, homedir: () => '/home' });
  const listener = createListener(), shown = [];
  let onShown = () => {};
  listener.questions = q => { shown.push(q); onShown(); };
  const handle = sessions.attach({ id: 't1', cwd: '/work', shell: 'pwsh', cols: 100, rows: 30 }, listener);
  const server = http.createServer(createMcp({ ask: sessions.ask }));
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  const rpc = (method, params, { id = 1, tab = 't1', signal } = {}) => fetch(`http://127.0.0.1:${server.address().port}/`, {
    method: 'POST', headers: { 'x-hearth-tab': tab }, signal, body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const ask = (questions, o) => rpc('tools/call', { name: 'ask_user', arguments: { questions } }, o);
  const next = () => new Promise(r => { onShown = r; });
  const resultOf = async res => JSON.parse((await res.text()).split('data: ')[1]).result.content[0].text;
  return { pty, sessions, handle, shown, rpc, ask, next, resultOf };
}

test('the handshake offers the tool', async t => {
  const { rpc } = await setup(t);
  const init = await (await rpc('initialize', { protocolVersion: '2025-03-26' })).json();
  assert.equal(init.result.protocolVersion, '2025-03-26');
  const list = await (await rpc('tools/list')).json();
  assert.deepEqual(list.result.tools.map(x => x.name), ['ask_user']);
});

test('a call waits for the answers of the tab and returns them', async t => {
  const { handle, shown, ask, next, resultOf } = await setup(t);
  const seen = next();
  const res = await ask([{ title: 'Which port?', recommendation: '4455' }, { title: 'Name?' }]);
  await seen;
  handle.answer(shown[0].id - 1, ['stale']); // other questions: ignored
  assert.equal(shown.length, 1);
  handle.answer(shown[0].id, ['4000', '  ']);
  assert.equal(await resultOf(res), 'The user answered in Hearth:\n\n1. Which port?\nAnswer: 4000\n\n2. Name?\nAnswer: (left open)');
  assert.equal(shown.at(-1), null);
});

test('dismissed, replaced and closed tabs end the call', async t => {
  const { sessions, handle, shown, ask, next, resultOf } = await setup(t);
  const first = await ask([{ title: 'a' }]);
  const second = await ask([{ title: 'b' }], { id: 2 });
  assert.match(await resultOf(first), /newer questions/);
  handle.answer(shown.at(-1).id, null);
  assert.match(await resultOf(second), /dismissed/);
  const third = await ask([{ title: 'c' }], { id: 3 });
  sessions.kill('t1');
  assert.match(await resultOf(third), /session was closed/);
});

test('a client that goes away takes its questions along', async t => {
  const { shown, ask, next } = await setup(t);
  const stop = new AbortController();
  await ask([{ title: 'a' }], { signal: stop.signal });
  const gone = next();
  stop.abort();
  await gone;
  assert.equal(shown.at(-1), null);
});

test('a window attaching later gets the open questions', async t => {
  const { sessions, ask } = await setup(t);
  await ask([{ title: 'a' }]);
  const late = createListener(), got = [];
  late.questions = (q, replay) => q && got.push([q.questions[0].title, replay]);
  sessions.attach({ id: 't1', shell: 'pwsh', cols: 100, rows: 30 }, late);
  assert.deepEqual(got, [['a', true]]);
});

test('no tab, no questions', async t => {
  const { ask } = await setup(t);
  const body = await (await ask([{ title: 'a' }], { tab: 'nope' })).json();
  assert.equal(body.result.isError, true);
  assert.equal((await (await ask([])).json()).result.isError, true);
});

test('only Claude Code is started with the MCP server', () => {
  const lin = { platform: 'linux', env: { SHELL: '/bin/bash' }, exists: p => p === '/bin/bash', mcp: "/o'x/mcp.json" };
  assert.equal(resolveShell('claude', { ...lin, resume: '__last__' }).args[1],
    `echo; claude --mcp-config '/o'\\''x/mcp.json' --allowedTools mcp__hearth__ask_user --continue; exec "/bin/bash" -il`);
  assert.equal(resolveShell('codex', lin).args[1], 'echo; codex --no-daemon; exec "/bin/bash" -il');
  const win = { platform: 'win32', env: {}, exists: () => false, mcp: "C:\\a b\\o'x.json" };
  assert.match(resolveShell('claude', win).args[3], /claude --mcp-config 'C:\\a b\\o''x\.json' --allowedTools/);
  assert.deepEqual(resolveShell('claude', { ...win, via: 'cmd', resume: 'abc' }),
    { file: 'cmd.exe', args: ['/k', 'claude', '--mcp-config', win.mcp, '--allowedTools', 'mcp__hearth__ask_user', '--resume', 'abc'] });
  assert.deepEqual(resolveShell('codex', { ...win, via: 'cmd' }).args, ['/k', 'codex --no-daemon']);
});
