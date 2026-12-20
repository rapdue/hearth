const test = require('node:test');
const assert = require('node:assert/strict');
const { nativePath, claudeDirToPath } = require('../paths');

test('nativePath uses backslashes only on Windows', () => {
  assert.equal(nativePath('C:/code/app', 'win32'), 'C:\\code\\app');
  assert.equal(nativePath('/home/u/app', 'linux'), '/home/u/app');
  assert.equal(nativePath(null, 'linux'), '');
});

test('claudeDirToPath decodes Claude project folder names per platform', () => {
  assert.equal(claudeDirToPath('C--code-app', 'win32'), 'C:\\code\\app');
  assert.equal(claudeDirToPath('-home-u-app', 'linux'), '/home/u/app');
  assert.equal(claudeDirToPath('-Users-u-app', 'darwin'), '/Users/u/app');
});
