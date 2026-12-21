<script lang="ts">
	import { AGENTS, isAgent } from '#lib/agents.js';

	// Round icon of an AI CLI (its colour and logo), or of a shell (its short text).
	let { kind, fallback = '>_', size = 24, dim = false }: { kind: string; fallback?: string; size?: number; dim?: boolean } = $props();
	const a = $derived(isAgent(kind) ? AGENTS[kind] : null);
</script>

<span
	class="inline-flex flex-none items-center justify-center rounded-full font-mono font-bold {a ? 'text-white' : 'bg-[#2e2e2e] text-[#ccc]'}"
	style:width="{size}px"
	style:height="{size}px"
	style:font-size="{size < 22 ? 9.5 : 10}px"
	style:background={a?.color}
	style:opacity={dim ? 0.35 : 1}
>
	{#if a}<span class="block" style:width="{Math.round(size * 0.58)}px" style:height="{Math.round(size * 0.58)}px">{@html a.icon}</span>{:else}{fallback}{/if}
</span>

<style>
	span :global(svg) {
		width: 100%;
		height: 100%;
		display: block;
	}
</style>
