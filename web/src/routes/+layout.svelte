<script lang="ts">
	import './layout.css';
	import { lang } from '#lib/i18n.svelte.js';
	import { settings } from '#lib/settings.svelte.js';
	import { resolveTheme } from '#lib/themes.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	$effect(() => {
		document.documentElement.lang = lang.current;
	});

	$effect(() => {
		document.documentElement.dataset.theme = resolveTheme(settings.get('theme'));
	});
</script>

{@render children()}
