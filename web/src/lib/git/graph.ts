// Lays out the commit graph: each commit gets a lane (column); lines connect it to its parents.

export type Commit = { hash: string; parents: string[]; author: string; date: string; refs: string[]; subject: string };
export type GraphRow = { c: Commit; i: number; before: (string | null)[]; after: (string | null)[]; links: number[] };

export const LANE_COLORS = ['#4fc1ff', '#f4b942', '#73c991', '#c586c0', '#f14c4c', '#9cdcfe', '#ce9178', '#b5cea8'];
export const ROW_H = 44;
export const LANE_W = 16;

export function layout(commits: Commit[]) {
	const lanes: (string | null)[] = [];
	const rows: GraphRow[] = [];
	let maxL = 1;
	for (const c of commits) {
		let i = lanes.indexOf(c.hash);
		if (i < 0) {
			i = lanes.indexOf(null);
			if (i < 0) i = lanes.length;
		}
		const before = lanes.slice();
		before.forEach((h, k) => {
			if (h === c.hash) lanes[k] = null;
		});
		lanes[i] = null;
		const links: number[] = [];
		c.parents.forEach((p, pi) => {
			let k = lanes.indexOf(p);
			if (k < 0) {
				k = pi === 0 ? i : lanes.indexOf(null);
				if (k < 0) k = lanes.length;
				lanes[k] = p;
			}
			links.push(k);
		});
		while (lanes.length && lanes[lanes.length - 1] == null) lanes.pop();
		const after = lanes.slice();
		maxL = Math.max(maxL, before.length, after.length, i + 1);
		rows.push({ c, i, before, after, links });
	}
	return { rows, width: Math.min(maxL, 8) * LANE_W + 10 };
}

export const laneX = (k: number) => k * LANE_W + 10;
export const laneColor = (k: number) => LANE_COLORS[k % LANE_COLORS.length];

/** SVG path data of the lines in one row. */
export function rowPaths(r: GraphRow) {
	const H = ROW_H, x = laneX, out: { d: string; color: string }[] = [];
	r.before.forEach((h, k) => {
		if (h == null) return;
		if (h === r.c.hash) out.push({ d: `M${x(k)} 0L${x(r.i)} ${H / 2}`, color: laneColor(k) });
		else {
			const nk = r.after.indexOf(h), to = nk < 0 ? k : nk;
			out.push({ d: `M${x(k)} 0L${x(to)} ${H / 2}L${x(to)} ${H}`, color: laneColor(k) });
		}
	});
	r.links.forEach((k) => out.push({ d: `M${x(r.i)} ${H / 2}L${x(k)} ${H}`, color: laneColor(k) }));
	return out;
}

/** "## main...origin/main [ahead 1, behind 2]" -> upstream state. */
export function aheadBehind(branch: string) {
	const up = branch.includes('...');
	const m = /\[(.*?)\]\s*$/.exec(branch);
	const s = m ? m[1] : '';
	return { up, ahead: +(/ahead (\d+)/.exec(s)?.[1] || 0), behind: +(/behind (\d+)/.exec(s)?.[1] || 0), state: s };
}
