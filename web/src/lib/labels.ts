// Colour per section (key = folder key), stored in the setting consoleLabels. Older entries also
// have a label text ({t, c}, or a plain string): that text only still picks their colour.

export const LABEL_COLORS = ['#4fc1ff', '#73c991', '#e2c08d', '#c586c0', '#f48771', '#4ec9b0', '#d7ba7d', '#9cdcfe'];

export type StoredLabels = Record<string, string | { t?: string; c?: string }>;

function textColor(t: string) {
	let h = 0;
	for (const c of t.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return LABEL_COLORS[h % LABEL_COLORS.length];
}

/** The colour of a section, or '' when it has none. */
export function colorOf(labels: StoredLabels, key: string): string {
	const v = labels[key];
	if (!v) return '';
	if (typeof v === 'string') return textColor(v);
	return v.c || (v.t ? textColor(v.t) : '');
}
