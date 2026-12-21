<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import { isPath } from '#lib/format.js';
	import { con, type Group } from './store.svelte.js';
	import SectionGroup from './SectionGroup.svelte';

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

<div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2" data-tabs>
	{#if hint}
		<button class="flex flex-none cursor-pointer items-center gap-2 rounded-lg border border-dashed border-link-border px-2.5 py-2 text-left text-xs text-link hover:bg-[#1b2a35]" onclick={addFromQuery} data-addsec>
			<kbd class="rounded-[3px] border border-link-border px-1 font-mono text-[10.5px] text-[#8ab]">↵</kbd><span>{t.add_section()}</span><span class="min-w-0 truncate font-mono text-[11.5px] text-[#ccc]">{qPath}</span>
		</button>
	{/if}
	{#each groups as g (g.key)}
		<SectionGroup {g} onlabel={(l) => (query = l)} />
	{:else}
		{#if !hint}<div class="p-3 text-center text-dim-2">{t.no_tabs()}</div>{/if}
	{/each}
</div>
