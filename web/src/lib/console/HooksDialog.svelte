<script lang="ts">
	import { AGENTS, isAgent } from '#lib/agents.js';
	import { t } from '#lib/i18n.svelte.js';
	import AgentIcon from './AgentIcon.svelte';
	import { con } from './store.svelte.js';

	// Asked when an AI CLI is opened for the first time; its tab starts after the answer.
	const cli = $derived(con.hookAsk);
	const name = $derived(isAgent(cli) ? AGENTS[cli].full : cli);
	const btn = 'rounded-md border border-line-2 bg-secondary px-3 py-1.5 text-[12.5px] font-medium text-foreground transition-colors hover:bg-hover-2';
</script>

{#if cli}
	<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
		<div class="w-full max-w-md rounded-xl border border-line-2 bg-panel p-5 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="hooks-ask-title" data-hooks-ask={cli}>
			<div class="flex items-center gap-2">
				<AgentIcon kind={cli} size={18} />
				<h2 id="hooks-ask-title" class="text-[13.5px] font-semibold text-foreground">{t.hooks_ask_title({ name })}</h2>
			</div>
			<p class="mt-2 text-[12.5px] leading-relaxed text-dim">{t.hooks_ask_desc({ name })}</p>
			{#if cli === 'codex'}<p class="mt-1 text-[12.5px] text-dim">{t.hooks_ask_codex()}</p>{/if}
			<div class="mt-4 grid grid-cols-2 gap-2">
				<button class="{btn} !border-blue !bg-blue !text-white hover:!bg-blue-hover" onclick={() => con.answerHooks('yes')} data-hooks="yes">{t.hooks_yes()}</button>
				<button class={btn} onclick={() => con.answerHooks('no')} data-hooks="no">{t.hooks_no()}</button>
				<button class={btn} onclick={() => con.answerHooks('always')} data-hooks="always">{t.hooks_yes_always()}</button>
				<button class={btn} onclick={() => con.answerHooks('never')} data-hooks="never">{t.hooks_no_never()}</button>
			</div>
		</div>
	</div>
{/if}
