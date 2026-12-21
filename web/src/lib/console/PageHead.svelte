<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import { t } from '#lib/i18n.svelte.js';

	// Header of a sidebar page: "Back" to the tabs and the page title.
	let { title, onback }: { title: string; onback: () => void } = $props();
</script>

<div class="flex items-center gap-1.5 px-2 pt-2">
	<button class="flex items-center gap-0.5 rounded px-1.5 py-1 pl-0.5 text-xs text-[#8a8a8a] hover:text-link" title={t.back_to_tabs()} onclick={onback} data-back>
		<ChevronLeft class="size-3.5" />{t.back()}
	</button>
	<span class="mr-1.5 ml-auto text-[12.5px] font-semibold text-[#e4e4e4]">{title}</span>
</div>
