<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import { t } from '#lib/i18n.svelte.js';
	import { ALL, con } from './store.svelte.js';
	import InlineEdit from './InlineEdit.svelte';
	import { canDetach, openPageWindow } from './windows.svelte.js';

	// Pages of the sidebar (e.g. work, private): each shows its own sections; All shows every page. Click to open, double-
	// click to rename, drop a section on a page to move it there. A dot shows a page with a running
	// (yellow) or finished (blue) tab.
	let renaming = $state('');
	let over = $state('');
	let bar: HTMLDivElement;

	$effect(() => {
		// Keep the open page in view.
		const id = con.page;
		bar?.querySelector(`[data-page-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
	});

	function add() {
		renaming = con.addPage(t.page_new_name({ n: String(con.pages.length + 1) }));
	}
	// The arrows only show when the pages do not fit.
	let overflow = $state(false);
	$effect(() => {
		void con.pages.length;
		if (!bar) return;
		const check = () => (overflow = bar.scrollWidth > bar.clientWidth + 1);
		check();
		const ro = new ResizeObserver(check);
		ro.observe(bar);
		return () => ro.disconnect();
	});
	const arrow = 'flex size-6 flex-none items-center justify-center rounded-md text-dim transition-colors hover:bg-hover-2 hover:text-foreground';
</script>

<div class="flex flex-none items-center gap-0.5 px-2.5 pb-2" data-pagebar>
	{#if overflow}<button class={arrow} title={t.prev_page()} onclick={() => con.stepPage(-1)} data-page-prev><ChevronLeft class="size-4" /></button>{/if}
	<div class="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none]" bind:this={bar}>
		{@render chip(ALL, t.all())}
		{#each con.pages as p (p.id)}
			{@render chip(p.id, p.name)}
		{/each}
		<button
			class="flex h-[26px] flex-none items-center gap-1 rounded-md border border-dashed border-line-2/70 px-2 text-[11.5px] text-dim transition-colors hover:border-dim hover:text-foreground"
			title={t.page_add()}
			onclick={add}
			data-page-add><Plus class="size-3" />{t.page_add_short()}</button
		>
	</div>
	{#if overflow}<button class={arrow} title={t.next_page()} onclick={() => con.stepPage(1)} data-page-next><ChevronRight class="size-4" /></button>{/if}
</div>

{#snippet chip(id: string, name: string)}
	{const away = $derived(con.detached.includes(id))}
	<div
		class="group relative flex h-[26px] max-w-[140px] flex-none cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition-colors select-none
			{id === con.page ? 'border-transparent bg-sel text-foreground' : 'border-transparent bg-transparent text-dim hover:bg-hover hover:text-foreground'}
			{over === id ? '!border-link bg-sel' : ''}"
		role="tab"
		tabindex="-1"
		aria-selected={id === con.page}
		title={id === ALL ? t.page_all_tip() : con.drag.key ? t.page_drop() : away ? t.page_detached() : name}
		onclick={() => (away ? openPageWindow(id) : (con.page = id))}
		ondblclick={() => id !== ALL && (renaming = id)}
		onkeydown={() => {}}
		ondragover={(e) => {
			if (!con.drag.key || id === ALL) return;
			e.preventDefault();
			over = id;
		}}
		ondragleave={() => over === id && (over = '')}
		ondrop={(e) => {
			if (!con.drag.key || id === ALL) return;
			e.preventDefault();
			con.moveToPage(con.drag.key, id);
			con.drag.key = con.drag.over = '';
			over = '';
		}}
		data-page-id={id}
		data-on={id === con.page || undefined}
	>
		{#if con.pageState(id).working}<span class="size-[7px] flex-none animate-pulse rounded-full bg-warn" data-page-dot="working"></span>{:else if con.pageState(id).done}<span class="size-[7px] flex-none rounded-full bg-link" data-page-dot="done"></span>{/if}
		{#if renaming === id}
			<InlineEdit value={name} onsave={(v) => con.renamePage(id, v)} ondone={() => (renaming = '')} />
		{:else}
			<span class="truncate">{name}</span>
			{#if away}<ExternalLink class="size-3 flex-none" />{/if}
			{#if id !== ALL && canDetach && !away}
				<button
					class="-mr-1 hidden size-4 flex-none items-center justify-center rounded-sm text-dim transition-colors group-hover:flex hover:bg-hover-2 hover:text-foreground"
					title={t.page_detach()}
					onclick={(e) => (e.stopPropagation(), con.detach(id))}
					data-page-detach><ExternalLink class="size-3" /></button
				>
			{/if}
			{#if id !== ALL && con.pages.length > 1}
				<button
					class="-mr-1 hidden size-4 flex-none items-center justify-center rounded-sm text-dim transition-colors group-hover:flex hover:bg-hover-2 hover:text-foreground"
					title={t.page_delete()}
					onclick={(e) => (e.stopPropagation(), con.deletePage(id))}
					data-page-del><X class="size-3" /></button
				>
			{/if}
		{/if}
	</div>
{/snippet}
