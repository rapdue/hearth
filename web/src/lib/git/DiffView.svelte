<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import { firstChangeLine, parseDiff, type DiffMode, type DiffRow } from './diff.js';
	import { hl } from './highlight.js';

	let {
		text,
		mode,
		file = '',
		selectable = false,
		onopen
	}: {
		text: string;
		mode: DiffMode;
		/** File for the "VS Code" link in the first file header ('' = none). */
		file?: string;
		/** Clicking a line picks the line the link opens (local changes only). */
		selectable?: boolean;
		onopen?: (file: string, line: number) => void;
	} = $props();

	const rows: DiffRow[] = $derived(parseDiff(text, mode));
	const firstFile = $derived(rows.findIndex((r) => r.t === 'file'));
	const cols = $derived(mode === 'uni' ? 3 : 4);
	let line = $state(1);
	let picked = $state(-1);
	let chi = -1;
	let box: HTMLDivElement;

	$effect(() => {
		line = firstChangeLine(rows);
		picked = -1;
		chi = -1;
		if (box) box.scrollTop = 0;
	});

	const changeRows = () => [...box.querySelectorAll<HTMLElement>('tr[data-chg]')];

	function flash(r: HTMLElement) {
		box.scrollTop += r.getBoundingClientRect().top - box.getBoundingClientRect().top - 40;
		for (const td of r.querySelectorAll('td')) {
			td.style.outline = '1px solid #fff5';
			setTimeout(() => (td.style.outline = ''), 800);
		}
	}

	/** Next / previous change. False when there is none in that direction (the caller moves to the next file). */
	export function jump(dir: 1 | -1) {
		const rs = changeRows();
		const i = chi + dir;
		if (!rs.length || i < 0 || i >= rs.length) return false;
		chi = i;
		flash(rs[i]);
		return true;
	}

	/** Shows the first (dir 1) or last (dir -1) change; false when the file has none. */
	export function enter(dir: 1 | -1) {
		const rs = changeRows();
		if (!rs.length) return false;
		box.scrollTop = 0;
		chi = dir > 0 ? 0 : rs.length - 1;
		flash(rs[chi]);
		return true;
	}

	function pick(i: number, ln: number) {
		if (!selectable || !file) return;
		picked = i;
		line = ln;
	}
</script>

{#snippet code(k: string, n: number | '', s: string, lang: string, mid = false)}
	<td class={["n", k, { mid }]}>{n}</td>
	<td class="c {k}">{@html hl(s, lang)}</td>
{/snippet}

<div bind:this={box} class="h-full overflow-auto font-mono text-xs">
	{#if !rows.length}
		<div class="flex h-full items-center justify-center p-6 text-sm text-[#6b6b6b]">{text.trim() || t.no_text_diff()}</div>
	{:else}
		<table class="sbs">
			<colgroup>
				{#if mode === 'uni'}<col style="width:46px" /><col style="width:46px" /><col />{:else}<col style="width:46px" /><col /><col style="width:46px" /><col />{/if}
			</colgroup>
			<tbody>
				{#each rows as r, i (i)}
					{#if r.t === 'file'}
						<tr>
							<td colspan={cols} class="fh">
								{#if r.tag}<span class="tag2 {r.tag}">{r.tag}</span>{/if}<b>{r.path}</b>
								{#if r.from}<span class="meta">← {r.from}</span>{/if}
								{#if r.binary}<span class="meta">{t.binary()}</span>{/if}
								{#if file && i === firstFile}
									<a
										class="vsc"
										href="#{file}"
										title={t.open_in_vscode_line({ line: String(line) })}
										onclick={(e) => {
											e.preventDefault();
											onopen?.(file, line);
										}}>↗ VS Code :{line}</a
									>
								{/if}
							</td>
						</tr>
					{:else if r.t === 'sec'}
						<tr><td colspan={cols} class="sec">{r.text}</td></tr>
					{:else if r.t === 'hunk'}
						<tr><td colspan={cols} class="hk">{r.text}</td></tr>
					{:else if r.t === 'sbs'}
						<tr data-chg={r.chg || undefined} class={{ pick: selectable && !!file, "ln-sel": picked === i }} onclick={() => pick(i, r.ln)}>
							{#if r.l}{@render code(r.l.k, r.l.n, r.l.text, r.lang)}{:else}<td class="n e"></td><td class="c e"></td>{/if}
							{#if r.r}{@render code(r.r.k, r.r.n, r.r.text, r.lang, true)}{:else}<td class="n mid e"></td><td class="c e"></td>{/if}
						</tr>
					{:else}
						<tr data-chg={r.chg || undefined} class={{ pick: selectable && !!file, "ln-sel": picked === i }} onclick={() => pick(i, r.ln)}>
							<td class="n {r.k}">{r.o}</td>{@render code(r.k, r.n, r.text, r.lang)}
						</tr>
					{/if}
				{/each}
			</tbody>
		</table>
	{/if}
</div>

<style>
	.sbs {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
	}
	.sbs td {
		white-space: pre-wrap;
		word-break: break-all;
		vertical-align: top;
		padding: 0 4px;
	}
	.n {
		text-align: right;
		color: #666;
		user-select: none;
	}
	.a {
		background: #1e4620;
	}
	.r {
		background: #5a1d1d;
	}
	.e {
		background: repeating-linear-gradient(135deg, #2a2a2a 0 3px, #1e1e1e 3px 6px);
	}
	.mid {
		border-left: 1px solid #333;
	}
	.fh {
		background: #252526;
		padding: 8px 12px !important;
		font: 600 13px system-ui, sans-serif;
		border-bottom: 1px solid #333;
		border-top: 1px solid #333;
		white-space: normal !important;
	}
	.fh b {
		color: #e8e8e8;
	}
	.meta {
		color: #888;
		margin-left: 10px;
		font-weight: 400;
	}
	.tag2 {
		font-size: 10px;
		padding: 1px 6px;
		border-radius: 3px;
		margin-right: 8px;
		color: #fff;
		letter-spacing: 0.04em;
	}
	.NEW {
		background: #2e7d32;
	}
	.DELETED {
		background: #b3261e;
	}
	.RENAMED {
		background: #0e639c;
	}
	.sec {
		background: #1b2a3a;
		color: #4fc1ff;
		padding: 4px 12px !important;
		font: 600 11px system-ui, sans-serif;
		letter-spacing: 0.06em;
	}
	.hk {
		background: #252a33;
		color: #6a8aa6;
		padding: 1px 12px !important;
		font-size: 11px;
	}
	.vsc {
		float: right;
		font: 400 12px system-ui, sans-serif;
		color: #4fc1ff;
		text-decoration: none;
		border: 1px solid #3c5a70;
		border-radius: 3px;
		padding: 2px 8px;
	}
	.vsc:hover {
		background: #0e639c;
		color: #fff;
	}
	tr.pick {
		cursor: pointer;
	}
	tr.ln-sel td {
		box-shadow:
			inset 0 1px 0 #0e639c,
			inset 0 -1px 0 #0e639c;
	}
	tr.ln-sel td.n {
		background: #0e639c;
		color: #fff;
	}
</style>
