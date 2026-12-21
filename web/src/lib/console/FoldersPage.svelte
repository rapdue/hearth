<script lang="ts">
	import House from '@lucide/svelte/icons/house';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import FolderOpen from '@lucide/svelte/icons/folder-symlink';
	import { onMount } from 'svelte';
	import { get } from '#lib/api.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { con } from './store.svelte.js';
	import { menu } from './menu.svelte.js';
	import PageHead from './PageHead.svelte';
	import { revealPath } from './actions.js';

	// Folder tree: repos show their git state; click a repo for the git view, a folder to go in.
	type Changes = { mod: number; add: number; del: number; untracked: number; ahead: number; behind: number; upstream: boolean; files: string[]; more: number };
	type Dir = { name: string; path: string; repo: boolean; dirty?: boolean; changes?: Changes; gitError?: string };
	let { onback }: { onback: () => void } = $props();
	let root = $state(localStorage.dirLast ?? settings.homeDir());
	let parent = '';
	let dirs = $state<Dir[] | null>(null);
	let err = $state('');
	let input: HTMLInputElement;

	// The folder on screen (the input may already hold the next one) and the newest request.
	let shown = '';
	let seq = 0;
	let busy = false;

	/** `silent`: the auto-refresh, which keeps the list on screen and ignores a failed round. */
	async function load(silent = false) {
		const p = silent ? shown : root.trim();
		const n = ++seq;
		if (!silent) {
			shown = localStorage.dirLast = p;
			dirs = null;
			err = '';
		}
		busy = true;
		try {
			const d = await get<{ parent: string; dirs: Dir[] }>('browse', { path: p });
			if (n !== seq) return;
			parent = d.parent || '';
			dirs = d.dirs;
			err = '';
		} catch (e) {
			if (n !== seq || silent) return;
			err = e instanceof Error ? e.message : String(e);
			dirs = [];
		} finally {
			if (n === seq) busy = false;
		}
	}

	// Commits and pushes made in a terminal show up without leaving the page.
	function autoRefresh() {
		if (!busy && !document.hidden) load(true);
	}
	onMount(() => {
		load();
		input.focus();
		const id = setInterval(autoRefresh, 3000);
		return () => clearInterval(id);
	});

	const sel = $derived(con.gitRepo ? con.pk(con.gitRepo) : '');
	const tip = (c: Changes) => c.files.join('\n') + (c.more ? `\n… +${c.more}` : '');
	const tib = 'flex size-8 flex-none items-center justify-center rounded-lg border border-line-2/80 bg-field text-dim transition-colors hover:bg-hover-2 hover:text-foreground';
</script>

<svelte:window onfocus={autoRefresh} />

<div class="flex min-h-0 flex-1 flex-col" data-page="folders">
	<PageHead title={t.folders()} {onback} />
	<div class="mx-2.5 mt-1.5 flex items-center gap-1.5">
		<button
			class={tib}
			title={t.go_home()}
			onclick={() => {
				root = settings.homeDir();
				load();
			}}><House class="size-4" /></button
		>
		<button
			class={tib}
			title={t.parent_folder()}
			onclick={() => {
				if (!root.trim()) return;
				root = parent;
				load();
			}}><ArrowUp class="size-4" /></button
		>
		<input
			bind:this={input}
			bind:value={root}
			class="h-8 min-w-0 flex-1 rounded-lg border border-line-2/80 bg-field px-2.5 font-mono text-[11.5px] text-foreground transition-colors outline-none placeholder:text-dim-2 focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
			placeholder={t.root_folder()}
			onkeydown={(e) => {
				if (e.key === 'Enter') load();
				else if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					onback();
				}
			}}
		/>
	</div>
	<div class="mt-2.5 min-h-0 flex-1 space-y-0.5 overflow-y-auto border-t border-line py-2" data-dirs>
		{#if dirs === null}
			<div class="p-4 text-center text-[12.5px] text-dim-2">{t.loading()}</div>
		{:else if err}
			<div class="p-4 text-center text-[12.5px] text-err">{err}</div>
		{:else}
			{#each dirs as x (x.path)}
				<div
					class="group mx-1.5 flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] whitespace-nowrap transition-colors {x.repo
						? x.dirty === false && x.changes?.upstream && !x.changes.ahead
							? 'font-semibold text-ok'
							: 'font-semibold text-repo'
						: 'text-dim hover:text-foreground'} {x.repo && con.pk(x.path) === sel ? 'bg-sel' : 'hover:bg-hover'}"
					title={x.path + (x.repo ? '\n' + t.click_show_git() : '')}
					role="button"
					tabindex="-1"
					onclick={() => {
						if (x.repo) con.showGit(x.path);
						else {
							root = x.path;
							load();
						}
					}}
					onkeydown={() => {}}
					data-path={x.path}
					data-repo={x.repo || undefined}
				>
					<i class="size-2 flex-none rounded-full border-[1.5px] border-current {x.repo ? 'bg-current' : ''}"></i>
					<span class="min-w-0 flex-1 truncate">{x.name}</span>
					{#if x.changes}
						<span class="flex flex-none gap-1.5 font-mono text-[11px] font-normal tabular-nums" title={tip(x.changes)}>
							{#if x.changes.mod}<span class="text-warn">~{x.changes.mod}</span>{/if}
							{#if x.changes.add}<span class="text-ok">+{x.changes.add}</span>{/if}
							{#if x.changes.del}<span class="text-err">−{x.changes.del}</span>{/if}
							{#if x.changes.untracked}<span class="text-dim">?{x.changes.untracked}</span>{/if}
							{#if x.changes.ahead}<span class="text-link">↑{x.changes.ahead}</span>{/if}
							{#if x.changes.behind}<span class="text-link">↓{x.changes.behind}</span>{/if}
							{#if !x.changes.upstream}<span class="text-err" title={t.no_upstream()}>↑?</span>{/if}
						</span>
					{/if}
					{#if x.gitError}<span class="flex-none font-mono text-xs font-normal text-err" title={x.gitError}>{t.broken_git()}</span>{/if}
					<button class="flex size-5 flex-none items-center justify-center rounded-md text-dim opacity-0 transition-all group-hover:opacity-100 hover:bg-hover-2 hover:text-foreground" title={t.open_in_explorer()} onclick={(e) => (e.stopPropagation(), revealPath(x.path))}><FolderOpen class="size-[13px]" /></button>
					<button
						class="flex size-5 flex-none items-center justify-center rounded-md text-[15px] font-normal text-dim opacity-0 transition-all group-hover:opacity-100 hover:bg-blue hover:text-white"
						title={t.open_console_here()}
						onclick={(e) => (e.stopPropagation(), menu.toggle({ type: 'new', cwd: x.path, anchor: e.currentTarget }))}
						data-dadd>+</button
					>
				</div>
			{:else}
				<div class="p-4 text-center text-[12.5px] text-dim-2">{t.empty()}</div>
			{/each}
		{/if}
	</div>
</div>
