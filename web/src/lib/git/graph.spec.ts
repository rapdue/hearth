import { describe, expect, it } from 'vitest';
import { aheadBehind, layout } from './graph';

const c = (hash: string, parents: string[]) => ({ hash, parents, author: 'a', date: 'd', refs: [], subject: hash });

describe('layout', () => {
	it('keeps a straight history in one lane', () => {
		const { rows } = layout([c('3', ['2']), c('2', ['1']), c('1', [])]);
		expect(rows.map((r) => r.i)).toEqual([0, 0, 0]);
	});

	it('opens a second lane for a merged branch and closes it again', () => {
		const { rows } = layout([c('m', ['a', 'b']), c('b', ['a']), c('a', [])]);
		expect(rows[0].links).toEqual([0, 1]);
		expect(rows[1].i).toBe(1);
		expect(rows[2].i).toBe(0);
		expect(rows[2].after).toEqual([]);
	});
});

describe('aheadBehind', () => {
	it('reads the upstream state', () => {
		expect(aheadBehind('main...origin/main [ahead 2, behind 1]')).toEqual({ up: true, ahead: 2, behind: 1, state: 'ahead 2, behind 1' });
		expect(aheadBehind('main')).toMatchObject({ up: false, ahead: 0 });
	});
});
