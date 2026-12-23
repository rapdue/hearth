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

	// Another diff: show its first change.
	$effect(() => {
		line = firstChangeLine(rows);
		picked = -1;
		chi = -1;
		if (!box) return;
		box.scrollTop = 0;
		const first = changeRows()[0];
		if (first) {
			chi = 0;
			scrollToChange(first);
		}
	});

	const changeRows = () => [...box.querySelectorAll<HTMLElement>('tr[data-chg]')];

	// A change one jumps to sits a quarter down the view, below the sticky file header: what comes
	// before it stays readable, at any window height and also with wrapped lines.
	function scrollToChange(r: HTMLElement) {
		const head = box.querySelector('.fh')?.getBoundingClientRect().height || 0;
		const offset = head + (box.clientHeight - head) / 4;
		box.scrollTop += r.getBoundingClientRect().top - box.getBoundingClientRect().top - offset;
	}

	function flash(r: HTMLElement) {
		scrollToChange(r);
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

<div bind:this={box} class="h-full overflow-auto bg-background font-mono text-xs">
	{#if !rows.length}
		<div class="flex h-full items-center justify-center p-6 text-[13px] text-dim-2">{text.trim() || t.no_text_diff()}</div>
	{:else}
		<table class="sbs">
			<colgroup>
				{#if mode === 'uni'}<col style="width:48px" /><col style="width:48px" /><col />{:else}<col style="width:48px" /><col /><col style="width:48px" /><col />{/if}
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
	}
	.n {
		text-align: right;
		color: var(--color-dim-2);
		user-select: none;
		font-variant-numeric: tabular-nums;
		padding: 0 8px 0 4px;
		line-height: 1.5;
	}
	.c {
		padding: 0 8px;
		line-height: 1.5;
	}
	.a {
		background: color-mix(in srgb, var(--color-ok) 14%, transparent);
	}
	.n.a {
		background: color-mix(in srgb, var(--color-ok) 22%, transparent);
		color: var(--color-ok);
	}
	.r {
		background: color-mix(in srgb, var(--color-err) 14%, transparent);
	}
	.n.r {
		background: color-mix(in srgb, var(--color-err) 22%, transparent);
		color: var(--color-err);
	}
	.e {
		background: repeating-linear-gradient(135deg, rgba(255, 255, 255, 0.025) 0 4px, transparent 4px 8px);
	}
	.mid {
		border-left: 1px solid var(--color-line);
	}
	.fh {
		position: sticky;
		top: 0;
		z-index: 2;
		background: var(--card);
		padding: 9px 14px !important;
		font: 600 12.5px system-ui, sans-serif;
		border-bottom: 1px solid var(--color-line);
		border-top: 1px solid var(--color-line);
		white-space: normal !important;
	}
	.fh b {
		color: var(--foreground);
	}
	.meta {
		color: var(--color-dim);
		margin-left: 10px;
		font-weight: 400;
	}
	.tag2 {
		font-size: 10px;
		font-weight: 600;
		padding: 1.5px 7px;
		border-radius: 9999px;
		margin-right: 8px;
		letter-spacing: 0.04em;
	}
	.NEW {
		background: color-mix(in srgb, var(--color-ok) 18%, transparent);
		color: var(--color-ok);
		border: 1px solid color-mix(in srgb, var(--color-ok) 32%, transparent);
	}
	.DELETED {
		background: color-mix(in srgb, var(--color-err) 18%, transparent);
		color: var(--color-err);
		border: 1px solid color-mix(in srgb, var(--color-err) 32%, transparent);
	}
	.RENAMED {
		background: color-mix(in srgb, var(--color-link) 18%, transparent);
		color: var(--color-link);
		border: 1px solid color-mix(in srgb, var(--color-link) 32%, transparent);
	}
	.sec {
		background: var(--color-sel);
		color: var(--color-link);
		padding: 5px 14px !important;
		font: 600 10.5px system-ui, sans-serif;
		letter-spacing: 0.06em;
	}
	.hk {
		background: var(--color-panel-2);
		color: var(--color-dim);
		padding: 2px 14px !important;
		font-size: 11px;
		border-top: 1px solid var(--color-line);
		border-bottom: 1px solid var(--color-line);
	}
	.vsc {
		float: right;
		font: 500 11.5px system-ui, sans-serif;
		color: var(--color-link);
		text-decoration: none;
		background: var(--color-link-bg);
		border: 1px solid var(--color-link-border);
		border-radius: 6px;
		padding: 2px 9px;
		transition: all 150ms;
	}
	.vsc:hover {
		background: var(--color-blue);
		border-color: var(--color-blue);
		color: #fff;
	}
	tr.pick {
		cursor: pointer;
	}
	tr.ln-sel td {
		box-shadow:
			inset 0 1px 0 var(--color-link),
			inset 0 -1px 0 var(--color-link);
	}
	tr.ln-sel td.n {
		background: var(--color-blue);
		color: #fff;
	}
</style>
