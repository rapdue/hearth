// Turns `git diff` output into table rows for the side-by-side or one-file diff view.
// Pure: no DOM, no highlighting (the view highlights each line by `lang`).

export type DiffMode = 'sbs' | 'uni';
export type Kind = '' | 'a' | 'r'; // unchanged, added, removed
export type Side = { n: number; text: string; k: Kind };

export type DiffRow =
	| { t: 'file'; path: string; tag: '' | 'NEW' | 'DELETED' | 'RENAMED'; from: string; binary: boolean }
	| { t: 'sec'; text: string }
	| { t: 'hunk'; text: string }
	| { t: 'sbs'; l: Side | null; r: Side | null; chg: boolean; ln: number; lang: string }
	| { t: 'uni'; o: number | ''; n: number | ''; k: Kind; text: string; chg: boolean; ln: number; lang: string };

const EXT: Record<string, string> = {
	py: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', ts: 'typescript', tsx: 'typescript', jsx: 'javascript', json: 'json',
	html: 'xml', xml: 'xml', vue: 'xml', svelte: 'xml', css: 'css', scss: 'scss', md: 'markdown', yml: 'yaml', yaml: 'yaml', sh: 'bash',
	ps1: 'powershell', sql: 'sql', java: 'java', cs: 'csharp', go: 'go', rs: 'rust', c: 'c', h: 'c', cpp: 'cpp', hpp: 'cpp', php: 'php',
	rb: 'ruby', toml: 'ini', ini: 'ini'
};
export const langOf = (file: string) => EXT[file.split('.').pop()!.toLowerCase()] || '';

export function parseDiff(text: string, mode: DiffMode): DiffRow[] {
	const R: DiffRow[] = [];
	let hunk = false, o = 0, nn = 0, lang = '', first = true;
	let dels: Side[] = [], adds: Side[] = [];
	let pend: Extract<DiffRow, { t: 'file' }> | null = null;

	const flush = () => {
		if (mode === 'uni') {
			dels.forEach((d, i) => R.push({ t: 'uni', o: d.n, n: '', k: 'r', text: d.text, chg: i === 0, ln: nn, lang }));
			adds.forEach((a, i) => R.push({ t: 'uni', o: '', n: a.n, k: 'a', text: a.text, chg: i === 0 && !dels.length, ln: a.n, lang }));
		} else {
			const m = Math.max(dels.length, adds.length);
			for (let i = 0; i < m; i++) R.push({ t: 'sbs', l: dels[i] || null, r: adds[i] || null, chg: i === 0, ln: adds[i] ? adds[i].n : nn, lang });
		}
		dels = [];
		adds = [];
	};
	const header = () => {
		if (pend) R.push(pend);
		pend = null;
	};

	for (const l of text.split('\n')) {
		if (l.startsWith('diff ')) {
			flush();
			header();
			hunk = false;
			first = true;
			const m = /^diff --git a\/.* b\/(.*)$/.exec(l);
			pend = { t: 'file', path: m ? m[1] : l, tag: '', from: '', binary: false };
			lang = m ? langOf(m[1]) : '';
			continue;
		}
		if (l.startsWith('===')) {
			flush();
			header();
			hunk = false;
			R.push({ t: 'sec', text: l.replace(/=/g, '').trim() });
			continue;
		}
		if (!hunk || l.startsWith('@@')) {
			flush();
			const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(l);
			if (m && l.startsWith('@@')) {
				header();
				hunk = true;
				o = +m[1];
				nn = +m[2];
				if (!first) R.push({ t: 'hunk', text: l });
				first = false;
			} else if (pend) {
				if (l.startsWith('new file')) pend.tag = 'NEW';
				else if (l.startsWith('deleted file')) pend.tag = 'DELETED';
				else if (l.startsWith('rename from')) {
					pend.tag = 'RENAMED';
					pend.from = l.slice(12);
				} else if (l.startsWith('Binary')) pend.binary = true;
			}
			continue;
		}
		const c = l[0], s = l.slice(1);
		if (c === '-') dels.push({ n: o++, text: s, k: 'r' });
		else if (c === '+') adds.push({ n: nn++, text: s, k: 'a' });
		else if (c === '\\') continue;
		else {
			flush();
			if (mode === 'uni') {
				R.push({ t: 'uni', o: o++, n: nn, k: '', text: s, chg: false, ln: nn, lang });
				nn++;
			} else R.push({ t: 'sbs', l: { n: o++, text: s, k: '' }, r: { n: nn, text: s, k: '' }, chg: false, ln: nn++, lang });
		}
	}
	flush();
	header();
	return R;
}

/** Line to open in the editor: the first change, else 1. */
export const firstChangeLine = (rows: DiffRow[]) => {
	const r = rows.find((x) => (x.t === 'sbs' || x.t === 'uni') && x.chg) as { ln: number } | undefined;
	return r?.ln || 1;
};
