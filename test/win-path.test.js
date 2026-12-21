const test = require('node:test');
const assert = require('node:assert/strict');
const { parseRegPath, expandVars, mergePath } = require('../win-path');

test('parseRegPath reads REG_SZ and REG_EXPAND_SZ values', () => {
  assert.equal(parseRegPath('\r\nHKEY_CURRENT_USER\\Environment\r\n    Path    REG_EXPAND_SZ    %LOCALAPPDATA%\\x;C:\\y\r\n\r\n'), '%LOCALAPPDATA%\\x;C:\\y');
  assert.equal(parseRegPath('    Path    REG_SZ    C:\\a'), 'C:\\a');
  assert.equal(parseRegPath('nothing'), '');
});

test('expandVars expands known variables case-insensitively', () => {
  assert.equal(expandVars('%SystemRoot%\\system32;%NOPE%\\x', { SYSTEMROOT: 'C:\\Windows' }), 'C:\\Windows\\system32;%NOPE%\\x');
});

test('mergePath appends folders installed since login, without duplicates', () => {
  const env = { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' };
  const merged = mergePath('C:\\Windows;C:\\Tools\\', ['C:\\WINDOWS;C:\\Program Files\\PowerShell\\7\\', 'C:\\tools;%APPDATA%\\npm'], env);
  assert.equal(merged, 'C:\\Windows;C:\\Tools\\;C:\\Program Files\\PowerShell\\7\\;C:\\Users\\u\\AppData\\Roaming\\npm');
});
