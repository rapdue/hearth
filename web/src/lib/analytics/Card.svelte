<script lang="ts">
	import type { Snippet } from 'svelte';
	let { title, note, children }: { title: string; note?: string; children: Snippet } = $props();
</script>

<div class="rounded-lg border border-line bg-panel-3 px-4 py-3.5">
	<h2 class="mt-0 mb-3 flex items-center justify-between text-[13px] font-semibold text-[#ccc]">
		{title}{#if note}<span class="text-[11px] font-normal text-dim">{note}</span>{/if}
	</h2>
	{@render children()}
</div>
