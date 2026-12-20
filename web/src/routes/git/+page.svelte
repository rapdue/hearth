<script lang="ts">
	import { page } from '$app/state';
	import GitView from '#lib/git/GitView.svelte';

	let repo = $state(page.url.searchParams.get('repo') || '');
</script>

<GitView bind:repo />
