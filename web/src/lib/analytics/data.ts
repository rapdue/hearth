// Turns the server's analytics (/api/analytics: AI CLI logs) and running time (/api/aitime) into
// what the analytics page shows. Pure functions, tested in data.spec.ts.

import { AGENTS, type AgentId } from '#lib/agents.js';
import { localDay } from '#lib/format.js';
import { labelOf, type StoredLabels } from '#lib/labels.js';

export type ProvStats = {
	turns?: number;
	out?: number;
	inp?: number;
	cache?: number;
	byModel?: Record<string, { turns: number; out: number }>;
	byProj?: Record<string, { turns: number; out: number }>;
	byHour?: number[];
	byDay?: Record<string, { turns: number }>;
};
export type Analytics = { ok?: boolean; providers: Record<string, ProvStats> };
export type RunningTime = {
	today: { day: string; sec: Record<string, number> };
	hist: Record<string, Record<string, number>>;
	sections?: Record<string, { tot: number; tod: number }>;
};

/** The AI CLIs the analytics page shows, in this order. */
export const PROVS: [AgentId, string, string][] = (['claude', 'agy', 'copilot', 'codex', 'opencode'] as AgentId[]).map((k) => [k, AGENTS[k].full, AGENTS[k].color]);
export const ALL_PROVS: [string, string, string][] = [...PROVS, ['shell', 'Shell', '#888']];
export const COLOR: Record<string, string> = Object.fromEntries(ALL_PROVS.map(([k, , c]) => [k, c]));

/** Running time per kind: today, total over the history, and how many days that covers. */
export function runningTime(rt: RunningTime | null) {
	const today = rt ? rt.today.day : localDay(new Date());
	const hist = rt ? rt.hist : {};
	const tod = hist[today] || {};
	const tot: Record<string, number> = Object.fromEntries(ALL_PROVS.map(([k]) => [k, 0]));
	for (const d of Object.values(hist)) for (const k of Object.keys(tot)) tot[k] += d[k] || 0;
	const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + (b || 0), 0);
	return { tod, tot, todSum: sum(tod), totSum: sum(tot), days: Object.keys(hist).length };
}

/** Sums the stats of the selected CLIs. */
export function combine(ps: Record<string, ProvStats>, keys: string[]) {
	let turns = 0, out = 0, inp = 0, cache = 0;
	const byModel: Record<string, { turns: number; out: number; color: string }> = {};
	const byProj: Record<string, { turns: number; out: number }> = {};
	const byHour = Array(24).fill(0) as number[];
	for (const k of keys) {
		const p = ps[k];
		if (!p) continue;
		turns += p.turns || 0;
		out += p.out || 0;
		inp += p.inp || 0;
		cache += p.cache || 0;
		for (const [m, v] of Object.entries(p.byModel || {})) {
			const g = (byModel[m] ||= { turns: 0, out: 0, color: COLOR[k] });
			g.turns += v.turns;
			g.out += v.out;
		}
		for (const [pr, v] of Object.entries(p.byProj || {})) {
			const g = (byProj[pr] ||= { turns: 0, out: 0 });
			g.turns += v.turns;
			g.out += v.out;
		}
		(p.byHour || []).forEach((v, h) => (byHour[h] += v));
	}
	return { turns, out, inp, cache, byModel, byProj, byHour };
}

/** The last 14 days, oldest first, with the turns of each selected CLI. */
export function days14(ps: Record<string, ProvStats>, keys: string[], now = Date.now()) {
	const days = [];
	for (let i = 13; i >= 0; i--) {
		const k = localDay(new Date(now - i * 86400e3));
		const segs = keys.map((pk) => ({ pk, v: ps[pk]?.byDay?.[k]?.turns || 0, c: COLOR[pk] })).filter((s) => s.v > 0);
		days.push({ k, lab: k.slice(8), sum: segs.reduce((a, s) => a + s.v, 0), segs });
	}
	return days;
}

/**
 * AI CLI running time per section folder. Folders that differ only in case are one section on
 * Windows; names and label colours come from the sidebar's settings.
 */
export function sectionRows(
	sections: Record<string, { tot: number; tod: number }>,
	names: Record<string, string>,
	labels: StoredLabels
) {
	const secs: Record<string, { dir: string; tot: number; tod: number }> = {};
	for (const [dir, v] of Object.entries(sections)) {
		const key = /^[a-z]:[\\/]/i.test(dir) ? dir.toLowerCase() : dir;
		const g = (secs[key] ||= { dir, tot: 0, tod: 0 });
		g.tot += v.tot;
		g.tod += v.tod;
	}
	return Object.entries(secs)
		.map(([key, g]) => {
			const name = names[key] || g.dir.split(/[\\/]/).filter(Boolean).pop() || g.dir;
			const lab = labelOf(labels, key);
			return { key, dir: g.dir, name, label: lab ? `${name} · ${lab.t}` : name, color: lab?.c || '#73c991', tot: g.tot, tod: g.tod };
		})
		.sort((a, b) => b.tot - a.tot);
}
