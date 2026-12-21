<script lang="ts">
	import Console from '#lib/console/Console.svelte';
	let { children } = $props();
</script>

<Console />
{@render children?.()}
