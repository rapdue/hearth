<script lang="ts">
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { AGENT_IDS, AGENTS as AG, type Agent } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import { fmtDur } from '#lib/format.js';
	import { con } from './store.svelte.js';
	import AgentIcon from './AgentIcon.svelte';

	const AGENTS = AG as Record<string, Agent>;
	// Bottom of the sidebar: shortcuts to each installed AI CLI's usage page or command, and today's
	// running time per CLI.
	const USAGE: { k: string; cmd?: string; url?: string; link?: boolean }[] = [
		{ k: 'claude', cmd: '/usage', url: 'https://claude.ai/settings/usage' },
		{ k: 'agy', cmd: '/usage' },
		{ k: 'copilot', url: 'https://github.com/settings/copilot', link: true },
		{ k: 'codex', cmd: '/status', url: 'https://chatgpt.com/codex/settings/usage' }
	];
	const quick = $derived(USAGE.filter((u) => con.shells.some((s) => s.id === u.k)));
	const items = $derived.by(() => {
		const sec = con.aiTime.sec;
		const list: { k: string; l: string; c: string }[] = AGENT_IDS.filter((k) => k !== 'opencode' || sec.opencode > 0 || con.shells.some((s) => s.id === k)).map((k) => ({ k, l: AGENTS[k].short, c: AGENTS[k].color }));
		if (sec.shell > 0) list.push({ k: 'shell', l: 'Shell', c: '#888' });
		return list.sort((a, b) => (sec[b.k] || 0) - (sec[a.k] || 0));
	});
</script>

<div class="flex-none border-t border-line px-3 pt-2 pb-2.5" data-usage>
	{#if quick.length}
		<div class="mb-2 flex items-center gap-1.5">
			<span class="mr-auto text-[10.5px] font-semibold tracking-[.06em] text-dim uppercase">{t.usage()}</span>
			{#each quick as u (u.k)}
				{#if u.link}
					<a class="rounded-full opacity-80 hover:opacity-100" href={u.url} target="_blank" rel="noopener" title="{AGENTS[u.k].full} {t.usage()} ↗" data-k={u.k}><AgentIcon kind={u.k} size={20} /></a>
				{:else}
					<button class="rounded-full opacity-80 hover:opacity-100" title="{AGENTS[u.k].short} {u.cmd}" onclick={() => con.sendUsage(u.k, u.cmd!, u.url)} data-k={u.k}><AgentIcon kind={u.k} size={20} /></button>
				{/if}
			{/each}
		</div>
	{/if}
	<div class="mb-1 flex items-center text-[10.5px] font-semibold tracking-[.06em] text-dim uppercase">
		<span>{t.running_today()}</span>
		<button class="ml-auto rounded px-1 text-dim hover:bg-hover-2 hover:text-[#ddd]" title={t.reset_today_tip()} onclick={() => con.resetAiTime()}><RotateCcw class="size-3" /></button>
	</div>
	<div class="grid grid-cols-2 gap-x-3 gap-y-0.5" data-aitime>
		{#each items as it (it.k)}
			<div class="flex items-center gap-1.5 text-[11.5px] text-[#bbb]" data-k={it.k}>
				<span class="size-2 flex-none rounded-full" style:background={it.c}></span><span>{it.l}</span><span class="ml-auto font-mono text-[11px] text-[#ddd]">{fmtDur(con.aiTime.sec[it.k] || 0)}</span>
			</div>
		{/each}
	</div>
</div>
