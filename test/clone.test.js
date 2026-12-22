const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { prepareClone, URL_RE } = require('../clone');

const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'hearth-clone-'));
const url = 'https://github.com/foo/bar.git';
const none = async () => '';

test('git addresses: web and SSH, nothing a shell could run', () => {
  for (const ok of [url, 'git@github.com:foo/bar.git', 'ssh://git@host:22/foo/bar', 'https://org@dev.azure.com/o/My%20P/_git/r'])
    assert.ok(URL_RE.test(ok), ok);
  for (const bad of ['', '--upload-pack=x', 'ext::sh -c id', 'https://x/a;id', 'https://x/a$(id)', 'https://x/a b', 'https://x/a`id`', 'https://x/a"', 'C:\\repo'])
    assert.ok(!URL_RE.test(bad), bad);
});

test('the target folder is created; a filled one only counts when it is this repository', async () => {
  const dest = temp();
  assert.deepStrictEqual(await prepareClone({ url, dest, name: 'bar' }, none), { cwd: path.join(dest, 'bar'), cloned: false });
  fs.mkdirSync(path.join(dest, 'bar', '.git'));
  assert.equal((await prepareClone({ url, dest, name: 'bar' }, async () => 'https://github.com/foo/bar')).cloned, true);
  await assert.rejects(prepareClone({ url, dest, name: 'bar' }, async () => 'https://github.com/other/bar'), /not empty/);
  await assert.rejects(prepareClone({ url, dest, name: '..' }, none), /folder name/);
  await assert.rejects(prepareClone({ url, dest: 'rel', name: 'bar' }, none), /full path/);
});
