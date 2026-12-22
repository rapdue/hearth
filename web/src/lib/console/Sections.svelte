<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import { isPath } from '#lib/format.js';
	import { con, type Group } from './store.svelte.js';
	import SectionGroup from './SectionGroup.svelte';
	import CloneCard from './CloneCard.svelte';
	import AddSectionCard from './AddSectionCard.svelte';
	import { settings } from '#lib/settings.svelte.js';

	let { groups, query = $bindable() }: { groups: Group[]; query: string } = $props();

	const qPath = $derived(isPath(query.trim()) ? query.trim() : '');
	const hint = $derived(!!qPath && !con.secs.some((s) => con.pk(s) === con.pk(qPath)));

	function addFromQuery() {
		const p = qPath; // derived from query: read it before clearing
		if (!p) return;
		query = '';
		con.addSection(p);
	}
</script>

<div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2.5 pt-0 pb-2.5" data-tabs>
	{#if hint}
		<button class="flex flex-none cursor-pointer items-center gap-2 rounded-xl border border-dashed border-link-border bg-link-bg/40 px-2.5 py-2 text-left text-xs text-link transition-colors hover:bg-link-bg" onclick={addFromQuery} data-addsec>
			<kbd class="rounded border border-link-border bg-background/60 px-1 py-px font-mono text-[10.5px] text-link">↵</kbd><span>{t.add_section()}</span><span class="min-w-0 truncate font-mono text-[11.5px] text-foreground/90">{qPath}</span>
		</button>
	{/if}
	{#each groups as g (g.key)}
		<SectionGroup {g} />
	{:else}
		{#if !hint}<div class="p-4 text-center text-[12.5px] text-dim-2">{t.no_tabs()}</div>{/if}
	{/each}
	<div class="flex flex-none flex-wrap gap-2">
		<AddSectionCard />
		{#if settings.get('cloneCard') !== '0'}<CloneCard />{/if}
	</div>
</div>
