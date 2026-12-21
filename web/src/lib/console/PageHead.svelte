<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { t } from '#lib/i18n.svelte.js';

	// Header of a sidebar page: "Back" to the tabs and the page title.
	let { title, onback }: { title: string; onback: () => void } = $props();
</script>

<div class="flex items-center gap-1.5 px-2.5 pt-2.5 pb-1.5">
	<button class="flex items-center gap-0.5 rounded-md px-1.5 py-1 pl-0.5 text-xs text-dim transition-colors hover:bg-hover-2 hover:text-foreground" title={t.back_to_tabs()} onclick={onback} data-back>
		<ChevronLeft class="size-3.5" />{t.back()}
	</button>
	<span class="mr-1 ml-auto text-[13px] font-semibold tracking-tight text-foreground">{title}</span>
</div>
