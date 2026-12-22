<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import House from '@lucide/svelte/icons/house';
	import ArrowUp from '@lucide/svelte/icons/arrow-up';
	import Folder from '@lucide/svelte/icons/folder';
	import { get } from '#lib/api.js';
	import { t } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { con } from './store.svelte.js';

	// Dashed card below the sections: pick a folder, it becomes a section.
	type Listing = { path: string; parent: string | null; dirs: { name: string; path: string; repo: boolean }[] };
	let open = $state(false);
	let input = $state('');
	let list = $state<Listing | null>(null);
	let error = $state('');
	let seq = 0;

	async function load(path: string) {
		const n = ++seq;
		input = path;
		list = null;
		error = '';
		try {
			const d = await get<Listing>('browse', { path });
			if (n !== seq) return;
			list = d;
			// Keep a path the user typed while this listing was still in flight.
			if (input === path) input = d.path;
		} catch (e) {
			if (n === seq) error = (e as Error).message;
		}
	}
	function show() {
		open = true;
		load(settings.homeDir());
	}
	function close() {
		open = false;
		seq++;
	}
	function add(path: string) {
		con.uncollapse(con.pk(path));
		con.addSection(path);
		close();
	}
	// Enter on a typed path goes there first; Enter again adds the listed folder.
	function go() {
		if (input.trim() !== list?.path) load(input.trim());
		else if (list.path) add(list.path);
	}
	function submit(e: SubmitEvent) {
		e.preventDefault();
		go();
	}

	const tib = 'flex size-6 flex-none cursor-pointer items-center justify-center rounded-md text-dim transition-colors enabled:hover:bg-hover-2 enabled:hover:text-foreground disabled:cursor-default disabled:opacity-40';
</script>

{#if !open}
	<button class="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-2 px-2.5 py-2 text-xs text-dim transition-colors hover:border-link-border hover:bg-link-bg/40 hover:text-link" onclick={show} data-pick-open>
		<Plus class="size-3.5" />{t.section()}
	</button>
{:else}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<form class="flex basis-full flex-col gap-1.5 rounded-xl border border-dashed border-link-border bg-link-bg/20 p-2 text-[11.5px] text-dim" onsubmit={submit} onkeydown={(e) => e.key === 'Escape' && (e.stopPropagation(), close())} data-pick>
		<div class="flex items-center gap-1">
			<button type="button" class={tib} title={t.go_home()} aria-label={t.go_home()} onclick={() => load(settings.homeDir())}><House class="size-3.5" /></button>
			<button type="button" class={tib} title={t.parent_folder()} aria-label={t.parent_folder()} disabled={!list?.path} onclick={() => load(list?.parent || '')} data-pick-up><ArrowUp class="size-3.5" /></button>
			<input class="w-full min-w-0 rounded-md border border-line-2 bg-background px-1.5 py-1 font-mono text-[11.5px] text-foreground outline-none focus:border-ring" aria-label={t.root_folder()} bind:value={input} {@attach (el) => (el.focus(), el.scrollIntoView({ block: 'nearest' }))} data-pick-path />
			<button type="button" class={tib} title={t.close_esc()} aria-label={t.close_esc()} onclick={close} data-pick-close><X class="size-3.5" /></button>
		</div>
		<div class="max-h-52 overflow-y-auto rounded-md border border-line-2 bg-background py-0.5">
			{#if error}
				<div class="p-2 break-words text-err" role="alert">{error}</div>
			{:else if !list}
				<div class="p-2 text-center text-dim-2">{t.loading()}</div>
			{:else}
				{#each list.dirs as d (d.path)}
					<button type="button" class="flex w-full cursor-pointer items-center gap-1.5 px-2 py-1 text-left hover:bg-hover hover:text-foreground {d.repo ? 'font-semibold text-repo' : ''}" title={d.path} onclick={() => load(d.path)} data-pick-dir={d.name}>
						<Folder class="size-3 flex-none" /><span class="truncate">{d.name}</span>
					</button>
				{:else}
					<div class="p-2 text-center text-dim-2">{t.empty()}</div>
				{/each}
			{/if}
		</div>
		<button type="button" class="self-end rounded-md bg-blue px-2.5 py-1 font-medium text-white transition-colors enabled:cursor-pointer enabled:hover:bg-blue-hover disabled:opacity-40" disabled={!list?.path} onclick={go} {@attach (el) => (void list, el.scrollIntoView({ block: 'nearest' }))} data-pick-go>{t.add_section()} ↵</button>
	</form>
{/if}
