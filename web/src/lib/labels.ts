// Free label per section (key = folder key), coloured by its text unless a colour was picked.
// Stored as {t, c}; older entries are plain strings.

export const LABEL_COLORS = ['#4fc1ff', '#73c991', '#e2c08d', '#c586c0', '#f48771', '#4ec9b0', '#d7ba7d', '#9cdcfe'];

export type Label = { t: string; c: string };
export type StoredLabels = Record<string, string | { t: string; c?: string }>;

export function labelColor(t: string) {
	let h = 0;
	for (const c of t.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return LABEL_COLORS[h % LABEL_COLORS.length];
}

export function labelOf(labels: StoredLabels, key: string): Label | null {
	const v = labels[key];
	if (!v) return null;
	return typeof v === 'string' ? { t: v, c: labelColor(v) } : { t: v.t, c: v.c || labelColor(v.t) };
}
