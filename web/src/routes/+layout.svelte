<script lang="ts">
	import './layout.css';
	import { lang } from '#lib/i18n.svelte.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(() => {
		document.documentElement.lang = lang.current;
	});
</script>

{@render children()}
