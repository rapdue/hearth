<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';

	export type BarRow = { label: string; val: number; color?: string; sub?: string; tip?: string };
	let { rows, fmt }: { rows: BarRow[]; fmt: (v: number) => string } = $props();
	const max = $derived(Math.max(1, ...rows.map((r) => r.val)));
</script>

{#if !rows.length}
	<div class="py-3 text-xs text-dim-2">{t.no_data()}</div>
{:else}
	{#each rows as r, i (i)}
		<div class="mb-2 flex items-center gap-2.5 text-xs" title={r.tip || r.label}>
			<div class="flex w-[155px] flex-none items-center gap-1.5 overflow-hidden text-ellipsis whitespace-nowrap text-[#ccc]">
				{#if r.color}<span class="size-2 flex-none rounded-full" style:background={r.color}></span>{/if}
				<span class="truncate">{r.label}</span>
			</div>
			<div class="h-2.5 min-w-[60px] flex-1 overflow-hidden rounded-[5px] bg-[#262626]">
				<div class="h-full rounded-[5px] transition-[width] duration-200" style:width="{Math.round((r.val / max) * 100)}%" style:background={r.color || '#4fc1ff'}></div>
			</div>
			<div class="min-w-[95px] flex-none text-right font-mono text-[11.5px] whitespace-nowrap text-[#aaa]">
				{fmt(r.val)}{#if r.sub}&nbsp;<span class="text-dim-2">{r.sub}</span>{/if}
			</div>
		</div>
	{/each}
{/if}
