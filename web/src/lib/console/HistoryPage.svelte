<script lang="ts">
	import Search from '@lucide/svelte/icons/search';
	import { onMount } from 'svelte';
	import { get } from '#lib/api.js';
	import { AGENT_IDS, AGENTS } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import { fmtAgo } from '#lib/format.js';
	import { con } from './store.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import PageHead from './PageHead.svelte';

	// Past AI CLI sessions (from the CLIs' own logs), to open again as a tab.
	type Sess = { id: string; kind: string; title: string; cwd?: string; updatedAt: number };
	let { onback }: { onback: () => void } = $props();
	let sessions = $state<Sess[] | null>(null);
	let q = $state('');
	let filt = $state('all');
	let input: HTMLInputElement;

	onMount(async () => {
		input.focus();
		try {
			sessions = (await get<{ sessions: Sess[] }>('aisessions')).sessions || [];
		} catch {
			sessions = [];
		}
	});

	const list = $derived(
		(sessions || []).filter((s) => {
			const ql = q.trim().toLowerCase();
			if (filt !== 'all' && s.kind !== filt) return false;
			return !ql || s.title.toLowerCase().includes(ql) || (s.cwd || '').toLowerCase().includes(ql) || s.id.toLowerCase().includes(ql);
		})
	);

	function open(s: Sess) {
		onback();
		const ex = con.tabs.find((t) => t.resume === s.id);
		if (ex) return con.selectTab(ex.id);
		const dir = s.cwd || con.baseDir();
		con.uncollapse(con.pk(dir));
		con.addTab(dir, s.kind, { title: s.title.slice(0, 30), customTitle: true, kind: s.kind, resume: s.id });
	}
</script>

<div class="flex min-h-0 flex-1 flex-col" data-page="history">
	<PageHead title={t.session_history()} {onback} />
	<div class="relative mx-2.5 mt-1.5 flex-none">
		<Search class="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-dim-2" />
		<input
			bind:this={input}
			bind:value={q}
			class="h-8 w-full rounded-lg border border-line-2/80 bg-field pr-2.5 pl-8 text-[12.5px] text-foreground transition-colors outline-none placeholder:text-dim-2 focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/20"
			placeholder={t.search_sessions()}
			onkeydown={(e) => {
				if (e.key === 'Escape') {
					e.preventDefault();
					e.stopPropagation();
					if (q) q = '';
					else onback();
				}
			}}
		/>
	</div>
	<div class="mt-2.5 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto border-t border-line p-2.5">
		<div class="mb-1 flex flex-wrap gap-1">
			{#each [['all', t.all()], ...AGENT_IDS.map((k) => [k, AGENTS[k].short])] as [k, l] (k)}
				<button class="cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors {filt === k ? 'border-link-border bg-link-bg text-foreground' : 'border-line-2/70 bg-field text-dim hover:bg-hover hover:text-foreground'}" onclick={() => (filt = k)}>{l}</button>
			{/each}
		</div>
		{#if sessions === null}
			<div class="p-4 text-center text-[12.5px] text-dim">{t.loading_sessions()}</div>
		{:else}
			{#each list as s (s.kind + s.id)}
				<button
					class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line-2/60 bg-card/80 px-2.5 py-2 text-left transition-colors hover:border-line-2 hover:bg-hover"
					title={`${s.title}\n${s.cwd || ''}\nID: ${s.id}`}
					onclick={() => open(s)}
					data-session={s.id}
				>
					<AgentIcon kind={s.kind} />
					<div class="min-w-0 flex-1">
						<div class="truncate text-xs font-medium text-foreground">{s.title}</div>
						<div class="mt-0.5 truncate font-mono text-[10.5px] text-dim">{s.cwd || s.id.slice(0, 12)}</div>
					</div>
					<span class="mt-0.5 flex-none font-mono text-[10px] text-dim-2 tabular-nums">{fmtAgo(s.updatedAt)}</span>
				</button>
			{:else}
				<div class="p-4 text-center text-[12.5px] text-dim-2">{t.no_sessions()}</div>
			{/each}
		{/if}
	</div>
</div>
