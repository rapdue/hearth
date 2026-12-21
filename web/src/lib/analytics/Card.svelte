<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, note, children }: { title: string; note?: string; children: Snippet } = $props();
</script>

<div class="rounded-xl border border-line-2 bg-card px-4 py-4">
	<h2 class="mt-0 mb-3.5 flex items-center justify-between text-[13px] font-semibold tracking-tight text-foreground">
		{title}{#if note}<span class="text-[11px] font-normal text-dim">{note}</span>{/if}
	</h2>
	{@render children()}
</div>
