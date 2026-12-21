<script lang="ts">
	import { t } from '#lib/i18n.svelte.js';
	import { fmtDur } from '#lib/format.js';
	import { con } from './store.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import InlineEdit from './InlineEdit.svelte';
	import type { Tab } from './tab.svelte.js';

	let { tab }: { tab: Tab } = $props();

	const active = $derived(tab.id === con.act && !con.gitRepo && !con.filesDir);
	const unr = $derived(tab.unread && !tab.working);
	const renaming = $derived(con.renaming?.kind === 'tab' && con.renaming.id === tab.id);
	const look = $derived(
		tab.working
			? active
				? 'border-[#6b5324] border-l-warn bg-[#332b1c]'
				: 'border-transparent border-l-warn bg-[#2b2518]'
			: unr
				? active
					? 'border-[#444] border-l-link bg-[#21313e]'
					: 'border-transparent border-l-link bg-[#1a2630]'
				: active
					? 'border-[#444] border-l-transparent bg-sel'
					: 'border-transparent hover:bg-[#282828]'
	);
	const dot = $derived(
		tab.working ? 'bg-warn animate-pulse' : tab.unread ? 'bg-link shadow-[0_0_0_2px_#4fc1ff55]' : tab.status === 'on' ? 'bg-ok' : tab.status === 'err' ? 'bg-err' : 'bg-[#888]'
	);
	const btn = 'flex-none rounded-[3px] px-1 text-[13px] text-[#999] opacity-45 group-hover:opacity-100 hover:bg-[#444] hover:text-white';
</script>

<div
	class="group relative flex cursor-pointer items-center gap-2 rounded-md border border-l-[3px] px-2 py-1.5 {look}"
	role="button"
	tabindex="-1"
	onclick={() => con.selectTab(tab.id)}
	ondblclick={() => (con.renaming = { kind: 'tab', id: tab.id })}
	onkeydown={() => {}}
	data-id={tab.id}
	data-active={active || undefined}
>
	<div class="relative size-6 flex-none">
		<AgentIcon kind={tab.kind} />
		<span class="absolute -right-0.5 -bottom-0.5 z-[2] size-[9px] rounded-full border-2 border-[#1f1f1f] {dot}" data-status={tab.status}></span>
	</div>
	<div class="min-w-0 flex-1">
		{#if renaming}
			<InlineEdit value={tab.title} onsave={(v) => con.renameTab(tab.id, v)} ondone={() => (con.renaming = null)} />
		{:else}
			<div class="truncate text-[12.5px] font-medium {tab.working ? 'text-warn-text' : unr ? 'text-link' : 'text-[#eee]'}" data-title>{tab.title}</div>
		{/if}
	</div>
	{#if tab.working}
		<span class="spin"></span><span class="flex-none rounded bg-[#e2c08d22] px-[5px] py-px text-[10px] font-semibold text-warn-text" data-running
			>{tab.runSec ? t.running_for({ time: fmtDur(tab.runSec) }) : t.running()}</span
		>
	{:else if unr}
		<span class="flex-none rounded bg-[#4fc1ff22] px-[5px] py-px text-[10px] font-semibold text-link" data-done>{t.done()}</span>
	{/if}
	<button class={btn} title={t.rename_session()} onclick={(e) => (e.stopPropagation(), (con.renaming = { kind: 'tab', id: tab.id }))}>✎</button>
	<button class={btn} title={t.close()} onclick={(e) => (e.stopPropagation(), con.closeTab(tab.id))} data-close>×</button>
</div>
