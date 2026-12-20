import { describe, expect, it } from 'vitest';
import { firstChangeLine, langOf, parseDiff } from './diff';

const DIFF = `diff --git a/src/app.js b/src/app.js
index 1..2 100644
--- a/src/app.js
+++ b/src/app.js
@@ -1,3 +1,3 @@
 const a = 1;
-const b = 2;
+const b = 3;
 export { a, b };`;

describe('parseDiff', () => {
	it('pairs removed and added lines side by side', () => {
		const rows = parseDiff(DIFF, 'sbs');
		expect(rows[0]).toMatchObject({ t: 'file', path: 'src/app.js', tag: '' });
		const code = rows.filter((r) => r.t === 'sbs');
		expect(code).toHaveLength(3);
		expect(code[1]).toMatchObject({ chg: true, ln: 2, l: { n: 2, text: 'const b = 2;', k: 'r' }, r: { n: 2, text: 'const b = 3;', k: 'a' }, lang: 'javascript' });
		expect(firstChangeLine(rows)).toBe(2);
	});

	it('lists removed then added lines in one-file mode', () => {
		const rows = parseDiff(DIFF, 'uni').filter((r) => r.t === 'uni');
		expect(rows.map((r) => (r.t === 'uni' ? [r.o, r.n, r.k] : null))).toEqual([
			[1, 1, ''],
			[2, '', 'r'],
			['', 2, 'a'],
			[3, 3, '']
		]);
		expect(rows.filter((r) => r.t === 'uni' && r.chg)).toHaveLength(1);
	});

	it('marks new, deleted, renamed and binary files', () => {
		const rows = parseDiff(
			'diff --git a/x.png b/x.png\nnew file mode 100644\nBinary files /dev/null and b/x.png differ\ndiff --git a/a.md b/b.md\nrename from a.md\nrename to b.md',
			'sbs'
		);
		expect(rows).toEqual([
			{ t: 'file', path: 'x.png', tag: 'NEW', from: '', binary: true },
			{ t: 'file', path: 'b.md', tag: 'RENAMED', from: 'a.md', binary: false }
		]);
	});

	it('knows the language by extension', () => {
		expect(langOf('a/b/c.PS1')).toBe('powershell');
		expect(langOf('README')).toBe('');
	});
});
