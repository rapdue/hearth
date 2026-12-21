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
		<div class="mb-2.5 flex items-center gap-3 text-xs last:mb-0" title={r.tip || r.label}>
			<div class="flex w-[155px] flex-none items-center gap-2 overflow-hidden text-ellipsis whitespace-nowrap text-foreground/85">
				{#if r.color}<span class="size-2 flex-none rounded-full" style:background={r.color}></span>{/if}
				<span class="truncate">{r.label}</span>
			</div>
			<div class="h-2 min-w-[60px] flex-1 overflow-hidden rounded-full bg-field">
				<div class="h-full rounded-full transition-[width] duration-300" style:width="{Math.round((r.val / max) * 100)}%" style:background={r.color || 'var(--color-link)'}></div>
			</div>
			<div class="min-w-[95px] flex-none text-right font-mono text-[11.5px] whitespace-nowrap text-dim tabular-nums">
				{fmt(r.val)}{#if r.sub}&nbsp;<span class="text-dim-2">{r.sub}</span>{/if}
			</div>
		</div>
	{/each}
{/if}
