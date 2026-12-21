<script lang="ts">
	import Folder from '@lucide/svelte/icons/folder';
	import File from '@lucide/svelte/icons/file';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import X from '@lucide/svelte/icons/x';
	import FolderOpen from '@lucide/svelte/icons/folder-symlink';
	import { get } from '#lib/api.js';
	import { t } from '#lib/i18n.svelte.js';
	import { fmtSize, fmtTime } from '#lib/format.js';
	import { openInEditor, revealPath } from './actions.js';

	// File view of a section: every folder and file, with a text preview.
	type Entry = { name: string; dir: boolean; size?: number; mtime?: number };
	type Listing = { path: string; parent: string; sep?: string; entries: Entry[] };
	type Preview = { path: string; name: string; size?: number; truncated?: boolean; binary?: boolean; text?: string; error?: string; loading?: boolean };
	let { dir, onclose }: { dir: string; onclose: () => void } = $props();

	let list = $state<Listing | null>(null);
	let err = $state('');
	let sel = $state('');
	let prev = $state<Preview | null>(null);

	const sep = $derived(list?.sep || '\\');
	const join = (d: string, n: string) => (d.endsWith(sep) ? d + n : d + sep + n);

	async function load(p: string) {
		list = null;
		err = '';
		prev = null;
		sel = '';
		try {
			list = await get<Listing>('dirlist', { path: p });
		} catch (e) {
			err = e instanceof Error ? e.message : String(e);
		}
	}
	$effect(() => {
		load(dir);
	});

	async function preview(e: Entry) {
		const p = join(list!.path, e.name);
		sel = p;
		prev = { path: p, name: e.name, loading: true };
		try {
			const d = await get<Omit<Preview, 'path' | 'name'>>('readfile', { path: p });
			if (sel === p) prev = { path: p, name: e.name, ...d };
		} catch (er) {
			if (sel === p) prev = { path: p, name: e.name, error: er instanceof Error ? er.message : String(er) };
		}
	}

	const crumbs = $derived.by(() => {
		if (!list) return [];
		const win = sep === '\\';
		const parts = list.path.split(/[\\/]/).filter(Boolean);
		const out: { label: string; path: string }[] = win ? [] : [{ label: '/', path: '/' }];
		let acc = win ? '' : '/';
		parts.forEach((x, i) => {
			acc = win && i === 0 ? x + '\\' : join(acc, x);
			out.push({ label: x, path: acc });
		});
		return out;
	});

	function onkey(e: KeyboardEvent) {
		if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('input,textarea,.xterm')) onclose();
	}
</script>

<svelte:window onkeydown={onkey} />

<div class="flex h-full min-h-0 flex-col bg-background" data-filesview>
	<div class="flex flex-none items-center gap-1.5 border-b border-line bg-panel px-3 py-2">
		<button class="flex size-7 items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground disabled:opacity-40" title={t.parent_folder()} disabled={!list?.parent} onclick={() => list?.parent && load(list.parent)}><ArrowUp class="size-4" /></button>
		<div class="flex min-w-0 flex-1 items-center gap-0.5 overflow-hidden font-mono text-xs whitespace-nowrap" data-crumbs>
			{#each crumbs as c, i (c.path)}
				{#if i && !(i === 1 && sep !== '\\')}<span class="text-dim-2">›</span>{/if}
				<button class="rounded-md px-1.5 py-0.5 transition-colors {i === crumbs.length - 1 ? 'font-medium text-foreground' : 'text-dim hover:bg-hover-2 hover:text-link'}" onclick={() => load(c.path)}>{c.label}</button>
			{/each}
		</div>
		<button class="rounded-md border border-link-border bg-link-bg px-2.5 py-1 text-xs font-medium text-link transition-colors hover:border-blue hover:bg-blue hover:text-white" title={t.open_folder_in_vscode()} onclick={() => openInEditor(list?.path || dir)} data-vsc-dir>↗ VS Code</button>
		<button class="flex size-7 items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground" title={t.open_in_explorer()} onclick={() => revealPath(list?.path || dir)}><FolderOpen class="size-4" /></button>
		<button class="flex size-7 items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground" title={t.close_esc()} onclick={onclose} data-close-files><X class="size-4" /></button>
	</div>
	<div class="flex min-h-0 flex-1">
		<div class="w-[45%] max-w-[520px] min-w-[260px] space-y-0.5 overflow-y-auto border-r border-line py-1.5" data-entries>
			{#if err}
				<div class="p-5 text-err">{err}</div>
			{:else if !list}
				<div class="p-5 text-dim-2">{t.loading()}</div>
			{:else}
				{#each list.entries as e (e.name)}
					<button
						class="mx-1 flex w-[calc(100%-0.5rem)] items-center gap-2 rounded-md px-2.5 py-1 text-left text-[12.5px] transition-colors {sel === join(list!.path, e.name) ? 'bg-sel' : 'hover:bg-hover'} {e.name.startsWith('.') ? 'opacity-60' : ''}"
						title={e.name}
						onclick={() => (e.dir ? load(join(list!.path, e.name)) : preview(e))}
						data-fe={e.name}
						data-dir={e.dir || undefined}
					>
						{#if e.dir}<Folder class="size-3.5 flex-none fill-[#fbbf24]/80 text-[#fbbf24]" />{:else}<File class="size-3.5 flex-none text-dim" />{/if}
						<span class="min-w-0 flex-1 truncate {e.dir ? 'font-medium text-foreground' : 'text-foreground/85'}">{e.name}</span>
						<span class="w-16 flex-none text-right font-mono text-[11px] text-dim tabular-nums">{e.dir ? '' : fmtSize(e.size)}</span>
						<span class="w-[120px] flex-none text-right font-mono text-[11px] text-dim-2 tabular-nums">{fmtTime(e.mtime)}</span>
					</button>
				{:else}
					<div class="p-5 text-dim-2">{t.empty()}</div>
				{/each}
			{/if}
		</div>
		<div class="flex min-w-0 flex-1 flex-col" data-preview>
			{#if !prev}
				<div class="m-auto text-[13px] text-dim-2">{t.click_to_preview()}</div>
			{:else if prev.loading}
				<div class="m-auto text-[13px] text-dim-2">{t.loading()}</div>
			{:else if prev.error}
				<div class="m-auto text-[13px] text-err">{prev.error}</div>
			{:else}
				<div class="flex flex-none items-center gap-2.5 border-b border-line bg-panel px-3.5 py-2 text-xs">
					<b class="truncate text-foreground">{prev.name}</b><span class="font-mono text-[11px] text-dim tabular-nums">{fmtSize(prev.size)}</span>{#if prev.truncated}<span class="rounded-full bg-field px-2 py-px text-[10.5px] text-dim">{t.first_mb()}</span>{/if}
					<span class="flex-1"></span>
					<button class="rounded-md border border-link-border bg-link-bg px-2.5 py-1 text-xs font-medium text-link transition-colors hover:border-blue hover:bg-blue hover:text-white" title={t.open_in_vscode()} onclick={() => openInEditor(prev!.path)} data-vsc>↗ VS Code</button>
				</div>
				{#if prev.binary}
					<div class="m-auto text-[13px] text-dim-2">{t.binary_no_preview()}</div>
				{:else}
					<pre class="m-0 min-h-0 flex-1 overflow-auto bg-background p-4 font-mono text-xs leading-relaxed text-foreground/90">{prev.text}</pre>
				{/if}
			{/if}
		</div>
	</div>
</div>
