// Small display helpers shared by the views.

export const fmtDur = (s: number) => {
	if (!s) return '0s';
	const h = Math.floor(s / 3600),
		m = Math.floor((s % 3600) / 60),
		r = s % 60;
	return h ? `${h}h ${m}m` : m ? `${m}m ${r}s` : `${r}s`;
};

export const fmtTok = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : '' + (n || 0));

export const fmtSize = (n: number | null | undefined) =>
	n == null ? '' : n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB' : (n / 1048576).toFixed(1) + ' MB';

const p2 = (x: number) => String(x).padStart(2, '0');

export const fmtTime = (ms: number | null | undefined) => {
	if (!ms) return '';
	const d = new Date(ms);
	return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

export const fmtAgo = (ts: number, now = Date.now()) => {
	const s = Math.max(1, Math.floor((now - ts) / 1000));
	if (s < 60) return s + 's';
	if (s < 3600) return Math.floor(s / 60) + 'm';
	if (s < 86400) return Math.floor(s / 3600) + 'h';
	return Math.floor(s / 86400) + 'd';
};

export const localDay = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/** Last part of a folder path, for display. */
export const baseName = (p: string) => p.split(/[\\/]/).filter(Boolean).pop() || p;

/** True when the text looks like a path (C:\…, \\server, /…, ~). */
export const isPath = (v: string) => /^([a-zA-Z]:[\\/]|\\\\|\/|~)/.test(v);
